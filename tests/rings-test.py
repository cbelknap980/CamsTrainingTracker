# rings-test.py - v1.32.0, Cameron (Dec 13, about Home's Hard efforts ring): "What are you tracking here", then "Lets
# name it VO2 max or something if thats what its doing. Add abs section in here too". On Sun Dec 13 (week 4) with his
# week as synced: five rings (Lifts, Runs, VO2 max, Abs, Protein today), the VO2 max sheet (Wednesday's Engine done,
# the intervals planned Tuesday and still counting today), and the Abs ring opening the home core session.
# Phone size, Denver time. Run: python3 tests/rings-test.py   (serves the repo on :8105)
import os, subprocess, sys, time, datetime
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = 8105
BASE = f'http://localhost:{PORT}/'
server = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT)], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
fails = []
def check(name, cond, info=''):
    print(('  ok   ' if cond else '  FAIL ') + name + ('' if cond else f'  -> {info}'))
    if not cond: fails.append(name)

def ses(i, sid, date, mins):
    return {'id': f's-{i}', 'sessionId': sid, 'week': 4, 'date': date, 'status': 'complete', 'engineMinutes': mins, 'sets': [],
            'startedAt': f'{date}T17:00:00-07:00', 'endedAt': f'{date}T18:10:00-07:00'}
SESSIONS = [ses(1, 'lift1', '2026-12-07', 0), ses(2, 'lift2', '2026-12-09', 12), ses(3, 'lift3', '2026-12-11', 0)]
LONG = {'id': 'garmin-1', 'garminId': '1', 'date': '2026-12-12', 'type': 'Long run', 'planId': 'run2', 'typeLocked': True, 'distance': 4.01, 'minutes': 40, 'hr': 152, 'maxHr': 177, 'week': 4, 'source': 'garmin'}
INTERVALS = {'id': 'r-2', 'date': '2026-12-13', 'type': 'Intervals', 'planId': 'run1', 'typeLocked': True, 'distance': 3.0, 'minutes': 31, 'hr': 165, 'week': 4, 'source': 'manual'}

def data(runs, core=None):
    b = {'app': 'CamsTrainingTracker', 'appVersion': '1.32.0', 'pairTotals': 'none', 'settings': {'startDate': '2026-11-16', 'bodyweightLb': 165},
         'targets': {'back_squat': {'weight': 195, 'reps': 5, 'stall': 0, 'source': 'coach'}}, 'sessions': SESSIONS, 'runs': runs}
    if core: b['core'] = core
    return b

def open_at(browser, iso, errors, backup):
    ctx = browser.new_context(viewport={'width': 393, 'height': 851}, reduced_motion='reduce', device_scale_factor=1, is_mobile=True, has_touch=True, timezone_id='America/Denver')
    ctx.route('https://api.github.com/**', lambda r: r.abort())
    pg = ctx.new_page(); pg.on('pageerror', lambda e: errors.append(str(e)))
    pg.clock.install(time=datetime.datetime.fromisoformat(iso))
    pg.goto(BASE); pg.wait_for_selector('#view')
    pg.evaluate("b => import('./js/store.js').then(m => m.importAll(b))", backup)
    pg.reload(); pg.wait_for_selector('#week-rings'); pg.wait_for_timeout(500)
    pg.evaluate("() => import('./js/ui.js').then(m => { m.hideToast(); m.closeModal(); })"); pg.wait_for_timeout(150)
    return ctx, pg

def ring(pg, key): return pg.locator(f'#week-rings [data-ring={key}] .wk-ring-num').inner_text().replace('\n', '').replace(' ', '')

