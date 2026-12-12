# core-test.py - v1.31.0, the home core session. Cameron, Dec 12: "Remove palof press though and change with something
# equivlant. lets notionally plan for abs to be done on thursday but this one can float if needed. Lets add a feature
# for ab workout that shows a simple animation of the type of workout ... Confrim we have a progression plan for this."
# Walks the whole thing at phone size (360 x 698, Denver time) with made-up numbers: the Home card on a Saturday and
# on a Thursday, the start page and its moving figures, a move's ladder, a full session on the timer, the ratings and
# what they change, the Plan tab's line, resume, and the backup.
# Run: python3 tests/core-test.py   (serves the repo on :8104; SHOTS=1 keeps screenshots in tests/shots)
import os, re, subprocess, sys, time, datetime
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.path.join(ROOT, 'tests', 'shots'); os.makedirs(SHOTS, exist_ok=True)
KEEP = os.environ.get('SHOTS') == '1'
PORT = 8104
BASE = f'http://localhost:{PORT}/'
server = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT)], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
fails = []
def check(name, cond, info=''):
    print(('  ok   ' if cond else '  FAIL ') + name + ('' if cond else f'  -> {info}'))
    if not cond: fails.append(name)

DATA = {'app': 'CamsTrainingTracker', 'appVersion': '1.31.0', 'pairTotals': 'none', 'settings': {'startDate': '2026-11-16', 'bodyweightLb': 170}, 'targets': {}, 'sessions': [], 'runs': []}
STUB = "window.SpeechSynthesisUtterance = function (t) { this.text = t; }; Object.defineProperty(window, 'speechSynthesis', { value: { cancel() {}, speak() {} }, configurable: true });"
MID = "() => document.querySelectorAll('svg.core-fig').forEach(s => { const a = s.querySelector('animate'); if (!a) return; s.pauseAnimations(); s.setCurrentTime(parseFloat(a.getAttribute('dur')) * 0.5); })"

def open_app(browser, when, data=None):
    ctx = browser.new_context(viewport={'width': 360, 'height': 698}, reduced_motion='reduce', is_mobile=True, has_touch=True, timezone_id='America/Denver')
    pg = ctx.new_page()
    pg.add_init_script(STUB)
    pg.clock.install(time=datetime.datetime.fromisoformat(when))
    pg.goto(BASE); pg.wait_for_selector('#view')
    pg.evaluate("b => import('./js/store.js').then(m => m.importAll(b))", data or DATA)
    pg.reload(); pg.wait_for_selector('#core-card')
    return ctx, pg

def shot(pg, name):
    if KEEP: pg.evaluate(MID); pg.screenshot(path=f'{SHOTS}/core-{name}.png')

def run_session(pg, on_step=None):
    """Tap and wait through the session until the done page. Returns what each step showed."""
    seen = []
    for _ in range(400):
        if pg.locator('#core-done-title').count(): break
        play = pg.locator('.core-play')
        phase, mode = play.get_attribute('data-phase'), play.get_attribute('data-mode')
        if on_step: on_step(phase, mode)
        seen.append((pg.locator('#core-where').inner_text(), phase, mode, pg.locator('#core-move').inner_text() if pg.locator('#core-move').count() else 'rest'))
        if mode == 'reps' or phase == 'rest': pg.clock.run_for(700); pg.click('#core-main')
        elif mode == 'test' and phase == 'go': pg.clock.run_for(95000); pg.click('#core-main')
        else: pg.clock.run_for(1000 * (int(re.sub(r'\D', '', pg.locator('#core-clock').inner_text().split(':')[-1]) or 0) + 60 * int(pg.locator('#core-clock').inner_text().split(':')[0] if ':' in pg.locator('#core-clock').inner_text() else 0)) + 300)
        pg.wait_for_timeout(20)
    return seen

