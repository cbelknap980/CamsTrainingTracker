# ski-test.py - v1.38.0, Cameron, Dec 23 ("I definitely think it's lactic threshold, which is keeping me back. Let's really
# focus on this for the workout"). Data saved by 1.36.0 is brought in; the split squat target becomes two 25s x 12;
# Friday's Full body starts with box jumps at 36 in, moved to 38 on the set card and carried to the sets after it, and
# the next height is set; Wednesday's Upper does the ski Engine right after the pull-ups, and Review moves its targets.
# Phone size (360 x 698), Denver time, made-up numbers.
# Run: python3 tests/ski-test.py   (serves the repo on :8111; SHOTS=1 keeps screenshots in tests/shots; DATA=<backup
# file> runs it on a real backup instead)
import json, os, re, subprocess, sys, time
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.path.join(ROOT, 'tests', 'shots'); os.makedirs(SHOTS, exist_ok=True)
KEEP = os.environ.get('SHOTS') == '1'
PORT = 8111
server = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT)], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
fails = []
def check(name, cond, info=''):
    print(('  ok   ' if cond else '  FAIL ') + name + ('' if cond else f'  -> {info}'))
    if not cond: fails.append(name)

DATA = {'app': 'CamsTrainingTracker', 'appVersion': '1.36.0', 'pairTotals': 'none', 'settings': {'startDate': '2026-11-16', 'bodyweightLb': 165},
        'targets': {'strict_press': {'weight': 95, 'reps': 6}, 'weighted_pullup': {'weight': 30, 'reps': 5}, 'incline_db_press': {'weight': 110, 'reps': 9}, 'cs_row': {'weight': 60, 'reps': 8},
                    'lateral_raise': {'weight': 30, 'reps': 14}, 'incline_curl': {'weight': 50, 'reps': 11}, 'oh_tri_ext': {'weight': 90, 'reps': 9}, 'back_squat': {'weight': 205, 'reps': 5}, 'curl': {'weight': 60, 'reps': 11},
                    'bss': {'weight': 70, 'reps': 10, 'source': 'engine', 'sessionId': 'x'}, 'power_clean': {'weight': 155, 'reps': 2}, 'front_squat': {'weight': 150, 'reps': 5}, 'push_press': {'weight': 110, 'reps': 5}, 'db_row': {'weight': 60, 'reps': 9},
                    'machine_preacher_curl': {'weight': 60, 'reps': 9}, 'rope_pushdown': {'weight': 80, 'reps': 11}, 'calf_raise': {'weight': 105, 'reps': 13}},
        'sessions': [], 'runs': []}
