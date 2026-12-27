# sunday-test.py - v1.39.9, from the daily check of Sunday Dec 27: with the intervals and the long run both still open,
# Home offered the intervals and left the long run out, while the Runs tab had it as today's run. Home and the phone's
# Plan tab on such a Sunday, after a lift on it, on Saturday, and with one run done; and the lighter week's "2 sets".
# Phone (360 x 698) and computer, Denver time, made-up numbers. Run: python3 tests/sunday-test.py   (serves the repo on
# :8116; SHOTS=1 keeps screenshots in tests/shots)
import atexit, os, subprocess, sys, time
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.path.join(ROOT, 'tests', 'shots'); os.makedirs(SHOTS, exist_ok=True)
KEEP = os.environ.get('SHOTS') == '1'
PORT = 8116
server = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT)], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
atexit.register(server.terminate)
time.sleep(1)
fails = []
def check(name, cond, info=''):
    print(('  ok   ' if cond else '  FAIL ') + name + ('' if cond else f'  -> {info}'))
    if not cond: fails.append(name)

NAMES = {'lift1': 'Lift 1: Legs', 'lift2': 'Lift 2: Upper', 'lift3': 'Lift 3: Full body'}
def lift(sid, date, week=6, at='18:00'):
    return {'id': f'{sid}-{date}', 'sessionId': sid, 'sessionName': NAMES[sid], 'week': week, 'date': date, 'startedAt': f'{date}T{at}:00Z', 'endedAt': f'{date}T{at[:2]}:55:00Z', 'status': 'complete',
            'actualSeconds': 3300, 'plannedSeconds': 3300, 'engineMinutes': 12 if sid == 'lift2' else 0, 'trims': [], 'cut': [], 'whatChanged': [], 'prs': [],
            'sets': [{'exerciseId': 'strict_press', 'name': 'Strict press', 'blockId': 'A', 'setIndex': k, 'weight': 95, 'reps': 5, 'rpe': 8, 'done': True, 'skipped': False} for k in (1, 2, 3)]}
def ran(rid, kind, plan_id, date, miles, minutes): return {'id': rid, 'type': kind, 'planId': plan_id, 'date': date, 'week': 6, 'distance': miles, 'minutes': minutes, 'notes': ''}
INTERVALS = ran('iv', 'Intervals', 'run1', '2026-12-22', 3, 30)
LONG = ran('lr', 'Long run', 'run2', '2026-12-26', 4, 42)
THREE = [lift('lift3', '2026-12-25'), lift('lift1', '2026-12-23'), lift('lift2', '2026-12-21')]
def data(sessions, runs):
    return {'app': 'CamsTrainingTracker', 'appVersion': '1.39.8', 'pairTotals': 'none', 'settings': {'startDate': '2026-11-16', 'bodyweightLb': 165},
            'targets': {'back_squat': {'weight': 205, 'reps': 5}, 'strict_press': {'weight': 95, 'reps': 5}}, 'sessions': sessions, 'runs': runs}
STUB = """window.SpeechSynthesisUtterance = function (t) { this.text = t; }; Object.defineProperty(window, 'speechSynthesis', { value: { cancel() {}, speak() {} }, configurable: true });"""
HOME = '#today-card, #catchup-card, #moved-run-card'

