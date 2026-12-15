# workout-tweaks-test.py - v1.35.0, Cameron's notes after Lift 1 on Dec 14: "I accidentally pressed trim and couldnt undo,
# make sure i can reset trip if i want to", "I want to see last week lift on the screen (make it small somewhere) to
# shoe when I am increasing", "break between standing dumbell curl and tricep extension is weirdly long first set. Make
# mor uniform", "play a fun little ding or song at workout completion".
# Made-up numbers shaped like his (his log never goes in the app repo), his phone's size (360 x 698), Denver time.
# Run: python3 tests/workout-tweaks-test.py   (serves the repo on :8106; SHOTS=1 keeps screenshots in tests/shots)
import os, re, subprocess, sys, time
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.path.join(ROOT, 'tests', 'shots'); os.makedirs(SHOTS, exist_ok=True)
KEEP = os.environ.get('SHOTS') == '1'
PORT = 8106
server = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT)], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
fails = []
def check(name, cond, info=''):
    print(('  ok   ' if cond else '  FAIL ') + name + ('' if cond else f'  -> {info}'))
    if not cond: fails.append(name)

def st(ex, w, r, at, rpe=None, rnd=None, k=1, lead=None, tw=None, tr=None):
    x = {'exerciseId': ex, 'done': True, 'skipped': False, 'weight': w, 'reps': r, 'rpe': rpe, 'at': at, 'round': rnd, 'setIndex': k,
         'target': {'weight': tw if tw is not None else w, 'reps': tr if tr is not None else r}}
    if lead: x['lead'] = lead
    return x

# Week 4 Lift 1 (Mon Dec 7) and two sessions from week 2 whose Set-up done taps taught the triceps extension 1:55
TAP1 = {'plan': 30, 'setup': 30, 'took': 96, 'paused': 0, 'by': 'tap', 'tap': 95}
TAP2 = {'plan': 30, 'setup': 30, 'took': 131, 'paused': 0, 'by': 'tap', 'tap': 126}
W2a = {'id': 'w2a', 'sessionId': 'lift1', 'sessionName': 'Lift 1: Legs', 'week': 2, 'date': '2026-11-23', 'startedAt': '2026-11-23T23:00:00Z', 'status': 'complete',
       'sets': [st('oh_tri_ext', 80, 10, '2026-11-23T23:40:00Z', 8, 1, 1, TAP1)]}
W2b = {'id': 'w2b', 'sessionId': 'lift2', 'sessionName': 'Lift 2: Upper', 'week': 2, 'date': '2026-11-25', 'startedAt': '2026-11-25T23:00:00Z', 'status': 'complete',
       'sets': [st('oh_tri_ext', 85, 9, '2026-11-25T23:50:00Z', 8, 1, 1, TAP2)]}
W4 = {'id': 'w4', 'sessionId': 'lift1', 'sessionName': 'Lift 1: Legs', 'week': 4, 'date': '2026-12-07', 'startedAt': '2026-12-08T00:00:00Z', 'status': 'complete',
      'sets': [st('back_squat', 200, 5, '2026-12-08T00:10:00Z', 8, None, k) for k in (1, 2, 3)]
      + [st('curl', 60, r, '2026-12-08T00:50:00Z', 8, k, k) for k, r in ((1, 10), (2, 10), (3, 9))]
      + [st('oh_tri_ext', 90, r, '2026-12-08T00:51:00Z', 8, k, k) for k, r in ((1, 10), (2, 10), (3, 10))]}
DATA = {'app': 'CamsTrainingTracker', 'appVersion': '1.34.0', 'pairTotals': 'none',
        'settings': {'startDate': '2026-11-16', 'bodyweightLb': 165},
        'targets': {'back_squat': {'weight': 205, 'reps': 5, 'stall': 0}, 'rdl': {'weight': 195, 'reps': 8}, 'calf_raise': {'weight': 105, 'reps': 13},
                    'bss': {'weight': 70, 'reps': 9}, 'leg_curl': {'weight': 100, 'reps': 12}, 'curl': {'weight': 60, 'reps': 11},
                    'oh_tri_ext': {'weight': 90, 'reps': 11}, 'ab_wheel': {'weight': None, 'reps': 11}},
        'sessions': [W4, W2b, W2a], 'runs': []}

# a spy on the speaker: every note's wave and frequency (the finish tune is the one in triangle waves)
STUB = """window.SpeechSynthesisUtterance = function (t) { this.text = t; }; Object.defineProperty(window, 'speechSynthesis', { value: { cancel() {}, speak() {} }, configurable: true });
window.__buzz = []; navigator.vibrate = p => { window.__buzz.push(p); return true; };
window.__notes = [];
(function () { const A = window.AudioContext || window.webkitAudioContext; if (!A) return; const make = A.prototype.createOscillator;
  A.prototype.createOscillator = function () { const o = make.call(this); const start = o.start.bind(o); o.start = t => { window.__notes.push({ wave: o.type, f: o.frequency.value }); return start(t); }; return o; }; })();"""