if os.environ.get('DATA'): DATA = json.load(open(os.environ['DATA']))
STUB = """window.SpeechSynthesisUtterance = function (t) { this.text = t; }; Object.defineProperty(window, 'speechSynthesis', { value: { cancel() {}, speak() {} }, configurable: true });"""
STATE = """() => {
  const q = s => document.querySelector(s);
  const pill = q('.step-kind'), player = q('.player');
  return { player: !!player && !q('#save-session'), step: player ? Number(player.getAttribute('data-step')) : -1,
    kind: pill && !pill.hidden ? pill.textContent.trim().toLowerCase() : '?', name: (q('.step-main .step-name') || {}).innerText || '',
    main: (q('.step-main') || {}).innerText || '', confirm: !!q('#confirm-btn'), over: q('.step-main') ? q('.step-main').scrollHeight - q('.step-main').clientHeight : 0 };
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
def walk_until(pg, stop, limit=500):
    seen = []
    for _ in range(limit):
        s = pg.evaluate(STATE)
        if not s['player']: return None, seen
        if stop(s): return s, seen
        if not seen or seen[-1] != s['name']: seen.append(s['name'])
        move(pg, s)
    return None, seen
def shot(pg, name, full=False):
    if KEEP: pg.screenshot(path=os.path.join(SHOTS, f'ski-{name}.png'), full_page=full)
def store(pg, expr): return pg.evaluate(f"() => import('./js/store.js').then(async m => {expr})")

errors = []
with sync_playwright() as p:
    chrome = os.environ.get('CHROME_PATH') or next((c for c in ('/usr/bin/google-chrome', '/opt/pw-browsers/chromium') if os.path.exists(c)), None)
    b = p.chromium.launch(executable_path=chrome, args=['--no-sandbox'])
    def fresh(now, data):
        ctx = b.new_context(viewport={'width': 360, 'height': 698}, device_scale_factor=2, timezone_id='America/Denver', has_touch=True, service_workers='block')
        pg = ctx.new_page(); pg.add_init_script(STUB)
        pg.on('pageerror', lambda e: errors.append(str(e))); pg.on('console', lambda m: errors.append(m.text) if m.type == 'error' and 'favicon' not in m.text else None)
        pg.clock.install(time=now)
        pg.goto(f'http://localhost:{PORT}/'); pg.wait_for_selector('#today-card', timeout=15000)
        pg.evaluate("d => import('./js/store.js').then(m => m.importAll(d))", data)
        pg.reload(); pg.wait_for_selector('#today-card', timeout=15000); pg.clock.run_for(1000); pg.wait_for_timeout(200)
        return ctx, pg
    def start(pg, sid, week=None):
        pg.evaluate(f"location.hash = ''")
        pg.evaluate("id => window.__startSession ? window.__startSession(id) : null", sid)

    print('Data from before: the split squat target')
    ctx, pg = fresh('2027-01-08T17:00:00-07:00', DATA)   # a Friday, week 8
    t = store(pg, 'm.getTargets()')
    check('two 25s x 12, once', t['bss']['weight'] == 50 and t['bss']['reps'] == 12, t['bss'])

    print('Friday: Full body with box jumps')
    check('today is Full body', 'Full body' in pg.inner_text('#today-card'), pg.inner_text('#today-card')[:200])
    pg.click('#today-card .btn.primary'); pg.wait_for_selector('.pre-ex'); pg.wait_for_timeout(200)
    pre = pg.evaluate("document.querySelector('#view').textContent")
    today = pre[pre.index('Warm-up'):]
    check('the start page lists the jumps in inches, before the clean', '36 in' in today and today.index('Box jump') < today.index('Power clean'), today[:500])
    shot(pg, 'fri-start', True)
    go = [x for x in pg.query_selector_all('button.btn.primary') if x.is_visible()][0]; go.click(); pg.wait_for_selector('.player')
    s, _ = walk_until(pg, lambda s: s['kind'] != 'timed' and 'Box jump' in s['main'])
    check('the set-up names the box', s and '36' in s['main'] and 'in' in s['main'], s and s['main']); shot(pg, 'jump-setup')
    s, _ = walk_until(pg, lambda s: s['kind'] == 'set' or 'in box' in s['main'])
    check('the set screen shows 36 in box, 5 reps, and fits the phone', s and '36' in s['main'] and 'in box' in s['main'] and '5' in s['main'] and s['over'] <= 1, s); shot(pg, 'jump-set')
    tap_main(pg, '.player-actions button.btn.primary'); pg.wait_for_selector('#just-done')
    check('the card after it: 36 in, with - and +', pg.inner_text('#jd-h') == '36'); 
    pg.click('#jd-h-plus'); pg.wait_for_timeout(80)
    check('+ goes to 38 in', pg.inner_text('#jd-h') == '38', pg.inner_text('#just-done')); shot(pg, 'jump-rest')
    s, _ = walk_until(pg, lambda s: 'in box' in s['main'])
    check('the next set follows at 38 in', '38' in s['main'], s['main'])
    tap_main(pg, '.player-actions button.btn.primary')
    s, _ = walk_until(pg, lambda s: 'in box' in s['main']); tap_main(pg, '.player-actions button.btn.primary'); pg.wait_for_selector('#just-done')
    pg.click('#just-done .effort-chip >> nth=1'); pg.wait_for_timeout(80)
    s, _ = walk_until(pg, lambda s: 'clean' in s['name'].lower() and s['kind'] not in ('rest',))
    check('the power clean comes next', bool(s), s)
    s, _ = walk_until(pg, lambda s: False, 700)
    pg.wait_for_selector('#save-session'); pg.wait_for_timeout(200)
    rev = pg.inner_text('body')
    check('Review lists the jumps in inches', re.search(r'Box jump', rev) and '38 in' in rev, rev[:600]); shot(pg, 'review', True)
    for sel in ('#confirm-skipped', '#confirm-numbers'):
        if pg.query_selector(sel): pg.click(sel); pg.wait_for_timeout(100)
    pg.click('#save-session'); pg.wait_for_selector('#summary-done', timeout=15000)
    t = store(pg, 'm.getTargets()')
    check('next time 40 in x 5', t['box_jump']['height'] == 40 and t['box_jump']['reps'] == 5, t.get('box_jump'))
    pg.wait_for_selector('[data-next="box_jump"]')
    check('Session done says it (v1.41.0: on the question card)', pg.text_content('[data-next="box_jump"] button.on').startswith('40 in'), pg.inner_text('body')[:900]); shot(pg, 'done', True)
    pg.click('#summary-done'); pg.wait_for_selector('#today-card')
    ctx.close()

    print('Wednesday: Upper with the ski-legs Engine')
    ctx, pg = fresh('2027-01-06T17:00:00-07:00', DATA)
    check('today is Upper', 'Upper' in pg.inner_text('#today-card'), pg.inner_text('#today-card')[:200])
    pg.click('#today-card .btn.primary'); pg.wait_for_selector('.pre-ex'); pg.wait_for_timeout(200); shot(pg, 'wed-start', True)
    pre = pg.evaluate("document.querySelector('#view').textContent"); pre = pre[pre.index('Warm-up'):]
    check('the start page: step-overs and wall balls, after the pull-up and before the incline press', 0 < pre.lower().index('weighted pull-up') < pre.index('Box step-over') < pre.index('Incline dumbbell press') and 'Wall balls' in pre, pre[:900])
    go = [x for x in pg.query_selector_all('button.btn.primary') if x.is_visible()][0]; go.click(); pg.wait_for_selector('.player')
    s, seen = walk_until(pg, lambda s: s['confirm'] and '20 in box' in s['main'])
    check('after the dead hang, the set-up says box and wall ball and waits', bool(s) and '20 lb wall ball' in s['main'] and any('Dead hang' in x for x in seen) and not any('ncline' in x for x in seen), (s, seen[-6:])); shot(pg, 'eng-setup')
    s, _ = walk_until(pg, lambda s: 'step-over' in s['name']); check('minute 2: Box step-overs × 12, fits the phone', s and '12' in s['name'] and s['over'] <= 1, s); shot(pg, 'eng-min2')
    s, seen = walk_until(pg, lambda s: s['confirm'] and 'ncline' in s['main'])
    check('then the incline press set-up waits for him', bool(s), seen[-4:])
    s, _ = walk_until(pg, lambda s: False, 700)
    pg.wait_for_selector('#review-engine'); pg.wait_for_timeout(200)
    for st in ('bike', 'step_over', 'wall_ball'): pg.click(f'[data-station="{st}"] [data-choice="{"made" if st == "bike" else "spare"}"]'); pg.wait_for_timeout(60)
    eng = pg.inner_text('#review-engine')
    check('Review: time to spare is 13 next, at the same box and ball; just made it stays at 11', 'up to 20 in × 13' in eng and 'up to 20 lb × 13' in eng and '11 cal again' in eng, eng); pg.query_selector('#review-engine').scroll_into_view_if_needed(); shot(pg, 'eng-review')
    pg.click('#save-session'); pg.wait_for_selector('#summary-done', timeout=15000)
    ses = store(pg, 'm.getSessions()')
    mine = [x for x in ses if x['sessionId'] == 'lift2' and x['week'] == 8]
    check('saved with 12 Engine minutes', mine and mine[0]['engineMinutes'] == 12 and len(mine[0]['engine']['stations']) == 3, mine and mine[0].get('engine'))
    ctx.close()

    print('Plan tab')
    ctx, pg = fresh('2026-12-23T10:00:00-07:00', DATA)
    pg.evaluate("() => { const t = [...document.querySelectorAll('nav button, nav a, .tabs button')].find(x => /plan/i.test(x.innerText)); t && t.click(); }"); pg.wait_for_timeout(500)
    pg.get_by_text('Sessions', exact=True).first.click(); pg.wait_for_timeout(400)
    for x in pg.query_selector_all('details:not([open]) > summary'): x.click()
    pg.wait_for_timeout(200)
    pg.get_by_text('Lift 2', exact=True).first.click(); pg.wait_for_timeout(300); plan = pg.inner_text('#view'); pg.get_by_text('Lift 3', exact=True).first.click(); pg.wait_for_timeout(300); plan += pg.inner_text('#view')
    check('the plan shows the jumps in inches and the ski stations', 'Box jump' in plan and '36 in' in plan and 'Box step-overs, 20 in × 12' in plan and 'Wall balls, 20 lb × 12' in plan, plan[:500])
    shot(pg, 'plan', True)
    row = pg.evaluate("""() => { const r = [...document.querySelectorAll('.ex-row, .ex, button, [data-ex]')].find(x => /Box jump/.test(x.innerText) && x.innerText.length < 80); if (!r) return false; r.click(); return true; }"""); pg.wait_for_timeout(400)
    check('its own page opens', row); shot(pg, 'jump-page', True)
    ctx.close(); b.close()
check('no page errors', not errors, errors[:5])
server.terminate()
print(f'\n{len(fails)} FAILED' if fails else '\nAll ski tests passed')
sys.exit(1 if fails else 0)