with sync_playwright() as p:
    chrome = os.environ.get('CHROME_PATH') or next((c for c in ('/usr/bin/google-chrome', '/opt/pw-browsers/chromium') if os.path.exists(c)), None)
    browser = p.chromium.launch(executable_path=chrome, args=['--no-sandbox'])
    errors = []
    def open_at(iso, sessions, runs=(), phone=True):
        size = {'viewport': {'width': 360, 'height': 698}, 'is_mobile': True, 'has_touch': True, 'device_scale_factor': 2} if phone else {'viewport': {'width': 1366, 'height': 768}}
        ctx = browser.new_context(reduced_motion='reduce', timezone_id='America/Denver', locale='en-US', service_workers='block', **size)
        pg = ctx.new_page(); pg.on('pageerror', lambda e: errors.append(str(e))); pg.add_init_script(STUB)
        pg.clock.install(time=iso)
        pg.goto(f'http://localhost:{PORT}/'); pg.wait_for_selector(HOME)
        pg.evaluate("b => import('./js/store.js').then(m => m.importAll(b))", data(sessions, list(runs)))
        pg.reload(); pg.wait_for_selector(HOME); pg.wait_for_timeout(250)
        return ctx, pg
    def text(pg, sel): return ' '.join(pg.locator(sel).inner_text().split()) if pg.locator(sel).count() else ''
    def tab(pg, v): pg.click(f'[data-view="{v}"]:visible'); pg.wait_for_timeout(250)
    def shot(pg, name):
        if KEEP: pg.screenshot(path=os.path.join(SHOTS, f'sunday-{name}.png'), full_page=True)

    print('Sunday, both runs open')
    for phone in (True, False):
        where = 'phone' if phone else 'computer'
        ctx, pg = open_at('2026-12-27T12:00:00-07:00', THREE[1:], phone=phone)
        still, moved = text(pg, '#runs-open-card'), text(pg, '#moved-run-card')
        shot(pg, f'home-{where}')
        check(f'{where}: Home offers the intervals and lists the long run, "Today works."', 'Run 1: Intervals' in moved and 'Run 2: Long easy run.' in still and 'Today works.' in still and 'Intervals' not in still, [moved[:80], still])
        tab(pg, 'plan'); shot(pg, f'plan-{where}')
        miss = text(pg, '#plan-missed')
        if phone: check('phone: Plan lists it with what is not logged and still fits today', "Run 2: Long easy run isn't logged." in miss and miss.count('It still fits today.') == 3, miss)
        else: check('computer: Plan leads with it, so it is not in that list as well', 'Run 2' not in miss and 'Long easy run' in text(pg, '#plan-today'), miss)
        tab(pg, 'runs')
        check(f'{where}: the Runs tab has it as today\'s run', 'today' in text(pg, '#runs-next').lower() and 'Long easy run' in text(pg, '#runs-next'), text(pg, '#runs-next')[:120])
        ctx.close()

    print('Other days and one run done')
    ctx, pg = open_at('2026-12-27T19:00:00-07:00', [lift('lift3', '2026-12-27', at='23:00')] + THREE[1:])
    check('Sunday after a lift: both runs are listed', all(x in text(pg, '#runs-open-card') for x in ('Run 1: Intervals.', 'Run 2: Long easy run.')), text(pg, '#runs-open-card'))
    ctx.close()
    ctx, pg = open_at('2026-12-27T12:00:00-07:00', THREE, [INTERVALS])
    check('Sunday, intervals done: the long run has the card and is not listed twice', 'Run 2: Long easy run' in text(pg, '#moved-run-card') and pg.locator('#runs-open-card').count() == 0, text(pg, '#view')[:300])
    ctx.close()
    ctx, pg = open_at('2026-12-27T12:00:00-07:00', THREE, [LONG])
    check('Sunday, long run done on Saturday: only the intervals', 'Run 1: Intervals' in text(pg, '#moved-run-card') and pg.locator('#runs-open-card').count() == 0, text(pg, '#view')[:300])
    tab(pg, 'plan'); check('... and Plan does not list the long run', 'Run 2' not in text(pg, '#plan-missed') and 'Run 1' in text(pg, '#plan-missed'), text(pg, '#plan-missed'))
    ctx.close()
    ctx, pg = open_at('2026-12-26T12:00:00-07:00', THREE)
    check('Saturday: the long run is the day\'s run, only the intervals are listed', 'Run 2: Long easy run' in text(pg, '#today-card') and 'Run 1' in text(pg, '#runs-open-card') and 'Run 2' not in text(pg, '#runs-open-card'), text(pg, '#runs-open-card'))
    tab(pg, 'plan'); check('... and Plan does not call it missed', 'Run 2' not in text(pg, '#plan-missed'), text(pg, '#plan-missed'))
    ctx.close()
    ctx, pg = open_at('2026-12-22T12:00:00-07:00', [THREE[2]])
    check('Tuesday: the intervals are the day\'s run and nothing is listed', 'Run 1: Intervals' in text(pg, '#today-card') and pg.locator('#runs-open-card').count() == 0, text(pg, '#runs-open-card'))
    ctx.close()

    print('The lighter week')
    ctx, pg = open_at('2026-12-28T12:00:00-07:00', THREE)
    check('Home says 2 sets of each lift, not half the sets', 'Same weights, 2 sets of each lift.' in text(pg, '#today-card'), text(pg, '#today-card'))
    pg.click('#today-card .btn'); pg.wait_for_selector('#start-workout'); shot(pg, 'light-start')
    check('so does the start page, and every lift on it has 2', 'Same weights, 2 sets of each lift.' in text(pg, '#preview-hero') and '3 sets' not in text(pg, '#view') and '2 sets' in text(pg, '#view'), text(pg, '#preview-hero'))
    pg.goto(f'http://localhost:{PORT}/'); pg.wait_for_selector(HOME); tab(pg, 'plan')
    check('and Plan', 'Same weights, 2 sets of each lift.' in text(pg, '#plan-weeks'), text(pg, '#plan-weeks'))
    pg.goto(f'http://localhost:{PORT}/'); pg.wait_for_selector(HOME); pg.click('button:has-text("See the session")'); pg.wait_for_selector('#core-sub')
    check('the home core session says 2 rounds', 'light week, 2 rounds' in text(pg, '#core-sub'), text(pg, '#core-sub'))
    ctx.close()
    check('no errors on any page', errors == [], errors)
    browser.close()

print(f'\n{len(fails)} FAILED' if fails else '\nAll checks passed')
sys.exit(1 if fails else 0)
