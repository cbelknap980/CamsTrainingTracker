# catchup-log-test.py - v1.37.0, Cameron's notes after Lift 2 on Dec 21: "Give me more time in-between deadhangs and
# incline dumbell press, ask me if im set up first" and "for trimmed sets and workouts keep a log of that and allow me to
# do a 'catch-up' workout that hits all these sets. For example i skipped engine last workout, this should be added next
# time". Monday: Upper, the 2:00 set-up that waits, a trim that cuts the Engine, the list on Home, Drop these and Undo.
# Friday: Full body with Monday's Engine on its end. Phone size (360 x 698), Denver time, made-up numbers.
# Run: python3 tests/catchup-log-test.py   (serves the repo on :8107; SHOTS=1 keeps screenshots in tests/shots)
import os, re, subprocess, sys, time
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.path.join(ROOT, 'tests', 'shots'); os.makedirs(SHOTS, exist_ok=True)
KEEP = os.environ.get('SHOTS') == '1'
PORT = 8107
server = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT)], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
fails = []
def check(name, cond, info=''):
    print(('  ok   ' if cond else '  FAIL ') + name + ('' if cond else f'  -> {info}'))
    if not cond: fails.append(name)

# saved by 1.36.0: Upper on Dec 16 with the Engine and the stretch trimmed off, and Legs on Dec 14 less a finisher round
def st(ex, name, block, w, r, k): return {'exerciseId': ex, 'name': name, 'blockId': block, 'done': True, 'skipped': False, 'weight': w, 'reps': r, 'rpe': 8, 'setIndex': k, 'round': k if block == 'finisher' else None, 'target': {'weight': w, 'reps': r}}
D16 = {'id': 'd16', 'sessionId': 'lift2', 'sessionName': 'Lift 2: Upper', 'week': 5, 'date': '2026-12-16', 'startedAt': '2026-12-16T23:30:00Z', 'endedAt': '2026-12-17T00:20:00Z', 'status': 'complete', 'engineMinutes': 0, 'actualSeconds': 3000, 'plannedSeconds': 3000, 'whatChanged': [],
       'trims': ['Short on time with 20 min left', 'Stretch moved to later: do the 6 min at home (saves 6 min)', 'Engine left out today (saves 13 min)'], 'sets': [st('strict_press', 'Strict press', 'A', 95, 5, k) for k in (1, 2, 3, 4)]}
D14 = {'id': 'd14', 'sessionId': 'lift1', 'sessionName': 'Lift 1: Legs', 'week': 5, 'date': '2026-12-14', 'startedAt': '2026-12-14T23:30:00Z', 'endedAt': '2026-12-15T00:30:00Z', 'status': 'complete', 'engineMinutes': 0, 'actualSeconds': 3000, 'plannedSeconds': 3000, 'whatChanged': [],
       'trims': ['Dropped finisher round 3 (saves 5 min)'], 'sets': [st('back_squat', 'Back squat', 'A', 200, 5, k) for k in (1, 2, 3)] + [st('curl', 'Standing dumbbell curl', 'finisher', 60, 10, k) for k in (1, 2)] + [st('oh_tri_ext', 'Overhead triceps extension', 'finisher', 90, 10, k) for k in (1, 2)]}
DATA = {'app': 'CamsTrainingTracker', 'appVersion': '1.36.0', 'pairTotals': 'none', 'settings': {'startDate': '2026-11-16', 'bodyweightLb': 165},
        'targets': {'strict_press': {'weight': 95, 'reps': 6}, 'weighted_pullup': {'weight': 30, 'reps': 5}, 'incline_db_press': {'weight': 110, 'reps': 9}, 'cs_row': {'weight': 60, 'reps': 8},
                    'lateral_raise': {'weight': 30, 'reps': 14}, 'incline_curl': {'weight': 50, 'reps': 11}, 'oh_tri_ext': {'weight': 90, 'reps': 9}, 'back_squat': {'weight': 205, 'reps': 5}, 'curl': {'weight': 60, 'reps': 11},
                    'power_clean': {'weight': 155, 'reps': 2}, 'front_squat': {'weight': 150, 'reps': 5}, 'push_press': {'weight': 110, 'reps': 5}, 'db_row': {'weight': 60, 'reps': 9}, 'machine_preacher_curl': {'weight': 55, 'reps': 10},
                    'rope_pushdown': {'weight': 80, 'reps': 11}, 'calf_raise': {'weight': 105, 'reps': 13}},
        'sessions': [D16, D14], 'runs': []}
