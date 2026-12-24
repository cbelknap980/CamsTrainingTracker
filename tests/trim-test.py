# trim-test.py - Trim (v1.39.0). Cameron, Dec 23: "Lets make the trim feature more intuitive. Explain more simply what we
# ate cutting for example, today i want to cut engine, i should have that option and then it shows how much that saves".
# The start page and the workout open the same sheet: a row per part that can go, with the minutes it saves; a tick cuts
# it, unticking puts it back, and a time under the list ticks the cuts for him. A short version that is finished saves as
# complete and what it cut is on the catch-up list. Phone size (360 x 698), Denver time, made-up numbers.
# Run: python3 tests/trim-test.py   (serves the repo on :8100; SHOTS=1 keeps screenshots in tests/shots)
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
        # last week's Lift 2, whole, so a short one has something to be compared with (v1.39.1)
        'sessions': [{'id': 'w3', 'sessionId': 'lift2', 'sessionName': 'Lift 2: Upper', 'week': 3, 'phase': {'id': 'build'}, 'date': '2026-12-02', 'startedAt': '2026-12-03T00:00:00.000Z', 'endedAt': '2026-12-03T01:00:00.000Z',
                      'plannedSeconds': 3600, 'actualSeconds': 3600, 'status': 'complete', 'trims': [], 'whatChanged': [], 'prs': [], 'engineMinutes': 12,
                      'sets': [{'exerciseId': 'strict_press', 'name': 'Strict press', 'setIndex': i + 1, 'blockId': 'A', 'weight': 100, 'reps': 5, 'rpe': 8, 'done': True, 'skipped': False} for i in range(4)]}], 'runs': []}
STUB = "window.SpeechSynthesisUtterance = function (t) { this.text = t; }; Object.defineProperty(window, 'speechSynthesis', { value: { cancel() {}, speak() {} }, configurable: true });"

def shot(pg, name):
    if KEEP: pg.screenshot(path=f'{SHOTS}/trim-{name}.png')

