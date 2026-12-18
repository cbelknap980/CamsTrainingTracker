# reps-test.py - v1.36.0, Cameron (Dec 17 2026), about Garmin's rep-by-rep paces: "Yes, lets add that in. Then when
# coach reviews the data you set goals for the next session".
# His Dec 17 interval run with its laps (warm-up 4:13 at 8:26, 5 x 2:00 at 7:25, 7:15, 7:22, 7:11, 7:22, 2:00 easy
# between, cool-down): the run page shows Plan 5 x 3 min against You 5 x 2:00, each rep against the 2-min range, heart
# rate over 180 in red, what to fix on the watch, and the next intervals. A rep that looks wrong (GPS) asks for his OK
# or to be left out, and the pace waits. Phone size, Denver time.
# Run: python3 tests/reps-test.py   (serves the repo on :8097; SHOTS=dir saves screenshots at 2x)
import json, os, subprocess, sys, time, datetime
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = 8097
BASE = f'http://localhost:{PORT}/'
SHOTS = os.environ.get('SHOTS')
server = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT)], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
fails = []
def check(name, cond, info=''):
    print(('  ok   ' if cond else '  FAIL ') + name + ('' if cond else f'  -> {info}'))
    if not cond: fails.append(name)

def lap(intensity, seconds, meters, hr, max_hr, step):
    return {'intensity': intensity, 'seconds': seconds, 'meters': meters, 'speed': round(meters / seconds, 3), 'hr': hr, 'maxHr': max_hr, 'step': step}
def laps_of(meters, hrs=((160, 172), (166, 177), (168, 179), (171, 183), (173, 185))):
    out = [lap('WARMUP', 253.0, 804.67, 140, 155, 0)]
    for i, m in enumerate(meters):
        out.append(lap('ACTIVE', 120, m, hrs[i][0], hrs[i][1], 2))
        if i < len(meters) - 1: out.append(lap('RECOVERY', 120, 165, 150, 168, 3))
    return out + [lap('COOLDOWN', 412.7, 883.05, 150, 176, 4), lap('ACTIVE', 30.6, 60, 140, 150, None)]
REAL = [434.0, 444.0, 437.0, 448.0, 436.5]
GLITCH = [434.0, 444.0, 520.0, 448.0, 436.5]

LR = {'id': 'garmin-25375464070', 'garminId': '25375464070', 'date': '2026-12-12', 'startTime': '10:03', 'type': 'Long run', 'planId': 'run2', 'typeLocked': True, 'distance': 4.01, 'minutes': 43.92, 'hr': 152, 'maxHr': 177, 'week': 4, 'source': 'garmin'}
D13 = {'id': 'garmin-25387870393', 'garminId': '25387870393', 'date': '2026-12-13', 'startTime': '16:00', 'type': 'Intervals', 'planId': 'run1', 'typeLocked': True, 'distance': 2.76, 'minutes': 27.29, 'hr': 163, 'maxHr': 186, 'week': 4, 'source': 'garmin', 'fastReps': 5, 'fastSeconds': 600, 'fastPace': 7.414, 'feel': 'easy'}
D17 = {'id': 'garmin-25428801724', 'garminId': '25428801724', 'date': '2026-12-17', 'startTime': '14:52', 'type': 'Intervals', 'planId': 'run1', 'typeLocked': True, 'distance': 2.82, 'minutes': 29.1, 'hr': 163, 'maxHr': 185, 'week': 5, 'source': 'garmin', 'name': 'Lakewood - Interval (6X) run', 'fastReps': 5, 'fastSeconds': 600, 'fastPace': 7.317}

def data(runs):
    return {'app': 'CamsTrainingTracker', 'appVersion': '1.36.0', 'pairTotals': 'none', 'settings': {'startDate': '2026-11-16', 'bodyweightLb': 165},
            'targets': {'back_squat': {'weight': 205, 'reps': 5, 'stall': 0, 'source': 'coach'}}, 'sessions': [], 'runs': runs}

def open_at(browser, iso, errors, meters, scale=1):
    ctx = browser.new_context(viewport={'width': 393, 'height': 851}, reduced_motion='reduce', device_scale_factor=scale, is_mobile=True, has_touch=True, timezone_id='America/Denver')
    ctx.route('https://api.github.com/**', lambda r: r.abort())
    pg = ctx.new_page(); pg.on('pageerror', lambda e: errors.append(str(e)))
    pg.clock.install(time=datetime.datetime.fromisoformat(iso))
    pg.goto(BASE); pg.wait_for_selector('#view')
    # the laps as the phone saves them: the app's own garminLaps on what the Garmin job writes
    pg.evaluate("""async ([b, raw]) => {
      const R = await import('./js/runs.js'); const S = await import('./js/store.js');
      b.runs = b.runs.map(r => (r.id === 'garmin-25428801724' ? { ...r, laps: R.garminLaps({ laps: raw }) } : r));
      await S.importAll(b);
    }""", [data([LR, D13, D17]), laps_of(meters)])
    pg.reload(); pg.wait_for_timeout(700)
    pg.evaluate("() => import('./js/ui.js').then(m => m.hideToast())")
    pg.click('button[data-view="runs"]'); pg.wait_for_selector('#runs-week'); pg.wait_for_timeout(200)
    return ctx, pg
