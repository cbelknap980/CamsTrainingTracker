# core-test.py - v1.31.0, the home core session. Cameron, Dec 12: "Remove palof press though and change with something
# equivlant. lets notionally plan for abs to be done on thursday but this one can float if needed. Lets add a feature
# for ab workout that shows a simple animation of the type of workout ... Confrim we have a progression plan for this."
# Walks the whole thing at phone size (360 x 698, Denver time) with made-up numbers: the Home card on a Saturday and
# on a Thursday, the start page and its moving figures, a move's ladder, a full session on the timer, the ratings and
# what they change, the Plan tab's line, resume, and the backup.
# v1.34.0 (Cameron, Dec 13: "too much breaks and downtime ... high-tempo back to back workouts, limited rest. Overall
# too easy too ... I did not like plant walks either. Switch. Should function similar to workout app where I start it
# and it goes"): after Start the test taps nothing and lets the clock run to the done page; only a plank test waits.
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

def state(pg):
    """What the timer shows: (kind, where, label, move, side, dose, clock)."""
    return pg.evaluate(r"""() => { const q = s => ((document.querySelector(s) || {}).innerText || '').replace(/\s+/g, ' ').trim();
      return [document.querySelector('.core-sheet').dataset.kind, q('#core-where'), q('#core-label').toLowerCase(), q('#core-move'), q('#core-side'), q('#core-dose'), q('#core-clock')]; }""")

