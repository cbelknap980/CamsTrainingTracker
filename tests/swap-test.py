# swap-test.py - v1.39.4, swapped lift days (Cameron, Dec 23: Upper on Monday, Legs on Wednesday, and Home still said
# "Today: Lift 2: Upper" with a Start button, before and after). Home, the app icon's Today shortcut, the start page and
# the Plan tab on each day of such a week. Phone (360 x 698) and computer, Denver time, made-up numbers.
# Run: python3 tests/swap-test.py   (serves the repo on :8112; SHOTS=1 keeps screenshots in tests/shots)
import os, subprocess, sys, time
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.path.join(ROOT, 'tests', 'shots'); os.makedirs(SHOTS, exist_ok=True)
KEEP = os.environ.get('SHOTS') == '1'
PORT = 8112
server = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT)], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
fails = []
def check(name, cond, info=''):
    print(('  ok   ' if cond else '  FAIL ') + name + ('' if cond else f'  -> {info}'))
    if not cond: fails.append(name)

NAMES = {'lift1': 'Lift 1: Legs', 'lift2': 'Lift 2: Upper', 'lift3': 'Lift 3: Full body'}
def lift(sid, date, week, sets, end='02:00', next_day=True):
    y, m, d = date.split('-'); e = f'{y}-{m}-{int(d) + 1:02d}' if next_day else date
    return {'id': f'{sid}-{date}', 'sessionId': sid, 'sessionName': NAMES[sid], 'week': week, 'date': date, 'startedAt': f'{e}T00:50:00Z', 'endedAt': f'{e}T{end}:00Z', 'status': 'complete',
            'actualSeconds': 3600, 'plannedSeconds': 3600, 'engineMinutes': 12 if sid == 'lift2' else 0, 'trims': [], 'cut': [], 'whatChanged': [], 'prs': [],
            'sets': [{'exerciseId': x, 'name': n, 'blockId': b, 'setIndex': k + 1, 'weight': w, 'reps': r, 'rpe': 8, 'done': True, 'skipped': False} for x, n, b, rows in sets for k, (w, r) in enumerate(rows)]}
CLEANS = [('power_clean', 'Power clean', 'A', [(155, 2), (155, 2), (165, 2), (165, 3)]), ('front_squat', 'Front squat', 'B', [(150, 5)] * 3)]
UPPER = lift('lift2', '2026-12-21', 6, [('strict_press', 'Strict press', 'A', [(95, 5)] * 4)])
LEGS = lift('lift1', '2026-12-23', 6, [('back_squat', 'Back squat', 'A', [(200, 5)] * 3)])
FULL4 = lift('lift3', '2026-12-11', 4, CLEANS)
FULL = lift('lift3', '2026-12-22', 6, CLEANS)
def data(sessions, runs):
    return {'app': 'CamsTrainingTracker', 'appVersion': '1.39.3', 'pairTotals': 'none', 'settings': {'startDate': '2026-11-16', 'bodyweightLb': 165},
            'targets': {'back_squat': {'weight': 205, 'reps': 5}, 'strict_press': {'weight': 95, 'reps': 6}, 'power_clean': {'weight': 155, 'reps': 2}, 'front_squat': {'weight': 155, 'reps': 5}, 'push_press': {'weight': 110, 'reps': 5}},
            'sessions': sessions, 'runs': runs}
STUB = """window.SpeechSynthesisUtterance = function (t) { this.text = t; }; Object.defineProperty(window, 'speechSynthesis', { value: { cancel() {}, speak() {} }, configurable: true });"""
HOME = '#today-card, #catchup-card, #moved-run-card'

