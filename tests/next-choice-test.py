# next-choice-test.py - v1.41.0 (Cameron, Dec 27: "at the end of workout summery it asks if we should keep or hold weight or
# reps. Add this into the logic for the plan... I could probably go up in weight for front squat"): a Friday lift is saved
# from Review; Session done asks go up or hold, the plan's choice already on. A tap is the next target: Home, the saved
# session and the next workout's start page follow it. The Engine asks too, with the box and the ball. A computer that
# only views the phone gets the lines without buttons. Phone size (360 x 698), Denver time, made-up numbers.
# Run: python3 tests/next-choice-test.py   (serves the repo on :8118; SHOTS=1 keeps screenshots in tests/shots)
import atexit, datetime, os, subprocess, sys, time
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.path.join(ROOT, 'tests', 'shots'); os.makedirs(SHOTS, exist_ok=True)
KEEP = os.environ.get('SHOTS') == '1'
PORT = 8118
BASE = f'http://localhost:{PORT}/'
server = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT)], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
atexit.register(server.terminate)
time.sleep(1)
fails = []
def check(name, cond, info=''):
    print(('  ok   ' if cond else '  FAIL ') + name + ('' if cond else f'  -> {info}'))
    if not cond: fails.append(name)

BEFORE = """() => import('./js/store.js').then(async m => {
  await m.setPairTotals('none'); await m.saveSettings({ startDate: '2026-11-16', bodyweightLb: 165 });
  const L = { power_clean: [165, 2], front_squat: [160, 5], lateral_raise: [30, 14], push_press: [115, 5], db_row: [60, 9], machine_preacher_curl: [55, 10], rope_pushdown: [90, 11], calf_raise: [105, 13],
    back_squat: [210, 5], rdl: [200, 7], bss: [50, 13], leg_curl: [105, 8], curl: [60, 12], oh_tri_ext: [100, 12] }, t = {};
  for (const [id, [weight, reps]] of Object.entries(L)) t[id] = { weight, reps, stall: 0, source: 'engine', updated: '2026-12-18T18:00:00.000Z' };
  await m.setTargets(t);
})"""
# Lift 3 at its targets, all Solid; the front squat 160 x 5, 165 x 6, 165 x 5 with only the 6 rated
DRAFT = """([start, end]) => Promise.all([import('./js/builder.js'), import('./js/store.js'), import('./js/data.js')]).then(async ([b, st, d]) => {
  const D = await d.loadData(), settings = await st.getSettings(), targets = await st.getTargets();
  const tl = b.buildTimeline({ plan: D.plan, rules: D.rules, settings, sessionId: 'lift3', week: d.weekNumber(new Date(start), settings.startDate), targets });
  let q = 0;
  const sets = tl.steps.filter(s => s.kind === 'set' && s.exerciseId && !s.ramp && !s.extra).map(s => {
    const o = { exerciseId: s.exerciseId, name: s.name, setIndex: s.setIndex, round: s.round, ramp: false, holdSeconds: s.holdSeconds, perSide: s.perSide, repRange: s.repRange, target: { ...(s.target || {}) }, blockId: s.blockId,
      weight: s.target && s.target.weight != null ? s.target.weight : null, reps: s.holdSeconds || (s.target && s.target.reps) || 5, ...(s.exerciseId === 'box_jump' ? { height: 36 } : {}), rpe: 8, done: true, skipped: false };
    if (s.exerciseId === 'front_squat') { q += 1; if (q > 1) o.weight = 165; if (q === 2) o.reps = 6; else o.unconfirmed = true; }
    return o; });
  await st.setPendingReview({ timeline: tl, status: 'complete', startedAt: start, endedAt: end, actualSeconds: 3600, pausedSeconds: 0, gymSeconds: 3600, plannedSeconds: tl.plannedSeconds, trims: [], livePrs: [], engineMinutes: 12, sets, recordId: 'ses_lift3',
    engine: { minutes: 12, week: 6, stations: [['bike', { cal: 11 }, null], ['step_over', { reps: 12 }, 'spare'], ['wall_ball', { reps: 12 }, 'made']].map(([id, target, result]) => ({ id, target, result, rounds: 4, planned: 4 })) } });
})"""
STORE = "f => import('./js/store.js').then(m => m[f]())"
# the buttons' numbers and labels stay on one line inside the button, and the page inside the phone
FITS = """() => [...document.querySelectorAll('.next-opts button')].filter(b => b.getClientRects().length && [...b.children].some(c => c.getBoundingClientRect().width > b.clientWidth + 0.5)).map(b => b.innerText).concat(document.documentElement.scrollWidth > innerWidth + 1 ? ['page wider than the phone'] : [])"""
opts = lambda pg, id, root='': [t.strip() for t in pg.locator(f'{root} [data-next="{id}"] .next-opts button').all_text_contents()]
on = lambda pg, id, root='': pg.locator(f'{root} [data-next="{id}"] .next-opts button.on b').text_content()

