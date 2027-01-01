# keep-sound-test.py - v1.42.0, Cameron, Dec 31: "sound doesnt seem to he working when im on a different tab or locked my
# screen - fix" and "Standing calf raise only goes up by 15lbs increments had to do 120lbs today".
# Made-up numbers shaped like his, his phone's size (360 x 698). A headless page is never really hidden, so "locked" is
# document.hidden switched on; what Chrome does with a truly hidden tab was measured by hand (CHANGELOG v1.42.0).
# Run: python3 tests/keep-sound-test.py   (serves the repo on :8131; SHOTS=1 keeps screenshots in tests/shots)
import os, subprocess, sys, time
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.path.join(ROOT, 'tests', 'shots'); os.makedirs(SHOTS, exist_ok=True)
KEEP = os.environ.get('SHOTS') == '1'
PORT = 8131
server = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT)], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
fails = []
def check(name, cond, info=''):
    print(('  ok   ' if cond else '  FAIL ') + name + ('' if cond else f'  -> {info}'))
    if not cond: fails.append(name)

DATA = {'app': 'CamsTrainingTracker', 'appVersion': '1.41.0', 'pairTotals': 'none', 'settings': {'startDate': '2026-11-16', 'bodyweightLb': 165},
        'targets': {'back_squat': {'weight': 210, 'reps': 5}, 'rdl': {'weight': 200, 'reps': 7}, 'calf_raise': {'weight': 120, 'reps': 11}, 'bss': {'weight': 50, 'reps': 13},
                    'leg_curl': {'weight': 105, 'reps': 8}, 'curl': {'weight': 60, 'reps': 12}, 'oh_tri_ext': {'weight': 100, 'reps': 12}, 'ab_wheel': {'weight': None, 'reps': 13}},
        'sessions': [], 'runs': []}
# spies: every media element, every beep (the 40 Hz hum left out), every notification; window.__hide switches document.hidden
STUB = """window.SpeechSynthesisUtterance = function (t) { this.text = t; }; Object.defineProperty(window, 'speechSynthesis', { value: { cancel() {}, speak() {} }, configurable: true });
navigator.vibrate = () => true; window.__els = []; window.__notes = []; window.__shown = []; window.__ms = {};
const A = window.Audio; window.Audio = function (u) { const a = new A(u); window.__els.push(a); return a; };
const make = AudioContext.prototype.createOscillator; AudioContext.prototype.createOscillator = function () { const o = make.call(this), s = o.start.bind(o); o.start = t => { if (o.frequency.value !== 40) window.__notes.push(o.frequency.value); return s(t); }; return o; };
const sah = navigator.mediaSession.setActionHandler.bind(navigator.mediaSession); navigator.mediaSession.setActionHandler = (n, f) => { window.__ms[n] = f; return sah(n, f); };
ServiceWorkerRegistration.prototype.showNotification = function (t, o) { window.__shown.push([t, o.body]); return Promise.resolve(); };
Object.defineProperty(Notification, 'permission', { get: () => 'granted' });
let hid = false; Object.defineProperty(document, 'hidden', { get: () => hid }); Object.defineProperty(document, 'visibilityState', { get: () => hid ? 'hidden' : 'visible' });
window.__hide = h => { hid = h; document.dispatchEvent(new Event('visibilitychange')); };"""
SOUND = "() => ({ n: window.__els.length, on: window.__els.filter(a => !a.paused).length, state: navigator.mediaSession.playbackState, title: (navigator.mediaSession.metadata || {}).title })"

def open_app(b, settings=None):
    c = b.new_context(viewport={'width': 360, 'height': 698}, device_scale_factor=2, is_mobile=True, has_touch=True, timezone_id='America/Denver')
    pg = c.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e))); pg.add_init_script(STUB)
    pg.clock.install(time='2027-01-04T17:00:00-07:00')
    pg.goto(f'http://localhost:{PORT}/'); pg.wait_for_selector('#view .card')
    data = {**DATA, 'settings': {**DATA['settings'], **(settings or {})}}
    pg.evaluate("async d => { const s = await import('./js/store.js'); await s.importAll(d); }", data)
    pg.reload(); pg.wait_for_selector('#view .card')
    return c, pg, errs
def start(pg):
    pg.evaluate("document.querySelector('#today-card .btn').click()"); pg.clock.run_for(800); pg.wait_for_selector('#start-workout')
    pg.evaluate("document.querySelector('#start-workout').click()"); pg.clock.run_for(800)
    pg.wait_for_selector('.player'); pg.clock.run_for(500); pg.wait_for_timeout(300)
def shot(pg, name):
    if KEEP: pg.screenshot(path=os.path.join(SHOTS, f'v142-{name}.png'))

