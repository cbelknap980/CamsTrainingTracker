# cut-off-test.py - v1.39.8, from the daily check of Dec 26: no name or number ends in "..." because it does not fit the
# phone. The records on Session done, the lifts and runs on Progress, the runs done this week and the run list on Runs, a
# message with an Undo, and the image Save image makes. Each is filled with the longest text it gets.
# Phone size (360 x 698), Denver time, made-up numbers. Run: python3 tests/cut-off-test.py   (serves the repo on :8115;
# SHOTS=1 keeps screenshots in tests/shots)
import atexit, datetime, os, subprocess, sys, time
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.path.join(ROOT, 'tests', 'shots'); os.makedirs(SHOTS, exist_ok=True)
KEEP = os.environ.get('SHOTS') == '1'
PORT = 8115
BASE = f'http://localhost:{PORT}/'
server = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT)], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
atexit.register(server.terminate)
time.sleep(1)
fails = []
def check(name, cond, info=''):
    print(('  ok   ' if cond else '  FAIL ') + name + ('' if cond else f'  -> {info}'))
    if not cond: fails.append(name)

# two lift days a week apart (the second one with records on the longest names) and four runs, two of them this week
DATA = """() => import('./js/store.js').then(async m => {
  await m.setPairTotals('none'); await m.saveSettings({ startDate: '2026-11-16', bodyweightLb: 165 });
  const L = { back_squat: [205, 5], rdl: [200, 6], weighted_pullup: [35, 5], strict_press: [100, 6], incline_db_press: [120, 9], oh_tri_ext: [100, 10] };
  const t = {}; for (const [id, [weight, reps]] of Object.entries(L)) t[id] = { weight, reps, stall: 0, source: 'engine', updated: '2026-12-23T18:00:00.000Z' };
  await m.setTargets(t);
  for (const [day, week, less] of [['2026-12-14', 5, 10], ['2026-12-23', 6, 0]]) {
    const sets = Object.entries(L).flatMap(([id, [weight, reps]]) => [1, 2, 3].map(i => ({ exerciseId: id, name: id, setIndex: i, weight: weight - less, reps, rpe: 8, done: true, skipped: false, ramp: false })));
    await m.putSession({ id: day, sessionId: 'lift1', sessionName: 'Lift 1: Legs', logName: 'Lift 1', date: day, week, startedAt: `${day}T16:00:00.000Z`, endedAt: `${day}T17:00:00.000Z`, status: 'complete', actualSeconds: 3600, plannedSeconds: 3600, sets, whatChanged: [], trims: [],
      e1rms: { back_squat: 240 - less, rdl: 240 - less, weighted_pullup: 235 - less, strict_press: 120 - less }, prs: [] });
  }
  const run = (id, type, planId, date, week, distance, minutes, hr, x = {}) => m.putRun({ id, garminId: id, source: 'garmin', type, planId, date, week, distance, minutes, pace: Math.round(minutes / distance * 100) / 100, hr, notes: '', ...x });
  await run('a', 'Long run', 'run2', '2026-11-22', 1, 3.66, 36.33, 160);
  await run('b', 'Intervals', 'run1', '2026-11-26', 2, 3.52, 38.2, 150, { fastReps: 5, fastSeconds: 600, fastPace: 7.38 });
  await run('c', 'Intervals', 'run1', '2026-12-22', 6, 2.82, 29.1, 163, { fastReps: 5, fastSeconds: 600, fastPace: 7.32 });
  await run('d', 'Long run', 'run2', '2026-12-26', 6, 2.61, 32.5, 163);
})"""
# what a person would read as cut off: text that ends in "..." (one line with no room), and a page wider than the phone
DOTS = """() => { const out = [];
  for (const e of document.querySelectorAll('#view *, #modal *, #toast, #toast *')) if (e.clientWidth && getComputedStyle(e).textOverflow === 'ellipsis' && e.scrollWidth > e.clientWidth + 1) out.push(e.innerText.trim());
  if (document.documentElement.scrollWidth > innerWidth + 1) out.push('page wider than the phone');
  return [...new Set(out)]; }"""
LINES = """q => [...document.querySelectorAll(q)].map(e => { const r = document.createRange(); r.selectNodeContents(e); return [e.innerText, new Set([...r.getClientRects()].filter(b => b.width).map(b => Math.round(b.top))).size]; })"""

