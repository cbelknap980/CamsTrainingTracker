# after-workout-test.py - v1.39.7, from the daily check of Dec 25: the pages after a workout. A finished Lift 3 that the
# timer logged (no efforts picked, box jumps at 36 and 38 in, a few records) is opened on Review, saved, and read back on
# Session done and in Progress: what an unrated set does is said right, a box jump shows its box, PR tags sit inside
# their pill and names break between words only. Then the same Review in week 7, which builds like any other since v1.40.0.
# Phone size (360 x 698), Denver time, made-up numbers. Run: python3 tests/after-workout-test.py   (serves the repo on
# :8114; SHOTS=1 keeps screenshots in tests/shots)
import atexit, datetime, os, re, subprocess, sys, time
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.path.join(ROOT, 'tests', 'shots'); os.makedirs(SHOTS, exist_ok=True)
KEEP = os.environ.get('SHOTS') == '1'
PORT = 8114
BASE = f'http://localhost:{PORT}/'
server = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT)], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
atexit.register(server.terminate)   # also when a check stops the run, or the next one would test the old files
time.sleep(1)
fails = []
def check(name, cond, info=''):
    print(('  ok   ' if cond else '  FAIL ') + name + ('' if cond else f'  -> {info}'))
    if not cond: fails.append(name)

# every work set of the lift at its target, logged by the timer; jumps at 36, 36, 38; last time is a little less, so records fall
DRAFT = """([sessionId, start, end]) => Promise.all([import('./js/builder.js'), import('./js/store.js'), import('./js/data.js')]).then(async ([b, st, d]) => {
  const D = await d.loadData(), settings = await st.getSettings(), targets = await st.getTargets();
  const tl = b.buildTimeline({ plan: D.plan, rules: D.rules, settings, sessionId, week: d.weekNumber(new Date(start), settings.startDate), targets });
  let jump = 0;
  const sets = tl.steps.filter(s => s.kind === 'set' && s.exerciseId && !s.ramp && !s.extra).map(s => ({ exerciseId: s.exerciseId, name: s.name, setIndex: s.setIndex, round: s.round, ramp: false,
    baseline: s.baseline, retest: s.retest, holdSeconds: s.holdSeconds, perSide: s.perSide, repRange: s.repRange, target: { ...(s.target || {}) }, blockId: s.blockId, weight: s.target && s.target.weight != null ? s.target.weight : null,
    reps: s.holdSeconds || (s.target && s.target.reps) || 5, ...(s.exerciseId === 'box_jump' ? { height: ++jump === 3 ? 38 : 36 } : {}), rpe: 8, done: true, skipped: false, ...(s.holdSeconds ? {} : { unconfirmed: true }), ...(s.target && s.target.weight != null && (s.setIndex || s.round) === 1 ? { pr: ['heaviest'] } : {}) }));
  await st.setPendingReview({ timeline: tl, status: 'complete', startedAt: start, endedAt: end, actualSeconds: 3600, pausedSeconds: 0, gymSeconds: 3600, plannedSeconds: tl.plannedSeconds, trims: [], livePrs: [], engineMinutes: 0, sets, recordId: 'ses_' + sessionId });
  return sets.length;
})"""
BEFORE = """() => import('./js/store.js').then(async m => {
  await m.setPairTotals('none'); await m.saveSettings({ startDate: '2026-11-16', bodyweightLb: 165 });
  const t = {}, sets = []; const L = { power_clean: [165, 2], front_squat: [160, 5], lateral_raise: [30, 16], push_press: [120, 5], db_row: [60, 10], machine_preacher_curl: [55, 11], rope_pushdown: [90, 11], calf_raise: [105, 15],
    back_squat: [210, 5], rdl: [200, 7], bss: [50, 13], leg_curl: [105, 8], curl: [60, 12], oh_tri_ext: [100, 12] };
  for (const [id, [weight, reps]] of Object.entries(L)) { t[id] = { weight, reps, stall: 0, source: 'engine', updated: '2026-12-11T18:00:00.000Z' }; for (const i of [1, 2, 3]) sets.push({ exerciseId: id, name: id, setIndex: i, weight: weight - 5, reps, rpe: 8, done: true, skipped: false, ramp: false }); }
  await m.setTargets(t);
  await m.putSession({ id: 'old', sessionId: 'lift3', sessionName: 'Lift 3: Full body', logName: 'Lift 3', date: '2026-12-11', week: 4, startedAt: '2026-12-11T16:00:00.000Z', endedAt: '2026-12-11T17:00:00.000Z', status: 'complete', actualSeconds: 3600, plannedSeconds: 3600, sets, whatChanged: [] });
})"""
# words broken inside, and text that runs out of its own pill or button
FITS = r"""() => { const out = []; const w = document.createTreeWalker(document.querySelector('#modal:not([hidden]) table') ? document.body : document.querySelector('#view'), NodeFilter.SHOW_TEXT);
  for (let n; (n = w.nextNode());) { const p = n.parentElement; if (!p.getClientRects().length || p.closest('svg, script, style')) continue;
    for (const m of n.data.matchAll(/[A-Za-z]{3,}/g)) { const r = document.createRange(); r.setStart(n, m.index); r.setEnd(n, m.index + m[0].length); if (new Set([...r.getClientRects()].filter(b => b.width).map(b => Math.round(b.top))).size > 1) out.push('split: ' + m[0]); } }
  for (const p of document.querySelectorAll('.pr-badge, .rate-btn, .verdict')) if (p.clientWidth && p.scrollWidth > p.clientWidth + 1) out.push('cut: ' + p.innerText);
  for (const t of document.querySelectorAll('table')) if (t.clientWidth && t.scrollWidth > t.parentElement.clientWidth + 1) out.push('wide: ' + t.className);
  if (document.documentElement.scrollWidth > innerWidth + 1) out.push('page wider than the phone');
  return [...new Set(out)]; }"""