txt = lambda pg, sel: pg.locator(sel).first.inner_text().replace('\n', ' ')
def shot(pg, sel, name):
    # the run page scrolls inside its sheet; put the card just under the page's header
    pg.evaluate("""sel => { const head = document.querySelector('#run-sheet .lift-head'); const box = document.querySelector('#run-sheet').parentElement;
      let s = box; while (s && s.scrollHeight <= s.clientHeight + 1) s = s.parentElement; s = s || document.scrollingElement;
      if (!sel) { s.scrollTop = 0; return; }
      const t = document.querySelector(sel).getBoundingClientRect().top - (head ? head.getBoundingClientRect().bottom : 0) - 8; s.scrollTop += t; }""", sel)
    pg.wait_for_timeout(120); pg.screenshot(path=os.path.join(SHOTS, name))

try:
  with sync_playwright() as p:
    chrome = os.environ.get('CHROME_PATH') or next((c for c in ('/usr/bin/google-chrome', '/opt/pw-browsers/chromium') if os.path.exists(c)), None)
    browser = p.chromium.launch(executable_path=chrome, headless=True, args=['--no-sandbox'])
    errors = []

    print('His Dec 17 intervals, rep by rep (Thu Dec 17, 9 PM)')
    ctx, pg = open_at(browser, '2026-12-17T21:00:00-07:00', errors, REAL, 2 if SHOTS else 1)
    row = txt(pg, '.run-item[data-id="garmin-25428801724"]')
    check('the Runs list: Dec 17 reads A bit short (2-min reps when 3 were asked)', 'A bit short' in row, row)
    pg.click('.run-item[data-id="garmin-25428801724"]'); pg.wait_for_selector('#run-reps'); pg.wait_for_timeout(150)
    cmp_ = txt(pg, '#run-compare')
    check('Plan 5 × 3 min at 7:30-7:45, HR 170-180 at the end | You 5 × 2:00 at 7:19 avg, max HR 185', 'Plan 5 × 3 min 7:30-7:45/mi · HR 170-180 at the end' in cmp_ and 'You 5 × 2:00 7:19/mi avg · max HR 185' in cmp_, cmp_)
    check('the check in words: 10 fast minutes of 15, all 5 reps at or faster than 7:45 for 2-min reps', '10 fast minutes is 67% of the 15 asked: you ran 5 × 2:00 and this week asks 5 × 3 min.' in cmp_ and '5 of 5 reps at or faster than 7:45, the slow end for 2-min reps.' in cmp_, cmp_)
    reps = pg.locator('#run-reps-list .rr-row.rep')
    paces = [pg.locator(f'#run-reps-list .rr-row.rep[data-rep="{n}"] .rr-pace').inner_text() for n in range(1, 6)]
    check('Each rep: 5 rows, 7:25, 7:15, 7:22, 7:11, 7:22, all green', reps.count() == 5 and paces == ['7:25', '7:15', '7:22', '7:11', '7:22'] and pg.locator('#run-reps-list .rr-pace.good').count() == 5, paces)
    check('the chip: 5 of 5 at pace', txt(pg, '#run-reps-chip') == '5 of 5 at pace')
    plan_line = txt(pg, '#run-reps-plan')
    check('the plan line: 7:25-7:45 for 2-min reps, this week asked 5 × 3 min, set the watch to 3 min', plan_line == 'Plan: 7:25-7:45 a mile for 2-min reps, heart rate 170-180 by the end of each. This week asks 5 × 3 min at 7:30-7:45: set the watch workout to 3-min reps.', plan_line)
    lst = txt(pg, '#run-reps-list')
    check('warm-up 4:13 at 8:26, 4 easy parts, cool-down, the lap after', 'Warm-up 4:13' in lst and '8:26' in lst and pg.locator('#run-reps-list .rr-row.easy').count() == 4 and 'Cool-down 6:53' in lst and pg.locator('#run-reps-list .rr-row.other').count() == 1, lst)
    over = pg.locator('#run-reps-list .rr-row.rep .rr-hr b.over').all_inner_texts()
    check('max heart rate over 180 in red: reps 4 and 5 (183, 185)', [o.strip(' ·') for o in over] == ['183', '185'], over)
    dots = pg.evaluate("[...document.querySelectorAll('#run-reps-list .rr-row.rep')].map(r => { const b = r.querySelector('.rr-band').getBoundingClientRect(), d = r.querySelector('.rr-dot').getBoundingClientRect(), x = d.left + d.width / 2; return x < b.left - 1 ? 'slower' : (x > b.right + 1 ? 'faster' : 'on'); })")
    check('each rep\'s dot against the 7:25-7:45 band: rep 1 (7:25) on its fast edge, the rest past it, none slower', dots == ['on', 'faster', 'faster', 'faster', 'faster'], dots)
    say = txt(pg, '#run-reps-say')
    check('the summary: reps, average 7:19, even, heart rate passed 180 on rep 4', say == 'Reps 7:25, 7:15, 7:22, 7:11 and 7:22 a mile (average 7:19), even. Heart rate passed 180 on rep 4 of 5 (max 185).', say)
    feel = txt(pg, '#run-pace-say')
    check('the feel card: the range starts at 7:19, next Tue Dec 22: 5 × 3 min at 7:25-7:40', 'Fast parts 7:19/mi against 7:25-7:45 asked' in feel and 'Next intervals, Dec 22: 5 × 3 min at 7:25-7:40' in feel, feel)
    hs = pg.evaluate("[...document.querySelectorAll('#run-reps-list .rr-row.rep')].map(r => r.getBoundingClientRect().height)")
    check('rep rows are at least 40 px and the page fits the phone width', all(h >= 40 for h in hs) and pg.evaluate('document.documentElement.scrollWidth <= window.innerWidth'), hs)
    check('no rep check box when every rep reads right', pg.locator('#run-reps-check').count() == 0)
    if SHOTS:
        os.makedirs(SHOTS, exist_ok=True)
        shot(pg, None, '1-dec17-run-page.png')
        shot(pg, '#run-reps', '2-dec17-each-rep.png')
        shot(pg, '#run-feel', '3-dec17-next-session.png')
    ctx.close()

    print('A rep that looks wrong (rep 3 reads 6:11, 15% faster than the others)')
    ctx, pg = open_at(browser, '2026-12-17T21:00:00-07:00', errors, GLITCH, 2 if SHOTS else 1)
    row = txt(pg, '.run-item[data-id="garmin-25428801724"]')
    check('the Runs list says Check reps', 'Check reps' in row, row)
    pg.click('.run-item[data-id="garmin-25428801724"]'); pg.wait_for_selector('#run-reps-check'); pg.wait_for_timeout(150)
    box = txt(pg, '#run-reps-check')
    check('Check this: rep 3 at 6:11 is 15% faster than your other reps; the pace waits', 'Check this: rep 3 at 6:11 is 15% faster than your other reps (7:19).' in box and "won't move until you say" in box and 'The numbers are right' in box and 'Leave rep 3 out' in box, box)
    check('rep 3 shows a ? in yellow', txt(pg, '#run-reps-list .rr-row.rep[data-rep="3"] .rr-pace') == '6:11 ?' and pg.locator('#run-reps-list .rr-row.rep[data-rep="3"] .rr-pace.near').count() == 1)
    feel = txt(pg, '#run-pace-say')
    nxt = pg.evaluate("Promise.all([import('./js/runs.js'), import('./js/store.js'), import('./js/data.js')]).then(async ([R, S, D]) => { const d = D.getData(); return R.nextIntervals(d.plan, { startDate: '2026-11-16' }, await S.getRuns(), new Date()).ask.pace; })")
    check('the feel card points at it, names no new pace, and Dec 22 stays at 7:30-7:45', feel == 'Check the rep marked under Each rep first: your interval pace stays where it was until you do.' and nxt == '7:30-7:45' and pg.locator('#run-pace-check').count() == 0, [feel, nxt])
    if SHOTS:
        shot(pg, '#run-reps', '4-rep-that-looks-wrong.png')
    pg.click('#run-reps-out'); pg.wait_for_timeout(400)
    pg.wait_for_selector('#run-reps')
    check('Leave rep 3 out: the row fades, the box goes, Put rep 3 back is offered', pg.locator('#run-reps-list .rr-row.rep.out[data-rep="3"]').count() == 1 and pg.locator('#run-reps-check').count() == 0 and txt(pg, '#run-reps-back') == 'Put rep 3 back')
    feel = txt(pg, '#run-pace-say')
    check('…and the range moves on the other 4 (7:18): Dec 22 at 7:25-7:40', 'Fast parts 7:18/mi' in feel and '7:25-7:40' in feel, feel)
    saved = pg.evaluate("import('./js/store.js').then(m => m.getRuns()).then(rs => rs.find(r => r.id === 'garmin-25428801724').repsOut)")
    check('saved on the run as repsOut [3]', saved == [3], saved)
    pg.click('#run-reps-back'); pg.wait_for_timeout(400); pg.wait_for_selector('#run-reps-check')
    pg.click('#run-reps-ok'); pg.wait_for_timeout(400)
    check('The numbers are right: no box, rep 3 counts (no ?)', pg.locator('#run-reps-check').count() == 0 and txt(pg, '#run-reps-list .rr-row.rep[data-rep="3"] .rr-pace') == '6:11')
    ctx.close()
    check('no page errors', not errors, errors[:3])
    browser.close()
finally:
    server.terminate()

print(f'\n{len(fails)} FAILED' if fails else '\nAll reps tests passed')
sys.exit(1 if fails else 0)
