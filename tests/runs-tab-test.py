# runs-tab-test.py - v1.25.0, Cameron (Nov 26): "lets clean up the run tab. look into running apps that travk progress
# towards a goal and get inspiration. propose then impliment 5 things you find specifically that make user experience
# better". The five: goals on top, the next run first with finished ones folded, the intervals as blocks, a plan check
# on every run, the runs grouped by week with Garmin's line at the bottom.
# v1.26.0, Cameron (Nov 26): "5 more things. Focus on latout and attentive this time". The goals as two tiles, a
# Monday-to-Sunday strip, the next run as one big card with Log at the bottom, the runs as activity rows, one color per
# run type with the miles stacked by type. Phone size, Denver time, made-up data.
# Run: python3 tests/runs-tab-test.py   (serves the repo on :8099)
import os, subprocess, sys, time, datetime
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = 8099
BASE = f'http://localhost:{PORT}/'
server = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT)], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
fails = []
def check(name, cond, info=''):
    print(('  ok   ' if cond else '  FAIL ') + name + ('' if cond else f'  -> {info}'))
    if not cond: fails.append(name)

R1 = {'id': 'r-1', 'date': '2026-11-18', 'type': 'Intervals', 'planId': 'run1', 'typeLocked': True, 'distance': 2.7, 'minutes': 27, 'hr': 160, 'week': 1, 'source': 'manual'}
R2 = {'id': 'r-2', 'date': '2026-11-22', 'type': 'Long run', 'planId': 'run2', 'typeLocked': True, 'distance': 3.6, 'minutes': 36, 'hr': 158, 'week': 1, 'source': 'manual'}
R3 = {'id': 'garmin-3', 'garminId': '3', 'date': '2026-11-26', 'startTime': '11:43', 'type': 'Intervals', 'planId': 'run1', 'typeLocked': True, 'distance': 3.4, 'minutes': 61, 'hr': 135, 'week': 2, 'source': 'garmin'}
K1 = {'id': 'k-1', 'date': '2026-12-01', 'type': '5K test', 'planId': 'run1', 'typeLocked': True, 'distance': 4.5, 'minutes': 44, 'best5k': 1620, 'week': 3, 'source': 'manual'}
K2 = {'id': 'k-2', 'date': '2026-12-29', 'type': '5K test', 'planId': 'run1', 'typeLocked': True, 'distance': 4.5, 'minutes': 43, 'best5k': 1560, 'week': 7, 'source': 'manual'}
KBAD = {'id': 'k-bad', 'date': '2026-12-01', 'type': '5K test', 'planId': 'run1', 'typeLocked': True, 'distance': 4.5, 'minutes': 60, 'best5k': 2900, 'week': 3, 'source': 'manual'}

def data(runs):
    return {'app': 'CamsTrainingTracker', 'appVersion': '1.24.0', 'pairTotals': 'none', 'settings': {'startDate': '2026-11-16', 'bodyweightLb': 165},
            'targets': {'back_squat': {'weight': 195, 'reps': 5, 'stall': 0, 'source': 'coach'}}, 'sessions': [], 'runs': runs}

def open_at(browser, iso, errors, runs, size=None, garmin=None):
    ctx = browser.new_context(viewport=size or {'width': 393, 'height': 851}, reduced_motion='reduce', device_scale_factor=1, is_mobile=not size, has_touch=not size, timezone_id='America/Denver')
    ctx.route('https://api.github.com/**', lambda r: r.abort())
    pg = ctx.new_page(); pg.on('pageerror', lambda e: errors.append(str(e)))
    pg.clock.install(time=datetime.datetime.fromisoformat(iso))
    pg.goto(BASE); pg.wait_for_selector('#view')
    pg.evaluate("b => import('./js/store.js').then(m => m.importAll(b))", data(runs))
    if garmin is not None:
        # sync on (no token, so nothing is fetched) and Garmin's state as the phone keeps it
        pg.evaluate("g => import('./js/store.js').then(async m => { await m.kvSet('sync', { repo: 'me/training-data', role: 'phone' }); await m.kvSet('garmin', g); })", garmin)
    pg.reload(); pg.wait_for_timeout(700)
    pg.evaluate("() => import('./js/ui.js').then(m => m.hideToast())")
    pg.click('button[data-view="runs"]'); pg.wait_for_selector('#runs-week'); pg.wait_for_timeout(200)
    return ctx, pg

OK_GARMIN = {'found': True, 'fetchedAt': '2026-11-26T21:04:39Z', 'activities': 7, 'lastError': None}
txt = lambda pg, sel: pg.locator(sel).first.inner_text().replace('\n', ' ')