with sync_playwright() as p:
    chrome = os.environ.get('CHROME_PATH') or next((c for c in ('/usr/bin/google-chrome', '/opt/pw-browsers/chromium') if os.path.exists(c)), None)
    b = p.chromium.launch(executable_path=chrome, args=['--no-sandbox'])
    errors = []
    ctx = b.new_context(viewport={'width': 360, 'height': 698}, reduced_motion='reduce', device_scale_factor=2, is_mobile=True, has_touch=True, timezone_id='America/Denver', locale='en-US', service_workers='block')
    pg = ctx.new_page(); pg.on('pageerror', lambda e: errors.append(str(e)))
    pg.clock.install(time=datetime.datetime.fromisoformat('2026-12-26T12:30:00-07:00'))
    HOME = '#today-card, #catchup-card, #moved-run-card'
    pg.goto(BASE); pg.wait_for_selector(HOME); pg.evaluate(DATA); pg.reload(); pg.wait_for_selector(HOME); pg.wait_for_timeout(200)
    def tab(v): pg.click(f'[data-view="{v}"]:visible'); pg.wait_for_timeout(300)
    def shot(name):
        if KEEP: pg.screenshot(path=os.path.join(SHOTS, f'cut-off-{name}.png'), full_page=True)
    check('Home: nothing cut off', pg.evaluate(DOTS) == [], pg.evaluate(DOTS))

    print('Progress')
    tab('progress'); shot('progress')
    names, says = pg.evaluate(LINES, '.fold-name b'), pg.evaluate(LINES, '.fold-change')
    check('the long names are there (Romanian deadlift, Weighted pull-up)', {'Romanian deadlift', 'Weighted pull-up'} <= {n for n, _ in names}, names)
    check('no name or line under it is cut', pg.evaluate(DOTS) == [], pg.evaluate(DOTS))
    check('... and each still fits on one line, so the list is no longer', all(n == 1 for _, n in names + says if _), (names, says))
    lefts = pg.evaluate("() => [...new Set([...document.querySelectorAll('.fold-head .spark')].map(e => Math.round(e.getBoundingClientRect().left)))]")
    check('the small charts stand in one column', len(lefts) == 1, lefts)

    print('Runs')
    tab('runs'); shot('runs')
    check('nothing cut off', pg.evaluate(DOTS) == [], pg.evaluate(DOTS))
    week = pg.inner_text('#runs-week')
    check('a run done this week shows its pace (it ended in "10:...")', '2.82 mi · 29:06 · 10:19/mi' in week, week)
    check('the long run keeps its name beside "A bit short · HR high"', 'Long easy run' in week and 'A bit short · HR high' in week, week)
    over = pg.evaluate("() => [...document.querySelectorAll('.run-fold, .run-item')].filter(r => [...r.querySelectorAll('.run-check, .run-type, .run-name')].some((e, i, a) => a.some(o => o !== e && (([x, y]) => x.left < y.right - 1 && y.left < x.right - 1 && x.top < y.bottom - 1 && y.top < x.bottom - 1)([e.getBoundingClientRect(), o.getBoundingClientRect()])))).map(r => r.innerText)")
    check('names and tags do not overlap', over == [], over)

    print('A message with an Undo')
    for msg in ['Overhead triceps extension: next time 100 lb × 12', 'Goal saved: Romanian deadlift 255 lb × 5', 'Deleted Lift 3: Full body, Wed, Dec 23']:
        pg.evaluate("m => import('./js/ui.js').then(u => u.toast(m, 60000, { action: 'Undo', onAction() {} }))", msg); pg.wait_for_timeout(300)
        box = pg.locator('#toast').bounding_box()
        check(f'"{msg}" is whole and on the screen', pg.evaluate(DOTS) == [] and box['x'] >= 0 and box['x'] + box['width'] <= 360 and pg.is_visible('#toast-action'), (pg.evaluate(DOTS), box))
    shot('toast')

    print('The records after a workout')
    PRS = [{'exerciseId': 'oh_tri_ext', 'name': 'Overhead triceps extension', 'kind': 'e1rm', 'value': 240, 'prev': 235}, {'exerciseId': 'incline_db_press', 'name': 'Incline dumbbell press', 'kind': 'e1rm', 'value': 160, 'prev': 155}]
    pg.evaluate("""async prs => { const [lg, st, d] = await Promise.all([import('./js/logger.js'), import('./js/store.js'), import('./js/data.js')]); const D = await d.loadData(), s = (await st.getSessions()).find(x => x.id === '2026-12-23');
      document.querySelector('#toast').hidden = true; lg.renderSummary(document.querySelector('#view'), { ...s, prs }, { onDone() {}, onRate() {}, plan: D.plan, rules: D.rules }); }""", PRS)
    pg.wait_for_timeout(200); shot('records')
    rec = pg.inner_text('.pr-rows')
    check('the names are whole', 'Overhead triceps extension' in rec and 'Incline dumbbell press' in rec and pg.evaluate(DOTS) == [], (rec, pg.evaluate(DOTS)))

    print('The image')
    drawn = pg.evaluate("""async prs => { const f = CanvasRenderingContext2D.prototype.fillText, t = []; CanvasRenderingContext2D.prototype.fillText = function (x, ...a) { t.push(String(x)); return f.call(this, x, ...a); };
      const [sc, st] = await Promise.all([import('./js/share-card.js'), import('./js/store.js')]); const s = (await st.getSessions()).find(x => x.id === '2026-12-23'); await sc.drawShareCard({ ...s, prs }, { prev: null, rings: [], weekLabel: 'Week 6' });
      CanvasRenderingContext2D.prototype.fillText = f; return t; }""", PRS)
    check('the names are whole there too', 'Overhead triceps extension' in drawn and 'Incline dumbbell press' in drawn and not [t for t in drawn if t.endswith('…')], drawn)
    ctx.close(); b.close()
check('no page errors', not errors, errors[:5])
print(f'\n{len(fails)} FAILED' if fails else '\nAll cut-off tests passed')
sys.exit(1 if fails else 0)