try:
  with sync_playwright() as p:
    chrome = os.environ.get('CHROME_PATH') or next((c for c in ('/usr/bin/google-chrome', '/opt/pw-browsers/chromium') if os.path.exists(c)), None)
    browser = p.chromium.launch(executable_path=chrome, headless=True, args=['--no-sandbox'])
    errors = []
    ctx = browser.new_context(viewport={'width': 360, 'height': 698}, reduced_motion='reduce', is_mobile=True, has_touch=True, timezone_id='America/Denver')
    pg = ctx.new_page(); pg.on('pageerror', lambda e: errors.append(str(e)))
    pg.add_init_script(STUB)
    pg.clock.install(time=datetime.datetime.fromisoformat('2026-12-09T17:00:00-07:00'))
    pg.goto(BASE); pg.wait_for_selector('#today-card')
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

    row = lambda kind: pg.locator(f'#trim-sheet .trim-row[data-id^="{kind}"]')
    saves = lambda kind: int(re.search(r'(\d+) min', row(kind).locator('.trim-saves').inner_text()).group(1))
    top = lambda: int(re.search(r'(\d+) min', pg.locator('#trim-sum').inner_text()).group(1))
    ticked = lambda: [r.get_attribute('data-id') for r in pg.locator('#trim-sheet .trim-row[aria-checked="true"]').all()]

    print('Start page: Trim')
    pg.click('#today-card .btn.primary'); pg.wait_for_selector('#start-workout')
    check('Wednesday week 4 is Lift 2', 'Lift 2' in pg.locator('#preview-hero h1').inner_text())
    full = hero_min()
    check('Trim is right under the minutes, on the first screen', pg.locator('#trim-open').inner_text().strip() == 'Trim: pick what to cut' and pg.locator('#trim-open').bounding_box()['y'] < 350, pg.locator('#trim-open').bounding_box())
    shot(pg, 'start')
    pg.click('#trim-open'); pg.wait_for_selector('#trim-sheet'); pg.wait_for_timeout(100)
    sheet = pg.locator('#trim-sheet').inner_text()
    names = pg.locator('#trim-sheet .trim-what b').all_inner_texts()
    check('the sheet asks what to cut and names each part, the Engine first', 'What do you want to cut?' in sheet and names == ['Skip the Engine', 'Skip the stretch', 'Drop a finisher round', 'Drop a set of each', 'Shorten the rests'], names)
    check('nothing is ticked, the whole time is on top, and there is nothing to apply yet', not ticked() and top() == full and pg.locator('#trim-apply').is_disabled())
    check('it says what stays', 'warm-up and your main lifts stay whole' in sheet)
    e = saves('engine:')
    row('engine:').click(); pg.wait_for_timeout(60)
    check('tick the Engine: the time drops by what its row says (12 min or so), and the button says it', 11 <= e <= 13 and top() == full - e and saves('engine:') == e and pg.locator('#trim-apply').inner_text().strip() == f'Trim {e} min' and f'saves {e} min' in pg.locator('#trim-sum').inner_text(), (e, full, pg.locator('#trim-sum').inner_text()))
    check('the sheet fits the phone width, and the button is on the screen', pg.evaluate("() => { const s = document.querySelector('.trim-wrap'); return s.scrollWidth <= s.clientWidth; }") and pg.locator('#trim-apply').bounding_box()['y'] + 40 < 698)
    shot(pg, 'engine')
    pg.locator('[data-level="half"]').click(); pg.wait_for_timeout(60)
    check('or half of it: 6 minutes', names[0] != row('engine:').locator('b').inner_text() == 'Cut the Engine to 6 min' and saves('engine:') == 6 and top() == full - 6, row('engine:').inner_text())
    pg.locator('[data-level="all"]').click(); row('stretch').click(); row('rounds:').click(); row('sets').click(); pg.wait_for_timeout(60)
    total = sum(saves(k) for k in ('engine:', 'stretch', 'rounds:', 'sets'))
    check('the rows ticked add up to the time saved', top() == full - total and pg.locator('#trim-apply').inner_text().strip() == f'Trim {total} min', (full, top(), total))
    shot(pg, 'four')
    for k in ('stretch', 'rounds:', 'sets'): row(k).click()
    pg.click('#trim-cancel'); pg.wait_for_timeout(100)
    check('Cancel changes nothing', hero_min() == full and pg.locator('#short-tag').count() == 0)
    pg.click('#trim-open'); pg.wait_for_selector('#trim-sheet'); row('engine:').click(); pg.click('#trim-apply'); pg.wait_for_timeout(150)
    check('Trim: the page has the shorter time, what is cut, and no Engine in the list', hero_min() == full - e and pg.locator('#short-tag').inner_text() == f'trimmed {e} min' and pg.locator('.trim-lines li').all_inner_texts() == ['Engine skipped'] and 'Echo bike' not in pg.locator('#view').inner_text() and 'Row, 14 cal' not in pg.locator('#view').inner_text(), pg.locator('#preview-hero').inner_text())
    check('Start says which version', pg.locator('#start-workout').inner_text() == f'Start the {full - e} min version', pg.locator('#start-workout').inner_text())
    check('the start page fits the phone width', pg.evaluate('document.documentElement.scrollWidth <= window.innerWidth'))
    shot(pg, 'start-cut')
    pg.click('#trim-open'); pg.wait_for_selector('#trim-sheet')
    check('opened again, the Engine is ticked', ticked() == ['engine:engine'], ticked())
    row('engine:').click(); check('unticked, it offers the full workout', pg.locator('#trim-apply').inner_text().strip() == 'Back to the full workout')
    pg.click('#trim-apply'); pg.wait_for_timeout(150)
    check('and it is back', hero_min() == full and pg.locator('#short-tag').count() == 0 and pg.locator('#start-workout').inner_text() == 'Start workout')

    print('Or a time, and the app picks')
    pg.click('#trim-open'); pg.wait_for_selector('#trim-sheet')
    labels = pg.locator('#trim-sheet .trim-opt').all_inner_texts()
    mins = [int(re.search(r'(\d+) min', l).group(1)) for l in labels]
    check('the whole workout, then shorter ones, down to Fastest', labels[0] == f'Full · {full} min' and labels[-1].startswith('Fastest') and len(labels) >= 3 and all(mins[i] < mins[i - 1] for i in range(1, len(mins))), labels)
    pg.locator('#trim-sheet .trim-opt').last.click(); pg.wait_for_timeout(60)
    check('Fastest ticks every row and shows its minutes', len(ticked()) == 5 and top() == mins[-1], (ticked(), top()))
    pick = mins[2]
    pg.locator('#trim-sheet .trim-opt').nth(2).click(); pg.wait_for_timeout(60)
    check('a time in between ticks fewer, and never the Engine first (v1.38.0)', 0 < len(ticked()) < 5 and 'engine:engine' not in ticked() and top() == pick, (ticked(), top(), pick))
    picked = ticked()
    pg.click('#trim-apply'); pg.wait_for_timeout(150)
    pg.click('#start-workout'); pg.wait_for_selector('.player'); pg.wait_for_timeout(200)

    print(f'The {pick} min version, in the workout')
    marks = pg.locator('.strip .seg-label').all_inner_texts()
    check('the strip has no S: the stretch is for home', 'S' not in [m.strip() for m in marks] and 'W' in [m.strip() for m in marks], marks)
    left = pg.locator('#clock').inner_text()
    check(f'the time left reads about {pick} min and on time', re.search(r'(\d+) min left', left) and abs(int(re.search(r'(\d+) min left', left).group(1)) - pick) <= 1 and 'on time' in left, left)
    check('Trim by the clock, with its name on it, and the end time still shows', pg.locator('#trim-btn.quiet').is_visible() and pg.locator('#trim-btn').inner_text().strip() == 'Trim' and pg.locator('#clock .st-ends').is_visible(), pg.locator('#clock').inner_text())
    check('the clock line fits at 360 px', pg.evaluate("() => { const c = document.querySelector('#clock'); return c.scrollWidth <= c.clientWidth + 1 && c.getBoundingClientRect().right <= window.innerWidth; }"))
    pg.click('#more-btn'); pg.wait_for_timeout(150)
    menu = pg.locator('#modal .menu').inner_text()
    check('the menu offers it too', 'Trim: pick what to cut' in menu, menu)
    pg.click('#modal .menu-item.trim-item'); pg.wait_for_selector('#trim-sheet'); pg.wait_for_timeout(60)
    check('the same sheet, with what he cut before the start ticked, and no Back on plan when on time', ticked() == picked and 'left, done' in pg.locator('#trim-sum').inner_text() and not any('Back on plan' in t for t in pg.locator('#trim-sheet .trim-opt').all_inner_texts()), (ticked(), picked))
    was = top()
    row('stretch').click(); pg.wait_for_timeout(60)
    check('unticking the stretch puts its 6 min back', top() - was in (5, 6, 7) and 'saves' in pg.locator('#trim-sum').inner_text(), (was, top()))
    row('engine:').click(); pg.wait_for_timeout(60); want = top()
    shot(pg, 'sheet')
    pg.click('#trim-apply'); pg.wait_for_timeout(200)
    marks = [m.strip() for m in pg.locator('.strip .seg-label').all_inner_texts()]
    now_left = int(re.search(r'(\d+) min left', pg.locator('#clock').inner_text()).group(1))
    check('apply: a toast, the time he saw on the sheet, on time, the stretch back and the Engine out', 'Trimmed' in pg.locator('#toast').inner_text() and abs(now_left - want) <= 1 and 'on time' in pg.locator('#clock').inner_text() and 'S' in marks and 'E' not in marks, (pg.locator('#toast').inner_text(), pg.locator('#clock').inner_text(), marks))
    pg.click('#toast-action'); pg.wait_for_timeout(200)
    marks = [m.strip() for m in pg.locator('.strip .seg-label').all_inner_texts()]
    check('Undo on the toast goes back to the cuts before', 'E' in marks and 'S' not in marks and abs(int(re.search(r'(\d+) min left', pg.locator('#clock').inner_text()).group(1)) - was) <= 1, (marks, pg.locator('#clock').inner_text()))
    pg.click('#trim-btn'); pg.wait_for_selector('#trim-sheet'); row('engine:').click(); pg.click('#trim-apply'); pg.wait_for_timeout(200)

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
    check('on review: complete, no skipped sets, its cuts and minutes kept', pend and pend['status'] == 'complete' and not any(x.get('skipped') for x in pend['sets']) and pend['short']['when'] == 'during' and pend['short']['minutes'] >= 20 and any(t.startswith('Engine skipped') for t in pend['trims']) and any(t.startswith('Stretch left for home') for t in pend['trims']), (pend or {}).get('trims'))
    main_sets = [x for x in pend['sets'] if x['exerciseId'] in ('strict_press', 'weighted_pullup') and not x.get('ramp')]
    check('every main-lift set is there and done (4 + 4)', len(main_sets) == 8 and all(x['done'] for x in main_sets), len(main_sets))
    pg.click('#save-session'); pg.wait_for_selector('#done-card')
    done = pg.locator('#done-card').inner_text()
    check('Session done (not ended early), marked short version; v1.37.0: what was cut is on the catch-up list', 'Session done' in done and 'short version' in done and pg.locator('#owed-note').inner_text().startswith('On your catch-up list: ') and 'Engine 12 min' in pg.locator('#owed-note').inner_text(), done[:300])
    check('the cuts are a list, one line each', pg.locator('#done-trims li').count() >= 3 and 'Cut to fit your time' in done, done[:400])
    lbs = lambda s: round(sum(x['weight'] * x['reps'] for x in s['sets'] if x.get('done') and not x.get('ramp') and not x.get('skipped') and x.get('weight') is not None and x.get('reps') and not x.get('holdSeconds')))
    now = lbs(store('m.getSessions()')[0])
    vol = pg.locator('#done-volume').inner_text() if pg.locator('#done-volume').count() else 'none'
    check('v1.39.1: the pounds are compared with last time on a short day too, in percent and in pounds', '% vs last time' in done and vol.startswith(f'{now - 2000:,} lb more than last time, with ') and vol.endswith('(2,000 lb on Wed, Dec 2).'), (now, vol, done[:400]))
    check('Session done fits the phone width', pg.evaluate('document.documentElement.scrollWidth <= window.innerWidth'))
    shot(pg, 'done')
    saved = store('m.getSessions()')
    check('saved as complete', saved[0]['status'] == 'complete' and saved[0]['short']['minutes'] > 0)
    pg.click('#summary-done'); pg.wait_for_selector('#today-card'); pg.wait_for_timeout(200)
    check('Home: the catch-up card has what the short version cut', 'Upper · ' in pg.locator('#catchup-card').inner_text() and 'Engine 12 min' in pg.locator('#catchup-card').inner_text(), pg.locator('#catchup-card').count())
    pg.click('#tabs .tab[data-view="progress"]'); pg.click('#progress-mode [data-mode="sessions"]')
    pg.locator('.list-item:has-text("Lift 2")').first.click(); pg.wait_for_selector('#session-volume'); pg.wait_for_timeout(100)
    check('and the saved session on Progress says the same', pg.locator('#session-volume').inner_text() == f'{now:,} lb lifted. {vol}', pg.locator('#session-volume').inner_text())
    check('no page errors', not errors, errors)
    ctx.close(); browser.close()
finally:
    server.terminate()
print('All trim checks passed' if not fails else f'{len(fails)} failed')
sys.exit(1 if fails else 0)