try:
  with sync_playwright() as p:
    chrome = os.environ.get('CHROME_PATH') or next((c for c in ('/usr/bin/google-chrome', '/opt/pw-browsers/chromium') if os.path.exists(c)), None)
    browser = p.chromium.launch(executable_path=chrome, headless=True, args=['--no-sandbox'])
    errors = []

    print('Thursday Nov 26 (week 2): intervals done, long run next')
    ctx, pg = open_at(browser, '2026-11-26T15:00:00-07:00', errors, [R1, R2, R3], garmin=OK_GARMIN)
    order = pg.evaluate("[...document.querySelectorAll('.runs-main > *, .runs-side > .card, .runs-foot > *')].map(c => c.id)")
    # v1.33.0 (Cameron, Dec 13: "lets put the goals at the bottom done need them at the top"): weeks ahead, then the goals
    check('this week first, the planned runs, miles by week, the runs, then weeks ahead and the goals at the bottom', order == ['runs-week', 'runs-done', 'runs-miles', 'runs-list', 'runs-ahead', 'runs-goal'], order)
    # v1.26.0 1. the goals as two tiles side by side, a big number on each
    five = txt(pg, '[data-goal="5k"]'); long = txt(pg, '[data-goal="long"]')
    check('1. 5K tile: no time yet, goal 23:00, check-in Tue Dec 1 in 5 days', 'No time yet' in five and 'goal 23:00' in five and 'Check-in Tue, Dec 1' in five and 'in 5 days' in five, five)
    check('1. the 5K bar is empty (dashed) until the first check-in', pg.locator('[data-goal="5k"] .goal-bar.empty').count() == 1)
    check('1. long run tile: 3.6 mi, goal 7 mi, 3.75 mi this weekend, 7 mi by week 11', '3.6 mi' in long and 'goal 7 mi' in long and 'This weekend: 3.75 mi' in long and '7 mi by week 11' in long, long)
    w = pg.evaluate("document.querySelector('[data-goal=\"long\"] .goal-bar span').style.width")
    check('1. the long run bar is about half full (51%)', w == '51%', w)
    tiles = pg.evaluate("[...document.querySelectorAll('.goal-tile')].map(t => { const r = t.getBoundingClientRect(); return [Math.round(r.top), Math.round(r.width), Math.round(r.height)]; })")
    vw = pg.evaluate('window.innerWidth')
    check('1. two tiles side by side, same height, each under half the screen', len(tiles) == 2 and tiles[0][0] == tiles[1][0] and tiles[0][2] == tiles[1][2] and all(t[1] < vw / 2 for t in tiles) and all(t[2] >= 44 for t in tiles), tiles)
    big = pg.evaluate("[getComputedStyle(document.querySelector('[data-goal=\"long\"] .goal-big')).fontSize, getComputedStyle(document.querySelector('[data-goal=\"long\"] .goal-sub')).fontSize].map(parseFloat)")
    check('1. the number is the biggest thing on the tile (over twice the small lines)', big[0] > 2 * big[1], big)
    check('v1.30.0 the planned runs done so far, in their own card', txt(pg, '#runs-goal-done') == '3 of 3 done' and txt(pg, '#runs-missed') == 'None missed so far.', [txt(pg, '#runs-goal-done'), txt(pg, '#runs-missed')])
    # 2. the week strip
    days = pg.evaluate("[...document.querySelectorAll('#runs-strip .rw-day')].map(d => [d.dataset.date, d.classList.contains('today'), d.querySelector('.rw-mark').dataset.mark, d.querySelector('.rw-mark').textContent])")
    check('2. strip: Mon 23 to Sun 29, seven days', len(days) == 7 and days[0][0] == '2026-11-23' and days[6][0] == '2026-11-29', days)
    check('2. Thu 26 is today, with the intervals done (a check)', days[3][1] and days[3][2] == 'iv-done' and days[3][3] == '✓', days[3])
    check('2. Tue 24 is plain (the intervals moved to Thu)', days[1][2] == 'none' and days[1][3] == '24', days[1])
    check('2. Sat and Sun carry the long run, either day (dashed)', days[5][2] == 'lr-planned' and days[6][2] == 'lr-planned' and pg.locator('#runs-strip .rw-mark.either').count() == 2, days[5:])
    lab = pg.get_attribute('#runs-strip .rw-day.today', 'aria-label')
    check('2. a screen reader hears the day in words', lab == 'Thursday, Nov 26, today, Intervals done', lab)
    check('2. the week total sits by the heading', txt(pg, '#runs-week-total') == '1 of 2 done · 3.4 mi', txt(pg, '#runs-week-total'))
    # 3. the next run as one big card, Log at its bottom
    hero = pg.locator('#runs-next')
    check('3. the next run is the long run, Sat Nov 28 or Sun 29', hero.get_attribute('data-run') == 'run2' and 'Next run · Sat Nov 28 or Sun 29' in txt(pg, '#runs-next'), txt(pg, '#runs-next'))
    sizes = pg.evaluate("['.run-next-ask', '.run-next-name', '.run-next .run-detail'].map(s => parseFloat(getComputedStyle(document.querySelector(s)).fontSize))")
    check('3. the ask (3.75 mi) is the biggest text, then the name, then the notes', sizes[0] > sizes[1] > sizes[2], sizes)
    lg = pg.evaluate("(() => { const b = document.getElementById('runs-next-log').getBoundingClientRect(), c = document.getElementById('runs-next').getBoundingClientRect(); return [Math.round(b.width), Math.round(c.width), Math.round(b.height), Math.round(c.bottom - b.bottom), document.getElementById('runs-next').lastElementChild.id]; })()")
    check('3. Log this run is the last thing on the card, full width and 52 px tall', lg[4] == 'runs-next-log' and lg[0] >= lg[1] - 32 and lg[2] >= 52 and lg[3] <= 16, lg)
    check('3. the Log a run button up top is the quiet one now', 'primary' not in pg.get_attribute('#log-run', 'class') and 'primary' in pg.get_attribute('#runs-next-log', 'class'))
    done = txt(pg, '.run-plan[data-run="run1"]')
    check('3. the finished intervals fold to one row below: done Thu, numbers, the plan check, a chevron (v1.30.0: the why is on its page)', 'folded' in pg.get_attribute('.run-plan[data-run="run1"]', 'class') and '✓ done Thu' in done and '3.4 mi · 1:01:00' in done and 'Well over' in done and '61 min of about 28' not in done and pg.locator('.run-plan[data-run="run1"] .ex-go').count() == 1, done)
    check('3. 61 of about 28 min shows red', pg.locator('.run-plan[data-run="run1"] .run-check.off').count() == 1)
    # 4. the runs as activity rows
    heads = pg.locator('#runs-list .rl-head').all_inner_texts()
    check('4. runs grouped by week, newest first, each with its miles and count', len(heads) == 2 and 'Week 2' in heads[0] and '3.4 mi · 1 run' in heads[0] and 'Week 1' in heads[1] and '6.3 mi · 2 runs' in heads[1], heads)
    rows = pg.evaluate("[...document.querySelectorAll('#runs-list .run-item')].map(r => [r.dataset.id, r.querySelector('.run-date').innerText.replace('\\n', ' '), r.querySelector('.run-type b').innerText, (r.querySelector('.run-src') || {}).innerText || '', [...r.querySelectorAll('.ra-stat')].map(s => s.innerText.replace('\\n', ' ')), r.querySelector('.run-check').dataset.check])")
    check('4. Thu 26 intervals: the date tile, the type and its source, the four numbers, the red check', rows[0] == ['garmin-3', 'Thu 26', 'Intervals', 'Garmin', ['3.4 mi', '17:56/mi', '1:01:00', '135'], 'off'], rows[0])
    # v1.30.0: the column names once over the list (Home's Main lifts table), lined up with the numbers; a chevron on each run
    head = pg.evaluate("[...document.querySelectorAll('#runs-list .ra-headrow .ra-k')].map(k => [k.innerText, Math.round(k.getBoundingClientRect().left)])")
    lefts = pg.evaluate("[...document.querySelectorAll('#runs-list .run-item')[0].querySelectorAll('.ra-stat')].map(s => Math.round(s.getBoundingClientRect().left))")
    check('v1.30.0 Distance, Pace, Time, Avg HR once on top, over their numbers', [h[0] for h in head] == ['Distance', 'Pace', 'Time', 'Avg HR'] and [h[1] for h in head] == lefts and pg.locator('#runs-list .ra-headrow').count() == 1, [head, lefts])
    check('v1.30.0 a screen reader still hears each number with its name', pg.get_attribute('.run-item[data-id="garmin-3"] .ra-stat[data-stat="Pace"]', 'aria-label') == 'Pace 17:56/mi')
    check('v1.30.0 every run row has a chevron', pg.locator('#runs-list .run-item .ex-go').count() == 3)
    check('4. the other two are green and typed by hand', [r[5] for r in rows[1:]] == ['good', 'good'] and [r[3] for r in rows[1:]] == ['', ''] and rows[1][1] == 'Sun 22' and rows[2][1] == 'Wed 18', rows)
    xs = pg.evaluate("[...document.querySelectorAll('#runs-list .ra-stat[data-stat=\"Time\"]')].map(s => Math.round(s.getBoundingClientRect().left))")
    check('4. the stats line up down the list', len(set(xs)) == 1, xs)
    check('4. no "Add effort" tag on any run', 'Add effort' not in pg.locator('#runs-list').inner_text())
    check('4. Garmin\'s line sits at the bottom of the runs', pg.locator('#runs-list #garmin-row.foot').count() == 1 and 'Garmin is connected' in txt(pg, '#garmin-status'), txt(pg, '#garmin-row'))
    # 5. one color per run type
    col = pg.evaluate("""(() => { const c = s => getComputedStyle(document.querySelector(s)); return {
      tileLong: c('[data-goal="long"] .goal-bar span').backgroundColor, stripLong: c('#runs-strip .rw-mark.t-lr').borderTopColor, heroDot: c('#runs-next .run-dot').backgroundColor, rowLong: c('.run-item[data-id="r-2"] .run-date').boxShadow,
      stripIv: c('#runs-strip .rw-mark.t-iv').backgroundColor, fast: c('.run-plan[data-run="run1"] .run-dot').backgroundColor, five: c('[data-goal="5k"] .run-dot').backgroundColor }; })()""")
    blue, amber = 'rgb(61, 138, 230)', 'rgb(201, 138, 18)'
    check('5. the long run is the same blue on the tile, the strip and the next-run card', col['tileLong'] == blue and col['stripLong'] == blue and col['heroDot'] == blue, col)
    check('5. intervals are the same amber on the strip and the row', col['stripIv'] == amber and col['fast'] == amber, col)
    check('5. the 5K has its own color (not a status green, yellow or red)', col['five'] == 'rgb(226, 77, 139)', col)
    key = pg.locator('#runs-miles-key .viz-key').all_inner_texts()
    check('5. the miles chart has a legend: Long run, Intervals', key == ['Long run', 'Intervals'], key)
    segs = pg.evaluate("[...document.querySelectorAll('#runs-miles .viz-stack')].map(g => [g.dataset.week, [...g.querySelectorAll('.viz-seg')].map(s => s.dataset.key)])")
    check('5. week 1 stacks long run under intervals; week 2 is intervals only', segs == [['1', ['lr', 'iv']], ['2', ['iv']]], segs)
    gap = pg.evaluate("(() => { const s = [...document.querySelectorAll('#runs-miles .viz-stack[data-week=\"1\"] .viz-seg')].map(x => x.getBBox()); return Math.round((s[0].y - (s[1].y + s[1].height)) * 10) / 10; })()")
    check('5. a 2 px gap between the parts', gap == 2, gap)
    check('page fits the phone width', pg.evaluate('document.documentElement.scrollWidth <= window.innerWidth'))
    hs = pg.evaluate("[...document.querySelectorAll('.goal-tile, .run-fold, #runs-next-log, .run-item')].map(b => b.getBoundingClientRect().height)")
    check('tiles, folded runs, Log and the run rows are tap-sized (44 px or more)', len(hs) == 7 and all(h >= 44 for h in hs), hs)
    pg.screenshot(path=os.path.join(ROOT, 'tests', 'shots-runs-tab.png'), full_page=True) if os.environ.get('SHOTS') else None
    pg.click('.run-plan[data-run="run1"] .run-fold'); pg.wait_for_selector('#run-sheet')
    # v1.30.0: the run opens as a full page, Plan beside You, the check in words
    cmp = txt(pg, '#run-compare')
    check('v1.30.0 the run page: Plan about 28 min (5 x 2 min fast) beside You 61 min, Well over', 'Plan' in cmp and 'about 28 min' in cmp and '5 × 2 min fast' in cmp and 'You' in cmp and '61 min' in cmp and 'Well over' in cmp and 'week 2' in cmp, cmp)
    check('v1.30.0 the check in words, and that it moves nothing', '61 min is 218% of the plan\'s 28 min' in txt(pg, '#run-check') and 'never changes the plan' in txt(pg, '#run-check'), txt(pg, '#run-check'))
    check('v1.30.0 the run page is full screen, like a lift page, with a back arrow', 'sheet-page' in pg.get_attribute('#run-sheet >> xpath=..', 'class') and pg.locator('#run-sheet .lift-back').count() == 1)
    pg.click('#run-weeks'); pg.wait_for_selector('#run-sheet[data-run="run1"]')
    check('v1.30.0 See all 12 weeks opens the intervals\' 12 weeks', pg.locator('#run-sheet[data-run="run1"] #run-next').count() == 1)
    pg.evaluate("() => import('./js/ui.js').then(m => m.closeModal())"); pg.wait_for_timeout(200)
    pg.click('.run-item[data-id="r-2"]'); pg.wait_for_selector('#run-sheet')
    check('a tap on a run row opens it', 'Long run' in txt(pg, '#run-sheet'))
    pg.evaluate("() => import('./js/ui.js').then(m => m.closeModal())"); pg.wait_for_timeout(200)
    pg.click('[data-goal="5k"]'); pg.wait_for_selector('#run-sheet')
    check('1. a tap on the 5K tile opens the intervals\' 12 weeks', pg.get_attribute('#run-sheet', 'data-run') == 'run1')
    pg.evaluate("() => import('./js/ui.js').then(m => m.closeModal())"); pg.wait_for_timeout(200)
    pg.click('[data-goal="long"]'); pg.wait_for_selector('#run-sheet')
    check('1. a tap on the long run tile opens the long run\'s 12 weeks', pg.get_attribute('#run-sheet', 'data-run') == 'run2')
    pg.evaluate("() => import('./js/ui.js').then(m => m.closeModal())"); pg.wait_for_timeout(200)
    pg.click('#runs-next-log'); pg.wait_for_selector('#run-type')
    check('3. Log this run opens the form as a long run', pg.input_value('#run-type') == 'Long run', pg.input_value('#run-type'))
    ctx.close()

    print('Tuesday Nov 24 morning: the intervals are next, drawn as blocks')
    ctx, pg = open_at(browser, '2026-11-24T08:00:00-07:00', errors, [R1, R2], garmin=OK_GARMIN)
    check('3. today\'s intervals are the big card', pg.get_attribute('#runs-next', 'data-run') == 'run1' and 'today' in pg.get_attribute('#runs-next', 'class') and 'Next run · today' in txt(pg, '#runs-next'))
    kinds = pg.evaluate("[...document.querySelectorAll('#runs-next .wo-b')].map(b => b.className.replace('wo-b wo-', ''))")
    check('blocks: warm-up, 5 fast with 5 easy, cool-down', kinds == ['warm'] + ['fast', 'easy'] * 5 + ['cool'], kinds)
    wid = pg.evaluate("(() => { const b = [...document.querySelectorAll('#runs-next .wo-b')].map(x => x.getBoundingClientRect().width); return [b[0], b[1], b[11]]; })()")
    check('block widths follow the minutes (5 min warm-up wider than a 2 min fast part, 3 min cool-down between)', wid[0] > wid[2] > wid[1], wid)
    hts = pg.evaluate("[...document.querySelectorAll('#runs-next .wo-b')].slice(0, 3).map(x => x.getBoundingClientRect().height)")
    check('the fast parts stand tallest', hts[1] > hts[0] > hts[2], hts)
    fast = pg.evaluate("getComputedStyle(document.querySelector('#runs-next .wo-fast')).backgroundColor")
    check('5. the fast parts wear the intervals amber', fast == 'rgb(201, 138, 18)', fast)
    legend = txt(pg, '#runs-next .wo-legend')
    check('under the blocks: 5 min warm-up, about 28 min, 3 min cool-down', '5 min warm-up' in legend and 'about 28 min' in legend and '3 min cool-down' in legend, legend)
    lines = pg.locator('#runs-next .run-lines > div').all_inner_texts()
    check('the fast and easy lines stay; the warm-up line is in the blocks', len(lines) == 2 and lines[0].startswith('Fast:') and lines[1].startswith('Easy:'), lines)
    check('the long run follows as a short row, no blocks', pg.locator('.run-plan[data-run="run2"]').count() == 1 and pg.locator('.run-plan[data-run="run2"] .wo').count() == 0)
    day = pg.evaluate("[...document.querySelectorAll('#runs-strip .rw-day')].map(d => d.querySelector('.rw-mark').dataset.mark)")
    check('2. strip: intervals planned today (Tue), long run either weekend day', day == ['none', 'iv-planned', 'none', 'none', 'none', 'lr-planned', 'lr-planned'], day)
    ctx.close()

    print('Tuesday Dec 1: the first 5K check-in is today')
    ctx, pg = open_at(browser, '2026-12-01T09:00:00-07:00', errors, [R1, R2, R3], garmin=OK_GARMIN)
    hero = txt(pg, '#runs-next')
    check('3. the check-in is the big card, named once', hero.count('5K check-in') == 1 and pg.locator('#runs-next .run-next-name').count() == 0, hero)
    check('2. and it is today on the strip, in the 5K color', pg.evaluate("document.querySelector('#runs-strip .rw-day.today .rw-mark').dataset.mark") == 'fk-planned')
    check('1. the 5K tile says check-in today', 'Check-in today' in txt(pg, '[data-goal="5k"]'), txt(pg, '[data-goal="5k"]'))
    pg.click('#runs-next-log'); pg.wait_for_selector('#run-type')
    check('3. Log this run opens the form as a 5K test', pg.input_value('#run-type') == '5K test', pg.input_value('#run-type'))
    ctx.close()

    print('Garmin with a problem: the line goes to the top')
    ctx, pg = open_at(browser, '2026-11-26T15:00:00-07:00', errors, [R1, R2, R3], garmin={**OK_GARMIN, 'lastError': 'Garmin did not accept the key.'})
    top = pg.evaluate("(() => { const g = document.getElementById('garmin-row'); return [g.parentElement.id || g.parentElement.className, !!g.closest('#runs-list'), g.classList.contains('warn')]; })()")
    check('a Garmin problem shows above the cards, not tucked at the bottom', top[1] is False and top[2] is True, top)
    ctx.close()

    print('After two check-ins (Wed Dec 30)')
    ctx, pg = open_at(browser, '2026-12-30T12:00:00-07:00', errors, [R1, R2, R3, K1, K2])
    five = txt(pg, '[data-goal="5k"]')
    check('1. 5K tile: 26:00 big, 3:00 to go, next Tue Feb 2', '26:00' in five and '3:00 to go' in five and 'Next Tue, Feb 2' in five, five)
    w = pg.evaluate("document.querySelector('[data-goal=\"5k\"] .goal-bar span').style.width")
    check('1. a quarter of the way from the first check-in (27:00) to 23:00', w == '25%', w)
    tests = pg.locator('#runs-5k .goal-test').all_inner_texts()
    check('1. the check-ins so far, with the change', len(tests) == 2 and '27:00' in tests[0] and '26:00' in tests[1] and '−1:00' in tests[1], tests)
    key = pg.locator('#runs-miles-key .viz-key').all_inner_texts()
    check('5. the legend adds the 5K test once there is one', key == ['Long run', 'Intervals', '5K test'], key)
    check('page fits the phone width', pg.evaluate('document.documentElement.scrollWidth <= window.innerWidth'))
    ctx.close()

    print('A 5K that looks wrong')
    ctx, pg = open_at(browser, '2026-12-02T12:00:00-07:00', errors, [R1, R2, R3, KBAD])
    flag = txt(pg, '#runs-goal .goal-flag')
    check('a 48:20 5K is held for his OK under the goals', 'Check your Dec 1 5K' in flag and 'outside' in flag, flag)
    check('and the 5K tile still has no time', 'No time yet' in txt(pg, '[data-goal="5k"]'))
    pg.click('#runs-goal .goal-flag'); pg.wait_for_selector('#run-sheet')
    check('a tap opens the run with The time is right', pg.locator('#run-5k-ok').count() == 1)
    ctx.close()

    print('The computer')
    ctx, pg = open_at(browser, '2026-11-26T15:00:00-07:00', errors, [R1, R2, R3], size={'width': 1280, 'height': 900}, garmin=OK_GARMIN)
    cols = pg.evaluate("[[...document.querySelectorAll('.runs-main > *')].map(c => c.id), [...document.querySelectorAll('.runs-side > .card')].map(c => c.id), document.querySelector('.runs-main').getBoundingClientRect().top === document.querySelector('.runs-side').getBoundingClientRect().top, [...document.querySelectorAll('.runs-foot > *')].map(c => c.id), document.querySelector('.runs-foot').getBoundingClientRect().top >= Math.max(document.querySelector('.runs-main').getBoundingClientRect().bottom, document.querySelector('.runs-side').getBoundingClientRect().bottom) - 1]")
    check('two columns: this week and the planned runs on the left, miles and runs on the right; weeks ahead and goals below both', cols == [['runs-week', 'runs-done'], ['runs-miles', 'runs-list'], True, ['runs-ahead', 'runs-goal'], True], cols)
    ctx.close()

    # v1.30.0 (Cameron, Dec 12: "its a little more unclear"): a Saturday like his Dec 12. The intervals Tue were not
    # logged, the long run is done today, the week 2 long run and both week 3 runs were missed, a bike ride the Sunday
    # after the week 2 intervals. Made-up runs shaped like his log.
    print('Saturday Dec 12 (week 4): Tuesday\'s intervals not logged, the long run done today')
    B1 = {'id': 'garmin-5', 'garminId': '5', 'date': '2026-11-29', 'startTime': '13:32', 'type': 'Bike/rower sub', 'planId': None, 'minutes': 21.6, 'hr': 148, 'week': 2, 'source': 'garmin'}
    L4 = {'id': 'garmin-6', 'garminId': '6', 'date': '2026-12-12', 'startTime': '10:03', 'type': 'Long run', 'planId': 'run2', 'typeLocked': True, 'distance': 4.01, 'minutes': 43.92, 'hr': 152, 'week': 4, 'source': 'garmin'}
    ctx, pg = open_at(browser, '2026-12-12T14:27:00-07:00', errors, [R1, R2, R3, B1, L4], garmin=OK_GARMIN)
    hero = txt(pg, '#runs-next')
    check('the intervals card says it is not logged and where it still fits, on top (the Plan tab\'s words)', hero.startswith('Not logged Tue, Dec 8 · still fits today or Sunday') and 'Not done Tue' not in hero and 'open' in pg.get_attribute('#runs-next', 'class'), hero)
    tone = pg.evaluate("getComputedStyle(document.querySelector('#runs-next .run-next-top')).color")
    check('... in the amber of the Plan tab\'s missed banner', tone == 'rgb(251, 191, 36)', tone)
    day = pg.evaluate("[...document.querySelectorAll('#runs-strip .rw-day')].map(d => d.querySelector('.rw-mark').dataset.mark)")
    check('strip: Tue 8 missed (red ring), Sat 12 long run done, Sun 13 the intervals still fit (dashed)', day == ['none', 'iv-missed', 'none', 'none', 'none', 'lr-done', 'iv-planned'] and 'either' in pg.get_attribute('#runs-strip .rw-day[data-date="2026-12-13"] .rw-mark', 'class'), day)
    ring = pg.evaluate("getComputedStyle(document.querySelector('#runs-strip .rw-mark.missed')).boxShadow")
    check('the missed ring is the red of "not logged"', '255, 107, 107' in ring, ring)
    labs = [pg.get_attribute(f'#runs-strip .rw-day[data-date="{d}"]', 'aria-label') for d in ('2026-12-08', '2026-12-13')]
    check('a screen reader hears it too', labs == ['Tuesday, Dec 8, Intervals not logged', 'Sunday, Dec 13, Intervals still fits'], labs)
    five = txt(pg, '[data-goal="5k"]')
    check('5K tile: the Dec 1 check-in missed, the next Tue Dec 29 in 2 weeks', 'No time yet' in five and 'Dec 1 check-in missed' in five and 'Next Dec 29, in 2 weeks' in five, five)
    check('Planned runs: 4 of 7 done; missed week 2 long run, week 3 5K and long run', txt(pg, '#runs-goal-done') == '4 of 7 done' and txt(pg, '#runs-missed') == 'Missed: week 2 long run, week 3 5K and long run.', [txt(pg, '#runs-goal-done'), txt(pg, '#runs-missed')])
    pips = pg.evaluate("[...document.querySelectorAll('#runs-done .rk-cell')].slice(0, 5).map(c => [...c.querySelectorAll('.rk-pip')].map(p => p.dataset.pip).join(' '))")
    check('the 12 weeks: 1 both done, 2 long run missed, 3 both missed, 4 intervals open and long run done, 5 to come', pips == ['run1-done run2-done', 'run1-done run2-missed', 'run1-missed run2-missed', 'run1-open run2-done', 'run1-later run2-later'] and pg.locator('#runs-done .rk-cell.now[data-week="4"]').count() == 1, pips)
    check('week 3\'s first run is the 5K check-in, in the 5K color', 't-fk' in pg.get_attribute('#runs-done .rk-cell[data-week="3"] .rk-pip', 'class'))
    done = txt(pg, '.run-plan[data-run="run2"]')
    check('the long run done today is one row: HR high, its numbers', '✓ done' in done and '4.01 mi · 43:55 · 10:57/mi' in done and 'HR high' in done, done)
    pg.click('#runs-week .info-btn'); pg.wait_for_selector('.info-sheet')
    check('How to run them is behind the (i) on This week, as on Home', 'Run 1: Intervals.' in txt(pg, '.info-sheet') and 'Run 2: Long easy run.' in txt(pg, '.info-sheet') and pg.locator('.run-notes').count() == 0, txt(pg, '.info-sheet'))
    pg.evaluate("() => import('./js/ui.js').then(m => m.closeModal())"); pg.wait_for_timeout(200)
    lg = pg.evaluate("(() => { const b = document.getElementById('runs-next-log').getBoundingClientRect(), t = document.getElementById('tabs').getBoundingClientRect(); return [Math.round(b.bottom), Math.round(t.top)]; })()")
    check('Log this run is on the first screen, above the tab bar (Pixel-size phone)', lg[0] <= lg[1], lg)
    pg.click('.run-item[data-id="garmin-6"]'); pg.wait_for_selector('#run-compare')
    cmp = txt(pg, '#run-compare')
    check('the long run page: Long easy run week 4, Plan 3.75 mi (10% past 3.6) HR 130-150, You 4.01 mi 10:57/mi avg HR 152, HR high', 'Long easy run · week 4' in cmp and 'Plan 3.75 mi HR 130-150' in cmp and 'You 4.01 mi 10:57/mi · avg HR 152' in cmp and 'HR high' in cmp, cmp)
    check('... in words: within 20%, 2 over the easy range', '4.01 mi is within 20% of the plan\'s 3.75 mi. Avg HR 152 is 2 over the 130-150 easy range.' in txt(pg, '#run-check'), txt(pg, '#run-check'))
    pg.evaluate("() => import('./js/ui.js').then(m => m.closeModal())"); pg.wait_for_timeout(200)
    pg.click('.run-item[data-id="r-2"]'); pg.wait_for_selector('#run-compare')
    cmp = txt(pg, '#run-compare')
    check('the Nov 22 long run (before the heart rates started) asks no heart rate', 'Plan 3.5 mi' in cmp and 'HR 130-150' not in cmp and 'easy range' not in txt(pg, '#run-check'), cmp)
    pg.evaluate("() => import('./js/ui.js').then(m => m.closeModal())"); pg.wait_for_timeout(200)
    pg.click('.run-item[data-id="garmin-5"]'); pg.wait_for_selector('#run-sheet')
    check('the bike ride the Sunday after the week 2 intervals: nothing left to count it for, and it says so', pg.locator('#run-count-it').count() == 0 and txt(pg, '#run-compare') == 'It counts for no planned run and adds no miles.', txt(pg, '#run-sheet'))
    check('page fits the phone width', pg.evaluate('document.documentElement.scrollWidth <= window.innerWidth'))
    ctx.close()

    # v1.41.1 (daily check, Dec 28): Progress said "19.6 mi in 8 runs" and Runs "19.6 mi over 6 runs"; two were bike rides
    print('Monday Dec 28 (week 7): bike rides are not runs')
    B6 = {**B1, 'id': 'garmin-8', 'garminId': '8', 'date': '2026-12-21', 'startTime': '16:06', 'minutes': 70.07, 'hr': 134, 'week': 6}
    ctx, pg = open_at(browser, '2026-12-28T09:00:00-07:00', errors, [R1, R2, R3, B1, L4, B6], garmin=OK_GARMIN)
    heads = [h.replace('\n', ' ') for h in pg.locator('#runs-list .rl-head').all_inner_texts()]
    check('a week\'s head counts the runs behind its miles, and a week with only a ride counts none', len(heads) == 4 and 'run' not in heads[0] and 'Week 6' in heads[0] and '4 mi · 1 run' in heads[1] and '3.4 mi · 1 run' in heads[2] and '6.3 mi · 2 runs' in heads[3], heads)
    check('the rides keep their rows', pg.locator('.run-item[data-id="garmin-5"]').count() == 1 and pg.locator('.run-item[data-id="garmin-8"]').count() == 1)
    foot = txt(pg, '#runs-miles .card-foot')
    LIFT = {'id': 's-1', 'sessionId': 'lift1', 'sessionName': 'Lift 1: Legs', 'week': 6, 'date': '2026-12-23', 'startedAt': '2026-12-23T18:00:00Z', 'endedAt': '2026-12-23T19:00:00Z', 'status': 'complete', 'trims': [], 'whatChanged': [], 'prs': [],
            'sets': [{'exerciseId': 'back_squat', 'name': 'Back squat', 'setIndex': 1, 'weight': 205, 'reps': 5, 'rpe': 8, 'done': True, 'skipped': False}]}
    pg.evaluate("b => import('./js/store.js').then(m => m.importAll(b))", {**data([R1, R2, R3, B1, L4, B6]), 'sessions': [LIFT]}); pg.reload(); pg.wait_for_timeout(700)
    pg.click('#tabs button[data-view="progress"]'); pg.wait_for_selector('#progress-status')
    line = pg.locator('#progress-status p.muted').inner_text(); fold = txt(pg, '#run-folds [data-fold="run:miles"] .fold-head')
    check('Runs and Progress say the same: 13.7 mi, 4 runs', foot.startswith('13.7 mi over 4 runs') and '4 runs, 13.7 mi' in line and '13.7 mi in 4 runs so far' in fold, [foot, line, fold])
    ctx.close()

    print('Monday Dec 14 (week 5): his Dec 13 intervals on the watch, rated Easy (v1.33.0)')
    I13 = {'id': 'garmin-7', 'garminId': '7', 'date': '2026-12-13', 'startTime': '11:20', 'type': 'Intervals', 'planId': 'run1', 'typeLocked': True, 'distance': 2.76, 'minutes': 27.28, 'hr': 163, 'maxHr': 186, 'week': 4, 'source': 'garmin',
           'fastReps': 5, 'fastSeconds': 600, 'fastPace': 7.413, 'feel': 'easy'}
    ctx, pg = open_at(browser, '2026-12-14T09:00:00-07:00', errors, [R1, R2, R3, B1, L4, I13], garmin=OK_GARMIN)
    row = lambda w: txt(pg, f'#runs-ahead .wa-row[data-week="{w}"]')
    check('weeks ahead starts at this week: week 5 Tue Dec 15 5 × 3 min at 7:30-7:45, long run 4.25 mi', 'Dec 15' in row(5) and '5 × 3 min' in row(5) and '7:30-7:45' in row(5) and '4.25 mi' in row(5), row(5))
    check('week 7 is the 5K check-in; week 8 is an estimate (~) until it', '5K check-in' in row(7) and '~7:25-7:40' in row(8) and 'est' in pg.get_attribute('#runs-ahead .wa-row[data-week="8"]', 'class'), [row(7), row(8)])
    check('week 12: 7 mi long run', '7 mi' in row(12), row(12))
    say = txt(pg, '#runs-ahead-say')
    check('the note says what moves the paces, the estimate rate, and that long runs go by heart rate', 'rate' in say and '0.3% a week' in say and 'heart rate 130-150' in say, say)
    nxt = txt(pg, '#runs-next')
    check('the next run card asks 7:30-7:45 with the aim and the heart-rate check', '7:30-7:45' in nxt and 'Aim: 7:30' in nxt and 'reached 186' in nxt, nxt)
    pg.click('.run-item[data-id="garmin-7"]'); pg.wait_for_selector('#run-compare')
    cmp = txt(pg, '#run-compare')
    # v1.36.0: intervals with fast parts from the watch are checked on the fast parts (Plan 5 × 2 min | You 5 × 2:00)
    check('the run page: Plan 5 × 2 min at 7:45-8:15 | You 5 × 2:00 at 7:25 avg, max HR 186, on the fast minutes and pace', 'Plan 5 × 2 min 7:45-8:15/mi' in cmp and 'You 5 × 2:00 7:25/mi avg · max HR 186' in cmp and '10 fast minutes is within 20% of the 10 asked.' in cmp and 'The fast parts averaged 7:25, at or faster than the slow end, 8:15.' in cmp, cmp)
    check('the check says the fast parts and how they felt set the next pace', 'set the next interval pace' in txt(pg, '#run-check'), txt(pg, '#run-check'))
    feel = txt(pg, '#run-feel')
    check('How did the fast parts feel: Easy picked, what it did, the next ask', pg.locator('#run-feel-row .on').count() == 1 and 'Easy' in txt(pg, '#run-feel-row .on') and '7:30-7:45' in feel, feel)
    check('no 1-10 effort row on a paced run', pg.locator('#run-effort-row').count() == 0)
    pg.click('#run-feel-row [data-feel="hard"]'); pg.wait_for_timeout(300)
    feel = txt(pg, '#run-feel')
    check('Hard instead: the range holds at the plan\'s 8:00-8:25', '8:00-8:25' in feel and pg.locator('#run-feel-row .on').count() == 1 and 'Hard' in txt(pg, '#run-feel-row .on'), feel)
    pg.click('#run-feel-row [data-feel="easy"]'); pg.wait_for_timeout(300)
    check('back to Easy: 7:30-7:45 again', '7:30-7:45' in txt(pg, '#run-feel'))
    check('page fits the phone width', pg.evaluate('document.documentElement.scrollWidth <= window.innerWidth'))
    ctx.close()

    check('no page errors', not errors, errors)
    browser.close()
finally:
    server.terminate()

print('\nAll Runs tab checks passed' if not fails else f'\n{len(fails)} FAILED: {fails}')
sys.exit(1 if fails else 0)