try:
    with sync_playwright() as p:
        chrome = os.environ.get('CHROME_PATH') or next((c for c in ('/usr/bin/google-chrome', '/opt/pw-browsers/chromium') if os.path.exists(c)), None)
        browser = p.chromium.launch(executable_path=chrome, headless=True, args=['--no-sandbox'])
        errors = []

        print('Sun Dec 13, his week 4 before the intervals')
        ctx, pg = open_at(browser, '2026-12-13T12:14:00-07:00', errors, data([LONG]))
        labels = [x.strip().replace('\n', ' ') for x in pg.locator('#week-rings .wk-ring-label').all_inner_texts()]
        check('five rings: Lifts, Runs, VO2 max, Abs, Protein today', labels == ['Lifts', 'Runs', 'VO2 max', 'Abs', 'Protein today'], labels)
        check('the counts: 3/3, 1/2, 1/2, 0/1', [ring(pg, k) for k in ('lifts', 'runs', 'hard', 'core')] == ['3/3', '1/2', '1/2', '0/1'], [ring(pg, k) for k in ('lifts', 'runs', 'hard', 'core')])
        boxes = [pg.locator(f'#week-rings [data-ring={k}]').bounding_box() for k in ('lifts', 'runs', 'hard', 'core', 'protein')]
        card = pg.locator('#week-rings').bounding_box()
        check('the five sit on one row inside the card, none overlapping', len({round(b['y']) for b in boxes}) == 1 and all(boxes[i]['x'] + boxes[i]['width'] <= boxes[i + 1]['x'] + 1 for i in range(4)) and boxes[-1]['x'] + boxes[-1]['width'] <= card['x'] + card['width'], boxes)
        check('every ring is a tap target of 40 px or more', all(b['width'] >= 40 and b['height'] >= 40 for b in boxes), boxes)

        pg.click('[data-ring=hard]'); pg.wait_for_selector('#vo2-sheet')
        engine = pg.locator('#vo2-sheet [data-item=engine]'); iv = pg.locator('#vo2-sheet [data-item=intervals]')
        check('the sheet: 1 of 2 done', '1 of 2 done' in pg.locator('#vo2-sheet').inner_text())
        check('the Engine is checked: Done Wed, Dec 9 · 12 min', 'done' in (engine.get_attribute('class') or '') and 'Dec 9' in engine.inner_text() and '12 min' in engine.inner_text(), engine.inner_text())
        check('the intervals: planned Tue, Dec 8, today is the last day they count', 'done' not in (iv.get_attribute('class') or '') and 'Dec 8' in iv.inner_text() and 'Today is the last day it counts this week' in iv.inner_text(), iv.inner_text())
        check('it says why, with its sources, and the long run is named as not counting', 'long run is kept easy' in pg.locator('#vo2-sheet').inner_text() and 'Helgerud' in pg.locator('#vo2-sheet').inner_text() and 'Milanović' in pg.locator('#vo2-sheet').inner_text())
        pg.click('#vo2-close'); pg.wait_for_timeout(150)
        check('Close shuts the sheet and Home stays', pg.locator('#vo2-sheet').count() == 0 and pg.locator('#week-rings').count() == 1)

        pg.click('[data-ring=core]'); pg.wait_for_timeout(400)
        check('the Abs ring opens the home core session', pg.locator('#core-page').count() == 1)
        ctx.close()

        print('Sun Dec 13 after the intervals, with the home core done Thursday')
        core = {'log': [{'id': 'c-1', 'week': 4, 'date': '2026-12-10', 'version': 'A', 'status': 'complete', 'endedAt': 1765400000000, 'items': []}]}
        ctx, pg = open_at(browser, '2026-12-13T18:00:00-07:00', errors, data([LONG, INTERVALS], core))
        check('VO2 max 2/2 and Abs 1/1, both full', ring(pg, 'hard') == '2/2' and ring(pg, 'core') == '1/1' and 'full' in pg.locator('[data-ring=hard]').get_attribute('class') and 'full' in pg.locator('[data-ring=core]').get_attribute('class'), [ring(pg, 'hard'), ring(pg, 'core')])
        pg.click('[data-ring=hard]'); pg.wait_for_selector('#vo2-sheet')
        check('the sheet checks both, the intervals Done today', pg.locator('#vo2-sheet .vo2-item.done').count() == 2 and 'Done today' in pg.locator('#vo2-sheet [data-item=intervals]').inner_text(), pg.locator('#vo2-sheet').inner_text()[:200])
        ctx.close()

        print('Sun Nov 29, week 2: no Abs ring before the core session starts')
        ctx, pg = open_at(browser, '2026-11-29T12:00:00-07:00', errors, data([]))
        labels = [x.strip().replace('\n', ' ') for x in pg.locator('#week-rings .wk-ring-label').all_inner_texts()]
        check('four rings, no Abs', labels == ['Lifts', 'Runs', 'VO2 max', 'Protein today'], labels)
        ctx.close()

        print('v1.32.1: a module that fails to load shows the start-up message, not a black screen')
        ctx = browser.new_context(viewport={'width': 393, 'height': 851}, is_mobile=True, has_touch=True, timezone_id='America/Denver', service_workers='block')
        ctx.route('https://api.github.com/**', lambda r: r.abort())
        # an old rings.js without the exports the new app.js asks for (what a half-updated app looks like)
        ctx.route('**/js/rings.js?v=*', lambda r: r.fulfill(status=200, content_type='application/javascript', body="export function weekRings() { return []; } export function ringsCard() {} export function proteinRing() {}"))
        pg = ctx.new_page(); bad = []
        pg.on('pageerror', lambda e: bad.append(str(e)))
        pg.clock.install(time=datetime.datetime.fromisoformat('2026-12-13T12:14:00-07:00'))
        pg.goto(BASE); pg.wait_for_load_state('load'); pg.clock.run_for(13000); pg.wait_for_timeout(200)
        msg = pg.locator('#boot-fail').inner_text() if pg.locator('#boot-fail').count() else ''
        check('the message says the app did not start, names the error and offers Reload', 'The app did not start' in msg and 'coreRing' in msg and pg.locator('#boot-reload').count() == 1, msg[:200])
        ctx.route('**/js/rings.js?v=*', lambda r: r.continue_())
        ctx.unroute('**/js/rings.js?v=*')
        pg.click('#boot-reload'); pg.wait_for_selector('#week-rings', timeout=15000)
        check('Reload brings the app back', pg.locator('#week-rings').count() == 1 and pg.locator('#boot-fail').count() == 0)
        ctx.close()

        print('v1.32.1: a normal start never shows the message')
        ctx, pg = open_at(browser, '2026-12-13T12:14:00-07:00', errors, data([LONG]))
        pg.clock.run_for(15000); pg.wait_for_timeout(200)
        check('no start-up message once the app runs', pg.locator('#boot-fail').count() == 0 and pg.locator('#week-rings').count() == 1)
        ctx.close()

        check('no page errors', not errors, errors)
        browser.close()
finally:
    server.terminate()

print(f'\n{len(fails)} FAILED' if fails else '\nAll rings checks passed')
sys.exit(1 if fails else 0)
