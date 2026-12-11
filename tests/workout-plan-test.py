# workout-plan-test.py - v1.28.4, Cameron (Dec 11, mid-workout): "I want to see the progression plan in workout. So for
# example, im doing push press right now, I want to see how wieght and reps increase over next weeks".
# A lift's name on the set screen and in Up next opens its 12 weeks (the Plan tab's lift page, read-only); the menu
# offers it too, for the lift up next and the one just done. Made-up numbers, his phone's size (360 x 698), Denver time.
# Run: python3 tests/workout-plan-test.py   (serves the repo on :8101; SHOTS=1 keeps screenshots in tests/shots)
import os, re, subprocess, sys, time
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.path.join(ROOT, 'tests', 'shots'); os.makedirs(SHOTS, exist_ok=True)
KEEP = os.environ.get('SHOTS') == '1'
PORT = 8101
server = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT)], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
fails = []
def check(name, cond, info=''):
    print(('  ok   ' if cond else '  FAIL ') + name + ('' if cond else f'  -> {info}'))
    if not cond: fails.append(name)

# Made-up numbers, not anyone's log. Friday of week 4: Lift 3.
DATA = {'app': 'CamsTrainingTracker', 'appVersion': '1.28.3', 'pairTotals': 'none',
        'settings': {'startDate': '2026-11-16', 'bodyweightLb': 165},
        'targets': {'power_clean': {'weight': 165, 'reps': 2}, 'front_squat': {'weight': 160, 'reps': 5, 'stall': 0}, 'lateral_raise': {'weight': 30, 'reps': 12},
                    'push_press': {'weight': 120, 'reps': 5, 'stall': 0}, 'db_row': {'weight': 70, 'reps': 8}, 'machine_preacher_curl': {'weight': 60, 'reps': 10},
                    'rope_pushdown': {'weight': 60, 'reps': 12}, 'calf_raise': {'weight': 110, 'reps': 12}},
        'sessions': [], 'runs': []}

STUB = "window.SpeechSynthesisUtterance = function (t) { this.text = t; }; Object.defineProperty(window, 'speechSynthesis', { value: { cancel() {}, speak() {} }, configurable: true }); navigator.vibrate = () => true;"
STATE = """() => {
  const q = s => document.querySelector(s);
  const pill = q('.step-kind'), player = q('.player');
  return { player: !!player && !q('#save-session'), step: player ? Number(player.getAttribute('data-step')) : -1,
    kind: pill && !pill.hidden ? pill.textContent.trim().toLowerCase() : '?', name: (q('.step-main .step-name') || {}).innerText || '',
    confirm: !!q('#confirm-btn'), upNext: (q('#up-next .step-name') || {}).innerText || '' };
}"""

def tap_main(pg, sel):
    # the app takes a second tap on the big button within 0.6 s as the same tap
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
    elif s['kind'] in ('timed', 'stretch', 'hold'): run_out(pg)
    else: tap_main(pg, '.player-actions button.btn.primary')

def walk_until(pg, stop, limit=300):
    for _ in range(limit):
        s = pg.evaluate(STATE)
        if not s['player']: return None
        if stop(s): return s
        move(pg, s)
    return None

def shot(pg, name):
    if KEEP: pg.screenshot(path=os.path.join(SHOTS, f'wp-{name}.png'))

def sheet_text(pg): return pg.locator('#lift-sheet').inner_text()