STATE = """() => {
  const q = s => document.querySelector(s);
  const pill = q('.step-kind'), player = q('.player');
  return { player: !!player && !q('#save-session'), step: player ? Number(player.getAttribute('data-step')) : -1,
    kind: pill && !pill.hidden ? pill.textContent.trim().toLowerCase() : '?', name: (q('.step-main .step-name') || {}).innerText || '',
    confirm: !!q('#confirm-btn'), upNext: (q('#up-next .step-name') || {}).innerText || '', timer: (q('#timer') || {}).innerText || '' };
}"""

def tap_main(pg, sel):
    gap = pg.evaluate("Date.now() - (window.__lastMainTap || 0)")
    if gap < 650: pg.clock.run_for(int(650 - gap))
    pg.click(sel); pg.evaluate("window.__lastMainTap = Date.now()"); pg.wait_for_timeout(30)

def run_out(pg, limit=400):
    key = pg.evaluate(STATE)['step']
    for _ in range(limit):
        pg.clock.run_for(1000)
        if pg.evaluate(STATE)['step'] != key: return

def move(pg, s):
    if s['confirm']: tap_main(pg, '#confirm-btn'); pg.clock.run_for(700)
    elif s['kind'] in ('timed', 'stretch', 'hold', 'set up', 'rest', 'get ready', 'rest + set up'): run_out(pg)
    else: tap_main(pg, '.player-actions button.btn.primary')

def walk_until(pg, stop, limit=400):
    for _ in range(limit):
        s = pg.evaluate(STATE)
        if not s['player']: return None
        if stop(s): return s
        move(pg, s)
    return None

def shot(pg, name):
    if KEEP: pg.screenshot(path=os.path.join(SHOTS, f'wt-{name}.png'))

def left_min(pg):
    m = re.search(r'(\d+) min left', pg.locator('#clock').inner_text())
    return int(m.group(1)) if m else -1

