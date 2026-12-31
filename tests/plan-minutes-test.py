# plan-minutes-test.py - v1.39.5, the Plan tab's minutes (from the daily check, Dec 24: Plan said Friday's Lift 3 takes
# about 56 min, its start page 83). Reads the minutes on Plan, Home and the start page for each lift in an ordinary week,
# with the Engine owed, on swapped days, in weeks 6 and 7, a heavier week and week 12, and week 12's max tests on the
# start page. v1.39.6: the intervals' minutes on the Runs tab, the run page and the computer's Plan page.
# Phone (360 x 698) and computer, Denver time, made-up numbers.
# Run: python3 tests/plan-minutes-test.py   (serves the repo on :8113; SHOTS=1 keeps screenshots in tests/shots)
import os, re, subprocess, sys, time
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.path.join(ROOT, 'tests', 'shots'); os.makedirs(SHOTS, exist_ok=True)
KEEP = os.environ.get('SHOTS') == '1'
PORT = 8113
server = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT)], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
fails = []
def check(name, cond, info=''):
    print(('  ok   ' if cond else '  FAIL ') + name + ('' if cond else f'  -> {info}'))
    if not cond: fails.append(name)

NAMES = {'lift1': 'Lift 1: Legs', 'lift2': 'Lift 2: Upper', 'lift3': 'Lift 3: Full body'}
MAIN = {'lift1': ('back_squat', 'Back squat', 200), 'lift2': ('strict_press', 'Strict press', 95), 'lift3': ('front_squat', 'Front squat', 150)}
def lift(sid, date, week, engine=True):
    y, m, d = map(int, date.split('-')); x, n, w = MAIN[sid]
    cut = [] if engine or sid != 'lift2' else [{'kind': 'engine', 'blockId': 'engine', 'name': 'Engine', 'minutes': 12, 'of': 12, 'why': 'trim'}]
    return {'id': f'{sid}-{date}', 'sessionId': sid, 'sessionName': NAMES[sid], 'week': week, 'date': date, 'startedAt': f'{date}T18:00:00Z', 'endedAt': f'{date}T19:00:00Z', 'status': 'complete',
            'actualSeconds': 3600, 'plannedSeconds': 3600, 'engineMinutes': 12 if sid == 'lift2' and engine else 0, 'trims': [], 'cut': cut, 'whatChanged': [], 'prs': [],
            'sets': [{'exerciseId': x, 'name': n, 'blockId': 'B' if sid == 'lift3' else 'A', 'setIndex': k + 1, 'weight': w, 'reps': 5, 'rpe': 8, 'done': True, 'skipped': False} for k in range(3)]}
UPPER = lift('lift2', '2026-12-21', 6, engine=False)
LEGS = lift('lift1', '2026-12-23', 6)
def data(sessions, runs):
    return {'app': 'CamsTrainingTracker', 'appVersion': '1.39.4', 'pairTotals': 'none', 'settings': {'startDate': '2026-11-16', 'bodyweightLb': 165},
            'targets': {'back_squat': {'weight': 205, 'reps': 5}, 'rdl': {'weight': 200, 'reps': 6}, 'strict_press': {'weight': 95, 'reps': 6}, 'weighted_pullup': {'weight': 35, 'reps': 5}, 'power_clean': {'weight': 155, 'reps': 2}, 'front_squat': {'weight': 155, 'reps': 5}, 'push_press': {'weight': 110, 'reps': 5}},
            'sessions': sessions, 'runs': list(runs)}