try:
  with sync_playwright() as p:
    chrome = os.environ.get('CHROME_PATH') or next((c for c in ('/usr/bin/google-chrome', '/opt/pw-browsers/chromium') if os.path.exists(c)), None)
    browser = p.chromium.launch(executable_path=chrome, headless=True, args=['--no-sandbox'])
    errors = []

    print('Saturday of week 4: the session floats')
    ctx, pg = open_app(browser, '2026-12-12T17:00:00-07:00'); pg.on('pageerror', lambda e: errors.append(str(e)))
    store = lambda js: pg.evaluate(f"import('./js/store.js').then(m => {js})")
    card = pg.locator('#core-card')
    check('Home has a Home core card for this week: version A, planned for Thursday, any day works', 'Home core A: Strength' in card.inner_text() and 'planned for Thursday, any day works' in card.inner_text() and 'accent' not in (card.get_attribute('class') or ''), card.inner_text())
    check('the card comes after the today card and fits the phone', pg.evaluate("() => { const c = document.querySelector('#core-card'), t = document.querySelector('#view .card.accent'); return !!(t.compareDocumentPosition(c) & 4) && c.scrollWidth <= c.clientWidth + 1; }"))
    pg.locator('#core-card').scroll_into_view_if_needed(); shot(pg, '01-home-sat')
    pg.click('#core-open'); pg.wait_for_selector('#core-start')
    check('the start page: A Strength, marked as this week', pg.locator('#core-title').inner_text() == 'A: Strength' and 'this week' in pg.locator('#core-versions button.on').inner_text(), pg.locator('#core-versions').inner_text())
    start_with = pg.locator('#core-start').inner_text()
    check('plank tests are on for the first session, say what they add, and take the finisher\'s place', pg.locator('#core-test').is_checked() and 'Adds about' in pg.locator('.core-opts').first.inner_text() and pg.locator('#core-list .core-row').count() == 7, pg.locator('.core-opts').first.inner_text())
    pg.click('#core-test'); pg.wait_for_timeout(100)
    m = lambda t: int(re.search(r'(\d+) min', t).group(1))
    check('switched off, the session is back to 15 to 20 minutes', 15 <= m(pg.locator('#core-start').inner_text()) <= 20 and m(start_with) > m(pg.locator('#core-start').inner_text()), (start_with, pg.locator('#core-start').inner_text()))
    rows = pg.locator('#core-list .core-row')
    names = rows.locator('b').all_inner_texts()
    check('every move of the session is listed with a moving figure', rows.count() == 8 and pg.locator('#core-list .core-row svg.core-fig animate').count() >= 8 * 4 and names[:3] == ['Cat-camel', 'Dead bug', 'Glute bridge'], names)
    check('without gear: plank walkout from the knees, Copenhagen, crunch, bird dog, front plank', names[3:] == ['Plank walkout from the knees', 'Copenhagen side plank, short lever', 'Crunch', 'Bird dog', 'Front plank'], names[3:])
    check('each has its dose and level', '3 × 5' in rows.nth(3).inner_text() and 'level 2 of 4' in rows.nth(3).inner_text() and 'no ab wheel' in rows.nth(3).inner_text() and '3 × 15 s a side' in rows.nth(4).inner_text() and 'up to 60 s' in rows.nth(7).inner_text(), rows.nth(3).inner_text())
    check('the progression plan is on the page', pg.locator('#core-how').count() == 1 and 'Easy adds 3 reps' in pg.locator('#core-how').inner_html())
    check('nothing on the page is wider than the phone', pg.evaluate("() => [...document.querySelectorAll('#core-page *')].every(e => e.getBoundingClientRect().right <= window.innerWidth + 1)"))
    shot(pg, '02-start')
    pg.click('#core-versions button[data-version="B"]'); pg.wait_for_selector('#core-title:has-text("B: Size")')
    btxt = pg.locator('#core-page').inner_text()
    check('B has the plank arm reach where the Pallof press was, and no Pallof or band anywhere', 'Plank arm reach' in btxt and not re.search(r'pal+of|band', btxt, re.I), btxt[:200])
    shot(pg, '03-start-b')
    pg.click('#core-versions button[data-version="A"]'); pg.wait_for_selector('#core-title:has-text("A: Strength")')
    check('the choices made on the page hold when the version changes (tests still off)', not pg.locator('#core-test').is_checked())

    print('A move and its ladder')
    pg.click('.core-row[data-move="walkout_knees"]'); pg.wait_for_selector('#core-move-name')
    check('the move page: a big figure, how to do it, and the ladder with You are here on level 2', pg.locator('.core-figbox.big svg.core-fig').count() == 1 and 'Walk your hands forward' in pg.locator('#core-move-how').inner_text() and pg.locator('#core-ladder .core-rung').count() == 4 and pg.locator('#core-ladder .core-rung.here').get_attribute('data-level') == '2')
    shot(pg, '04-move')
    pg.click('#core-target-more'); pg.wait_for_timeout(100)
    check('the target can be set by hand: 5 to 6', pg.locator('#core-target-num').inner_text() == '6' and store("m.getCore().then(c => c.slots.front.target)") == 6)
    pg.click('#core-ladder .core-rung[data-level="3"]'); pg.wait_for_timeout(100)
    check('a tap on level 3 moves there: plank walkout, 4 reps', pg.locator('#core-move-name').inner_text() == 'Plank walkout' and pg.locator('#core-target-num').inner_text() == '4' and pg.locator('#core-ladder .core-rung.here').get_attribute('data-level') == '3')
    pg.click('#core-ladder .core-rung[data-level="2"]'); pg.wait_for_timeout(100)
    pg.click('.core-x'); pg.wait_for_selector('#core-start')
    check('back on the start page the list shows level 2 at 5 again', '3 × 5' in pg.locator('.core-row[data-move="walkout_knees"]').inner_text())
    pg.click('#core-gear-wheel'); pg.wait_for_timeout(150)
    check('with an ab wheel switched on, the first move is the wheel from the knees', pg.locator('#core-list .core-row b').nth(3).inner_text() == 'Ab wheel from the knees' and store("m.getCore().then(c => c.gear.wheel)") is True, pg.locator('#core-list .core-row b').all_inner_texts())
    pg.click('#core-gear-wheel'); pg.wait_for_timeout(150)
    pg.click('#core-short'); pg.wait_for_timeout(100)
    check('Short version: about 10 minutes, the first pair and the finisher', m(pg.locator('#core-start').inner_text()) <= 12 and pg.locator('#core-list .core-row').count() == 6, pg.locator('#core-start').inner_text())
    pg.click('#core-short'); pg.wait_for_timeout(100)

    print('The session on the timer')
    pg.click('#core-start'); pg.wait_for_selector('#core-main')
    sheet_kind = lambda: pg.locator('.core-sheet').get_attribute('data-kind')
    check('it starts with the warm-up: cat-camel, 6 reps, the figure on top', pg.locator('#core-move').inner_text() == 'Cat-camel' and pg.locator('#core-dose').inner_text().replace('\n', ' ').strip() == '6 reps' and pg.locator('#core-where').inner_text() == 'Warm-up' and pg.locator('.core-play .core-figbox.big svg').count() == 1 and sheet_kind() == 'work', pg.locator('#core-dose').inner_text())
    shot(pg, '05-warmup')
    for _ in range(3): pg.clock.run_for(700); pg.click('#core-main')
    check('then pair 1, round 1 of 3: plank walkout from the knees, 5 reps', pg.locator('#core-move').inner_text() == 'Plank walkout from the knees' and 'Pair 1 of 2 · round 1 of 3' in pg.locator('#core-where').inner_text() and pg.locator('#core-reps').inner_text() == '5', pg.locator('#core-where').inner_text())
    pg.click('#core-reps-more'); pg.click('#core-reps-more')
    check('reps done can be counted up', pg.locator('#core-reps').inner_text() == '7')
    shot(pg, '06-reps')
    pg.clock.run_for(700); pg.click('#core-main'); pg.wait_for_timeout(30)
    check('a hold starts with a 5 s get-ready count on the left side', sheet_kind() == 'ready' and pg.locator('#core-move').inner_text() == 'Copenhagen side plank, short lever' and pg.locator('#core-side').inner_text() == 'Left side' and pg.locator('#core-clock').inner_text() == '5' and 'then 15 s' in pg.locator('.core-play').inner_text(), pg.locator('.core-play').inner_text())
    pg.clock.run_for(5200); pg.wait_for_timeout(30)
    check('then the hold counts down from 0:15 in green', sheet_kind() == 'work' and pg.locator('#core-clock').inner_text() in ('0:15', '0:14') and pg.locator('#core-main').inner_text() == 'Stopped early', pg.locator('#core-clock').inner_text())
    shot(pg, '07-hold')
    pg.clock.run_for(15200); pg.wait_for_timeout(30)
    check('it moves to the right side on its own, with a 5 s switch', pg.locator('#core-side').inner_text() == 'Right side' and sheet_kind() == 'ready', pg.locator('.core-play').inner_text())
    said = pg.evaluate("() => document.querySelector('#core-page').coreSaid")
    check('the voice names the move, its side and the switch', any('Copenhagen side plank, short lever, left side, 15 seconds' in s for s in said) and any('Switch to the right side' in s for s in said), said[-4:])
    pg.clock.run_for(5200 + 15200); pg.wait_for_timeout(30)
    check('then a 45 s rest in blue that shows what is next', sheet_kind() == 'rest' and pg.locator('#core-clock').inner_text() in ('0:45', '0:44') and pg.locator('#core-next').inner_text() == 'Plank walkout from the knees' and pg.locator('.core-play .core-figbox.mid svg').count() == 1, pg.locator('.core-play').inner_text())
    shot(pg, '08-rest')
    check('the session is kept as it goes, so a reload can resume it', store("m.getCoreInProgress().then(r => r && r.idx)") == 6)
    # stop sheet: keep going
    pg.click('#core-stop'); pg.wait_for_selector('#core-ask')
    check('Stop asks first: keep going, save, leave for later, or discard', pg.locator('#core-ask button').all_inner_texts() == ['Keep going', 'Save what I did and stop', 'Leave it and resume later', 'Discard this session'], pg.locator('#core-ask button').all_inner_texts())
    pg.clock.run_for(60000)
    pg.click('#core-keep'); pg.wait_for_timeout(30)
    check('the rest did not run while the question was up', pg.locator('#core-clock').inner_text() in ('0:45', '0:44', '0:43'), pg.locator('#core-clock').inner_text())
    seen = run_session(pg)
    pg.wait_for_selector('#core-done-title')
    moves = [s[3] for s in seen if s[3] != 'rest']
    check('the rest of the session ran in order to the plank finisher', moves[-1] == 'Front plank' and moves.count('Crunch') == 3 and moves.count('Bird dog') == 3 and moves.count('Copenhagen side plank, short lever') >= 8, moves)

    print('Done: ratings set the next session')
    check('the done page names the session', 'Home core A done' in pg.locator('#core-done-title').inner_text())
    nxt = lambda k: pg.locator(f'[data-next="{k}"]').inner_text()
    check('unrated, each move takes the Solid step; the walkout starts from the 7 he did in round 1? no: from the least of the three rounds (5), so 7', 'Plank walkout from the knees: 7 reps next time (was 5)' in nxt('front') and 'Crunch: 12 reps next time (was 10)' in nxt('crunch') and '20 s a side next time (was 15)' in nxt('side') and '5, 4, 3 holds a side' in nxt('bird_dog') and 'Front plank: 70 s next time (was 60)' in nxt('plank_finish'), [nxt(k) for k in ('front', 'side', 'crunch', 'bird_dog', 'plank_finish')])
    pg.click('.core-rate[data-ladder="crunch"] .effort-chip[data-key="easy"]'); pg.wait_for_timeout(120)
    pg.click('.core-rate[data-ladder="side"] .effort-chip[data-key="maxed"]'); pg.wait_for_timeout(120)
    pg.click('.core-rate[data-ladder="front"] .effort-chip[data-key="hard"]'); pg.wait_for_timeout(120)
    check('Easy: crunch 13. Maxed: the Copenhagen stays at 15 s. Hard: the walkout 6', 'Crunch: 13 reps next time' in nxt('crunch') and '15 s again' in nxt('side') and '6 reps next time' in nxt('front'), [nxt(k) for k in ('front', 'side', 'crunch')])
    shot(pg, '09-done')
    core = store("m.getCore()")
    check('saved: one session in the log, complete, and the levels moved', len(core['log']) == 1 and core['log'][0]['status'] == 'complete' and core['log'][0]['version'] == 'A' and core['slots']['crunch']['target'] == 13 and core['slots']['side']['target'] == 15 and core['slots']['front']['target'] == 6 and core['slots']['bird_dog']['level'] == 2 and core['slots']['plank_finish']['target'] == 70, core['slots'])
    check('the session left part-way is cleared', store("m.getCoreInProgress()") is None)
    pg.click('#core-finish'); pg.wait_for_selector('#core-done')
    check('Home says it is done this week', '✓ Done today' in pg.locator('#core-card').inner_text() and pg.locator('#core-card #core-resume').count() == 0, pg.locator('#core-card').inner_text())
    pg.locator('#core-card').scroll_into_view_if_needed(); shot(pg, '10-home-done')
    pg.click('#core-open'); pg.wait_for_selector('#core-start')
    check('the start page shows it done, the new targets and the log, and the plank tests still due', pg.locator('#core-week-done').count() == 1 and '3 × 13' in pg.locator('.core-row[data-move="crunch"]').inner_text() and pg.locator('#core-log li').count() == 1 and pg.locator('#core-test').is_checked(), pg.locator('#core-list').inner_text())
    pg.click('.core-x'); pg.wait_for_timeout(100)
    pg.click('#tabs .tab[data-view="plan"]'); pg.wait_for_selector('#plan-week')
    row = pg.locator('#plan-week .day-row[data-core]')
    check('the Plan tab shows it on Thursday, done', row.count() == 1 and 'Home core A' in row.inner_text() and '✓ done' in row.inner_text() and row.get_attribute('data-day') == '4', row.inner_text() if row.count() else pg.locator('#plan-week').inner_text())
    backup = store("m.exportAll('1.31.0', '1.12')")
    check('the backup carries the core log and levels', backup['core']['log'][0]['version'] == 'A' and backup['core']['slots']['crunch']['target'] == 13)
    ctx.close()

    print('Thursday of week 5: its planned day, with plank tests and a resume')
    data = dict(DATA); data['core'] = backup['core']
    ctx, pg = open_app(browser, '2026-12-17T17:00:00-07:00', data); pg.on('pageerror', lambda e: errors.append(str(e)))
    store = lambda js: pg.evaluate(f"import('./js/store.js').then(m => {js})")
    card = pg.locator('#core-card')
    check('on Thursday the card leads: Also today, version B, planned for today', 'Also today, at home' in card.inner_text() and 'Home core B: Size and rotation' in card.inner_text() and 'planned for today' in card.inner_text() and 'accent' in card.get_attribute('class') and 'primary' in pg.locator('#core-open').get_attribute('class'), card.inner_text())
    check('a restored backup brought the core levels with it', store("m.getCore().then(c => c.slots.crunch.target)") == 13)
    pg.locator('#core-card').scroll_into_view_if_needed(); shot(pg, '11-home-thu')
    pg.click('#core-open'); pg.wait_for_selector('#core-start')
    check('plank tests are still due (week 4 ran without them) and add their minutes', pg.locator('#core-test').is_checked() and m(pg.locator('#core-start').inner_text()) >= 24, pg.locator('#core-start').inner_text())
    pg.click('#core-start'); pg.wait_for_selector('#core-main')
    for _ in range(3): pg.clock.run_for(700); pg.click('#core-main')
    pg.wait_for_timeout(30)
    check('after the warm-up: the front plank test, get ready', pg.locator('#core-move').inner_text() == 'Front plank test' and pg.locator('.core-play').get_attribute('data-mode') == 'test', pg.locator('.core-play').inner_text())
    pg.clock.run_for(5200); pg.wait_for_timeout(30)
    check('the test counts up and waits for Stop', pg.locator('#core-main').inner_text() == 'Stop: my line broke' and pg.locator('#core-clock').inner_text() in ('0:00', '0:01'), pg.locator('#core-clock').inner_text())
    pg.clock.run_for(125000); pg.wait_for_timeout(30); shot(pg, '12-test')
    pg.click('#core-main'); pg.wait_for_timeout(30)
    check('then 2.5 minutes of rest before the next test', pg.locator('.core-sheet').get_attribute('data-kind') == 'rest' and pg.locator('#core-clock').inner_text() in ('2:30', '2:29') and pg.locator('#core-next').inner_text() == 'Side plank, left', pg.locator('.core-play').inner_text())
    # leave it and resume from Home
    pg.click('#core-stop'); pg.wait_for_selector('#core-ask'); pg.click('#core-later'); pg.wait_for_selector('#core-resume')
    check('left part-way: Home offers Resume at the same step', 'Resume (step 5 of' in pg.locator('#core-resume').inner_text(), pg.locator('#core-resume').inner_text())
    pg.reload(); pg.wait_for_selector('#core-resume')
    pg.click('#core-resume'); pg.wait_for_selector('#core-main')
    check('Resume after a reload goes back to that rest', pg.locator('.core-sheet').get_attribute('data-kind') == 'rest' and pg.locator('#core-next').inner_text() == 'Side plank, left', pg.locator('.core-play').inner_text())
    seen = run_session(pg)
    pg.wait_for_selector('#core-done-title')
    moves = [s[3] for s in seen if s[3] != 'rest']
    check('B ran: tuck-ups, plank arm reaches, reverse crunches, side plank leg raises; no finisher on a test day', 'Tuck-up' in moves and 'Plank arm reach' in moves and 'Reverse crunch' in moves and 'Side plank, top leg raised' in moves and 'Hollow hold' not in moves and not any(re.search('pal+of', x, re.I) for x in moves), moves)
    res = pg.locator('#core-test-result').inner_text()
    check('the done page reports the plank tests against the norms', 'Front plank 2:05' in res and 'above the middle' in res and 'Side plank 1:35 left, 1:35 right' in res and 'even side to side' in res, res)
    shot(pg, '13-done-tests')
    core = store("m.getCore()")
    check('saved: two sessions, the tests on file, and tests no longer due', len(core['log']) == 2 and core['tests'][0]['plank'] == 125 and core['tests'][0]['week'] == 5, core['tests'])
    pg.click('#core-finish'); pg.wait_for_selector('#core-done')
    pg.click('#core-open'); pg.wait_for_selector('#core-start')
    check('the start page keeps the test result and stops asking for tests', pg.locator('#core-tests').count() == 1 and pg.locator('#core-test').count() == 0)
    # ended early with something done
    pg.click('#core-versions button[data-version="C"]'); pg.wait_for_timeout(100)
    check('C is the circuit: 5 stations, 40 s on and 20 s to change over', 'Circuit: 3 rounds, 40 s on, 20 s to change over' in pg.locator('#core-list').inner_text() and pg.locator('#core-list .core-row').count() == 8, pg.locator('#core-list').inner_text()[:300])
    shot(pg, '14-start-c')
    ctx.close()

    print('The figures move')
    ctx = browser.new_context(viewport={'width': 360, 'height': 698})
    pg = ctx.new_page(); pg.on('pageerror', lambda e: errors.append(str(e)))
    pg.goto(BASE); pg.wait_for_selector('#view')
    moved = pg.evaluate("""async () => {
      const m = await import('./js/core-anim.js');
      const out = {};
      for (const id of m.animIds()) { const s = m.moveFigure(id); s.style.width = '160px'; document.body.appendChild(s); }
      const read = () => Object.fromEntries([...document.querySelectorAll('svg.core-fig')].map(s => [s.dataset.move, [...s.querySelectorAll('polyline, path, circle')].map(e => e.animatedPoints ? [...e.animatedPoints].map(p => p.x.toFixed(1) + ',' + p.y.toFixed(1)).join(' ') : (e.cx ? e.cx.animVal.value.toFixed(1) + ',' + e.cy.animVal.value.toFixed(1) : getComputedStyle(e).d)).join('|')]));
      const a = read();
      document.querySelectorAll('svg.core-fig').forEach(s => { const d = parseFloat(s.querySelector('animate').getAttribute('dur')); s.setCurrentTime(d * 0.45); });
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      const b = read();
      return { n: Object.keys(a).length, still: Object.keys(a).filter(k => a[k] === b[k]) };
    }""")
    check('all 32 figures change shape as their clock runs', moved['n'] == 32 and moved['still'] == [], moved)
    ctx.close()
    check('no page errors', not errors, errors[:3])
    browser.close()
finally:
    server.terminate()
print('\nFAILED: ' + ', '.join(fails) if fails else '\nAll core checks passed')
sys.exit(1 if fails else 0)