try:
  with sync_playwright() as p:
    chrome = os.environ.get('CHROME_PATH') or next((c for c in ('/usr/bin/google-chrome', '/opt/pw-browsers/chromium') if os.path.exists(c)), None)
    browser = p.chromium.launch(executable_path=chrome, headless=True, args=['--no-sandbox'])
    errors = []
    def open_at(iso, sessions, phone=True, runs=()):
        size = {'viewport': {'width': 360, 'height': 698}, 'is_mobile': True, 'has_touch': True, 'device_scale_factor': 2} if phone else {'viewport': {'width': 1366, 'height': 768}}
        ctx = browser.new_context(reduced_motion='reduce', timezone_id='America/Denver', locale='en-US', service_workers='block', **size)
        pg = ctx.new_page(); pg.on('pageerror', lambda e: errors.append(str(e))); pg.add_init_script(STUB)
        pg.clock.install(time=iso)
        pg.goto(f'http://localhost:{PORT}/'); pg.wait_for_selector(HOME)
        pg.evaluate("b => import('./js/store.js').then(m => m.importAll(b))", data(sessions, list(runs)))
        pg.reload(); pg.wait_for_selector(HOME); pg.wait_for_timeout(200)
        return ctx, pg
    card = lambda pg: pg.locator('.card.accent').first.inner_text().replace('\n', ' ')
    shot = lambda pg, n: pg.screenshot(path=f'{SHOTS}/swap-{n}.png') if KEEP else None

    print('Wednesday morning, Upper done on Monday')
    ctx, pg = open_at('2026-12-23T09:00:00-07:00', [UPPER, FULL4])
    c = card(pg)
    check('Home offers Legs, moved here from Monday, not Upper again', 'Lift 1: Legs' in c and 'Moved here from Monday.' in c and 'Upper' not in c and pg.locator('#today-card .btn.primary').inner_text() == 'Start', c)
    check('Legs is not on the catch-up list as well', pg.locator('[data-missed="lift1"]').count() == 0)
    shot(pg, 'wed-morning')
    pg.click('#today-card .btn.primary'); pg.wait_for_selector('#start-workout')
    check('Start opens Legs', pg.locator('#preview-hero h1').inner_text() == 'Lift 1: Legs')
    pg.goto(f'http://localhost:{PORT}/?go=today'); pg.wait_for_selector('#start-workout')
    check('so does Today on the app icon', pg.locator('#preview-hero h1').inner_text() == 'Lift 1: Legs')
    pg.goto(f'http://localhost:{PORT}/'); pg.wait_for_selector(HOME); pg.click('#tabs .tab[data-view="plan"]'); pg.wait_for_selector('#plan-missed')
    m = pg.locator('#plan-missed [data-missed="lift1"]').inner_text().replace('\n', ' ')
    check('Plan says Legs still fits today, Thursday or Sunday', 'It still fits today, Thursday or Sunday.' in m, m)
    pg.click('#plan-seg [data-pane="sessions"]'); pg.wait_for_timeout(100)
    check('Plan > Sessions opens on Legs', pg.locator('.plan-session').first.get_attribute('data-session') == 'lift1')
    ctx.close()

    print('Wednesday evening, Legs done')
    ctx, pg = open_at('2026-12-23T21:10:00-07:00', [LEGS, UPPER, FULL4])
    c = card(pg)
    check('Home says Legs is done, with the time, and what is next', 'Lift 1: Legs' in c and '✓ Done at 7:00' in c and 'Next: Full body, Fri, Dec 25' in c and 'Upper' not in c, c)
    check('no Start as the main button and no finish time', pg.locator('#today-card .btn.primary').count() == 0 and 'done by' not in c and pg.locator('#today-card .btn').inner_text() == 'Start it again', c)
    check('the rings count two lifts', '2/3' in pg.locator('#week-rings').inner_text().replace('\n', ''), pg.locator('#week-rings').inner_text())
    shot(pg, 'wed-evening')
    pg.goto(f'http://localhost:{PORT}/?go=today'); pg.wait_for_selector('#today-done')
    check('Today on the app icon opens Home, not a second workout', pg.locator('#start-workout').count() == 0)
    ctx.close()

    print('Friday')
    ctx, pg = open_at('2026-12-25T09:00:00-07:00', [LEGS, UPPER, FULL4])
    c = card(pg)
    check('Home offers Full body as planned, with nothing about a move', 'Lift 3: Full body' in c and pg.locator('#today-moved').count() == 0, c)
    pg.click('#today-card .btn.primary'); pg.wait_for_selector('#start-workout')
    row = pg.locator('tr[data-ex="power_clean"] .tgt-sub').inner_text(); fs = pg.locator('tr[data-ex="front_squat"] .tgt-sub').inner_text()
    check('Targets today shows both weights of last time', row == 'last 155 × 2, 2 / 165 × 2, 3', row)
    check('... and one weight as before', fs == 'last 150 × 5 (3 sets)', fs)
    shot(pg, 'fri-start')
    ctx.close()

    print('A Friday with every lift done, and a lift on a day off or a run day')
    ctx, pg = open_at('2026-12-25T09:00:00-07:00', [LEGS, FULL, UPPER])
    c = card(pg)
    check('nothing is offered again, and next is Monday', pg.locator('.card.accent .btn.primary').count() == 0 and "This week's lifts are done." in c and 'Next: Legs, Mon, Dec 28' in c, c)
    ctx.close()
    ctx, pg = open_at('2026-12-22T21:10:00-07:00', [FULL, UPPER])
    c = card(pg)
    check('Tuesday: the run stays, with the lift he did under it', 'Run 1: Intervals' in c and '✓ Lift 3: Full body done at 7:00' in c, c)
    ctx.close()
    thu = lift('lift1', '2026-12-24', 6, [('back_squat', 'Back squat', 'A', [(200, 5)] * 3)])
    ctx, pg = open_at('2026-12-24T21:10:00-07:00', [thu, UPPER])
    c = card(pg)
    check('Thursday: the lift he made up shows as done', 'Lift 1: Legs' in c and '✓ Done at 7:00' in c, c)
    ctx.close()

    print('The Plan page on a computer')
    ctx, pg = open_at('2026-12-23T09:00:00-07:00', [UPPER, FULL4], phone=False)
    pg.click('button[data-view="plan"]:visible'); pg.wait_for_selector('#plan-today')
    ids = pg.eval_on_selector_all('#plan-rest .rw-row[data-item]', 'a => a.map(x => x.dataset.item)')
    check('leads with Legs, tagged today, and lists it once', pg.get_attribute('#plan-today', 'data-session') == 'lift1' and pg.inner_text('#plan-today .today-tag') == 'Today · Wed, Dec 23' and ids == ['run1', 'lift2', 'lift3', 'run2'], [pg.inner_text('#plan-today .today-tag'), ids])
    ctx.close()
    ctx, pg = open_at('2026-12-23T21:10:00-07:00', [LEGS, FULL4], phone=False)
    pg.click('button[data-view="plan"]:visible'); pg.wait_for_selector('#plan-today')
    check('once he has lifted, it leads with Friday, not with Upper today', pg.inner_text('#plan-today .today-tag') == 'Next · Fri, Dec 25' and pg.get_attribute('#plan-today', 'data-session') == 'lift3', pg.inner_text('#plan-today .today-tag'))
    ctx.close()
    ctx, pg = open_at('2026-12-27T09:00:00-07:00', [UPPER, FULL4], phone=False, runs=[{'id': 'r1', 'date': '2026-12-26', 'type': 'Long run', 'distance': 4.25, 'duration': 2700}])
    pg.click('button[data-view="plan"]:visible'); pg.wait_for_selector('#plan-today')
    ids = pg.eval_on_selector_all('#plan-rest .rw-row[data-item]', 'a => a.map(x => x.dataset.item)')
    check('Sunday: next is Monday\'s Legs, and this week\'s missed Legs stays in the list', pg.inner_text('#plan-today .today-tag') == 'Next · Mon, Dec 28' and ids == ['lift1', 'run1', 'lift2', 'lift3', 'run2'], [pg.inner_text('#plan-today .today-tag'), ids])
    ctx.close()
    check('no page errors', not errors, errors)
    browser.close()
finally:
    server.terminate()
print(f'\n{len(fails)} FAILED: {fails}' if fails else '\nAll swap checks passed')
sys.exit(1 if fails else 0)