with sync_playwright() as p:
    chrome = os.environ.get('CHROME_PATH') or next((c for c in ('/usr/bin/google-chrome', '/opt/pw-browsers/chromium') if os.path.exists(c)), None)
    b = p.chromium.launch(executable_path=chrome, args=['--no-sandbox'])
    errors = []
    ctx = b.new_context(viewport={'width': 360, 'height': 698}, reduced_motion='reduce', device_scale_factor=2, is_mobile=True, has_touch=True, timezone_id='America/Denver', service_workers='block')
    pg = ctx.new_page(); pg.on('pageerror', lambda e: errors.append(str(e)))
    def shot(name):
        if KEEP: pg.screenshot(path=os.path.join(SHOTS, f'next-{name}.png'), full_page=True)
    pg.clock.install(time=datetime.datetime.fromisoformat('2026-12-25T12:30:00-07:00'))
    pg.goto(BASE); pg.wait_for_selector('.card.accent h1')
    pg.evaluate(BEFORE); pg.evaluate(DRAFT, ['2026-12-25T18:00:00.000Z', '2026-12-25T19:00:00.000Z'])
    pg.reload(); pg.wait_for_selector('#save-session')

    print('Session done asks')
    pg.click('#save-session'); pg.wait_for_selector('.next-row')
    check('it asks under the numbers, before Done', pg.locator('#next-part h2').inner_text() == 'Next time: go up or hold?' and pg.evaluate("() => !!(document.querySelector('#done-card').compareDocumentPosition(document.querySelector('#next-part')) & 4) && !!(document.querySelector('#next-part').compareDocumentPosition(document.querySelector('#summary-done')) & 4)"))
    check('front squat, 160 x 5 / 165 x 6, 5: hold, a rep or 5 lb, and the plan\'s 170 × 5 is on', opts(pg, 'front_squat') == ['165 × 5Hold', '165 × 6+1 rep', '170 × 5+5 lbPlan'] and on(pg, 'front_squat') == '170 × 5' and '160 × 5 / 165 × 6, 5' in pg.inner_text('[data-next="front_squat"]'), opts(pg, 'front_squat'))
    check('main lifts are open, the smaller lifts and the Engine are one line each', pg.locator('.next-row:visible').count() == 4 and 'smaller lifts' in pg.inner_text('#next-small summary') and pg.inner_text('#next-engine summary').startswith('Engine'), pg.inner_text('#next-part'))
    pg.click('#next-small summary'); pg.click('#next-engine summary'); pg.wait_for_timeout(150)
    check('every button fits at 360 px', pg.evaluate(FITS) == [], pg.evaluate(FITS)); shot('done')
    check('the Engine names the box and the ball', opts(pg, 'step_over') == ['20 in × 12Hold', '20 in × 13+1 repPlan', '24 in × 10+4 in'] and opts(pg, 'wall_ball') == ['20 lb × 12HoldPlan', '20 lb × 13+1 rep'], (opts(pg, 'step_over'), opts(pg, 'wall_ball')))
    before = pg.evaluate(STORE, 'getTargets')
    check('nothing is written until he taps', before['front_squat']['weight'] == 170 and before['front_squat']['source'] == 'engine')

    print('A tap is the next target')
    pg.click('[data-next="front_squat"] [data-label="+1 rep"]'); pg.wait_for_selector('[data-next="front_squat"] [data-label="+1 rep"].on')
    pg.click('[data-next="step_over"] [data-label="+4 in"]'); pg.wait_for_selector('[data-next="step_over"] [data-label="+4 in"].on')
    pg.click('[data-next="db_row"] [data-label="Hold"]'); pg.wait_for_selector('[data-next="db_row"] [data-label="Hold"].on')
    t = pg.evaluate(STORE, 'getTargets'); rec = pg.evaluate(STORE, 'getSessions')[0]
    check('front squat 165 x 6 and row 60 x 9 are his, the rest are the plan\'s', (t['front_squat']['weight'], t['front_squat']['reps'], t['front_squat']['source']) == (165, 6, 'you') and (t['db_row']['weight'], t['db_row']['reps']) == (60, 9) and t['push_press'] == before['push_press'], (t['front_squat'], t['db_row']))
    check('the session keeps his picks', set(rec['picks']) == {'front_squat', 'db_row'} and next(s for s in rec['engine']['stations'] if s['id'] == 'step_over')['pick'] == {'reps': 10, 'size': 24} and any('You picked 165 lb x 6' in l['text'] for l in rec['whatChanged']), rec.get('picks'))
    check('it says so, with what the plan said', 'Your pick. The plan said 170 × 5' in pg.inner_text('[data-next="front_squat"]'), pg.inner_text('[data-next="front_squat"]'))
    check('both folds stayed open', pg.locator('.next-fold[open]').count() == 2)

    print('Home, the saved session and the next workout follow it')
    pg.click('#summary-done'); pg.wait_for_selector('.next-row')
    check('Home has the same card for the last workout', on(pg, 'front_squat') == '165 × 6' and 'After Lift 3' in pg.inner_text('#next-part'), pg.inner_text('#next-part')[:200])
    check('Main lifts: 165, set by you', '165' in pg.inner_text('#next-targets') and 'set by you' in pg.inner_text('#next-targets').lower(), pg.inner_text('#next-targets'))
    pg.click('[data-next="front_squat"] [data-label="Hold"]'); pg.wait_for_timeout(300)
    check('changed there, Main lifts follows at once', pg.evaluate(STORE, 'getTargets')['front_squat']['reps'] == 5 and pg.locator('#next-targets').count() == 1)
    pg.click('[data-view="progress"]:visible'); pg.wait_for_selector('#progress-mode'); pg.click('#progress-mode [data-mode="sessions"]'); pg.wait_for_selector('.list-item'); pg.locator('.list-item').first.click(); pg.wait_for_selector('#modal .next-row')
    check('the session in Progress shows it too', on(pg, 'front_squat', '#modal') == '165 × 5' and on(pg, 'step_over', '#modal') == '24 in × 10', on(pg, 'front_squat', '#modal')); shot('session')
    pg.click('#modal [data-next="front_squat"] [data-plan="1"]'); pg.wait_for_selector('#modal [data-next="front_squat"] [data-plan="1"].on')
    t = pg.evaluate(STORE, 'getTargets')['front_squat']
    check('the plan\'s choice puts the plan\'s target back', (t['weight'], t['reps'], t['source']) == (170, 5, 'engine'), t)
    # a rating given here, then the session opened again from the same list: a pick must not put the old copy back
    RATED = "() => import('./js/store.js').then(async m => { const r = (await m.getSessions())[0]; return [r.sets.filter(x => x.unconfirmed).length, r.sets.filter(x => x.exerciseId === 'front_squat').map(x => x.rpe)]; })"
    was = pg.evaluate(RATED)
    pg.locator('#modal .rate-btn').last.click(); pg.wait_for_selector('#rate-sheet .effort-chip'); pg.locator('#rate-sheet .effort-chip').first.click(); pg.click('#rate-save'); pg.wait_for_selector('#modal .next-row'); pg.wait_for_timeout(300)
    rated = pg.evaluate(RATED)
    pg.locator('#modal button', has_text='Close').last.click(); pg.wait_for_timeout(300); pg.locator('.list-item').first.click(); pg.wait_for_selector('#modal .next-row')
    pg.locator('#modal [data-next="front_squat"] [data-label="Hold"]').click(); pg.wait_for_timeout(400)
    check('a rating given in Progress stays when he picks after it', rated[0] < was[0] and pg.evaluate(RATED) == rated, (was, rated, pg.evaluate(RATED)))
    pg.click('#modal [data-next="front_squat"] [data-plan="1"]'); pg.wait_for_timeout(300)
    pg.click('#modal >> text=Close')
    pg.click('[data-view="plan"]:visible'); pg.wait_for_selector('#plan-seg'); pg.click('#plan-seg [data-pane="sessions"]'); pg.wait_for_timeout(200); pg.click('#plan-chips [data-pick="lift2"]'); pg.wait_for_timeout(200)
    txt = pg.inner_text('#view').replace('\u00a0', ' ')
    check('Plan: the 24 in box next week, what he did last, and the weeks ahead', 'Box step-overs, 24 in × 10' in txt and 'Last 20 in × 12 · up to 24 in × 11 in week 8' in txt and 'Wall balls, 20 lb × 12' in txt, txt[txt.find('Engine'):][:500]); shot('plan')
    pg.clock.set_fixed_time(datetime.datetime.fromisoformat('2026-12-30T17:00:00-07:00'))
    pg.goto(BASE); pg.wait_for_selector('#today-card'); pg.click('#today-card .btn.primary'); pg.wait_for_selector('#start-workout')
    txt = pg.inner_text('#view')
    check('the start page asks for the 24 in box and says last time', 'Box step-overs, 24 in × 10' in txt and 'last 20 in × 12' in txt, txt[txt.find('Engine'):][:400]); shot('start')

    print('A computer that only views the phone')
    pg.evaluate("() => import('./js/store.js').then(m => m.kvSet('sync', { role: 'viewer', repo: 'x/y', token: 't' }))")
    pg.goto(BASE); pg.wait_for_selector('#next-part li', timeout=20000)
    check('the lines, no buttons', pg.locator('.next-opts').count() == 0 and 'What changed' in pg.inner_text('#next-part'), pg.inner_text('#next-part')[:200])
    check('no page errors', not errors, errors)
    b.close()
server.terminate()
print(f'\n{len(fails)} FAILED: {fails}' if fails else '\nAll next-choice checks passed')
sys.exit(1 if fails else 0)