try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path='/opt/pw-browsers/chromium', args=['--autoplay-policy=no-user-gesture-required'])
        c, pg, errs = open_app(b)
        check('nothing plays before a workout', pg.evaluate(SOUND)['n'] == 0)
        start(pg)
        s = pg.evaluate(SOUND)
        check('from Start the clip plays, and the lock screen shows the workout by name', s['on'] == 1 and s['state'] == 'playing' and 'Leg' in (s['title'] or ''), s)
        pg.evaluate("window.__ms.pause()"); pg.wait_for_timeout(200)
        s = pg.evaluate(SOUND)
        check('Pause on the lock screen pauses the workout and the clip', s['on'] == 0 and s['state'] == 'paused' and pg.evaluate("document.body.dataset.kind") == 'paused', (s, pg.evaluate("document.body.dataset.kind")))
        pg.evaluate("window.__ms.play()"); pg.wait_for_timeout(300)
        s = pg.evaluate(SOUND)
        check('Play on the lock screen goes on with both', s['on'] == 1 and s['state'] == 'playing' and pg.evaluate("document.body.dataset.kind") != 'paused', s)

        # locked: the warm-up runs on and beeps
        pg.evaluate("window.__notes.length = 0; window.__hide(true)")
        pg.clock.run_for(420000); pg.wait_for_timeout(200)
        check('locked for seven minutes: the steps go on and beep', pg.evaluate("window.__notes.length") > 3, pg.evaluate("window.__notes.length"))
        check('no set-done notification while the beeps are heard', not any('set done' in x[0] for x in pg.evaluate('window.__shown')))
        # music from another app takes the sound
        pg.evaluate("window.__els[0].pause(); window.__shown.length = 0"); pg.wait_for_timeout(200)
        for _ in range(40):
            if pg.evaluate("window.__shown.some(x => /set done/.test(x[0]))"): break
            if pg.locator('#confirm-btn').count(): pg.evaluate("document.querySelector('#confirm-btn').click()")
            pg.clock.run_for(20000)
        shown = pg.evaluate('window.__shown')
        check('music from another app has the sound: a set that ends unseen sends a notification', any('set done' in x[0] for x in shown), shown)
        check('and the workout leaves the music alone', pg.evaluate(SOUND)['on'] == 0)
        pg.evaluate("window.__hide(false)"); pg.wait_for_timeout(200)
        check('also when the phone is unlocked', pg.evaluate(SOUND)['on'] == 0)
        check('no errors', not errs, errs); c.close()

        # left waiting for a tap
        c, pg, errs = open_app(b); start(pg); pg.evaluate("window.__hide(true)")
        for _ in range(60):
            if pg.evaluate("!!document.querySelector('#confirm-btn')"): break
            pg.clock.run_for(15000)
        pg.clock.run_for(60000); on1 = pg.evaluate(SOUND)['on']
        pg.clock.fast_forward(32 * 60000); pg.clock.run_for(2000); pg.wait_for_timeout(200); on2 = pg.evaluate(SOUND)['on']
        pg.evaluate("window.__hide(false)"); pg.wait_for_timeout(300)
        check('waiting for a tap it plays on, lets go after 30 minutes unseen, and is back when he is', (on1, on2, pg.evaluate(SOUND)['on']) == (1, 0, 1), (on1, on2, pg.evaluate(SOUND)))
        check('no errors', not errs, errs); c.close()

        # the switch off: the beeps and the hum, no media player, music left alone
        c, pg, errs = open_app(b, {'cues': {'background': False}}); start(pg)
        check('switched off: no media player', pg.evaluate(SOUND)['n'] == 0 and pg.evaluate("navigator.mediaSession.metadata") is None, pg.evaluate(SOUND))
        c.close()

        # the switch in Settings, and the calf raise's steps on the Plan tab
        c, pg, errs = open_app(b)
        pg.click('#settings-btn'); t = pg.locator('.toggle', has_text='when the phone is locked'); t.wait_for(); t.scroll_into_view_if_needed(); pg.clock.run_for(600)
        box = t.bounding_box(); check('the switch is in Settings, on, and fits the phone', t.locator('input').is_checked() and box['x'] + box['width'] <= 360, box)
        shot(pg, 'settings'); pg.keyboard.press('Escape'); c.close()

        # home core: plays with it, stops when it is left
        c, pg, errs = open_app(b)
        btn = pg.locator('#core-open').first
        if btn.count():
            btn.click(); pg.clock.run_for(600); pg.locator('#core-start').click(); pg.clock.run_for(800); pg.wait_for_timeout(300)
            s = pg.evaluate(SOUND); check('the home core session plays it too', s['on'] == 1 and s['title'] == 'Home core', s)
            pg.locator('#core-pause').click(); pg.wait_for_timeout(150); off = pg.evaluate(SOUND)['on']
            pg.locator('#core-pause').click(); pg.wait_for_timeout(200); again = pg.evaluate(SOUND)['on']
            pg.locator('#core-stop').click(); pg.clock.run_for(300); pg.locator('#core-drop').click(); pg.wait_for_timeout(300)
            check('pause, go on, discard: off, on, off', (off, again, pg.evaluate(SOUND)['on'], pg.evaluate(SOUND)['state']) == (0, 1, 0, 'none'), (off, again, pg.evaluate(SOUND)))
        else: check('the home core card is on Home', False, pg.inner_text('body')[:600])
        check('no errors', not errs, errs); c.close(); b.close()
finally:
    server.kill()
print(f'\n{len(fails)} FAILED' if fails else '\nAll keep-sound checks passed'); sys.exit(1 if fails else 0)
