# engine-test.py - v1.29.0 Engine targets (Cameron, Dec 9 2026: "For engine, we don't have targets outside of row.
# Fix."). Every station names its target in the workout, Review asks how each station went, the answer sets the next
# target (start page, Plan, the workout), a saved session's Engine can be changed from Progress, and the one-time fix
# fills in his Dec 9 Engine. Phone size (360 x 698), Denver time, made-up numbers except the Dec 9 Engine he told us.
# Run: python3 tests/engine-test.py   (serves the repo on :8102; SHOTS=1 keeps screenshots in tests/shots)
import os, subprocess, sys, time, datetime
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.path.join(ROOT, 'tests', 'shots'); os.makedirs(SHOTS, exist_ok=True)
KEEP = os.environ.get('SHOTS') == '1'
PORT = 8102
BASE = f'http://localhost:{PORT}/'
server = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT)], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
fails = []
def check(name, cond, info=''):
    print(('  ok   ' if cond else '  FAIL ') + name + ('' if cond else f'  -> {info}'))
    if not cond: fails.append(name)
def shot(pg, name, full=False):
    if KEEP: pg.screenshot(path=f'{SHOTS}/engine-{name}.png', full_page=full)

STUB = "window.SpeechSynthesisUtterance = function (t) { this.text = t; }; Object.defineProperty(window, 'speechSynthesis', { value: { cancel() {}, speak() {} }, configurable: true });"

# A finished Lift 2 waiting on Review: every Engine minute done, no lift sets (they have their own tests).
DRAFT = """([start, end, recordId, week]) => Promise.all([import('./js/builder.js'), import('./js/store.js'), import('./js/data.js'), import('./js/engine.js')]).then(async ([b, st, d, e]) => {
  const D = await d.loadData();
  const settings = await st.getSettings();
  const engine = e.engineTargets({ plan: D.plan, rules: D.rules, sessions: await st.getSessions(), week });
  const tl = b.buildTimeline({ plan: D.plan, rules: D.rules, settings, sessionId: 'lift2', week, targets: {}, engine });
  tl.steps.forEach(s => { if (s.blockType === 'emom') { s.done = true; s.actualSeconds = 60; } });
  const eng = e.engineDraft(tl.steps, week);
  await st.setPendingReview({ timeline: tl, status: 'complete', startedAt: start, endedAt: end, actualSeconds: 3400, pausedSeconds: 0, gymSeconds: 3400,
    plannedSeconds: tl.plannedSeconds, trims: [], livePrs: [], engineMinutes: eng.minutes, sets: [], recordId, engine: eng });
  return eng;
})"""

def session(pg, id):
    return pg.evaluate("id => import('./js/store.js').then(m => m.getSession(id))", id)
def station(pg, id):
    return pg.locator(f'#review-engine .eng-st[data-station="{id}"]')