STUB = """window.SpeechSynthesisUtterance = function (t) { this.text = t; }; Object.defineProperty(window, 'speechSynthesis', { value: { cancel() {}, speak() {} }, configurable: true });"""
STATE = """() => {
  const q = s => document.querySelector(s);
  const pill = q('.step-kind'), player = q('.player');
  return { player: !!player && !q('#save-session'), step: player ? Number(player.getAttribute('data-step')) : -1,
    kind: pill && !pill.hidden ? pill.textContent.trim().toLowerCase() : '?', name: (q('.step-main .step-name') || {}).innerText || '',
    confirm: !!q('#confirm-btn'), upNext: (q('#up-next .step-name') || {}).innerText || '', timer: (q('#timer') || {}).innerText || '' };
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

def walk_until(pg, stop, limit=400):
    for _ in range(limit):
        s = pg.evaluate(STATE)
        if not s['player']: return None
        if stop(s): return s
        move(pg, s)
    return None

def shot(pg, name, full=False):
    if KEEP: pg.screenshot(path=os.path.join(SHOTS, f'cl-{name}.png'), full_page=full)
def home(pg): pg.click('#summary-done'); pg.wait_for_selector('#today-card'); pg.wait_for_timeout(100)
def store(pg, expr): return pg.evaluate(f"() => import('./js/store.js').then(async m => {expr})")
def save(pg):
    pg.wait_for_selector('#save-session')
    if pg.locator('#confirm-skipped').count(): pg.click('#confirm-skipped'); pg.wait_for_timeout(100)
    pg.click('#save-session'); pg.wait_for_selector('#done-card')
    return pg.locator('#done-card').inner_text()

try:
  with sync_playwright() as p:
    chrome = os.environ.get('CHROME_PATH') or next((c for c in ('/usr/bin/google-chrome', '/opt/pw-browsers/chromium') if os.path.exists(c)), None)
    browser = p.chromium.launch(executable_path=chrome, headless=True, args=['--no-sandbox'])
    ctx = browser.new_context(viewport={'width': 360, 'height': 698}, reduced_motion='reduce', device_scale_factor=2 if KEEP else 1, is_mobile=True, has_touch=True, timezone_id='America/Denver')
    ctx.route('https://api.github.com/**', lambda r: r.abort())
    pg = ctx.new_page(); errors = []
    pg.on('pageerror', lambda e: errors.append(str(e)))
    pg.add_init_script(STUB)
    pg.clock.install(time='2026-12-21T16:30:00')
    pg.goto(f'http://localhost:{PORT}/'); pg.wait_for_selector('#today-card')   # started, so its own upgrade step is behind it
    pg.evaluate("b => import('./js/store.js').then(m => m.importAll(b))", DATA)
    pg.reload(); pg.wait_for_selector('#today-card .btn')

    print('Sessions from before the log')
    cuts = store(pg, "Object.fromEntries((await m.getSessions()).map(s => [s.id, (s.cut || []).map(c => c.kind + ' ' + (c.sets || c.minutes))]))")
    check('they get what they left out from their own trim lines', cuts == {'d16': ['engine 12', 'stretch 6'], 'd14': ['set 1', 'set 1']}, cuts)
    check('Monday Legs offers Wednesday\'s Engine', 'Wednesday\'s Engine at the end, 12 min' in pg.locator('#today-card').inner_text(), pg.locator('#today-card').inner_text())

    # v1.38.0: the Engine comes right after the pull-ups, so the trim that cuts it comes first
    print('Upper')
    pg.locator('.sess-btn', has_text='Upper').click(); pg.wait_for_selector('#start-workout')
    check('Upper has its own Engine, so nothing is added', pg.locator('#owed-in').count() == 0 and pg.locator('#owed-why').count() == 0)
    pg.click('#start-workout'); pg.wait_for_selector('.player'); pg.wait_for_timeout(150)
    print('A trim that cuts the Engine')
    walk_until(pg, lambda s: s['kind'] == 'work' and s['name'].startswith('Strict press'))
    pg.click('#trim-btn'); pg.wait_for_selector('#trim-sheet'); pg.locator('#trim-sheet .trim-opt').last.click(); pg.wait_for_timeout(100)
    sheet = pg.locator('#trim-sheet').inner_text()
    check('the trim sheet cuts the Engine and says where it goes', 'Skip the Engine' in sheet and 'catch-up list' in sheet, sheet)
    pg.click('#trim-apply'); pg.wait_for_timeout(150)

    print('The set-up before the incline press')
    s = walk_until(pg, lambda s: s['kind'] == 'set up' and 'Incline dumbbell press' in s['upNext'])
    check('2:00 (1:55 and the 5 s get-ready count) with a Set-up done button', bool(s) and s['confirm'] and s['timer'] in ('2:00', '1:55'), s)
    shot(pg, '1-setup')
    pg.clock.run_for(240000); pg.wait_for_timeout(60)
    h = pg.evaluate(STATE)
    check('four minutes later it is still waiting for him', h['step'] == s['step'] and h['confirm'], h)
    tap_main(pg, '#confirm-btn'); pg.clock.run_for(7000); pg.wait_for_timeout(60)
    w = pg.evaluate(STATE)
    check('a tap starts the 5 s count, then the set', w['kind'] == 'work' and w['name'].startswith('Incline dumbbell press'), w)
    s2 = walk_until(pg, lambda s: s['step'] > w['step'] and s['kind'] == 'work' and s['name'].startswith('Incline dumbbell press'))
    check('the second set comes without asking', bool(s2) and s2['step'] - w['step'] <= 6, s2)
    walk_until(pg, lambda s: False)
    done = save(pg); note = pg.locator('#owed-note').inner_text() if pg.locator('#owed-note').count() else 'none'
    check('Session done, and it names what went on the list', 'Session done' in done and note.startswith('On your catch-up list: ') and 'Engine 12 min' in note, note)
    shot(pg, '2-done')
    rec = store(pg, "(await m.getSessions())[0]")
    owed_sets = sum(c['sets'] for c in rec['cut'] if c['kind'] == 'set')
    check('the session keeps what was cut and is complete', rec['status'] == 'complete' and any(c['kind'] == 'engine' and c['minutes'] == 12 for c in rec['cut']) and any(c['kind'] == 'stretch' for c in rec['cut']) and owed_sets > 0, rec.get('cut'))

    print('Home: the list, Drop these, Undo')
    home(pg)
    card = pg.locator('#catchup-card'); text = card.inner_text()
    check('sets and Engine of today, open for a week; Dec 16 is replaced by it', f'{owed_sets} set' in text and '12 Engine minutes left over' in text and 'Upper · Mon, Dec 21:' in text and 'Open until Sun, Dec 27' in text and 'Dec 16' not in text, text)
    shot(pg, '3-home', True)
    pg.click('#catchup-drop'); pg.wait_for_timeout(150)
    check('Drop these takes them off', pg.locator('#catchup-start').count() == 0)
    pg.click('#toast-action'); pg.wait_for_selector('#catchup-start')
    check('Undo puts them back', 'Engine 12 min' in pg.locator('#catchup-card').inner_text())
    pg.click('#catchup-start'); pg.wait_for_selector('#start-workout')
    pre = pg.locator('#view').inner_text()
    check('the catch-up workout: the trimmed sets, then the Engine with its targets', 'Upper · finisher' in pre and 'Echo bike, 11 cal' in pre and pre.index('Upper · finisher') < pre.index('Echo bike, 11 cal') < pre.index('Stretch\n'), pre[:700])
    pg.click('#trim-open'); pg.wait_for_selector('#trim-sheet')
    mins = pg.locator('#trim-sheet .trim-opt').all_inner_texts()
    rows = pg.locator('#trim-sheet .trim-row')
    for i in range(rows.count()):
        if rows.nth(i).get_attribute('aria-checked') == 'false': rows.nth(i).click()
    for r in pg.locator('#trim-sheet .trim-levels .trim-level:last-child').all(): r.click()
    pg.wait_for_timeout(50); most = pg.locator('#trim-apply').inner_text()
    pg.click('#trim-cancel'); pg.wait_for_timeout(100)
    check('its short versions always leave some of the work in', not any(re.search(r'\b[1-5] min', t) for t in mins), mins)
    check('also with every row ticked: the single sets of the main superset stay', re.fullmatch(r'Trim \d+ min', most) or most == 'That leaves nothing to do', most)

    print('Friday: the Engine on the end of Full body')
    pg.clock.set_system_time('2026-12-25T16:30:00'); pg.reload(); pg.wait_for_selector('#today-card .btn')
    t = pg.locator('#today-card').inner_text()
    check('Home says so, and its minutes include it', 'With Monday\'s Engine at the end, 12 min' in t, t)
    pg.click('#today-card .btn.primary'); pg.wait_for_selector('#owed-in')
    with_e = pg.locator('#preview-hero .hero-facts b').first.inner_text()
    check('Home and the start page show the same minutes', with_e in t, (with_e, t))
    shot(pg, '4-friday', True)
    check('it says the Engine is in, and how many of the minutes are its', re.fullmatch(r"Monday's Engine is added at the end: 1[1-5] of these minutes\.", pg.locator('#owed-in').inner_text()), pg.locator('#owed-in').inner_text())
    pg.click('#trim-open'); pg.wait_for_selector('#trim-sheet')
    r = pg.locator('#trim-sheet .trim-row').first
    check('Trim has it first, as Monday\'s', 'Skip the Engine' in r.inner_text() and 'Left over from Monday: Echo bike' in r.inner_text(), r.inner_text())
    r.click(); pg.click('#trim-apply'); pg.wait_for_timeout(150)
    without = pg.locator('#preview-hero .hero-facts b').first.inner_text()
    check('cut, it is 12 min or so shorter, off the page, and stays on the catch-up list', 11 <= int(with_e.split()[0]) - int(without.split()[0]) <= 15 and 'Echo bike, 11 cal' not in pg.locator('#view').inner_text() and pg.locator('#owed-in').count() == 0 and pg.locator('#owed-why').inner_text() == 'It stays on your catch-up list.', (with_e, without, pg.locator('#preview-hero').inner_text()))
    check('that is the plain Friday workout, so the button is Start workout', pg.locator('#start-workout').inner_text() == 'Start workout', pg.locator('#start-workout').inner_text())
    pg.click('#trim-open'); pg.wait_for_selector('#trim-sheet'); pg.locator('#trim-sheet .trim-row').first.click(); pg.click('#trim-apply'); pg.wait_for_timeout(150)
    check('unticked, it is back', pg.locator('#preview-hero .hero-facts b').first.inner_text() == with_e and pg.locator('#owed-in').count() == 1)
    pg.click('#start-workout'); pg.wait_for_selector('.player'); pg.wait_for_timeout(150)
    s = walk_until(pg, lambda s: s['kind'] == 'timed' and s['name'].startswith('Echo bike, 11 cal'))
    check('the workout gets to the Engine after the finisher', bool(s), s)
    shot(pg, '5-engine')
    walk_until(pg, lambda s: False)
    save(pg)
    rec = store(pg, "(await m.getSessions())[0]")
    check('saved with Monday\'s Engine made up', rec['sessionId'] == 'lift3' and rec.get('madeUpEngine') == {'lift': 'lift2', 'week': 6, 'minutes': 12} and rec['engineMinutes'] >= 11 and len(rec['engine']['stations']) == 3, (rec.get('madeUpEngine'), rec['engineMinutes']))
    home(pg)
    text = pg.locator('#catchup-card').inner_text()
    check('only the sets are left on the list', 'Engine minutes' not in text and f'{owed_sets} set' in text and 'Engine 12 min' not in text, text)

    print('The log in Progress')
    pg.click('#tabs button[data-view="progress"]'); pg.wait_for_selector('#left-out')
    rows = pg.locator('#left-out li').all_inner_texts()
    check('Dec 21 partly made up, Dec 16 replaced, Dec 14 not made up', len(rows) == 3 and 'Partly made up' in rows[0] and 'Upper was done again Mon, Dec 21' in rows[1] and 'Not made up by Sun, Dec 20' in rows[2], rows)
    check('it says how often the Engine happened', 'Engine done on 1 of your last 2 Upper days.' in pg.locator('#left-out').inner_text())
    if KEEP: pg.locator('#left-out').scroll_into_view_if_needed(); shot(pg, '6-log')
    pg.locator('#left-out .left-row').first.click(); pg.wait_for_selector('#session-delete')
    check('a tap opens that workout', 'Lift 2: Upper · Mon, Dec 21' in pg.locator('#modal').inner_text())
    check('no page errors', not errors, errors[:5])
    ctx.close(); browser.close()
finally:
    server.terminate()
print('All catch-up log checks passed' if not fails else f'{len(fails)} failed')
sys.exit(1 if fails else 0)