try:
  with sync_playwright() as p:
    chrome = os.environ.get('CHROME_PATH') or next((c for c in ('/usr/bin/google-chrome', '/opt/pw-browsers/chromium') if os.path.exists(c)), None)
    browser = p.chromium.launch(executable_path=chrome, headless=True, args=['--no-sandbox', '--autoplay-policy=no-user-gesture-required'])
    ctx = browser.new_context(viewport={'width': 360, 'height': 698}, reduced_motion='reduce', device_scale_factor=1, is_mobile=True, has_touch=True, timezone_id='America/Denver')
    ctx.route('https://api.github.com/**', lambda r: r.abort())
    pg = ctx.new_page(); errors = []
    pg.on('pageerror', lambda e: errors.append(str(e)))
    pg.add_init_script(STUB)
    pg.clock.install(time='2026-12-14T17:00:00')
    pg.goto(f'http://localhost:{PORT}/'); pg.wait_for_selector('#view')
    pg.evaluate("b => import('./js/store.js').then(m => m.importAll(b))", DATA)
    pg.reload(); pg.wait_for_selector('#today-card .btn')
    pg.evaluate("() => import('./js/ui.js').then(m => m.hideToast())")
    pg.click('#today-card .btn'); pg.wait_for_selector('#start-workout')
    pg.click('#start-workout'); pg.wait_for_selector('.player'); pg.wait_for_timeout(150)

    print('Last week on the set')
    s = walk_until(pg, lambda s: s['kind'] == 'work' and s['name'].startswith('Back squat'))
    lt = pg.locator('#last-time')
    check('the first squat work set: "Last week 200 lb × 5, 5, 5 · Solid" with a green ↑ 5 lb', lt.count() == 1 and lt.locator('.label-inline').text_content() == 'Last week' and '200 lb × 5, 5, 5' in lt.inner_text() and lt.locator('.lt-dir.up').inner_text() == '↑ 5 lb', lt.inner_text() if lt.count() else 'none')
    check('it is small: one line, the set screen still fits with no scroll', lt.bounding_box()['height'] <= 34 and pg.evaluate("document.documentElement.scrollHeight - innerHeight") <= 1, lt.bounding_box())
    shot(pg, '1-squat')

    print('The finisher: last week on its sets, and an even first round')
    s = walk_until(pg, lambda s: s['kind'] == 'work' and s['name'].startswith('Standing dumbbell curl'))
    check('reached round 1 of the curl', bool(s), s)
    lt = pg.locator('#last-time')
    check('the curl shows last week too (it was missing on finisher sets): 60 lb × 10, 10, 9, ↑ 1 rep', lt.count() == 1 and '60 lb × 10, 10, 9' in lt.inner_text() and lt.locator('.lt-dir.up').inner_text() == '↑ 1 rep', lt.inner_text() if lt.count() else 'none')
    shot(pg, '2-curl')
    tap_main(pg, '.player-actions button.btn.primary'); pg.wait_for_timeout(80)
    s = pg.evaluate(STATE)
    secs = sum(int(x) * m for x, m in zip(s['timer'].split(':'), (60, 1))) if ':' in s['timer'] else -1
    check('curl to triceps extension, round 1: a 30 s set-up (his Nov 23 and 25 taps had made it 1:55)', s['kind'] in ('set up', 'get ready') and 'Overhead triceps extension' in s['upNext'] and 25 <= secs <= 30, s)
    shot(pg, '3-triceps-setup')
    run_out(pg)
    s = walk_until(pg, lambda s: s['kind'] == 'work' and s['name'].startswith('Overhead triceps'))
    lt = pg.locator('#last-time')
    check('the triceps extension: last week 90 lb × 10, 10, 10, ↑ 1 rep', lt.count() == 1 and '90 lb × 10, 10, 10' in lt.inner_text() and '↑ 1 rep' in lt.inner_text(), lt.inner_text() if lt.count() else 'none')

    print('Trim, then Undo')
    before = left_min(pg)
    pg.click('#trim-btn'); pg.wait_for_selector('#trim-sheet'); pg.wait_for_timeout(80)
    pg.locator('#trim-sheet .trim-opt').last.click(); pg.wait_for_timeout(60)
    pg.click('#trim-apply'); pg.wait_for_timeout(150)
    after = left_min(pg)
    check('a trim (Fastest) takes minutes off, and the toast has Undo', after < before and 'Trimmed about' in pg.locator('#toast').inner_text() and pg.locator('#toast-action').inner_text().strip() == 'Undo', (before, after, pg.locator('#toast').inner_text()))
    shot(pg, '4-toast-undo')
    pg.click('#toast-action'); pg.wait_for_timeout(150)
    check('Undo on the toast: back to the full workout, the minutes back', abs(left_min(pg) - before) <= 1 and 'Back to the full workout' in pg.locator('#toast').inner_text(), (before, left_min(pg), pg.locator('#toast').inner_text()))
    # trim again, and undo from the scissors this time
    pg.click('#trim-btn'); pg.wait_for_selector('#trim-sheet'); pg.wait_for_timeout(80)
    check('after an undo there is nothing to undo: the sheet starts on a trim, not Full workout', not pg.locator('#trim-sheet .trim-opt').first.inner_text().startswith('Full workout'))
    pg.locator('#trim-sheet .trim-opt').last.click(); pg.wait_for_timeout(60)
    pg.click('#trim-apply'); pg.wait_for_timeout(150)
    pg.evaluate("() => import('./js/ui.js').then(m => m.hideToast())")
    check('trimmed again, the scissors stay by the clock', pg.locator('#trim-btn').count() == 1, pg.locator('#clock').inner_text())
    pg.click('#trim-btn'); pg.wait_for_selector('#trim-sheet'); pg.wait_for_timeout(80)
    opts = pg.locator('#trim-sheet .trim-opt').all_inner_texts()
    sheet = pg.locator('#trim-sheet').inner_text()
    check('the scissors open on Full workout · undo trim, picked, with what it puts back', opts[0].startswith('Full workout') and 'undo trim' in opts[0] and 'on' in (pg.locator('#trim-sheet .trim-opt').first.get_attribute('class') or '') and 'Undoes:' in sheet and pg.locator('#trim-apply').inner_text().strip() == 'Undo trim', (opts, sheet[:300]))
    shot(pg, '5-sheet-full')
    pg.click('.btn.ghost:has-text("Cancel")'); pg.wait_for_timeout(80)
    pg.click('#more-btn'); pg.wait_for_timeout(100)
    check('the menu has Undo trim: back to the full workout', pg.locator('#modal .menu .untrim-item').count() == 1, pg.locator('#modal .menu').inner_text())
    shot(pg, '6-menu')
    pg.click('#modal .menu .untrim-item'); pg.wait_for_timeout(150)
    check('the menu\'s Undo trim brings the full workout back', abs(left_min(pg) - before) <= 1, (before, left_min(pg)))

    print('The finish tune')
    pg.evaluate("window.__notes = []; window.__buzz = []")
    s = walk_until(pg, lambda s: False, limit=600)
    check('the workout ran to its end', pg.locator('h1:has-text("Review and save")').count() == 1)
    tri = [n for n in pg.evaluate("window.__notes") if n['wave'] == 'triangle']
    check('at the end, the tune: eight notes in the chime voice, G C E G E and a C-E-G chord', [round(n['f']) for n in tri] == [784, 1047, 1319, 1568, 1319, 1047, 1319, 1568], tri)
    check('and the phone buzzes', [80, 60, 80, 60, 260] in pg.evaluate("window.__buzz"), pg.evaluate("window.__buzz")[-3:])
    pend = pg.evaluate("() => import('./js/store.js').then(m => m.getPendingReview())")
    check('the record: complete, and nothing listed as trimmed (both trims undone)', pend and pend['status'] == 'complete' and not pend.get('trims') and not pend.get('short'), (pend or {}).get('trims'))
    check('no page errors', not errors, errors[:5])
    ctx.close(); browser.close()
finally:
    server.terminate()
print('All workout tweak checks passed' if not fails else f'{len(fails)} failed')
sys.exit(1 if fails else 0)