try:
  with sync_playwright() as p:
    chrome = os.environ.get('CHROME_PATH') or next((c for c in ('/usr/bin/google-chrome', '/opt/pw-browsers/chromium') if os.path.exists(c)), None)
    browser = p.chromium.launch(executable_path=chrome, headless=True, args=['--no-sandbox'])
    errors = []

    print('One-time fix: his Dec 9 Engine')
    ctx = browser.new_context(viewport={'width': 360, 'height': 698}, reduced_motion='reduce', is_mobile=True, has_touch=True, timezone_id='America/Denver')
    pg = ctx.new_page(); pg.on('pageerror', lambda e: errors.append(str(e)))
    pg.add_init_script(STUB)
    pg.clock.install(time=datetime.datetime.fromisoformat('2026-12-15T17:00:00-07:00'))   # Tuesday of week 5
    pg.goto(BASE); pg.wait_for_selector('#today-card')
    old = {'app': 'CamsTrainingTracker', 'appVersion': '1.28.1', 'pairTotals': 'none', 'settings': {'startDate': '2026-11-16', 'bodyweightLb': 165},
           'targets': {}, 'runs': [], 'sessions': [
             {'id': 'ses_dec9', 'sessionId': 'lift2', 'sessionName': 'Lift 2: Upper', 'logName': 'Lift 2 - Upper', 'week': 4, 'date': '2026-12-09',
              'startedAt': '2026-12-10T04:14:08.345Z', 'endedAt': '2026-12-10T05:11:22.666Z', 'plannedSeconds': 3517, 'actualSeconds': 3434, 'pausedSeconds': 0,
              'trims': [], 'status': 'complete', 'engineMinutes': 12, 'sets': [], 'whatChanged': [], 'e1rms': {}, 'prs': []}]}
    pg.evaluate("b => import('./js/store.js').then(m => m.importAll(b))", old)
    pg.reload(); pg.wait_for_selector('#today-card'); pg.wait_for_timeout(300)
    rec = session(pg, 'ses_dec9')
    eng = rec.get('engine') or {}
    check('his Dec 9 Lift 2 has the Engine he told us: row 15, 14, 14, 12; bell 35; sled 90', [s['id'] for s in eng.get('stations', [])] == ['row', 'kb_swing', 'sled'] and eng['stations'][0]['values'] == [15, 14, 14, 12] and eng['stations'][1]['weight'] == 35 and eng['stations'][2]['weight'] == 90, eng)

    pg.click('#tabs .tab[data-view="plan"]'); pg.wait_for_selector('#plan-seg')
    pg.click('#plan-seg [data-pane="sessions"]'); pg.wait_for_timeout(250)
    pg.click('#plan-chips [data-pick="lift2"]'); pg.wait_for_timeout(250)
    txt = pg.locator('#view').inner_text()
    check('Plan (week 5): Echo bike 11 cal, kettlebell 40 lb × 12 (35 on Dec 9 with no word: the smallest step), leg raises × 8 + 5 slam balls (20 lb)', 'Minute 1: Echo bike, 11 cal' in txt and 'Minute 2: Kettlebell swings, 40 lb × 12' in txt and 'Last 35 lb × 12' in txt.replace('\u00a0', ' ') and 'Minute 3: Leg raises × 8 + 5 slam balls (20 lb)' in txt, txt[txt.find('Engine'):txt.find('Engine') + 400])
    shot(pg, 'plan-week5', True)
    ctx.close()

    print('Review: how each station went sets its next target')
    ctx = browser.new_context(viewport={'width': 360, 'height': 698}, reduced_motion='reduce', is_mobile=True, has_touch=True, timezone_id='America/Denver')
    pg = ctx.new_page(); pg.on('pageerror', lambda e: errors.append(str(e)))
    pg.add_init_script(STUB)
    pg.clock.install(time=datetime.datetime.fromisoformat('2026-12-09T19:30:00-07:00'))   # Wednesday of week 4
    pg.goto(BASE); pg.wait_for_selector('#today-card')
    pg.evaluate("b => import('./js/store.js').then(m => m.importAll(b))", {'app': 'CamsTrainingTracker', 'appVersion': '1.29.0', 'pairTotals': 'none', 'settings': {'startDate': '2026-11-16', 'bodyweightLb': 170}, 'targets': {}, 'sessions': [], 'runs': []})
    pg.reload(); pg.wait_for_selector('#today-card')
    d = pg.evaluate(DRAFT, ['2026-12-10T01:30:00.000Z', '2026-12-10T02:30:00.000Z', 'ses_eng1', 4])
    check('the draft has each station with its target and 4 rounds', [f"{s['id']}:{s['rounds']}" for s in d['stations']] == ['row:4', 'kb_swing:4', 'sled:4'] and d['stations'][0]['target'] == {'cal': 14}, d)
    pg.reload(); pg.wait_for_selector('#review-engine')
    card = pg.locator('#review-engine')
    check('Review: an Engine card with the three stations, their targets, and 3 to answer', card.locator('.eng-st').count() == 3 and 'Row, 14 cal' in card.inner_text() and 'Kettlebell swings, 35 lb × 12' in card.inner_text() and 'Sled push, 90 lb, 2 lengths' in card.inner_text() and '3 to answer' in card.inner_text(), card.inner_text()[:400])
    check('unanswered with every round done: it says the smallest step it takes if left blank', station(pg, 'row').locator('.eng-next').inner_text() == 'Next time: up to 15 cal if left blank', station(pg, 'row').locator('.eng-next').inner_text())
    check('the bell and the sled load are filled in with the target', station(pg, 'kb_swing').locator('input.eng-weight-in').input_value() == '35' and station(pg, 'sled').locator('input.eng-weight-in').input_value() == '90')
    card.scroll_into_view_if_needed(); shot(pg, 'review-empty')

    station(pg, 'row').locator('[data-choice="spare"]').click(); pg.wait_for_timeout(100)
    check('Row, Time to spare: up to 15 cal (no rower week left since v1.38.0)', station(pg, 'row').locator('.eng-next').inner_text() == 'Next time: up to 15 cal' and 'on' in station(pg, 'row').locator('[data-choice="spare"]').get_attribute('class'), station(pg, 'row').locator('.eng-next').inner_text())
    kb = station(pg, 'kb_swing')
    kb.locator('[data-choice="missed"]').click(); pg.wait_for_timeout(100)
    kb = station(pg, 'kb_swing')
    check('Kettlebell, Missed some: four round boxes with 12 in each', kb.locator('.eng-round input').count() == 4 and all(kb.locator('.eng-round input').nth(i).input_value() == '12' for i in range(4)))
    kb.locator('.eng-round input').nth(2).fill('10'); kb.locator('.eng-round input').nth(2).dispatch_event('change'); pg.wait_for_timeout(80)
    station(pg, 'kb_swing').locator('.eng-round input').nth(3).fill('9'); station(pg, 'kb_swing').locator('.eng-round input').nth(3).dispatch_event('change'); pg.wait_for_timeout(80)
    check('short in two rounds: down to the 30 lb bell in week 5', station(pg, 'kb_swing').locator('.eng-next').inner_text() == 'Week 5: down to 30 lb × 12', station(pg, 'kb_swing').locator('.eng-next').inner_text())
    station(pg, 'kb_swing').locator('.eng-round input').nth(0).fill('13.5'); station(pg, 'kb_swing').locator('.eng-round input').nth(0).dispatch_event('change'); pg.wait_for_timeout(80)
    check('half a rep is refused and the box goes back', station(pg, 'kb_swing').locator('.eng-round input').nth(0).input_value() == '12' and 'Whole numbers only' in station(pg, 'kb_swing').locator('.eng-refused').inner_text(), station(pg, 'kb_swing').inner_text())
    sled = station(pg, 'sled')
    sled.locator('input.eng-weight-in').fill('200'); sled.locator('input.eng-weight-in').dispatch_event('change'); pg.wait_for_timeout(80)
    sled = station(pg, 'sled')
    sled.locator('[data-choice="spare"]').click(); pg.wait_for_timeout(80)
    sled = station(pg, 'sled')
    check('a sled load far off the target is flagged and does not count yet', sled.locator('.eng-flag').count() == 1 and '110 lb off' in sled.locator('.eng-flag').inner_text() and 'a number needs a look' in sled.locator('.eng-next').inner_text(), sled.inner_text())
    shot(pg, 'review-flag')
    sled.locator('[data-number-ok]').click(); pg.wait_for_timeout(80)
    check("It's right: the flag goes and 200 lb with time to spare goes to 210", station(pg, 'sled').locator('.eng-flag').count() == 0 and station(pg, 'sled').locator('.eng-next').inner_text() == 'Next time: up to 210 lb, 2 lengths', station(pg, 'sled').locator('.eng-next').inner_text())
    check('all answered', '✓ Logged' in card.inner_text() and 'all answered' in card.inner_text())
    card.scroll_into_view_if_needed(); shot(pg, 'review-answered')
    pg.reload(); pg.wait_for_selector('#review-engine')
    check('answers are kept with the review across a reload', 'on' in (station(pg, 'row').locator('[data-choice="spare"]').get_attribute('class') or '') and station(pg, 'kb_swing').locator('.eng-round input').nth(3).input_value() == '9' and station(pg, 'sled').locator('input.eng-weight-in').input_value() == '200')
    pg.click('#save-session'); pg.wait_for_selector('#done-card')
    rec = session(pg, 'ses_eng1')
    st = {s['id']: s for s in rec['engine']['stations']}
    check('saved on the session: row spare, kettlebell missed 12, 12, 10, 9, sled 200 confirmed', st['row']['result'] == 'spare' and st['kb_swing']['values'] == [12, 12, 10, 9] and st['sled']['weight'] == 200 and st['sled'].get('numberOk') is True, rec['engine'])
    pg.wait_for_selector('#engine-lines')
    lines = pg.locator('#engine-lines li').all_inner_texts()
    check('Session done lists the stations that do not come round again', len(lines) == 2 and lines[0] == 'Row: 14 cal. Time to spare every round, so up to 15 cal.' and lines[1].startswith('Sled push: 200 lb'), lines)
    asked = pg.locator('[data-next="kb_swing"] .next-opts button').all_text_contents()
    check('v1.41.0: and asks about the kettlebell, which does: 30 lb is the plan\'s, down a bell after two short rounds', pg.locator('[data-next="kb_swing"] button.on').text_content() == '30 lb × 12−5 lbPlan' and len(asked) >= 2, asked)
    pg.locator('#engine-lines').scroll_into_view_if_needed(); shot(pg, 'done-lines')

    print('Next week: the start page and the workout use the new targets')
    pg.clock.set_fixed_time(datetime.datetime.fromisoformat('2026-12-16T17:00:00-07:00'))   # Wednesday of week 5
    pg.goto(BASE); pg.wait_for_selector('#today-card')
    pg.click('#today-card .btn.primary'); pg.wait_for_selector('#start-workout')
    eng_block = pg.locator('.pre-block', has_text='Engine')
    t = eng_block.inner_text()
    check('start page: the Engine lists Echo bike 11 cal, the 30 lb bell, leg raises 8, each 4 rounds', 'Echo bike, 11 cal' in t and 'Kettlebell swings, 30 lb × 12' in t and 'Leg raises × 8 + 5 slam balls (20 lb)' in t and t.count('4 rounds') == 3, t)
    eng_block.scroll_into_view_if_needed(); shot(pg, 'start-page')
    steps = pg.evaluate("""() => Promise.all([import('./js/builder.js'), import('./js/store.js'), import('./js/data.js'), import('./js/engine.js')]).then(async ([b, st, d, e]) => {
      const D = await d.loadData(); const settings = await st.getSettings();
      const engine = e.engineTargets({ plan: D.plan, rules: D.rules, sessions: await st.getSessions(), week: 6 });
      const tl = b.buildTimeline({ plan: D.plan, rules: D.rules, settings, sessionId: 'lift2', week: 4, targets: {}, engine });
      return tl.steps.filter(s => s.blockType === 'emom' || /engine/.test(s.name)).slice(0, 4).map(s => [s.name, s.cue]);
    })""")
    check('a rower week\'s workout: row 15 cal and the sled at 210 lb; the set-up says to grab the 30 lb bell and load 210', steps[1][0] == 'Min 1 of 12: Row, 15 cal' and steps[3][0] == 'Min 3 of 12: Sled push, 210 lb, 2 lengths' and steps[0][1] == 'Grab the 30 lb kettlebell. Load the sled with 210 lb (four 45s, two 10s and two 5s).', steps)

    print('Progress: change a saved Engine')
    pg.goto(BASE); pg.wait_for_selector('#today-card')
    pg.click('#tabs .tab[data-view="progress"]'); pg.wait_for_timeout(300)
    pg.click('#progress-mode [data-mode="sessions"]'); pg.wait_for_timeout(300)
    pg.locator('.list-item', has_text='Lift 2').first.click(); pg.wait_for_selector('.modal #engine-lines')
    check('the session shows its Engine lines and Change the Engine', pg.locator('.modal #engine-lines li').count() == 2 and pg.locator('.modal [data-next="kb_swing"]').count() == 1 and pg.locator('#engine-edit').inner_text() == 'Change the Engine')
    pg.click('#engine-edit'); pg.wait_for_selector('#review-engine')
    station(pg, 'row').locator('[data-choice="made"]').click(); pg.wait_for_timeout(80)
    pg.click('#engine-save'); pg.wait_for_selector('.modal #engine-lines')
    check('changed to Just made it: the row stays 14 cal, and the targets follow', '14 cal again.' in pg.locator('.modal #engine-lines').inner_text(), pg.locator('.modal #engine-lines').inner_text())
    nxt = pg.evaluate("() => Promise.all([import('./js/store.js'), import('./js/data.js'), import('./js/engine.js')]).then(async ([st, d, e]) => { const D = await d.loadData(); return e.engineTargets({ plan: D.plan, rules: D.rules, sessions: await st.getSessions(), week: 6 }).row.target; })")
    check('... week 6 row target is 14 cal again', nxt == {'cal': 14}, nxt)
    check('no page errors', not errors, errors)
    ctx.close()
    browser.close()
finally:
    server.terminate()

print(f'\n{len(fails)} FAILED' if fails else '\nAll engine tests passed')
sys.exit(1 if fails else 0)