def run_session(pg):
    """Let the clock run to the done page. Nothing is tapped except Stop on a plank test. Returns the steps seen and the taps made."""
    seen, taps = [], 0
    for _ in range(1500):
        # one read of the page per turn: the done page is saved and drawn in real time, so it can arrive between two reads
        info = pg.evaluate(r"""() => { if (document.querySelector('#core-done-title')) return 'done'; const pl = document.querySelector('.core-play'); if (!pl) return null;
          const q = s => ((document.querySelector(s) || {}).innerText || '').replace(/\s+/g, ' ').trim(); return [q('#core-where'), pl.dataset.phase, pl.dataset.mode, q('#core-move'), q('#core-side')]; }""")
        if info == 'done': break
        if info is None: pg.wait_for_timeout(30); continue
        key = tuple(info)
        if not seen or seen[-1] != key: seen.append(key)
        if key[2] == 'test' and key[1] == 'go': pg.clock.run_for(95000); pg.click('#core-main'); taps += 1
        else: pg.clock.run_for(2000)
        pg.wait_for_timeout(5)
    return seen, taps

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
    check('switched off, the session is 12 to 17 minutes', 12 <= m(pg.locator('#core-start').inner_text()) <= 17 and m(start_with) > m(pg.locator('#core-start').inner_text()), (start_with, pg.locator('#core-start').inner_text()))
    rows = pg.locator('#core-list .core-row')
    names = rows.locator('b').all_inner_texts()
    check('every move of the session is listed with a moving figure', rows.count() == 8 and pg.locator('#core-list .core-row svg.core-fig animate').count() >= 8 * 4 and names[:3] == ['Cat-camel', 'Dead bug', 'Glute bridge'], names)
    check('without gear: plank saw, Copenhagen, long-arm crunch, bird dog, front plank; no plank walkout anywhere', names[3:] == ['Plank saw', 'Copenhagen side plank, short lever', 'Long-arm crunch', 'Bird dog', 'Front plank'] and 'walkout' not in pg.locator('#core-page').inner_text().lower(), names[3:])
    check('the page says it runs by itself and the blocks run back to back', 'Tap Start once and it runs by itself' in pg.locator('#core-sub').inner_text() and 'Block 1 of 2: 3 rounds, back to back' in pg.locator('#core-list').inner_text(), pg.locator('#core-sub').inner_text())
    check('each has its dose and level', '3 × 10' in rows.nth(3).inner_text() and 'level 3 of 4' in rows.nth(3).inner_text() and '3 × 12' in rows.nth(5).inner_text() and 'no ab wheel' in rows.nth(3).inner_text() and '3 × 15 s a side' in rows.nth(4).inner_text() and 'up to 60 s' in rows.nth(7).inner_text(), rows.nth(3).inner_text())
    check('the progression plan is on the page', pg.locator('#core-how').count() == 1 and 'Easy moves you up a level' in pg.locator('#core-how').inner_html() and 'It runs by itself' in pg.locator('#core-how').inner_html())
    check('nothing on the page is wider than the phone', pg.evaluate("() => [...document.querySelectorAll('#core-page *')].every(e => e.getBoundingClientRect().right <= window.innerWidth + 1)"))
    shot(pg, '02-start')
    pg.click('#core-versions button[data-version="B"]'); pg.wait_for_selector('#core-title:has-text("B: Size")')
    btxt = pg.locator('#core-page').inner_text()
    check('B has the plank arm and leg lift where the Pallof press was, and no Pallof or band anywhere', 'Plank arm and leg lift' in btxt and not re.search(r'pal+of|band', btxt, re.I), btxt[:200])
    shot(pg, '03-start-b')
    pg.click('#core-versions button[data-version="A"]'); pg.wait_for_selector('#core-title:has-text("A: Strength")')
    check('the choices made on the page hold when the version changes (tests still off)', not pg.locator('#core-test').is_checked())

    print('A move and its ladder')
    pg.click('.core-row[data-move="plank_saw"]'); pg.wait_for_selector('#core-move-name')
    rungs = pg.locator('#core-ladder .core-rung b').all_inner_texts()
    check('the move page: a big figure, how to do it, and the ladder with You are here on level 3', pg.locator('.core-figbox.big svg.core-fig').count() == 1 and 'Push your body back' in pg.locator('#core-move-how').inner_text() and pg.locator('#core-ladder .core-rung').count() == 4 and pg.locator('#core-ladder .core-rung.here').get_attribute('data-level') == '3')
    check('the front ladder without an ab wheel: RKC plank, long-lever plank, plank saw, long-lever plank saw', rungs == ['RKC plank', 'Long-lever plank', 'Plank saw', 'Long-lever plank saw'], rungs)
    shot(pg, '04-move')
    pg.click('#core-target-more'); pg.wait_for_timeout(100)
    check('the target can be set by hand: 10 to 11', pg.locator('#core-target-num').inner_text() == '11' and store("m.getCore().then(c => c.slots.front.target)") == 11)
    pg.click('#core-ladder .core-rung[data-level="4"]'); pg.wait_for_timeout(100)
    check('a tap on level 4 moves there: long-lever plank saw, 8 reps', pg.locator('#core-move-name').inner_text() == 'Long-lever plank saw' and pg.locator('#core-target-num').inner_text() == '8' and pg.locator('#core-ladder .core-rung.here').get_attribute('data-level') == '4')
    pg.click('#core-ladder .core-rung[data-level="3"]'); pg.wait_for_timeout(100)
    pg.click('.core-x'); pg.wait_for_selector('#core-start')
    check('back on the start page the list shows level 3 at 10 again', '3 × 10' in pg.locator('.core-row[data-move="plank_saw"]').inner_text())
    pg.click('#core-gear-wheel'); pg.wait_for_timeout(150)
    check('with an ab wheel switched on, the first move is the wheel from the knees', pg.locator('#core-list .core-row b').nth(3).inner_text() == 'Ab wheel from the knees' and store("m.getCore().then(c => c.gear.wheel)") is True, pg.locator('#core-list .core-row b').all_inner_texts())
    pg.click('#core-gear-wheel'); pg.wait_for_timeout(150)
    pg.click('#core-short'); pg.wait_for_timeout(100)
    check('Short version: under 10 minutes, the first block and the finisher', m(pg.locator('#core-start').inner_text()) <= 9 and pg.locator('#core-list .core-row').count() == 6 and 'the first block and the finisher' in pg.locator('.core-opts').first.inner_text(), pg.locator('#core-start').inner_text())
    pg.click('#core-short'); pg.wait_for_timeout(100)

    print('The session on the timer: one tap on Start, then nothing')
    pg.click('#core-start'); pg.wait_for_selector('#core-main')
    st = state(pg)
    check('it starts with a 10 s count: cat-camel, 6 reps, the figure on top', st[0] == 'ready' and st[1] == 'Warm-up' and st[2] == 'get ready' and st[3] == 'Cat-camel' and st[5] == '6 reps' and st[6] == '10' and pg.locator('.core-play .core-figbox.big svg').count() == 1, st)
    check('the screen says no taps are needed', 'No taps needed' in pg.locator('#core-auto').inner_text())
    shot(pg, '05-warmup')
    pg.clock.run_for(10300); pg.wait_for_timeout(30); st = state(pg)
    check('the count ends and the set runs on its own clock: 18 s for 6 reps, with what comes after', st[0] == 'work' and st[6] in ('0:18', '0:17') and pg.locator('#core-then').inner_text() == 'Then: Dead bug', st)
    pg.clock.run_for(18200); pg.wait_for_timeout(30); st = state(pg)
    check('it moves on by itself: the dead bug, with a 5 s count in the warm-up', st[0] == 'ready' and st[3] == 'Dead bug' and st[2] == 'next up' and st[6] in ('5', '4'), st)
    pg.clock.run_for(5000 + 30000 + 5000 + 30000 + 300); pg.wait_for_timeout(30); st = state(pg)
    check('then block 1, round 1 of 3: plank saw, 10 reps, after a 20 s count', st[0] == 'ready' and st[1] == 'Block 1 of 2 · round 1 of 3' and st[2] == 'block 1 of 2 · next up' and st[3] == 'Plank saw' and st[5] == '10 reps' and st[6] in ('20', '19'), st)
    shot(pg, '06-next-up')
    pg.clock.run_for(20000); pg.wait_for_timeout(30); st = state(pg)
    check('a set of reps has its clock, 30 s for 10 reps; Done, next is there but nothing asks for a count', st[0] == 'work' and st[5] == '10 reps' and st[6] in ('0:30', '0:29') and pg.locator('#core-main').inner_text() == 'Done, next' and pg.locator('#core-reps').count() == 0, st)
    shot(pg, '06-reps')
    pg.clock.run_for(30200); pg.wait_for_timeout(30); st = state(pg)
    check('a hold: a 10 s count on the left side that shows its 15 s', st[0] == 'ready' and st[3] == 'Copenhagen side plank, short lever' and st[4] == 'Left side' and st[5] == '15 s' and st[6] in ('10', '9'), st)
    pg.clock.run_for(10200); pg.wait_for_timeout(30); st = state(pg)
    check('then the hold counts down from 0:15 in green', st[0] == 'work' and st[6] in ('0:15', '0:14') and pg.locator('#core-main').inner_text() == 'Stopped early', st)
    shot(pg, '07-hold')
    pg.clock.run_for(15200); pg.wait_for_timeout(30); st = state(pg)
    check('it moves to the right side on its own, with a 5 s switch', st[0] == 'ready' and st[4] == 'Right side' and st[2] == 'switch sides' and st[6] in ('5', '4'), st)
    said = pg.evaluate("() => document.querySelector('#core-page').coreSaid")
    check('the voice names the next move, its side and the switch', any('Next: Copenhagen side plank, short lever, left side, 15 seconds' in x for x in said) and any('Switch to the right side' in x for x in said) and any('Next: Plank saw, 10 reps' in x for x in said), said[-4:])
    pg.clock.run_for(5200 + 15200); pg.wait_for_timeout(30); st = state(pg)
    check('no rest follows: round 2 opens on the plank saw after a 10 s count', st[0] == 'ready' and st[1] == 'Block 1 of 2 · round 2 of 3' and st[3] == 'Plank saw' and st[6] in ('10', '9') and pg.locator('#core-next').count() == 0, st)
    shot(pg, '08-round-2')
    check('the session is kept as it goes, so a reload can resume it', store("m.getCoreInProgress().then(r => r && r.idx)") == 6)
    # stop sheet: keep going
    pg.click('#core-stop'); pg.wait_for_selector('#core-ask')
    check('Stop asks first: keep going, save, leave for later, or discard', pg.locator('#core-ask button').all_inner_texts() == ['Keep going', 'Save what I did and stop', 'Leave it and resume later', 'Discard this session'], pg.locator('#core-ask button').all_inner_texts())
    pg.clock.run_for(60000)
    pg.click('#core-keep'); pg.wait_for_timeout(30)
    check('the count did not run while the question was up', pg.locator('#core-clock').inner_text() in ('10', '9', '8'), pg.locator('#core-clock').inner_text())
    pg.click('#core-pause'); pg.wait_for_timeout(30); held = pg.locator('#core-clock').inner_text()
    pg.clock.run_for(30000); pg.wait_for_timeout(30)
    check('Pause holds the clock until Resume', state(pg)[2] == 'paused' and pg.locator('#core-clock').inner_text() == held and pg.locator('#core-pause').inner_text() == 'Resume', state(pg))
    pg.click('#core-pause'); pg.wait_for_timeout(30)
    seen, taps = run_session(pg)
    pg.wait_for_selector('#core-done-title')
    moves = [x[3] for x in seen if x[1] == 'go']
    check('the rest of the session ran in order to the plank finisher with no taps at all', taps == 0 and moves[-1] == 'Front plank' and moves.count('Long-arm crunch') == 3 and moves.count('Bird dog') == 3 and moves.count('Plank saw') == 2 and moves.count('Copenhagen side plank, short lever') == 4, (taps, moves))
    check('nothing in it was a rest, and no count was longer than a new block\'s', all(x[2] in ('reps', 'timed') for x in seen), [x for x in seen if x[2] not in ('reps', 'timed')])

    print('Done: ratings set the next session')
    check('the done page names the session', 'Home core A done' in pg.locator('#core-done-title').inner_text())
    nxt = lambda k: pg.locator(f'[data-next="{k}"]').inner_text()
    check('unrated, each move takes the Solid step', 'Plank saw: 12 reps next time (was 10)' in nxt('front') and 'Long-arm crunch: 14 reps next time (was 12)' in nxt('crunch') and '20 s a side next time (was 15)' in nxt('side') and '5, 4, 3 holds a side' in nxt('bird_dog') and 'Front plank: 70 s next time (was 60)' in nxt('plank_finish'), [nxt(k) for k in ('front', 'side', 'crunch', 'bird_dog', 'plank_finish')])
    pg.click('.core-rate[data-ladder="crunch"] .effort-chip[data-key="easy"]'); pg.wait_for_timeout(120)
    pg.click('.core-rate[data-ladder="side"] .effort-chip[data-key="maxed"]'); pg.wait_for_timeout(120)
    pg.click('.core-rate[data-ladder="front"] .effort-chip[data-key="hard"]'); pg.wait_for_timeout(120)
    check('Easy: the crunch goes up a level. Maxed: the Copenhagen stays at 15 s. Hard: the plank saw 11', 'rated Easy, so up a level to Long-arm crunch, 15 reps' in nxt('crunch') and '15 s again' in nxt('side') and '11 reps next time' in nxt('front'), [nxt(k) for k in ('front', 'side', 'crunch')])
    shot(pg, '09-done')
    core = store("m.getCore()")
    check('saved: one session in the log, complete, about 15 minutes plus the pauses, and the levels moved', len(core['log']) == 1 and core['log'][0]['status'] == 'complete' and core['log'][0]['version'] == 'A' and core['log'][0]['coreVersion'] == '2.0' and 14 * 60 <= core['log'][0]['seconds'] <= 17 * 60 and core['slots']['crunch'] == {'level': 3, 'target': 15, 'short': 0} and core['slots']['side']['target'] == 15 and core['slots']['front']['target'] == 11 and core['slots']['bird_dog']['level'] == 2 and core['slots']['plank_finish']['target'] == 70, (core['log'][0]['seconds'], core['slots']))
    check('the session left part-way is cleared', store("m.getCoreInProgress()") is None)
    pg.click('#core-finish'); pg.wait_for_selector('#core-done')
    check('Home says it is done this week', '✓ Done today' in pg.locator('#core-card').inner_text() and pg.locator('#core-card #core-resume').count() == 0, pg.locator('#core-card').inner_text())
    pg.locator('#core-card').scroll_into_view_if_needed(); shot(pg, '10-home-done')
    pg.click('#core-open'); pg.wait_for_selector('#core-start')
    check('the start page shows it done, the new targets and the log, and the plank tests still due', pg.locator('#core-week-done').count() == 1 and '3 × 15' in pg.locator('.core-row[data-move="long_arm_crunch"]').inner_text() and 'level 3 of 4' in pg.locator('.core-row[data-move="long_arm_crunch"]').inner_text() and pg.locator('#core-log li').count() == 1 and pg.locator('#core-test').is_checked(), pg.locator('#core-list').inner_text())
    pg.click('.core-x'); pg.wait_for_timeout(100)
    pg.click('#tabs .tab[data-view="plan"]'); pg.wait_for_selector('#plan-week')
    row = pg.locator('#plan-week .day-row[data-core]')
    check('the Plan tab shows it on Thursday, done', row.count() == 1 and 'Home core A' in row.inner_text() and '✓ done' in row.inner_text() and row.get_attribute('data-day') == '4', row.inner_text() if row.count() else pg.locator('#plan-week').inner_text())
    backup = store("m.exportAll('1.34.0', '1.13')")
    check('the backup carries the core log and levels', backup['core']['log'][0]['version'] == 'A' and backup['core']['slots']['crunch']['target'] == 15)
    ctx.close()

    print('Thursday of week 5: its planned day, with plank tests and a resume')
    data = dict(DATA); data['core'] = backup['core']
    ctx, pg = open_app(browser, '2026-12-17T17:00:00-07:00', data); pg.on('pageerror', lambda e: errors.append(str(e)))
    store = lambda js: pg.evaluate(f"import('./js/store.js').then(m => {js})")
    card = pg.locator('#core-card')
    check('on Thursday the card leads: Also today, version B, planned for today', 'Also today, at home' in card.inner_text() and 'Home core B: Size and rotation' in card.inner_text() and 'planned for today' in card.inner_text() and 'accent' in card.get_attribute('class') and 'primary' in pg.locator('#core-open').get_attribute('class'), card.inner_text())
    check('a restored backup brought the core levels with it', store("m.getCore().then(c => c.slots.crunch.target)") == 15)
    pg.locator('#core-card').scroll_into_view_if_needed(); shot(pg, '11-home-thu')
    pg.click('#core-open'); pg.wait_for_selector('#core-start')
    check('plank tests are still due (week 4 ran without them) and add their minutes', pg.locator('#core-test').is_checked() and m(pg.locator('#core-start').inner_text()) >= 17, pg.locator('#core-start').inner_text())
    pg.click('#core-start'); pg.wait_for_selector('#core-main')
    pg.clock.run_for(10000 + 18000 + 5000 + 30000 + 5000 + 30000 + 400); pg.wait_for_timeout(30); st = state(pg)
    check('after the warm-up, on its own: the front plank test, with a 10 s count', st[0] == 'ready' and st[3] == 'Front plank test' and st[2] == 'plank tests · next up' and st[6] in ('10', '9') and pg.locator('.core-play').get_attribute('data-mode') == 'test', st)
    pg.clock.run_for(10200); pg.wait_for_timeout(30)
    check('the test counts up and is the one step that waits for a tap', pg.locator('#core-main').inner_text() == 'Stop: my line broke' and pg.locator('#core-clock').inner_text() in ('0:00', '0:01') and 'only step that waits' in pg.locator('#core-auto').inner_text(), pg.locator('#core-clock').inner_text())
    pg.clock.run_for(125000); pg.wait_for_timeout(30); shot(pg, '12-test')
    pg.click('#core-main'); pg.wait_for_timeout(30); st = state(pg)
    check('then 1 minute before the next test, which is on screen', st[0] == 'ready' and st[2] == 'rest before the next test · next up' and st[3] == 'Side plank test, left' and st[6] in ('60', '59') and pg.locator('#core-plus').count() == 1, st)
    pg.click('#core-plus'); pg.wait_for_timeout(250)
    check('+15 s gives a longer breather before a test', pg.locator('#core-clock').inner_text() in ('75', '74'), pg.locator('#core-clock').inner_text())
    # leave it and resume from Home
    pg.click('#core-stop'); pg.wait_for_selector('#core-ask'); pg.click('#core-later'); pg.wait_for_selector('#core-resume')
    check('left part-way: Home offers Resume at the same step', 'Resume (step 5 of' in pg.locator('#core-resume').inner_text(), pg.locator('#core-resume').inner_text())
    pg.reload(); pg.wait_for_selector('#core-resume')
    pg.click('#core-resume'); pg.wait_for_selector('#core-main')
    check('Resume after a reload goes back to that count', state(pg)[0] == 'ready' and state(pg)[3] == 'Side plank test, left', state(pg))
    seen, taps = run_session(pg)
    pg.wait_for_selector('#core-done-title')
    moves = [x[3] for x in seen if x[1] == 'go']
    check('B ran with only the two test stops tapped: tuck-ups, plank arm and leg lifts, straight-leg reverse crunches, side plank leg raises; no finisher on a test day', taps == 2 and 'Tuck-up' in moves and 'Plank arm and leg lift' in moves and 'Reverse crunch, legs straight' in moves and 'Side plank, top leg raised' in moves and 'Hollow hold' not in moves and not any(re.search('pal+of|walkout', x, re.I) for x in moves), (taps, moves))
    res = pg.locator('#core-test-result').inner_text()
    check('the done page reports the plank tests against the norms', 'Front plank 2:05' in res and 'above the middle' in res and re.search(r'Side plank 1:3[56] left, 1:3[56] right', res) and 'even side to side' in res, res)
    shot(pg, '13-done-tests')
    core = store("m.getCore()")
    check('saved: two sessions, the tests on file, and tests no longer due', len(core['log']) == 2 and core['tests'][0]['plank'] == 125 and core['tests'][0]['week'] == 5, core['tests'])
    pg.click('#core-finish'); pg.wait_for_selector('#core-done')
    pg.click('#core-open'); pg.wait_for_selector('#core-start')
    check('the start page keeps the test result and stops asking for tests', pg.locator('#core-tests').count() == 1 and pg.locator('#core-test').count() == 0)
    pg.click('#core-versions button[data-version="C"]'); pg.wait_for_timeout(100)
    check('C is the circuit: 5 stations, 45 s on and 10 s to change over', 'Circuit: 3 rounds, 45 s on, 10 s to change over' in pg.locator('#core-list').inner_text() and pg.locator('#core-list .core-row').count() == 8, pg.locator('#core-list').inner_text()[:300])
    shot(pg, '14-start-c')
    ctx.close()

    print('His Dec 13 state moves over to the new session')
    old_rec = {'id': 'core_old', 'date': '2026-12-13', 'week': 4, 'version': 'A', 'name': 'Strength', 'short': True, 'light': False, 'test': True, 'startedAt': 1, 'endedAt': 749001, 'seconds': 749, 'status': 'complete', 'tests': {'plank': 62, 'sideLeft': 60, 'sideRight': 61},
               'items': [{'ladderId': 'front', 'name': 'Front', 'level': 2, 'move': 'walkout_knees', 'unit': 'reps', 'target': 5, 'range': [5, 10], 'rounds': 3, 'perSide': False, 'done': [5], 'rpe': 6},
                         {'ladderId': 'side', 'name': 'Side', 'level': 3, 'move': 'copenhagen_short', 'unit': 's', 'target': 15, 'range': [15, 25], 'rounds': 3, 'perSide': True, 'done': [15, 15, 15], 'rpe': 6}]}
    data = dict(DATA); data['core'] = {'gear': {}, 'slots': {'front': {'level': 2, 'target': 5, 'short': 0}, 'side': {'level': 3, 'target': 25, 'short': 0}}, 'carryLb': None, 'log': [old_rec], 'tests': [{'date': '2026-12-13', 'week': 4, 'plank': 62, 'sideLeft': 60, 'sideRight': 61}]}
    ctx, pg = open_app(browser, '2026-12-17T17:00:00-07:00', data); pg.on('pageerror', lambda e: errors.append(str(e)))
    store = lambda js: pg.evaluate(f"import('./js/store.js').then(m => {js})")
    # a session left part-way under the old shape (rest steps, reps counted by hand) must not be picked up
    store("m.setCoreInProgress({ session: { version: 'A', steps: [{ kind: 'work', mode: 'reps', move: 'walkout_knees', reps: 5 }, { kind: 'rest', seconds: 45 }], items: [] }, idx: 1, startedAt: 1, tests: {}, week: 4, date: '2026-12-13' })")
    pg.reload(); pg.wait_for_selector('#core-card')
    check('an old session left part-way is not offered to resume', pg.locator('#core-resume').count() == 0 and pg.locator('#core-open').count() == 1, pg.locator('#core-card').inner_text())
    pg.click('#core-open'); pg.wait_for_selector('#core-start')
    check('B this week, about 13 minutes, no plank tests asked (done Dec 13, next in week 12)', pg.locator('#core-title').inner_text() == 'B: Size and rotation' and 12 <= m(pg.locator('#core-start').inner_text()) <= 14 and pg.locator('#core-test').count() == 0, pg.locator('#core-start').inner_text())
    pg.click('#core-versions button[data-version="A"]'); pg.wait_for_selector('#core-title:has-text("A: Strength")')
    check('A: the walkout is gone for the plank saw at 10; the 25 s he earned on the Copenhagen stays', '3 × 10' in pg.locator('.core-row[data-move="plank_saw"]').inner_text() and '3 × 25 s a side' in pg.locator('.core-row[data-move="copenhagen_short"]').inner_text() and pg.locator('.core-row[data-move="walkout_knees"]').count() == 0, pg.locator('#core-list').inner_text())
    check('his Dec 13 session and plank tests are still on the page', pg.locator('#core-log li').count() == 1 and 'Front plank 1:02' in pg.locator('#core-tests').inner_text(), pg.locator('#core-tests').inner_text())
    shot(pg, '15-his-a')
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
    check('all 35 figures change shape as their clock runs', moved['n'] == 35 and moved['still'] == [], moved)
    ctx.close()
    check('no page errors', not errors, errors[:3])
    browser.close()
finally:
    server.terminate()
print('\nFAILED: ' + ', '.join(fails) if fails else '\nAll core checks passed')
sys.exit(1 if fails else 0)
