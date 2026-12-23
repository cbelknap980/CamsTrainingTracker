# short-test.py - v1.28.0, Cameron's note after Lift 2 on Dec 4: "Make sure to always offer a trim feature or fast
# workout feature when I have limited time". The start page offers shorter versions by the minutes each takes; in the
# workout Short on time is on offer even on time (a menu item and a small scissors by the clock); a short version that
# is finished saves as complete; since v1.37.0 what it cut is on the catch-up list. Phone size (360 x 698), Denver time, made-up numbers.
# Run: python3 tests/short-test.py   (serves the repo on :8100; SHOTS=1 keeps screenshots in tests/shots)
import os, re, subprocess, sys, time, datetime
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.path.join(ROOT, 'tests', 'shots'); os.makedirs(SHOTS, exist_ok=True)
KEEP = os.environ.get('SHOTS') == '1'
PORT = 8100
BASE = f'http://localhost:{PORT}/'
server = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT)], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
fails = []
def check(name, cond, info=''):
    print(('  ok   ' if cond else '  FAIL ') + name + ('' if cond else f'  -> {info}'))
    if not cond: fails.append(name)

# Made-up numbers, not anyone's log. Week 4 (a build week), Wednesday: Lift 2, Upper.
DATA = {'app': 'CamsTrainingTracker', 'appVersion': '1.28.0', 'pairTotals': 'none',
        'settings': {'startDate': '2026-11-16', 'bodyweightLb': 170},
        'targets': {'strict_press': {'weight': 105, 'reps': 5}, 'weighted_pullup': {'weight': 35, 'reps': 5}, 'incline_db_press': {'weight': 110, 'reps': 8},
                    'cs_row': {'weight': 70, 'reps': 10}, 'lateral_raise': {'weight': 30, 'reps': 12}, 'incline_curl': {'weight': 40, 'reps': 10},
                    'oh_tri_ext': {'weight': 80, 'reps': 10}},
        'sessions': [], 'runs': []}
STUB = "window.SpeechSynthesisUtterance = function (t) { this.text = t; }; Object.defineProperty(window, 'speechSynthesis', { value: { cancel() {}, speak() {} }, configurable: true });"

def shot(pg, name):
    if KEEP: pg.screenshot(path=f'{SHOTS}/short-{name}.png')