# v1.41.2: each lift's badge on Review ("↑ Up +1 rep"), and the button the plan picked on the card after Save ("+1 rep")
BADGES = "() => Object.fromEntries([...document.querySelectorAll('.review-card')].filter(c => c.querySelector('.verdict')).map(c => [c.querySelector('b').innerText, c.querySelector('.verdict').innerText]))"
PICKED = "() => Object.fromEntries([...document.querySelectorAll('#next-part [data-next]')].filter(r => r.querySelector('[data-plan]')).map(r => [r.querySelector('.next-head b').textContent, r.querySelector('[data-plan]').dataset.label]))"
def same_words(badges, picked):
    return {k: (badges.get(k), v) for k, v in picked.items() if k in badges and badges[k] != ('→ Hold' if v == 'Hold' else f'↑ Up {v}')}

with sync_playwright() as p:
    chrome = os.environ.get('CHROME_PATH') or next((c for c in ('/usr/bin/google-chrome', '/opt/pw-browsers/chromium') if os.path.exists(c)), None)
    b = p.chromium.launch(executable_path=chrome, args=['--no-sandbox'])
    errors = []
    def review(sid, day):
        ctx = b.new_context(viewport={'width': 360, 'height': 698}, reduced_motion='reduce', device_scale_factor=2, is_mobile=True, has_touch=True, timezone_id='America/Denver', service_workers='block')
        pg = ctx.new_page(); pg.on('pageerror', lambda e: errors.append(str(e)))
        pg.clock.install(time=datetime.datetime.fromisoformat(f'{day}T12:30:00-07:00'))
        pg.goto(BASE); pg.wait_for_selector('.card.accent h1')
        pg.evaluate(BEFORE); n = pg.evaluate(DRAFT, [sid, f'{day}T18:00:00.000Z', f'{day}T19:00:00.000Z'])
        pg.reload(); pg.wait_for_selector('#save-session'); pg.wait_for_timeout(200)
        return ctx, pg, n
    def shot(pg, name):
        if KEEP: pg.screenshot(path=os.path.join(SHOTS, f'after-{name}.png'), full_page=True)

    print('Review: a Friday lift the timer logged')
    ctx, pg, n = review('lift3', '2026-12-25')
    note = pg.inner_text('#review-unchecked')
    check('it says an unrated set counts as Hard (it said the target stays)', 'counts as Hard, the smaller step' in note and 'keeps its target' not in note, note[:400])
    squat = pg.locator('.review-card', has_text='Front squat').inner_text()
    check('... which is what the lifts below it do', 'counted as Hard' in squat and 'Up' in squat, squat)
    check('the jumps are listed with their box', 'Box jump, set 1' in note and note.count('36 in × 5') == 2 and '38 in × 5' in note, note[:700])
    check('PR tags fit their pill, no word is broken', pg.locator('.review-set .pr-badge').count() >= 3 and pg.evaluate(FITS) == [], (pg.locator('.review-set .pr-badge').count(), pg.evaluate(FITS)))
    badges = pg.evaluate(BADGES)
    check('a rep more at the same weight is "Up +1 rep", not "Hold" (v1.41.2)', badges.get('Rope pushdown') == '↑ Up +1 rep' and badges.get('Machine preacher curl') == '↑ Up +1 rep' and badges.get('Dumbbell row') == '↑ Up +5 lb' and badges.get('Push press') == '→ Hold', badges)
    shot(pg, 'review')

    print('Session done')
    pg.click('#save-session'); pg.wait_for_selector('#summary-done'); pg.wait_for_timeout(200)
    picked = pg.evaluate(PICKED)
    check('the card after Save says the same as Review did, lift by lift (v1.41.2)', len(picked) >= 8 and same_words(badges, picked) == {}, (len(picked), same_words(badges, picked)))
    sets = pg.inner_text('.sets-table')
    check('the Sets list has the box of each jump (it said "bw × 5")', sets.count('36 in × 5') == 2 and sets.count('38 in × 5') == 1 and 'bw' not in sets, sets[:300])
    check('a hold reads in seconds', re.search(r'Side plank\s+R1\s+\d+ s\b', sets), sets[-500:])
    check('names break between words only, beside the Rate buttons', pg.locator('.rate-btn').count() > 20 and pg.evaluate(FITS) == [], pg.evaluate(FITS))
    shot(pg, 'done')
    pg.locator('.sets-table .rate-btn').nth(2).click(); pg.wait_for_selector('#rate-sheet')
    check('rating the last jump names its box, and so does the toast', '38 in × 5.' in pg.inner_text('#rate-sheet'), pg.inner_text('#rate-sheet'))
    pg.click('#rate-sheet .effort-chip.effort-solid'); pg.wait_for_timeout(80); pg.click('#rate-save'); pg.wait_for_selector('#rate-sheet', state='detached'); pg.wait_for_timeout(150)
    check('... "Next time 40 in × 5"', 'Next time 40 in × 5' in pg.inner_text('.toast'), pg.inner_text('.toast'))

    print('Progress')
    pg.click('#summary-done'); pg.wait_for_selector('#today-card, #catchup-card, #moved-run-card'); pg.click('[data-view="progress"]:visible'); pg.wait_for_selector('#accessories'); pg.wait_for_timeout(200)
    acc = pg.locator('#accessories tr', has_text='Box jump').inner_text()
    check('Overview: the jump by its box', '38 in × 5' in acc, acc)
    pg.click('#progress-mode >> text=Exercises'); pg.wait_for_timeout(300)
    row, plank = pg.locator('.list-item', has_text='Box jump').inner_text(), pg.locator('.list-item', has_text='Side plank').inner_text()
    check('Exercises: the highest box last time, and a hold in seconds', ': 38 in × 5' in row and re.search(r': \d+ s$', plank.strip()), (row, plank))
    pg.locator('.list-item', has_text='Box jump').click(); pg.wait_for_timeout(300)
    m = pg.inner_text('#modal'); check('... and every set of it', m.count('36 in × 5') == 2 and '38 in × 5' in m and 'bw' not in m and pg.evaluate(FITS) == [], (m, pg.evaluate(FITS)))
    pg.click('#modal >> text=Close'); pg.wait_for_timeout(200)
    pg.click('#progress-mode >> text=Sessions'); pg.wait_for_timeout(300); pg.locator('.list-item').first.click(); pg.wait_for_timeout(300)
    m = pg.inner_text('#modal .sets-table'); check('Sessions: the same list', m.count('36 in × 5') == 2 and pg.evaluate(FITS) == [], (m[:300], pg.evaluate(FITS))); shot(pg, 'session')
    ctx.close()

    print('Week 7 (the lighter week until v1.40.0)')
    ctx, pg, n = review('lift1', '2026-12-28')
    note = pg.inner_text('#review-unchecked')
    check('it says an unrated set counts as Hard, and every lift below follows it: the squat goes up, no lift stands still for the week', 'counts as Hard' in note and 'every target stays the same' not in note and all('counted as Hard' in t for t in pg.locator('.review-card').all_inner_texts()) and 'Up +5' in pg.locator('.review-card', has_text='Back squat').inner_text(), (note[:300], pg.locator('.review-card .verdict').all_inner_texts()))
    check('nothing is cut off there either', pg.evaluate(FITS) == [], pg.evaluate(FITS)); shot(pg, 'week7')
    badges = pg.evaluate(BADGES); pg.click('#save-session'); pg.wait_for_selector('#summary-done'); pg.wait_for_timeout(200); picked = pg.evaluate(PICKED)
    check('into the heavier weeks Review and the card still agree', len(picked) >= 6 and same_words(badges, picked) == {}, (len(picked), same_words(badges, picked)))
    ctx.close(); b.close()
check('no page errors', not errors, errors[:5])
print(f'\n{len(fails)} FAILED' if fails else '\nAll after-workout tests passed')
sys.exit(1 if fails else 0)
