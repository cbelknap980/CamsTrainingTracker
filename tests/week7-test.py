# week7-test.py - v1.40.0 (Cameron, Dec 27: "Okay lets skip the lighter weak. Just continue building"): week 7 (Dec 28) is a
# building week. Home, the start page, Plan, a lift's 12 weeks, the catch-up list and the home core session no longer
# speak of a lighter week and ask for every set; the weeks after it keep their dates. Phone (360 x 698) and computer,
# Denver time, made-up numbers. Run: python3 tests/week7-test.py   (serves the repo on :8117; SHOTS=1 keeps screenshots)
import atexit, os, re, subprocess, sys, time
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.path.join(ROOT, 'tests', 'shots'); os.makedirs(SHOTS, exist_ok=True)
KEEP = os.environ.get('SHOTS') == '1'
PORT = 8117
server = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT)], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
atexit.register(server.terminate)
time.sleep(1)
fails = []
def check(name, cond, info=''):
    print(('  ok   ' if cond else '  FAIL ') + name + ('' if cond else f'  -> {info}'))
    if not cond: fails.append(name)

NAMES = {'lift1': 'Lift 1: Legs', 'lift2': 'Lift 2: Upper', 'lift3': 'Lift 3: Full body'}
def lift(sid, date, week, cut=()):
    return {'id': f'{sid}-{date}', 'sessionId': sid, 'sessionName': NAMES[sid], 'week': week, 'date': date, 'startedAt': f'{date}T18:00:00Z', 'endedAt': f'{date}T18:55:00Z', 'status': 'complete',
            'actualSeconds': 3300, 'plannedSeconds': 3300, 'engineMinutes': 0 if cut else (12 if sid == 'lift2' else 0), 'trims': [], 'cut': list(cut), 'whatChanged': [], 'prs': [],
            'sets': [{'exerciseId': 'back_squat' if sid == 'lift1' else 'strict_press', 'name': 'Set', 'blockId': 'A', 'setIndex': k, 'weight': 95, 'reps': 5, 'rpe': 8, 'done': True, 'skipped': False} for k in (1, 2, 3)]}
NO_ENGINE = [{'kind': 'engine', 'blockId': 'engine', 'name': 'Engine', 'minutes': 12, 'of': 12, 'why': 'trim'}]
WEEK6 = [lift('lift3', '2026-12-25', 6), lift('lift1', '2026-12-23', 6), lift('lift2', '2026-12-21', 6)]
def data(sessions):
    return {'app': 'CamsTrainingTracker', 'appVersion': '1.39.8', 'pairTotals': 'none', 'settings': {'startDate': '2026-11-16', 'bodyweightLb': 165}, 'sessions': sessions, 'runs': [],
            'targets': {'back_squat': {'weight': 210, 'reps': 5}, 'strict_press': {'weight': 100, 'reps': 6}, 'weighted_pullup': {'weight': 40, 'reps': 5}, 'rdl': {'weight': 200, 'reps': 7}}}
STUB = """window.SpeechSynthesisUtterance = function (t) { this.text = t; }; Object.defineProperty(window, 'speechSynthesis', { value: { cancel() {}, speak() {} }, configurable: true });"""
HOME = '#today-card, #catchup-card, #moved-run-card'
LIGHT = re.compile(r'light(er)? week|half the (sets|rounds)', re.I)