try:
  with sync_playwright() as p:
    chrome = os.environ.get('CHROME_PATH') or next((c for c in ('/usr/bin/google-chrome', '/opt/pw-browsers/chromium') if os.path.exists(c)), None)
    browser = p.chromium.launch(executable_path=chrome, headless=True, args=['--no-sandbox'])
    ctx = browser.new_context(viewport={'width': 360, 'height': 698}, reduced_motion='reduce', device_scale_factor=1, is_mobile=True, has_touch=True, timezone_id='America/Denver')
    ctx.route('https://api.github.com/**', lambda r: r.abort())
    pg = ctx.new_page(); errors = []
    pg.on('pageerror', lambda e: errors.append(str(e)))
    pg.add_init_script(STUB)
    pg.clock.install(time='2026-12-11T09:00:00')
    pg.goto(f'http://localhost:{PORT}/'); pg.wait_for_selector('#view')
    pg.evaluate("b => import('./js/store.js').then(m => m.importAll(b))", DATA)
    pg.reload(); pg.wait_for_selector('#today-card .btn')
    pg.evaluate("() => import('./js/ui.js').then(m => m.hideToast())")
    pg.click('#today-card .btn'); pg.wait_for_selector('#start-workout')
    pg.click('#start-workout'); pg.wait_for_selector('.player'); pg.wait_for_timeout(150)

    print('Warm-up: nothing to chart')
    s = pg.evaluate(STATE)
    check('the first screen (a warm-up drill) has no lift-name button', pg.locator('.step-main .step-name .sn-plan').count() == 0, s)

    print('Push press, the set: the name opens its 12 weeks')
    s = walk_until(pg, lambda s: s['kind'] == 'work' and s['name'].startswith('Push press'))
    check('reached the first push press work set', bool(s), s)
    btn = pg.locator('.step-main .step-name .sn-plan')
    check('the name is a button with a small chart mark', btn.count() == 1 and btn.locator('.sn-chart svg').count() == 1 and 'Push press' in btn.inner_text(), btn.count())
    box = btn.bounding_box()
    check('the button is tap-sized (40 px or more each way)', box and box['height'] >= 40 and box['width'] >= 40, box)
    check('the set screen still fits: no page scroll', pg.evaluate("document.documentElement.scrollHeight - innerHeight") <= 1)
    shot(pg, '1-set')
    step_before = s['step']
    btn.click(); pg.wait_for_selector('#lift-sheet'); pg.wait_for_timeout(100)
    shot(pg, '2-sheet')
    t = sheet_text(pg)
    check('the push press page opens over the workout', pg.locator('#lift-sheet').get_attribute('data-ex') == 'push_press' and pg.locator('.player').count() == 1)
    check('top card: Today, 120 lb, 3 × 5 (what this workout asks)', pg.locator('#lift-next h3').inner_text() == 'Today' and '120' in pg.locator('#lift-next .ln-w').inner_text() and '3 × 5' in pg.locator('#lift-next .ln-sr').inner_text(), pg.locator('#lift-next').inner_text())
    check('read-only: no Edit, no goal button', pg.locator('#lift-edit').count() == 0 and pg.locator('#lift-goal button').count() == 0)
    check('the goal line points to the Plan tab, not "on the phone"', 'Plan tab' in pg.locator('#lift-goal').inner_text() and 'on the phone' not in t, pg.locator('#lift-goal').inner_text())
    check('the week table starts open', pg.evaluate("document.querySelector('#lift-chart details.lc-more').open"))
    rows = [r.replace('\t', ' | ') for r in pg.locator('#lift-weeks tr[data-week]').all_inner_texts()]
    check('the table starts at week 4 (today) and runs to week 12', rows and rows[0].startswith('4') and rows[-1].startswith('12'), rows[:2])
    check('week 4, doing well, is today\'s 120 × 5', '120 × 5' in rows[0].split(' | ')[1], rows[0])
    nums = [int(x) for r in rows for x in re.findall(r'(\d+) ×', r)]
    check('every weight in the table is on a 5 lb step', nums and all(n % 5 == 0 for n in nums), nums)
    # pick the first column and read it
    svg = pg.locator('#lift-chart svg'); sb = svg.bounding_box()
    pg.mouse.click(sb['x'] + 34 / 340 * sb['width'], sb['y'] + sb['height'] / 2); pg.wait_for_timeout(80)
    check('tapping the first week reads "Week 4, today"', 'Week 4, today' in pg.locator('#lift-read').inner_text(), pg.locator('#lift-read').inner_text())
    check('the back button says it goes back to the workout', pg.locator('.lift-back').get_attribute('aria-label') == 'Back to the workout')
    pg.click('.lift-back'); pg.wait_for_timeout(100)
    check('back: the sheet closes and the workout is where it was', pg.locator('#lift-sheet').count() == 0 and pg.evaluate(STATE)['step'] == step_before)

    print('The rest after it (superset): Up next and the menu')
    tap_main(pg, '.player-actions button.btn.primary'); pg.wait_for_timeout(80)
    s = pg.evaluate(STATE)
    check('on the rest, Up next is the dumbbell row', 'Dumbbell row' in s['upNext'], s)
    un = pg.locator('#up-next .step-name .sn-plan')
    check('the row\'s name in Up next is a button too, tap-sized', un.count() == 1 and un.bounding_box()['height'] >= 40, un.count() and un.bounding_box())
    check('the rest screen still fits: no page scroll', pg.evaluate("document.documentElement.scrollHeight - innerHeight") <= 1)
    shot(pg, '3-rest')
    pg.click('#more-btn'); pg.wait_for_timeout(80)
    items = pg.locator('.menu .lift-plan-item').all_inner_texts()
    shot(pg, '4-menu')
    check('the menu offers both: the row up next and the push press just done', [x.strip() for x in items] == ['Next 12 weeks: Dumbbell row', 'Next 12 weeks: Push press'], items)
    pg.locator('.menu .lift-plan-item', has_text='Push press').click(); pg.wait_for_selector('#lift-sheet'); pg.wait_for_timeout(80)
    check('the menu item opens the push press page', pg.locator('#lift-sheet').get_attribute('data-ex') == 'push_press')
    pg.click('.lift-back'); pg.wait_for_timeout(80)
    un.click(); pg.wait_for_selector('#lift-sheet'); pg.wait_for_timeout(80)
    check('Up next opens the row\'s page: Today 70 lb, 3 × 8', pg.locator('#lift-sheet').get_attribute('data-ex') == 'db_row' and '70' in pg.locator('#lift-next .ln-w').inner_text() and '3 × 8' in pg.locator('#lift-next .ln-sr').inner_text(), pg.locator('#lift-next').inner_text())
    shot(pg, '5-row')
    pg.keyboard.press('Escape'); pg.click('.lift-back') if pg.locator('.lift-back').count() else None; pg.wait_for_timeout(80)

    print('A set does not log itself under the page; it logs once the page is closed')
    s = walk_until(pg, lambda s: s['kind'] == 'work' and s['name'].startswith('Dumbbell row'))
    pg.locator('.step-main .step-name .sn-plan').click(); pg.wait_for_selector('#lift-sheet')
    st0 = pg.evaluate(STATE)['step']
    pg.clock.run_for(120000); pg.wait_for_timeout(50)
    check('two minutes with the page open: still on the same set', pg.evaluate(STATE)['step'] == st0)
    pg.click('.lift-back'); pg.clock.run_for(1500); pg.wait_for_timeout(50)
    check('closed: the timer logs the set and the workout moves on', pg.evaluate(STATE)['step'] != st0)

    check('no page errors', not errors, errors)
    browser.close()
finally:
    server.terminate()

print('\n' + (f'{len(fails)} FAILED: ' + ', '.join(fails) if fails else 'All workout-plan tests passed'))
sys.exit(1 if fails else 0)