try:
  with sync_playwright() as p:
    chrome = os.environ.get('CHROME_PATH') or next((c for c in ('/usr/bin/google-chrome', '/opt/pw-browsers/chromium') if os.path.exists(c)), None)
    browser = p.chromium.launch(executable_path=chrome, headless=True, args=['--no-sandbox'])
    errors = []
    ctx = browser.new_context(viewport={'width': 360, 'height': 698}, reduced_motion='reduce', is_mobile=True, has_touch=True, timezone_id='America/Denver')
    pg = ctx.new_page(); pg.on('pageerror', lambda e: errors.append(str(e)))
    pg.add_init_script(STUB)
    pg.clock.install(time=datetime.datetime.fromisoformat('2026-12-09T17:00:00-07:00'))
    pg.goto(BASE); pg.wait_for_selector('#view')
    pg.evaluate("b => import('./js/store.js').then(m => m.importAll(b))", DATA)
    pg.reload(); pg.wait_for_selector('#today-card')
    store = lambda js: pg.evaluate(f"import('./js/store.js').then(m => {js})")
    last = [0]
    def tap(sel):
        # a second main-button tap within 0.6 s is ignored (v1.18), so deliberate taps are 0.7 s apart
        gap = pg.evaluate('Date.now()') - last[0]
        if gap < 700: pg.clock.run_for(int(700 - gap))
        pg.click(sel); last[0] = pg.evaluate('Date.now()'); pg.wait_for_timeout(30)
    hero_min = lambda: int(re.search(r'(\d+) min', pg.locator('#preview-hero .hero-facts').inner_text()).group(1))

    print('Start page: Short on time?')
    pg.click('#today-card .btn.primary'); pg.wait_for_selector('#start-workout')
    check('Wednesday week 4 is Lift 2', 'Lift 2' in pg.locator('#preview-hero h1').inner_text())
    full = hero_min()
    opts = pg.locator('#short-card .short-opt')
    labels = opts.all_inner_texts()
    check('a Short on time? card with the whole session first (picked) and shorter versions, the last one Fastest', pg.locator('#short-card').count() == 1 and labels[0] == f'Full · {full} min' and 'on' in (opts.first.get_attribute('class') or '') and len(labels) >= 3 and labels[-1].startswith('Fastest'), labels)
    mins = [int(re.search(r'(\d+) min', l).group(1)) for l in labels]
    check('the versions get shorter left to right', all(mins[i] < mins[i - 1] for i in range(1, len(mins))), mins)
    check('nothing picked: a line says what it does, and the button is the plain Start', 'main lifts and the warm-up stay whole' in pg.locator('#short-card').inner_text() and pg.locator('#start-workout').inner_text() == 'Start workout')
    shot(pg, 'start-full')

    opts.last.click(); pg.wait_for_timeout(150)
    lines = pg.locator('#short-card .short-lines li').all_inner_texts()
    check('Fastest: the hero shows its minutes, marked short version', hero_min() == mins[-1] and pg.locator('#short-tag').count() == 1, (hero_min(), mins[-1]))
    check('Fastest lists its cuts: rests, the stretch to home, the finisher, the accessories, the Engine', any('rests' in l for l in lines) and any('home tonight' in l for l in lines) and any('Finisher: 1 round' in l for l in lines) and any('2 sets instead of 3' in l for l in lines) and any('Engine left out' in l for l in lines), lines)
    today = pg.locator('#view').inner_text()
    check('Fastest: the Today list has no stretch and no Engine; the main lifts keep 4 sets', 'Engine' not in pg.locator('.pre-block').all_inner_texts().__str__() and not any(b.startswith('S\n') or '\nStretch' in b for b in pg.locator('.pre-block').all_inner_texts()) and '4 sets' in pg.locator('.pre-block').nth(1).inner_text(), pg.locator('.pre-block').all_inner_texts())
    check('Start says which version', pg.locator('#start-workout').inner_text() == f'Start the {mins[-1]} min version', pg.locator('#start-workout').inner_text())
    check('the start page fits the phone width', pg.evaluate('document.documentElement.scrollWidth <= window.innerWidth'))
    shot(pg, 'start-fastest')
    opts.first.click(); pg.wait_for_timeout(150)
    check('Full again: back to the whole session', hero_min() == full and pg.locator('#short-tag').count() == 0)

    # a middle version, then start it
    pick = mins[2]
    pg.locator(f'#short-card .short-opt[data-min="{pick}"]').click(); pg.wait_for_timeout(150)
    picked_lines = pg.locator('#short-card .short-lines li').all_inner_texts()
    pg.click('#start-workout'); pg.wait_for_selector('.player'); pg.wait_for_timeout(200)
    print(f'The {pick} min version, in the workout')
    marks = pg.locator('.strip .seg-label').all_inner_texts()
    check('the strip has no S: the stretch moved to home', 'S' not in [m.strip() for m in marks] and 'W' in [m.strip() for m in marks], marks)
    left = pg.locator('#clock').inner_text()
    check(f'the time left reads about {pick} min and on time', re.search(r'(\d+) min left', left) and abs(int(re.search(r'(\d+) min left', left).group(1)) - pick) <= 1 and 'on time' in left, left)
    check('on time, a small scissors by the clock (no Trim label), and the end time still shows', pg.locator('#trim-btn.quiet').is_visible() and pg.locator('#trim-btn').inner_text().strip() == '' and pg.locator('#clock .st-ends').is_visible(), pg.locator('#clock').inner_text())
    check('the clock line fits at 360 px', pg.evaluate("() => { const c = document.querySelector('#clock'); return c.scrollWidth <= c.clientWidth + 1 && c.getBoundingClientRect().right <= window.innerWidth; }"))
    pg.click('#more-btn'); pg.wait_for_timeout(150)
    menu = pg.locator('#modal .menu').inner_text()
    check('the menu offers Short on time while on time', 'Short on time: trim the rest' in menu, menu)
    pg.click('#modal .menu-item.trim-item'); pg.wait_for_selector('#trim-sheet')
    sheet = pg.locator('#trim-sheet').inner_text()
    topts = pg.locator('#trim-sheet .trim-opt').all_inner_texts()
    check('the sheet: Short on time, no Back on plan when on time, the times he could finish in down to Fastest', 'Short on time' in sheet and not any('Back on plan' in t for t in topts) and len(topts) >= 1 and topts[-1].startswith('Fastest') and 'Done about' in sheet, (topts, sheet[:200]))
    # v1.35.0: a short version picked on the start page can be undone, so the full workout is the first choice
    check('v1.35.0: after the start page\'s short version, the sheet offers the full workout first (Undo trim)', topts[0].startswith('Full workout') and 'undo trim' in topts[0] and pg.locator('#trim-apply').inner_text().strip() == 'Undo trim' and 'come back' in sheet, (topts, sheet[:300]))
    pg.locator('#trim-sheet .trim-opt').nth(1).click(); pg.wait_for_timeout(100)
    sheet = pg.locator('#trim-sheet').inner_text()
    check('it names what it keeps: main lifts and the warm-up, and that a finished short workout is complete', 'Main lifts and the warm-up stay' in sheet and 'counts as complete' in sheet and pg.locator('#trim-apply').inner_text().strip() == 'Apply')
    pg.locator('#trim-sheet .trim-opt').last.click(); pg.wait_for_timeout(100)
    fast_lines = pg.locator('#trim-sheet .lines li').all_inner_texts()
    check('Fastest from here lists its cuts', len(fast_lines) >= 1 and any('Engine left out' in l or 'Finisher: 1 round' in l for l in fast_lines), fast_lines)
    shot(pg, 'sheet')
    pg.click('#trim-apply'); pg.wait_for_timeout(200)
    check('Apply: a toast, and the clock is on time against the new plan', 'Trimmed about' in pg.locator('#toast').inner_text() and 'on time' in pg.locator('#clock').inner_text(), (pg.locator('#toast').inner_text(), pg.locator('#clock').inner_text()))

    # walk the rest of it
    for _ in range(500):
        if pg.locator('h1:has-text("Review and save")').count() and not pg.locator('.player').count(): break
        k = pg.locator('.step-kind').inner_text().strip().lower() if pg.locator('.step-kind').count() else ''
        if pg.locator('#confirm-btn').count(): tap('#confirm-btn')
        elif k in ('timed', 'stretch', 'set up') and pg.locator('#timer').count():
            m, s = pg.locator('#timer').inner_text().split(':'); pg.clock.run_for((int(m) * 60 + int(s) + 1) * 1000); pg.wait_for_timeout(30)
        else: tap('.player-actions button.btn.primary')
    check('the short version runs to its end', pg.locator('h1:has-text("Review and save")').count() == 1)
    if pg.locator('#confirm-skipped').count(): pg.click('#confirm-skipped'); pg.wait_for_timeout(150)
    pend = store('m.getPendingReview()')
    check('on review: complete, no skipped sets, its cuts and minutes kept', pend and pend['status'] == 'complete' and not any(x.get('skipped') for x in pend['sets']) and pend['short']['minutes'] > 0 and pend['short']['when'] == 'during' and any(t.startswith('Short on time with ') for t in pend['trims']) and f'Short version: {pick} min, picked before the start' in pend['trims'] and pend['short']['minutes'] >= 20, (pend or {}).get('status'))
    main_sets = [x for x in pend['sets'] if x['exerciseId'] in ('strict_press', 'weighted_pullup') and not x.get('ramp')]
    check('every main-lift set is there and done (4 + 4)', len(main_sets) == 8 and all(x['done'] for x in main_sets), len(main_sets))
    pg.click('#save-session'); pg.wait_for_selector('#done-card')
    done = pg.locator('#done-card').inner_text()
    check('Session done (not ended early), marked short version; v1.37.0: what was cut is on the catch-up list', 'Session done' in done and 'short version' in done and pg.locator('#owed-note').inner_text().startswith('On your catch-up list: ') and 'Engine 12 min' in pg.locator('#owed-note').inner_text(), done[:300])
    check('the cuts are a list, one line each, and volume is not compared with a full day', pg.locator('#done-trims li').count() >= 3 and 'Cut to fit your time' in done and 'vs last time' not in done, done[:400])
    shot(pg, 'done')
    saved = store('m.getSessions()')
    check('saved as complete', saved[0]['status'] == 'complete' and saved[0]['short']['minutes'] > 0)
    pg.click('#summary-done'); pg.wait_for_selector('#today-card'); pg.wait_for_timeout(200)
    check('Home: the catch-up card has what the short version cut', 'Upper · ' in pg.locator('#catchup-card').inner_text() and 'Engine 12 min' in pg.locator('#catchup-card').inner_text(), pg.locator('#catchup-card').count())
    check('no page errors', not errors, errors)
    ctx.close(); browser.close()
finally:
    server.terminate()
print('All short-on-time checks passed' if not fails else f'{len(fails)} failed')
sys.exit(1 if fails else 0)