STUB = """window.SpeechSynthesisUtterance = function (t) { this.text = t; }; Object.defineProperty(window, 'speechSynthesis', { value: { cancel() {}, speak() {} }, configurable: true });"""
HOME = '#today-card, #catchup-card, #moved-run-card'
INTERVALS = {'id': 'r1', 'date': '2026-12-24', 'type': 'Intervals', 'distance': 3, 'minutes': 33}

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
        pg.evaluate("b => import('./js/store.js').then(m => m.importAll(b))", data(sessions, runs))
        pg.reload(); pg.wait_for_selector(HOME); pg.wait_for_timeout(200)
        return ctx, pg
    shot = lambda pg, n: pg.screenshot(path=f'{SHOTS}/plan-minutes-{n}.png') if KEEP else None
    mins = lambda t: int(re.search(r'(\d+) min', t).group(1))
    def plan_on(pg, sid):
        """Plan > Sessions on the phone, on one lift: (minutes, its lines under the name)"""
        pg.click('#tabs .tab[data-view="plan"]'); pg.wait_for_selector('#plan-seg'); pg.click('#plan-seg [data-pane="sessions"]'); pg.wait_for_timeout(80)
        pg.locator('.plan-chip', has_text=NAMES[sid].split(':')[0]).click(); pg.wait_for_timeout(80)
        assert pg.locator('.plan-session').get_attribute('data-session') == sid
        t = ' | '.join(pg.locator('.plan-session .ps-sub').all_inner_texts())
        return mins(t), t
    def start_page(pg, sid):
        """the start page of one lift, from Home's own card or Start a different session: (minutes, hero text)"""
        pg.goto(f'http://localhost:{PORT}/'); pg.wait_for_selector(HOME)
        today = pg.locator('#today-card')
        if today.count() and NAMES[sid] in today.inner_text(): today.locator('.btn').first.click()
        else: pg.locator('button:visible', has_text=NAMES[sid].split(':')[0]).last.click()
        pg.wait_for_selector('#start-workout'); assert pg.locator('#preview-hero h1').inner_text() == NAMES[sid]
        t = pg.locator('#preview-hero').inner_text().replace('\n', ' ')
        return mins(t), t

    print('Thursday, Upper done on Monday without its Engine, Legs on Wednesday')
    ctx, pg = open_at('2026-12-24T09:00:00-07:00', [LEGS, UPPER])
    m, t = plan_on(pg, 'lift3')
    shot(pg, 'thu-plan')
    check('Plan names the Engine in Friday\'s minutes', "Monday's Engine is added at the end: 12 of these minutes." in t, t)
    next1, t1 = plan_on(pg, 'lift1')
    check('next week\'s Legs is a full week (v1.40.0, it was the lighter one) and does not count it', 'week 7' in t1 and 'Engine' not in t1 and next1 > 55, t1)
    s, st = start_page(pg, 'lift3')
    check('the start page has the same minutes', m == s and "Monday's Engine is added at the end: 12 of these minutes." in st, [m, s])
    ctx.close()
    ctx, pg = open_at('2026-12-24T19:00:00-07:00', [LEGS, UPPER], runs=[INTERVALS])
    m2, t2 = plan_on(pg, 'lift3')
    check('with the intervals run on Thursday, Friday still counts the Engine', m2 == m, t2)
    ctx.close()
    ctx, pg = open_at('2026-12-25T09:00:00-07:00', [LEGS, UPPER], runs=[INTERVALS])
    home = mins(pg.locator('#today-card .hero-facts').inner_text())
    check('... and so do Home, the start page and Plan on Friday', home == m and start_page(pg, 'lift3')[0] == m and (pg.goto(f'http://localhost:{PORT}/'), pg.wait_for_selector(HOME), plan_on(pg, 'lift3')[0])[2] == m, [home, m])
    ctx.close()
    ctx, pg = open_at('2026-12-24T09:00:00-07:00', [LEGS, UPPER], phone=False)
    pg.click('button[data-view="plan"]:visible'); pg.wait_for_selector('#plan-today')
    c = pg.inner_text('#plan-today')
    check('the computer\'s Plan page says the same', f'about {m} min' in c and '12 of these minutes' in c, c[:200])
    shot(pg, 'thu-computer')
    ctx.close()

    print('Wednesday, Legs moved here from Monday')
    ctx, pg = open_at('2026-12-23T09:00:00-07:00', [UPPER])
    home = mins(pg.locator('#today-card .hero-facts').inner_text())
    m, t = plan_on(pg, 'lift1')
    sets = pg.locator('.plan-session [data-ex="back_squat"] .ex-sets').inner_text()
    check('Plan shows this week\'s Legs, three sets of squats', 'week 6' in t and sets.startswith('3 ×'), [t, sets])
    check('Plan, Home and the start page agree', m == home == start_page(pg, 'lift1')[0], [m, home])
    ctx.close()
    ctx, pg = open_at('2026-12-23T09:00:00-07:00', [UPPER], phone=False)
    pg.click('button[data-view="plan"]:visible'); pg.wait_for_selector('#plan-today')
    row = pg.inner_text('#plan-rest [data-item="lift3"]')
    check('on the computer Legs has the same minutes', f'about {m} min' in pg.inner_text('#plan-today'), pg.inner_text('#plan-today')[:200])
    friday = mins(row.split('about')[1])   # its line, checked below against an ordinary Friday
    ctx.close()

    # each lift on its own day: two ordinary weeks (week 7 was the lighter one until v1.40.0), a heavier week, week 12
    past = [lift(s, d, w) for s, d, w in (('lift3', '2026-12-18', 5), ('lift2', '2026-12-16', 5), ('lift1', '2026-12-14', 5))]
    for week, days in ((6, ('21', '23', '25')), (7, ('28', '30', '01')), (8, ('04', '06', '08')), (12, ('01', '03', '05'))):
        month = '2026-12' if week in (6, 7) else ('2027-01' if week == 8 else '2027-02')
        seen = []
        done = []
        for sid, d in zip(('lift1', 'lift2', 'lift3'), days):
            iso = f'2027-01-{d}' if week == 7 and d == '01' else f'{month}-{d}'
            ctx, pg = open_at(f'{iso}T09:00:00-07:00', list(reversed(done)) + past)
            m, t = plan_on(pg, sid)
            pg.goto(f'http://localhost:{PORT}/'); pg.wait_for_selector(HOME)
            home = mins(pg.locator('#today-card .hero-facts').inner_text())
            s, _ = start_page(pg, sid)
            seen.append((sid, m, home, s, f'week {week}' in t))
            if week == 12 and sid == 'lift2':
                body = pg.locator('#view').inner_text()
                rows = pg.locator('.pre-ex', has_text='Max ')
                check('week 12\'s two max tests say max reps and Bodyweight, with no weight box', rows.count() == 2 and all('1 set × max reps' in rows.nth(i).inner_text() and 'Bodyweight' in rows.nth(i).inner_text() and rows.nth(i).locator('input').count() == 0 for i in range(2)), rows.all_inner_texts())
                heads = [h.replace('\n', ' ') for h in pg.locator('.pre-head').all_inner_texts()]
                check('... and Block B is listed once', sum('Block B' in h for h in heads) == 1, heads)
                rows.first.scroll_into_view_if_needed(); shot(pg, 'week12-tests')
            if week == 12:   # v1.41.1: the retest set was counted in with the sets after it ("5 sets × 5", "Leave 1-2")
                subs = {r.locator('.pre-name').inner_text(): r.locator('.pre-sub').inner_text() for r in pg.locator('.pre-ex').all() if r.locator('.pre-sub').count()}
                want = {'lift1': {'Back squat': 'top set of 5, then 3 sets × 4-6 · Leave 2-3 in the tank'},
                        'lift2': {'Strict press': 'top set of 5, then 4 sets × 4-6 · Leave 2-3 in the tank', 'Weighted pull-up': 'top set of 5, then 4 sets × 4-6 · Leave 2-3 in the tank'},
                        'lift3': {'Power clean': '4 sets × 2', 'Front squat': 'top set of 5, then 3 sets × 5-6 · Leave 2-3 in the tank', 'Push press': 'top set of 5, then 3 sets × 3-5 · Leave 2-3 in the tank'}}[sid]
                check(f'week 12 {NAMES[sid]}: the start page says the top set, then the sets after it', all(v in subs.get(k, '') for k, v in want.items()) and sum('top set' in x for x in subs.values()) == sum('top set' in x for x in want.values()), subs)
                check('... on the phone\'s width', pg.evaluate('document.documentElement.scrollWidth <= window.innerWidth'))
                if sid == 'lift2': pg.locator('.pre-ex').first.scroll_into_view_if_needed(); shot(pg, 'week12-top-set')
            elif sid == 'lift1':
                check(f'week {week}: no top set on an ordinary day', 'top set' not in pg.locator('#view').inner_text())
            ctx.close()
            done.append(lift(sid, iso, week))
        check(f'week {week}: Plan, Home and the start page agree on every lift', all(a == b == c and w for _, a, b, c, w in seen), seen)
        if week == 6: check('the computer\'s line for Friday has its minutes without the Engine, which goes on Legs first', friday == seen[2][1], [friday, seen])
    print('The runs (v1.39.6)')
    def run_page(pg, rid):
        """Plan > Sessions > Runs on the phone, one run opened: (the line under its name, its Next time card)"""
        pg.click('#tabs .tab[data-view="plan"]'); pg.wait_for_selector('#plan-seg'); pg.click('#plan-seg [data-pane="sessions"]'); pg.wait_for_timeout(80)
        pg.click('.plan-chip[data-pick="runs"]'); pg.click(f'#plan-runs .run-row[data-run="{rid}"]'); pg.wait_for_selector('#run-day-line')
        r = pg.inner_text('#run-day-line'), pg.inner_text('#run-next').replace('\n', ' ')
        shot(pg, f'{rid}-page'); pg.click('.lift-back'); pg.wait_for_timeout(80)
        return r
    for iso, want in (('2026-11-24', 28), ('2026-12-22', 33), ('2027-01-19', 34)):
        ctx, pg = open_at(f'{iso}T09:00:00-07:00', [])
        line, _ = run_page(pg, 'run1')
        pg.click('#tabs .tab[data-view="runs"]'); pg.wait_for_selector('.wo-total')
        tab = pg.locator('.wo-total').first.inner_text()
        check(f'{iso}: the run page and the Runs tab both say {want} min', line == f'Tuesday · about {want} min' and tab == f'about {want} min', [line, tab])
        if want == 33:
            line, nxt = run_page(pg, 'run2')
            check('the long run goes by miles, with no made-up minutes', line == 'Weekend' and ' mi' in nxt and 'min' not in line, [line, nxt])
        ctx.close()
        ctx, pg = open_at(f'{iso}T09:00:00-07:00', [], phone=False)
        pg.click('button[data-view="plan"]:visible'); pg.wait_for_selector('#plan-today')
        c = pg.inner_text('#plan-today .ps-sub')
        check('... and so does the computer\'s card for the day', pg.get_attribute('#plan-today', 'data-run') == 'run1' and c == f'Tuesday · about {want} min', c)
        if want == 33:
            shot(pg, 'run-computer')
            about = pg.locator('#plan-about').text_content()
            check('About this plan gives the range, and no minutes for the long run', 'Tuesday · 28 to 34 min. ' in about and '35 min' not in about and '55 min' not in about, about[-1500:])
        ctx.close()
    ctx, pg = open_at('2026-12-29T09:00:00-07:00', [])
    line, nxt = run_page(pg, 'run1')
    check('in a check-in week the page says the day alone, over the 5K', line == 'Tuesday' and '5K' in nxt, [line, nxt])
    ctx.close()

    check('no page errors', not errors, errors)
    browser.close()
finally:
    server.terminate()
print(f'\n{len(fails)} FAILED: {fails}' if fails else '\nAll Plan minutes checks passed')
sys.exit(1 if fails else 0)