with sync_playwright() as p:
    chrome = os.environ.get('CHROME_PATH') or next((c for c in ('/usr/bin/google-chrome', '/opt/pw-browsers/chromium') if os.path.exists(c)), None)
    browser = p.chromium.launch(executable_path=chrome, args=['--no-sandbox'])
    errors = []
    def open_at(iso, sessions, phone=True):
        size = {'viewport': {'width': 360, 'height': 698}, 'is_mobile': True, 'has_touch': True, 'device_scale_factor': 2} if phone else {'viewport': {'width': 1366, 'height': 768}}
        ctx = browser.new_context(reduced_motion='reduce', timezone_id='America/Denver', locale='en-US', service_workers='block', **size)
        pg = ctx.new_page(); pg.on('pageerror', lambda e: errors.append(str(e))); pg.add_init_script(STUB)
        pg.clock.install(time=iso)
        pg.goto(f'http://localhost:{PORT}/'); pg.wait_for_selector(HOME)
        pg.evaluate("b => import('./js/store.js').then(m => m.importAll(b))", data(sessions))
        home(pg)
        return ctx, pg
    def home(pg): pg.goto(f'http://localhost:{PORT}/'); pg.wait_for_selector(HOME); pg.wait_for_timeout(250)
    def text(pg, sel): return ' '.join(pg.locator(sel).first.inner_text().split()) if pg.locator(sel).count() else ''
    def tab(pg, v): pg.click(f'[data-view="{v}"]:visible'); pg.wait_for_timeout(250)
    def shot(pg, name):
        if KEEP: pg.screenshot(path=os.path.join(SHOTS, f'week7-{name}.png'))
    def minutes(t): return int(re.search(r'(\d+) min', t).group(1))
    said = {}

    print('Monday Dec 28 on the phone')
    ctx, pg = open_at('2026-12-28T12:00:00-07:00', WEEK6)
    card = text(pg, '#today-card'); said['home'] = text(pg, '#view'); shot(pg, 'home')
    check('Home offers Legs at a full week\'s length', 'Lift 1: Legs' in card and minutes(card) > 55, card)
    pg.click('#today-card .btn'); pg.wait_for_selector('#start-workout'); shot(pg, 'start')
    said['start page'] = body = text(pg, '#view')
    sets = re.findall(r'(\d) sets', body)
    check('the start page asks 3 sets of every lift, the squat at 210', len(sets) >= 4 and set(sets) == {'3'} and '210' in body, body[:600])
    home(pg); tab(pg, 'plan'); said['plan'] = text(pg, '#view'); shot(pg, 'plan')
    weeks = text(pg, '#plan-weeks')
    check('Plan says Week 7 of 12, Build', 'Week 7 of 12' in weeks and 'Build' in weeks, weeks)
    pg.click('#plan-seg [data-pane="sessions"]'); pg.wait_for_timeout(150)
    said['plan, sessions'] = text(pg, '#view')
    row = text(pg, '.plan-session [data-ex="back_squat"] .ex-sets')
    check('... and 3 squat sets', row.startswith('3 ×'), row)
    pg.click('.plan-session [data-ex="back_squat"]'); pg.wait_for_selector('#lift-weeks', state='attached'); pg.wait_for_timeout(200)
    pg.locator('summary', has_text='Every week').click(); pg.wait_for_timeout(100)
    said['a lift\'s 12 weeks'] = pg.locator('.lc-more').inner_text()
    rows = {r.split()[0]: ' '.join(r.split()) for r in pg.locator('#lift-weeks tr[data-week]').all_inner_texts()}
    check('the squat\'s 12 weeks: 210 x 5 in week 7, the heavier start (5% over 215) of 225 x 3 in week 8', rows['7'].startswith('7 210 × 5') and rows['8'].startswith('8 H 225 × 3'), [rows.get('7'), rows.get('8')])
    pg.locator('#lift-weeks').scroll_into_view_if_needed(); shot(pg, 'lift')
    home(pg); pg.click('button:has-text("See the session")'); pg.wait_for_selector('#core-sub')
    pg.evaluate("document.querySelectorAll('details').forEach(d => d.open = true)")
    said['home core'] = text(pg, '.core-body'); shot(pg, 'core')
    check('the home core session runs 12 minutes or more', minutes(text(pg, '#core-sub')) >= 12, text(pg, '#core-sub'))
    check('no screen speaks of a lighter week or half the sets', not [k for k, v in said.items() if LIGHT.search(v)], {k: LIGHT.search(v).group(0) for k, v in said.items() if LIGHT.search(v)})
    ctx.close()

    print('Work left over from week 6')
    ctx, pg = open_at('2026-12-28T12:00:00-07:00', [lift('lift3', '2026-12-25', 6), lift('lift2', '2026-12-23', 6, NO_ENGINE), lift('lift1', '2026-12-21', 6)])
    check('an Engine cut on Wednesday is still on the list on Monday (the lighter week dropped it)', 'Engine 12 min' in text(pg, '#catchup-card'), text(pg, '#view')[:400])
    pg.locator('#catchup-card .info-btn, #catchup-card button[aria-label*="Catch-up"]').first.click(); pg.wait_for_timeout(200)
    info = text(pg, '#modal'); check('its (i) says only the retest week starts clean', 'The retest week starts clean.' in info and not LIGHT.search(info), info)
    ctx.close()

    print('The computer')
    ctx, pg = open_at('2026-12-28T12:00:00-07:00', WEEK6, phone=False)
    tab(pg, 'plan'); page = text(pg, '#view'); shot(pg, 'computer')
    check('Plan leads with Legs and has no lighter week in the 12-week strip', 'Lift 1: Legs' in text(pg, '#plan-today') and not LIGHT.search(page) and pg.locator('.wk-ph').count() == 4, [page[:400], pg.locator('.wk-ph').all_inner_texts()])
    ctx.close()
    check('no errors on any page', errors == [], errors)
    browser.close()

print(f'\n{len(fails)} FAILED' if fails else '\nAll checks passed')
sys.exit(1 if fails else 0)
