// plan-view.js - v1.9 Plan tab: goals in order, the 12 weeks, this week day by day, every session as planned with
// next targets, and the coach check-in thread. Reads the plan data and what the app stores; writes only check-ins.
// v1.18.3: on the phone (under 1000 px wide) the tab splits into Week, Sessions, Goals and Check-ins, one at a time,
// with one session shown at a time (Cameron, Nov 22: "too busy and requires too much scrolling", picked option B).
// A computer keeps every card on one page in two columns.
// v1.18.11: each session is one line a lift (sets x reps, weight, a chevron); a tap opens the lift page
// (lift-detail.js), which can set the next target or a week-12 goal through opts.saveTarget and opts.saveGoal.
// v1.18.14 (Cameron, Nov 25: "This page still feels clunky"): on a computer the page leads with today's session, flags
// what this week has not logged and where it still fits, puts the other days on one line each (a click opens one),
// shows the phases on the week strip, and keeps goals, check-ins and an "About this plan" fold in a right column.

import { el, infoBtn } from './ui.js';
import { nextNumbers, nextWeekOf, vsLast, liftTime } from './lift-goal.js';
import { openLiftDetail } from './lift-detail.js';
import { fmtWeight, fmtDate, fmtMinutes, repsText, weekNumber, phaseForWeek, parseISODate, toISODate, heightOf } from './data.js';
import { TAGS, thread } from './coach.js';
import { nextLift, liftDone, liftDoneOn } from './catchup.js';
import { countsFor, weekRuns, weekRange, openRunDays, runLine, intervalPlan, longRunPlan, checkIns, fmtSeconds, fmtDuration, FEELS, isPacedRun, runDayLine, runMinutesRange } from './runs.js';
import { openRunDetail, nextRow } from './run-detail.js';
import { stationFor, emomMinutesFor, extraFor } from './builder.js';
import { engineTargets, stationLabel, targetFor, altsOf, stationAhead, aheadText } from './engine.js';

const DAYS = [['1', 'Mon'], ['2', 'Tue'], ['3', 'Wed'], ['4', 'Thu'], ['5', 'Fri'], ['6', 'Sat'], ['0', 'Sun']];
const when = iso => { const d = new Date(iso); return `${fmtDate(toISODate(d))}, ${d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`; };

function goalsCard(goals, withRules = true) {
  return el('div', { class: 'card', id: 'plan-goals' }, [
    el('h3', {}, 'Goals, most important first'),
    el('ol', { class: 'goal-list' }, goals.goals.map(g => el('li', {}, [el('b', {}, g.name), el('div', { class: 'muted' }, g.measure)]))),
    withRules ? el('h3', { style: 'margin-top:14px' }, 'How the plan works') : null,
    withRules ? el('ul', { class: 'lines' }, goals.rules.map(r => el('li', {}, r))) : null
  ]);
}

const phaseList = (plan, week) => el('div', { class: 'phase-list' }, plan.phases.map(ph => el('div', { class: 'phase-row' + (ph.weeks.includes(week) ? ' now' : '') }, [
  el('span', { class: `phase-dot ph-${ph.id}` }),
  el('div', {}, [el('b', {}, `${ph.name} `), el('span', { class: 'muted' }, ph.weeks.length > 1 ? `weeks ${ph.weeks[0]}–${ph.weeks[ph.weeks.length - 1]}` : `week ${ph.weeks[0]}`), el('div', { class: 'muted' }, ph.note)])
])));

function weeksCard(plan, week) {
  const cells = [];
  for (let w = 1; w <= 12; w++) {
    const ph = phaseForWeek(plan, w);
    cells.push(el('div', { class: `wk-cell ph-${ph.id}` + (w === week ? ' now' : '') + (w < week ? ' past' : ''), title: `Week ${w}: ${ph.name}` }, `${w}`));
  }
  return el('div', { class: 'card', id: 'plan-weeks' }, [
    el('h3', {}, '12 weeks'),
    el('div', { class: 'wk-strip' }, cells.concat(testMarks(plan, 2))),
    phaseList(plan, week)
  ]);
}

/** v1.24.0: the 5K check-in weeks as marks under the week strip (one per column, empty where there is none). */
function testMarks(plan, row) {
  const weeks = new Set((plan.runs || []).flatMap(r => (r.tests || []).map(t => t.week)));
  const marks = [];
  for (let w = 1; w <= 12; w++) marks.push(el('div', { class: 'wk-mark' + (weeks.has(w) ? ' on' : ''), style: `grid-column:${w}${row ? `;grid-row:${row}` : ''}`, ...(weeks.has(w) ? { title: `Week ${w}: 5K check-in`, 'data-test-week': w } : { 'aria-hidden': 'true' }) }, weeks.has(w) ? '5K' : ''));
  return marks;
}

function thisWeekCard(plan, settings, sessions, runs, today, week, onPick, core, onCore) {
  const start = parseISODate(settings.startDate);
  start.setDate(start.getDate() + (week - 1) * 7);
  const todayIso = toISODate(today);
  const weekEndDate = new Date(start); weekEndDate.setDate(start.getDate() + 6);
  const weekEnd = toISODate(weekEndDate);
  const rows = DAYS.map(([dow], i) => {
    const d = new Date(start); d.setDate(start.getDate() + i);
    const iso = toISODate(d);
    const id = plan.calendar[dow];
    const lift = id ? plan.sessions.find(s => s.id === id) : null;
    const run = id ? plan.runs.find(r => r.id === id) : null;
    const test = run && (run.tests || []).find(t => t.week === week);
    const done = lift ? sessions.find(s => s.sessionId === id && s.week === week) : (run ? runs.find(r => r.date >= toISODate(start) && r.date <= weekEnd && countsFor(plan, r, run)) : null); // v1.12: a run done on another day of the week still counts; v1.18.1: a Garmin run only once he counts it
    // v1.31.0: the home core session sits on its planned day (Thursday) and can be done on any day, so it is never "not logged"
    const coreHere = core && core.week === week && String(core.dow) === String(dow) && !lift && !run;
    if (coreHere) {
      const open = onCore || null;
      return el('div', { class: 'day-row' + (iso === todayIso ? ' today' : '') + (open ? ' tappable' : ''), 'data-day': dow, 'data-core': core.version, ...(open ? { role: 'button', tabindex: '0', onclick: open, onkeydown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } } } : {}) }, [
        el('span', { class: 'day-name' }, d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric' })),
        el('span', {}, [`Home core ${core.version}`, el('span', { class: 'muted' }, core.done ? '' : ` · ${core.minutes} min, any day`)]),
        el('span', { class: 'day-status ' + (core.done ? 'done' : '') }, core.done ? '✓ done' : (iso === todayIso ? 'today' : ''))
      ]);
    }
    const status = done ? 'done' : (iso < todayIso && (lift || run) ? 'missed' : '');
    const pick = onPick && (lift || run) ? () => onPick(lift ? lift.id : 'runs') : null;
    return el('div', { class: 'day-row' + (iso === todayIso ? ' today' : '') + (pick ? ' tappable' : ''), 'data-day': dow, ...(pick ? { role: 'button', tabindex: '0', onclick: pick, onkeydown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } } } : {}) }, [
      el('span', { class: 'day-name' }, d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric' })),
      el('span', {}, lift ? lift.name : (run ? (test ? `${run.name.split(':')[0]}: ${test.name}` : run.name) : el('span', { class: 'muted' }, 'Rest or make-up day'))),
      el('span', { class: 'day-status ' + status }, status === 'done' ? '✓ done' : (status === 'missed' ? 'not logged' : (iso === todayIso ? 'today' : '')))
    ]);
  });
  return el('div', { class: 'card', id: 'plan-week' }, [el('h3', {}, `Week ${week}, day by day`), ...rows]);
}

// v1.18.11 (Cameron, Nov 25: "The base view should just be weight and sets. Make more compact. When we click in then
// show detail and plan. Also provide a button or [cue] to show I can click in for more details."): one line per lift,
// its sets x reps and weight for the next time that session comes round, and a chevron. Rest, the plan's rep range,
// the chart and the goal are one tap in (lift-detail.js).
const chevron = () => {
  const NS = 'http://www.w3.org/2000/svg';
  const g = document.createElementNS(NS, 'svg');
  g.setAttribute('viewBox', '0 0 16 16'); g.setAttribute('aria-hidden', 'true');
  const pth = document.createElementNS(NS, 'path');
  pth.setAttribute('d', 'M6 3.5 10.5 8 6 12.5'); pth.setAttribute('fill', 'none'); pth.setAttribute('stroke', 'currentColor');
  pth.setAttribute('stroke-width', '2'); pth.setAttribute('stroke-linecap', 'round'); pth.setAttribute('stroke-linejoin', 'round');
  g.appendChild(pth);
  return g;
};

/** What one row shows: { sets, weight } as text for the next time, from the plan item and the stored target. */
export function rowNumbers(data, it, b, t, phaseId) {
  const ex = data.plan.exercises[it.exercise] || { name: it.exercise };
  const n = nextNumbers(data, it, b, t, phaseId);
  let reps = '';
  if (ex.timed || n.hold) reps = n.hold ? `${n.hold} s${it.perSide || ex.perSide ? '/side' : ''}` : 'hold';   // v1.28.5: the seconds, which now grow
  else if (n.reps != null) reps = String(n.reps);
  else if (n.range) reps = repsText(n.range);
  if (ex.height) return { sets: n.sets ? `${n.sets} × ${reps}` : reps, weight: `${heightOf(ex, t)} in` };   // v1.38.0: box jumps
  const weight = n.weight != null ? `${ex.equipment === 'weighted_bw' ? '+' : ''}${fmtWeight(n.weight)} lb` : (ex.equipment === 'bodyweight' || ex.timed || n.hold ? 'bw' : '');
  return { sets: n.sets ? `${n.sets} × ${reps}` : reps, weight };
}

function sessionCard(data, s, onEx) {
  const { plan, settings, targets, sessions } = data;
  const week = nextWeekOf(plan, settings, sessions, s.id, data.today || new Date());
  const phaseId = phaseForWeek(plan, week).id;
  const time = liftTime(data, s, week, data.today || new Date());   // v1.39.5: the start page's minutes
  const rows = [];
  for (const b of s.blocks) {
    if (b.type === 'warmup' || b.type === 'stretch') {
      rows.push(el('div', { class: 'ex-blk ex-blk-quiet' }, `${b.name} · ${fmtMinutes(time.blocks[b.id])}`));
      continue;
    }
    if (b.type === 'emom') {
      const st = b.stations || [];
      // v1.21.0: the stations of the coming week (the rower and the sled in their weeks), or that week's benchmark
      const wk = emomMinutesFor(b, week);
      if (wk.test) {
        rows.push(el('div', { class: 'ex-blk' }, `${b.name} · benchmark, up to ${Math.round(wk.test.seconds / 60)} min${b.room ? ` · ${b.room}` : ''}`));
        rows.push(el('div', { class: 'ex-emom' }, [el('span', {}, wk.test.name), wk.test.cue ? el('span', { class: 'muted' }, wk.test.cue) : null]));
        continue;
      }
      rows.push(el('div', { class: 'ex-blk' }, `${b.name} · EMOM ${wk.minutes || b.minutes} min${b.room ? ` · ${b.room}` : ''}`));
      // v1.29.0: every station with its target for that week (from his last Engine, or the plan's start)
      const eng = data.rules ? engineTargets({ plan, rules: data.rules, sessions, week }) : null;
      st.forEach((x0, i) => {
        const x = stationFor(x0, week);
        const label = x.id ? stationLabel(x, targetFor(x, eng)) : x.name;
        // v1.41.0 (Cameron, Dec 27: "Lets add progression to the plan"): last time, and where it goes when he makes every round
        const last = x.id && eng && eng[x.id] && eng[x.id].from === 'log' && eng[x.id].last ? `Last ${eng[x.id].last}` : '';
        const ahead = x.id && eng ? aheadText(x, stationAhead(b, x, targetFor(x, eng), week, data.rules)) : '';
        const road = [last, ahead].filter(Boolean).join(' · ').replace(/(?: (?:in|lb))? × /g, m => m.replace(/ /g, '\u00a0'));
        // v1.38.0: only what is still to come (the ski-legs stations run to the end of the block)
        const later = altsOf(x0).filter(a => a.id !== x.id && a.weeks.some(w => w > week));
        const other = later.map(a => `Weeks ${a.weeks.filter(w => w > week).join(', ')}: ${a.name}.`).join(' ');
        rows.push(el('div', { class: 'ex-emom', 'data-station': x.id || '' }, [el('span', {}, `Minute ${i + 1}: ${label}`), road ? el('span', { class: 'ex-ahead' }, road) : null, x.cue || other ? el('span', { class: 'muted' }, [x.cue, other].filter(Boolean).join(' ')) : null]));
      });
      continue;
    }
    // v1.27.0 (Cameron, Dec 2): the Extra, one CrossFit-style EMOM a week in turn, not counted in the session's time
    const opt = b.type === 'iftime' ? extraFor(b, week) : null;
    if (opt) {
      // only the first letter goes small, so a name like Echo bike keeps its capital
      const low = t => t.charAt(0).toLowerCase() + t.slice(1);
      const others = (b.rotation || []).filter(x => x !== opt).map(x => low(x.name));
      rows.push(el('div', { class: 'ex-blk', id: 'plan-extra' }, `Extra · EMOM ${b.minutes} min · optional, not in the time${b.room ? ` · ${b.room}` : ''}`));
      (opt.stations || []).forEach((st, i) => rows.push(el('div', { class: 'ex-emom' }, [
        el('span', {}, (opt.stations.length > 1 ? `${i === 0 ? 'Odd' : 'Even'} minutes: ` : 'Every minute: ') + st.name),
        st.cue ? el('span', { class: 'muted' }, st.cue) : null
      ])));
      if (others.length) rows.push(el('div', { class: 'ex-emom' }, [el('span', { class: 'muted' }, `Week ${week}: ${low(opt.name)}. It changes every week: ${others.join(', ')}.`)]));
      continue;
    }
    const label = b.type === 'finisher' ? `Finisher · ${b.rounds} rounds` : (b.type === 'iftime' ? 'If there is time' : `${b.name} · ${b.type === 'superset' ? 'superset' : 'straight sets'}`);
    rows.push(el('div', { class: 'ex-blk' }, label));
    for (const it of b.items || []) {
      if (!it.exercise) continue;
      const ex = plan.exercises[it.exercise] || { name: it.exercise };
      const n = rowNumbers(data, it, b, targets[it.exercise], phaseId);
      const tap = onEx ? () => onEx(it.exercise, s.id) : null;
      // v1.33.0 (Cameron, Dec 13: "remove slow sub text its confusing. replace w/ a faint last week indicator. Show if
      // I'm increasing from last week or staying the same"): next time against what the last session of this lift asked
      const vs = vsLast(data, it, b, targets[it.exercise], phaseId, week);
      rows.push(el(tap ? 'button' : 'div', { class: 'ex-row', 'data-ex': it.exercise, ...(tap ? { type: 'button', onclick: tap, 'aria-label': `${ex.name}, ${n.sets}${n.weight ? `, ${n.weight}` : ''}${vs ? `, ${vs.text}` : ''}. Open for the plan and chart.` } : {}) }, [
        el('span', { class: 'ex-name' }, [ex.name, vs ? el('span', { class: `ex-vs ${vs.dir}`, 'data-vs': vs.dir }, vs.text) : null]),
        el('span', { class: 'ex-sets' }, n.sets),
        el('span', { class: 'ex-wt' + (n.weight === 'bw' || !n.weight ? ' muted' : '') }, n.weight || '–'),
        tap ? el('span', { class: 'ex-go' }, chevron()) : null
      ]));
    }
  }
  const ph = phaseForWeek(plan, week);
  return el('div', { class: 'card plan-session', 'data-session': s.id }, [
    el('div', { class: 'ps-head' }, [
      el('h2', {}, s.name),
      s.goal ? infoBtn(s.name, s.goal, `What ${s.name} is for`) : null
    ]),
    el('div', { class: 'muted ps-sub' }, `${s.day} · about ${fmtMinutes(time.seconds)} · week ${week}${ph.id !== 'build' && ph.id !== 'baseline' ? `, ${ph.name.toLowerCase()}` : ''}`),
    time.addOn ? el('div', { class: 'muted ps-sub', id: 'plan-owed-in' }, `${time.addOn.from}'s ${time.addOn.name} is added at the end: ${time.addOn.minutes} of these minutes.`) : null,
    onEx ? el('div', { class: 'ps-hint' }, ['Next time. Tap a lift for its plan and chart ', el('span', { class: 'ex-go mini' }, chevron())]) : null,
    el('div', { class: 'ex-list' }, rows)
  ]);
}

/**
 * v1.24.0 (Cameron, Nov 26: "lets put these 5k tests in the plan as defined points... show the plan over the 12 week
 * sprints (similar to how we show the plan for weights)"): the runs as rows like the lifts, what each asks next and a
 * chevron into its 12 weeks (run-detail.js), then the 5K check-ins as fixed points, each one tap from its week.
 */
function runsCard(data, onRun) {
  const { plan, settings, runs } = data;
  const today = data.today || new Date();
  const week = Math.max(1, Math.min(12, weekNumber(today, settings.startDate)));
  const rows = [];
  let testRun = null;
  for (const run of plan.runs || []) {
    const list = run.intervals ? intervalPlan(plan, settings, runs, run, today) : (run.distance ? longRunPlan(plan, settings, runs, run, today) : null);
    if (!list) continue;
    if (run.tests && run.tests.length) testRun = run;
    const n = nextRow(list, settings, today);
    const label = run.name.includes(': ') ? run.name.split(': ')[1] : run.name;
    let name = label, main = '–', side = '';
    if (n && n.kind === 'test') { name = '5K check-in'; main = '3.1 mi'; side = monthDay(n.date); }
    else if (n && n.kind === 'intervals') { main = `${n.reps} × ${n.hardMin} min`; side = n.pace || (n.waitsFor ? 'pace: 5K' : ''); }
    else if (n && n.miles != null) { name = 'Long run'; main = `${n.miles} mi`; side = run.hr && run.hr.easy ? `HR ${run.hr.easy[0]}-${run.hr.easy[1]}` : 'easy'; }
    const tap = onRun ? () => onRun(run.id) : null;
    rows.push(el(tap ? 'button' : 'div', { class: 'ex-row run-row', 'data-run': run.id, ...(tap ? { type: 'button', onclick: tap, 'aria-label': `${name}, ${main}${side ? `, ${side}` : ''}. Open for its 12 weeks.` } : {}) }, [
      el('span', { class: 'ex-name' }, [name, el('span', { class: 'muted run-row-day' }, n ? (n.kind === 'test' || n.kind === 'intervals' ? ` · ${run.day.slice(0, 3)}` : ' · weekend') : '')]),
      el('span', { class: 'ex-sets' }, main),
      el('span', { class: 'ex-wt' + (side ? '' : ' muted') }, side || '–'),
      tap ? el('span', { class: 'ex-go' }, chevron()) : null
    ]));
  }
  const checks = testRun ? checkIns(plan, settings, runs, testRun) : [];
  const todayIso = toISODate(today);
  const chips = checks.map(c => el(onRun ? 'button' : 'div', { class: 'rk-chip' + (c.result ? ' done' : (c.date < todayIso ? ' missed' : '')), 'data-test-week': c.week, ...(onRun ? { type: 'button', onclick: () => onRun(testRun.id, c.week) } : {}) }, [
    el('b', {}, `Week ${c.week}`), el('span', {}, c.result ? fmtSeconds(c.result.seconds) : monthDay(c.date))
  ]));
  return el('div', { class: 'card plan-runs', id: 'plan-runs' }, [
    el('div', { class: 'ps-head' }, [el('h2', {}, 'Runs'), infoBtn('Runs', plan.runs.map(r => `${r.name}. ${r.note}`), 'How the runs work')]),
    el('div', { class: 'muted ps-sub' }, `Intervals Tuesday, long run at the weekend · week ${week}`),
    onRun ? el('div', { class: 'ps-hint' }, ['Next time. Tap a run for its 12 weeks ', el('span', { class: 'ex-go mini' }, chevron())]) : null,
    el('div', { class: 'ex-list' }, rows),
    checks.length ? el('div', { class: 'rk-head' }, [el('b', {}, '5K check-ins'), el('span', { class: 'muted small' }, testRun.goal && testRun.goal.fiveK ? `Goal ${testRun.goal.fiveK}` : '')]) : null,
    checks.length ? el('div', { class: 'rk-chips', id: 'plan-checkins' }, chips) : null
  ]);
}

/** v1.33.0: the latest logged run that counts for each planned run, newest first: [{ run, r }]. */
function latestPlanRuns(data) {
  const { plan, runs } = data;
  const out = [];
  for (const run of plan.runs || []) {
    const r = (runs || []).filter(x => countsFor(plan, x, run)).sort((a, b) => (`${a.date} ${a.startTime || ''}` < `${b.date} ${b.startTime || ''}` ? 1 : -1))[0];
    if (r) out.push({ run, r });
  }
  return out.sort((a, b) => (a.r.date < b.r.date ? 1 : -1));
}

/** "Intervals, Sun Dec 13" for a run. */
function runLabel(data, id) {
  const r = (data.runs || []).find(x => x.id === id);
  return r ? `${r.type}, ${parseISODate(r.date).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}` : 'a run';
}

/** A run's numbers for the check-in box: the fast parts and heart rate for intervals, distance and heart rate otherwise. */
function runPerf(data, r) {
  const parts = [r.distance ? `${r.distance} mi` : null, r.minutes ? fmtDuration(r.minutes) : null];
  if (r.fastPace) parts.push(`fast parts ${fmtDuration(r.fastPace)}/mi${r.fastReps ? ` (${r.fastReps} reps)` : ''}`);
  else if (r.pace) parts.push(`${fmtDuration(r.pace)}/mi`);
  if (r.hr) parts.push(`avg HR ${Math.round(r.hr)}`);
  if (r.maxHr) parts.push(`max ${Math.round(r.maxHr)}`);
  if (r.feel) parts.push(`rated ${(FEELS.find(f => f.id === r.feel) || {}).label}`);
  return parts.filter(Boolean).join(' · ');
}

/** The check-in thread and, on the phone, the box to write one. */
function checkinCard(data, opts) {
  const { plan, checkins, coachFile, sessions } = data;
  const items = thread(checkins, coachFile);
  const list = el('div', { class: 'chat', id: 'chat-list' }, items.length ? items.map(m => el('div', { class: `msg ${m.from}`, 'data-from': m.from }, [
    el('div', { class: 'msg-meta' }, [m.from === 'you' ? 'You' : (m.from === 'coach' ? 'Coach' : 'App'), ' · ', when(m.at),
      m.from === 'you' && m.runId ? ` · ${runLabel(data, m.runId)}` : (m.from === 'you' && (m.exerciseId || m.sessionId) ? ` · ${m.exerciseId ? (plan.exercises[m.exerciseId] || {}).name : (plan.sessions.find(s => s.id === m.sessionId) || {}).name}` : '')]),
    m.from === 'you' && m.tags && m.tags.length ? el('div', { class: 'msg-tags' }, m.tags.map(t => el('span', { class: 'tag' }, (TAGS.find(x => x.id === t) || { label: t }).label))) : null,
    m.text ? el('div', { class: 'msg-text' }, m.text) : null
  ])) : [el('p', { class: 'muted', style: 'margin:0' }, 'No check-ins yet. After a session, say how it felt: a lift that was too heavy, rests that dragged, a knee that talked. Nothing here is required. The app keeps adjusting from your logged sets either way.')]);

  if (!opts.canWrite) {
    return el('div', { class: 'card', id: 'checkin' }, [
      el('h3', {}, 'Coach check-ins'),
      list,
      el('p', { class: 'muted card-foot' }, 'Write check-ins on the phone so they sync with everything else. This computer shows them.')
    ]);
  }

  // what it is about: the latest session's exercises first, then the rest
  const latest = sessions[0];
  const recentIds = latest ? [...new Set(latest.sets.filter(st => st.exerciseId && !st.ramp).map(st => st.exerciseId))] : [];
  // v1.33.0 (Cameron, Dec 13: "ensure check in includes run performance"): the latest run of each planned run, picked
  // when a run is the newest thing logged today
  const runPicks = latestPlanRuns(data);
  const todayIso = toISODate(new Date());
  const runToday = runPicks.find(x => x.r.date === todayIso && !(latest && latest.date === todayIso && String(latest.endedAt || '') > `${x.r.date}T${x.r.startTime || '00:00'}`));
  const about = el('select', { id: 'checkin-about' }, [
    el('option', { value: '' }, 'Nothing specific'),
    runPicks.length ? el('optgroup', { label: 'Runs' }, runPicks.map(x => el('option', { value: `run:${x.r.id}`, selected: !!(runToday && runToday.r.id === x.r.id) }, runLabel(data, x.r.id)))) : null,
    el('optgroup', { label: 'Session' }, plan.sessions.map(s => el('option', { value: `session:${s.id}`, selected: latest && latest.sessionId === s.id && latest.date === toISODate(new Date()) }, s.name))),
    recentIds.length ? el('optgroup', { label: `From ${latest.sessionName || 'the last session'}` }, recentIds.filter(id => plan.exercises[id]).map(id => el('option', { value: id }, plan.exercises[id].name))) : null,
    el('optgroup', { label: 'All exercises' }, Object.entries(plan.exercises).filter(([id]) => !recentIds.includes(id)).sort((a, b) => a[1].name.localeCompare(b[1].name)).map(([id, ex]) => el('option', { value: id }, ex.name)))
  ]);
  const text = el('textarea', { id: 'checkin-text', rows: '3', placeholder: 'How did it feel?' });
  const picked = new Set();
  const tagRow = el('div', { class: 'tag-row', id: 'checkin-tags' });
  const send = el('button', { class: 'btn primary', id: 'checkin-send', disabled: true }, 'Send');
  const perf = el('p', { class: 'muted small checkin-run', id: 'checkin-run' });
  const drawTags = () => {
    const v = about.value;
    const isRun = v.startsWith('run:');
    const isEx = v && !v.startsWith('session:') && !isRun;
    // a run shows its numbers, so the note can say how they felt
    const r = isRun ? (data.runs || []).find(x => x.id === v.slice(4)) : null;
    perf.textContent = r ? runPerf(data, r) : '';
    perf.style.display = r ? '' : 'none';
    tagRow.innerHTML = '';
    TAGS.forEach(t => {
      if (t.needs === 'run' && !(r && isPacedRun(plan, r))) { picked.delete(t.id); return; }
      if (isRun && (t.needs === 'exercise' || t.needs === 'any')) { picked.delete(t.id); return; }
      const off = (t.needs === 'exercise' && !isEx) || (t.needs === 'any' && !v);
      if (off) picked.delete(t.id);
      tagRow.appendChild(el('button', { type: 'button', class: 'tag-btn' + (picked.has(t.id) ? ' on' : ''), 'data-tag': t.id, disabled: off, title: off ? (t.needs === 'exercise' ? 'Pick an exercise first' : 'Pick an exercise or session first') : '', onclick: () => {
        if (picked.has(t.id)) picked.delete(t.id); else {
          picked.add(t.id);
          const opposite = { too_heavy: 'too_light', too_light: 'too_heavy', rest_long: 'rest_short', rest_short: 'rest_long' }[t.id];
          if (opposite) picked.delete(opposite);
          if (t.feel) TAGS.filter(x => x.feel && x.id !== t.id).forEach(x => picked.delete(x.id));
        }
        drawTags();
      } }, t.label));
    });
    send.disabled = !text.value.trim() && !picked.size;
  };
  about.addEventListener('change', drawTags);
  text.addEventListener('input', () => { send.disabled = !text.value.trim() && !picked.size; });
  send.addEventListener('click', async () => {
    const v = about.value;
    send.disabled = true;
    const isRun = v.startsWith('run:');
    await opts.onSend({
      text: text.value.trim(), tags: [...picked],
      exerciseId: v && !v.startsWith('session:') && !isRun ? v : null,
      sessionId: v && v.startsWith('session:') ? v.slice(8) : (!isRun && latest && latest.date === toISODate(new Date()) ? latest.sessionId : null),
      ...(isRun ? { runId: v.slice(4) } : {})
    });
  });
  drawTags();
  return el('div', { class: 'card', id: 'checkin' }, [
    el('h3', {}, 'Coach check-ins'),
    list,
    el('div', { class: 'composer' }, [
      el('div', { class: 'field' }, [el('label', {}, 'About'), about]),
      perf,
      tagRow,
      text,
      send,
      el('p', { class: 'muted card-foot' }, 'Too heavy or Too light moves that lift\'s next target one step. Rest tags move its rest 15 s, up to 45 s. On an interval run, how it felt moves the next one\'s pace. The coach review reads every check-in and answers here.')
    ])
  ]);
}

const WIDE = '(min-width: 1000px)';
const PANES = [['week', 'Week'], ['sessions', 'Sessions'], ['goals', 'Goals'], ['coach', 'Check-ins']];
const ui = { pane: 'week', pick: null, wideOpen: new Set(), aboutOpen: false }; // the phone's open tab and session, the computer's open rows; kept while the app is open
let last = null;
if (typeof window !== 'undefined' && window.matchMedia) {
  // a window dragged across 1000 px redraws the Plan tab in the other layout, if it is still the one showing
  window.matchMedia(WIDE).addEventListener('change', () => { if (last && last.view.querySelector('.plan-cols, .plan-tabs')) renderPlan(...last.args); });
}

/** The session the phone's Sessions tab opens on: the next lift to do (catchup.js nextLift, as on Home). */
export function nextSessionId(plan, settings, sessions, today) {
  const n = nextLift(plan, settings, sessions, today);
  return n ? n.id : plan.sessions[0].id;
}

// ---- v1.18.14: the computer page ----
const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const monthDay = iso => parseISODate(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
const dayShort = iso => { const d = parseISODate(iso); return `${d.toLocaleDateString(undefined, { weekday: 'short' })} ${d.getDate()}`; }; // "Mon 23"
const orList = a => (a.length > 1 ? `${a.slice(0, -1).join(', ')} or ${a[a.length - 1]}` : a[0]);
const workSets = rec => (rec.sets || []).filter(x => x.done && !x.ramp).length;
const liftCount = s => s.blocks.filter(b => b.items && b.type !== 'warmup' && b.type !== 'stretch' && b.type !== 'emom' && b.type !== 'iftime').reduce((n, b) => n + b.items.filter(it => it.exercise).length, 0);
// "Fast: 7:45-8:15 per mile ..." with the label in bold, as on Home
const runLinePart = t => { const i = t.indexOf(': '); return i > 0 && i < 12 ? el('p', {}, [el('b', {}, t.slice(0, i + 1) + ' '), t.slice(i + 2)]) : el('p', {}, t); };

/**
 * This week's planned lifts and runs in day order, each with where it stands: 'done', 'today', 'later' or 'missed'
 * (its day has passed with nothing logged). A run done on another day counts, as on Home and the Runs tab.
 */
export function weekItems(data, week, today) {
  const { plan, settings, sessions, runs } = data;
  const { start } = weekRange(settings, week);
  const todayIso = toISODate(today);
  const runRows = weekRuns({ plan, settings, runs, week, today });
  const out = [];
  DAYS.forEach(([dow], i) => {
    const d = parseISODate(start); d.setDate(d.getDate() + i);
    const iso = toISODate(d);
    const id = plan.calendar[dow];
    const lift = id && plan.sessions.find(s => s.id === id);
    if (lift) {
      const rec = sessions.filter(s => s.sessionId === id && s.week === week).sort((a, b) => workSets(b) - workSets(a))[0] || null;
      out.push({ kind: 'lift', id, iso, dow: Number(dow), name: lift.name, lift, rec, status: rec ? 'done' : (iso < todayIso ? 'missed' : (iso === todayIso ? 'today' : 'later')) });
      return;
    }
    const row = id && runRows.find(r => r.id === id);
    if (row) out.push({ kind: 'run', id, iso, dow: Number(dow), name: row.plan.kind === 'test' ? `${row.name.split(':')[0]}: ${row.plan.name}` : row.name, row, status: { done: 'done', today: 'today', open: 'missed', later: 'later' }[row.status] });
  });
  return out;
}

/**
 * What the page leads with: today's lift or run if it is not logged yet, otherwise the next lift. v1.39.4: the same lift
 * as Home on swapped days, so not the planned one once he has lifted today, and one moved here from another day.
 */
function upNext(data, items, today) {
  const { plan, settings, sessions } = data;
  const todayIso = toISODate(today);
  const t = items.find(x => x.status === 'today');
  if (t && !(t.kind === 'lift' && liftDoneOn(plan, sessions, today))) return { item: t, tag: `Today · ${fmtDate(todayIso)}` };
  const n = nextLift(plan, settings, sessions, today);
  if (!n) return null;
  // its own line in this week's list, also when it moved here from another day; next week's lift has none
  const thisWeek = weekNumber(parseISODate(n.iso), settings.startDate) === weekNumber(today, settings.startDate);
  const item = (thisWeek && items.find(x => x.kind === 'lift' && x.id === n.id)) || { kind: 'lift', id: n.id, iso: n.iso, lift: plan.sessions.find(s => s.id === n.id) };
  return { item, tag: `${n.iso === todayIso ? 'Today' : 'Next'} · ${fmtDate(n.iso)}` };
}

/** A planned run's ask: the main line, then its Fast / Easy / warm-up lines, and what was logged if it is done. */
function runPanel(data, r) {
  return el('div', { class: 'rw-run' }, [
    el('p', { class: 'run-ask' }, r.plan.text),
    r.plan.lines ? el('div', { class: 'run-lines' }, r.plan.lines.map(runLinePart)) : (r.plan.detail ? el('p', { class: 'muted' }, r.plan.detail) : null),
    r.run ? el('p', { class: 'muted run-logged' }, `Logged: ${runLine(r.run, data.rules)}`) : null
  ]);
}

/**
 * Change 2: whatever this week has not logged, with the days it still fits. A run goes by rules.runSchedule (as on
 * Home); a lift by the free days left, where Home offers a catch-up, and the lift days whose own lift is done (v1.39.4:
 * swapped days, where Home offers it). One button to the page where it is done.
 */
function missedCard(data, items, week, today, opts) {
  const { plan, rules, settings, sessions } = data;
  const missed = items.filter(x => x.status === 'missed');
  if (!missed.length) return null;
  const todayIso = toISODate(today);
  const { start } = weekRange(settings, week);
  const free = DAYS.map(([dow], i) => { const d = parseISODate(start); d.setDate(d.getDate() + i); return { dow: Number(dow), iso: toISODate(d) }; })
    .filter(x => x.iso >= todayIso && (!plan.calendar[String(x.dow)] || liftDone(sessions, plan.calendar[String(x.dow)], week)) && !(x.iso === todayIso && liftDoneOn(plan, sessions, today)));
  return el('div', { class: 'card plan-missed', id: 'plan-missed', role: 'status' }, missed.map(x => {
    const days = x.kind === 'run'
      ? openRunDays({ plan, rules, settings, runId: x.id, week, today }).map(d => (d.today ? 'today' : d.name))
      : free.map(d => (d.iso === todayIso ? 'today' : DAY_NAMES[d.dow]));
    const fits = days.length ? `It still fits ${orList(days)}.` : 'No day is left for it this week. It drops on Sunday night.';
    const tab = x.kind === 'run' ? 'runs' : 'home';
    return el('div', { class: 'miss-row', 'data-missed': x.id }, [
      el('p', {}, [el('b', {}, `${x.name} isn't logged. `), x.kind === 'run' ? `${x.row.plan.text}. ` : '', fits]),
      opts.onTab ? el('button', { type: 'button', class: 'btn small', 'data-go': tab, onclick: () => opts.onTab(tab) }, tab === 'runs' ? 'Open Runs' : 'Open Home') : null
    ]);
  }));
}

/** Change 1: today's session (or the next one) first, with its lifts and weights. */
function todayCard(data, up, onEx) {
  const x = up.item;
  const tag = el('span', { class: 'today-tag' }, up.tag);
  if (x.kind === 'run') {
    const run = data.plan.runs.find(r => r.id === x.id) || {};
    return el('div', { class: 'card plan-today', id: 'plan-today', 'data-run': x.id }, [
      tag,
      el('div', { class: 'ps-head' }, [el('h2', {}, x.name)]),
      el('div', { class: 'muted ps-sub' }, runDayLine(run, x.row.plan)),
      runPanel(data, x.row)
    ]);
  }
  const card = sessionCard(data, x.lift, onEx);
  card.id = 'plan-today';
  card.classList.add('plan-today');
  card.prepend(tag);
  return card;
}

/** Change 3: the other days of the week, one line each; a click opens the session (or run) under its line. */
function restOfWeek(data, items, skip, onEx, onCore, today) {
  const { plan, settings, rules } = data;
  const rows = items.filter(x => x !== skip).map(x => {
    let detail;
    let panel;
    if (x.kind === 'lift') {
      detail = x.rec ? `${workSets(x.rec)} sets${x.rec.status !== 'complete' ? ' · ended early' : ''}` : `${liftCount(x.lift)} lifts · about ${fmtMinutes(liftTime(data, x.lift, weekNumber(parseISODate(x.iso), settings.startDate), today).seconds)}`;
      panel = () => sessionCard(data, x.lift, onEx);
    } else {
      detail = x.row.run ? runLine(x.row.run, rules, true) : x.row.plan.text;
      panel = () => runPanel(data, x.row);
    }
    const open = ui.wideOpen.has(x.id);
    const box = el('div', { class: 'rw-panel', hidden: !open }, open ? panel() : null);
    const btn = el('button', { type: 'button', class: 'rw-row', 'data-item': x.id, 'aria-expanded': String(open), onclick: () => {
      const show = box.hidden;
      if (show && !box.firstChild) box.appendChild(panel());
      box.hidden = !show;
      btn.setAttribute('aria-expanded', String(show));
      if (show) ui.wideOpen.add(x.id); else ui.wideOpen.delete(x.id);
    } }, [
      el('span', { class: 'day-name' }, dayShort(x.iso)),
      el('span', { class: 'rw-what' }, [el('b', {}, x.name), detail ? el('span', { class: 'muted' }, detail) : null]),
      el('span', { class: 'day-status ' + x.status }, { done: '✓ done', missed: 'not logged', today: 'today' }[x.status] || ''),
      el('span', { class: 'rw-chev' }, chevron())
    ]);
    return el('div', { class: 'rw-item', 'data-status': x.status }, [btn, box]);
  });
  const { start } = weekRange(settings, items.length ? weekNumber(parseISODate(items[0].iso), settings.startDate) : 1);
  const rest = DAYS.map(([dow], i) => { const d = parseISODate(start); d.setDate(d.getDate() + i); return { dow, iso: toISODate(d) }; }).filter(x => !plan.calendar[x.dow]);
  // v1.31.0: the home core session, planned for Thursday and free to float
  const core = data.core;
  if (core) rows.push(el('button', { type: 'button', class: 'rw-row rw-core', 'data-core': core.version, onclick: () => onCore && onCore() }, [
    el('span', { class: 'day-name' }, dayShort(core.plannedIso)),
    el('span', { class: 'rw-what' }, [el('b', {}, `Home core ${core.version}: ${core.name}`), el('span', { class: 'muted' }, core.done ? '' : `about ${core.minutes} min at home · any day`)]),
    el('span', { class: 'day-status ' + (core.done ? 'done' : '') }, core.done ? '✓ done' : (core.today ? 'today' : '')),
    el('span', { class: 'rw-chev' }, chevron())
  ]));
  if (rest.length) rows.push(el('div', { class: 'rw-rest' }, [el('span', { class: 'day-name' }, rest.map(x => parseISODate(x.iso).toLocaleDateString(undefined, { weekday: 'short' })).join(', ')), el('span', { class: 'muted' }, 'Rest or make-up days')]));
  return el('div', { class: 'card', id: 'plan-rest' }, [el('h3', {}, skip ? 'Rest of the week' : 'This week'), ...rows]);
}

/** Change 4 (part): one strip for weeks and phases. Phase names over their weeks, each week's start date under it. */
function stripCard(plan, settings, week) {
  const cells = plan.phases.map(ph => el('div', { class: `wk-ph ph-${ph.id}`, style: `grid-column:${ph.weeks[0]} / ${ph.weeks[ph.weeks.length - 1] + 1}`, title: ph.note }, ph.name));
  for (let w = 1; w <= 12; w++) {
    const ph = phaseForWeek(plan, w);
    const { start } = weekRange(settings, w);
    cells.push(el('div', { class: `wk-cell ph-${ph.id}` + (w === week ? ' now' : '') + (w < week ? ' past' : ''), style: `grid-column:${w}`, title: `Week ${w}: ${ph.name}, from ${fmtDate(start)}` }, [el('b', {}, String(w)), el('small', {}, monthDay(start))]));
  }
  return el('div', { class: 'card plan-strip', id: 'plan-weeks' }, [el('div', { class: 'wk-strip wk-strip-wide' }, cells.concat(testMarks(plan, 3)))]);
}

/** Change 10: the text that reads the same every week, behind one fold. */
function aboutCard(plan, goals, week) {
  const d = el('details', { class: 'card plan-about', id: 'plan-about', open: ui.aboutOpen }, [
    el('summary', {}, [el('span', { class: 'about-title' }, [el('b', {}, 'About this plan'), el('span', { class: 'muted' }, 'Phases, how the plan works, what each session and run is for')])]),
    el('div', { class: 'about-body' }, [
      el('h3', {}, 'Phases'),
      phaseList(plan, week),
      el('h3', {}, 'How the plan works'),
      el('ul', { class: 'lines' }, goals.rules.map(r => el('li', {}, r))),
      el('h3', {}, 'What each session is for'),
      ...plan.sessions.map(s => el('p', {}, [el('b', {}, `${s.name}. `), el('span', { class: 'muted' }, s.goal || '')])),
      el('h3', {}, 'Runs'),
      ...plan.runs.map(r => el('p', {}, [el('b', {}, `${r.name}. `), el('span', { class: 'muted' }, `${[r.day, runMinutesRange(r)].filter(Boolean).join(' · ')}. ${r.note}`)]))
    ])
  ]);
  d.addEventListener('toggle', () => { ui.aboutOpen = d.open; });
  return d;
}

/** "Week 2 of 12 · Baseline · Nov 23 – 29 · 1 of 5 done so far" */
function weekLine(plan, settings, raw, week, items) {
  if (raw < 1) return `Starts ${fmtDate(settings.startDate)}`;
  const { start, end } = weekRange(settings, week);
  const range = start.slice(0, 7) === end.slice(0, 7) ? `${monthDay(start)} – ${Number(end.slice(8))}` : `${monthDay(start)} – ${monthDay(end)}`;
  const done = items.filter(x => x.status === 'done').length;
  return `Week ${week} of 12 · ${phaseForWeek(plan, week).name} · ${range} · ${done} of ${items.length} done${raw > 12 ? '' : ' so far'}`;
}

export function renderPlan(view, data, opts = {}) {
  last = { view, args: [view, data, opts] };
  const wide = typeof window === 'undefined' || !window.matchMedia || window.matchMedia(WIDE).matches;
  if (!wide) return renderPhone(view, data, opts);
  const { plan, settings, goals } = data;
  const today = data.today || new Date();
  const raw = weekNumber(today, settings.startDate);
  const week = Math.max(1, Math.min(12, raw));
  const items = weekItems(data, week, today);
  const up = upNext(data, items, today);
  const onEx = (id, sessionId) => openLiftDetail(data, id, { ...opts, sessionId });
  view.innerHTML = '';
  view.appendChild(el('div', { class: 'row plan-top' }, [el('h1', {}, 'Plan'), el('span', { class: 'muted plan-sub', id: 'plan-sub' }, weekLine(plan, settings, raw, week, items))]));
  view.appendChild(stripCard(plan, settings, raw));
  // v1.18.14 change 9: two columns all the way down. Today and the week on the left; check-ins, goals and the
  // reference fold on the right.
  const left = el('div', { class: 'plan-left' }, [
    missedCard(data, items, week, today, opts),
    up ? todayCard(data, up, onEx) : null,
    restOfWeek(data, items, up && up.item, onEx, opts.onCore, today)
  ]);
  const rail = el('div', { class: 'plan-rail' }, [checkinCard(data, opts), runsCard(data, (id, week) => openRunDetail(data, id, { ...opts, week })), goalsCard(goals, false), aboutCard(plan, goals, raw)]);
  view.appendChild(el('div', { class: 'plan-cols' }, [left, rail]));
  const chat = document.getElementById('chat-list');
  if (chat) chat.scrollTop = chat.scrollHeight;
}

/** v1.18.3: the phone's Plan tab. Four tabs, each about one screen. */
function renderPhone(view, data, opts) {
  const { plan, settings, targets, sessions, runs, goals } = data;
  const today = data.today || new Date();
  const week = Math.max(1, Math.min(12, weekNumber(today, settings.startDate)));
  const go = (pane, pick) => { ui.pane = pane; if (pick) ui.pick = pick; renderPhone(view, data, opts); window.scrollTo(0, 0); };
  view.innerHTML = '';
  view.appendChild(el('div', { class: 'row' }, [el('h1', {}, 'Plan')]));
  view.appendChild(el('div', { class: 'segmented plan-seg', id: 'plan-seg', role: 'tablist' }, PANES.map(([k, label]) =>
    el('button', { type: 'button', role: 'tab', 'data-pane': k, 'aria-selected': String(k === ui.pane), class: k === ui.pane ? 'on' : '', onclick: () => go(k) }, label))));
  const pane = el('div', { class: 'plan-tabs', 'data-pane': ui.pane });
  if (ui.pane === 'week') {
    const ph = phaseForWeek(plan, week);
    const strip = weeksCard(plan, week).querySelector('.wk-strip');
    const tw = thisWeekCard(plan, settings, sessions, runs, today, week, id => go('sessions', id), data.core, opts.onCore);
    tw.querySelector('h3').replaceWith(el('div', { class: 'row wk-head' }, [el('h3', { style: 'margin:0' }, 'This week'), el('span', { class: 'muted small' }, 'Tap a day to see it')]));
    // v1.40.0: the computer's page leads with today's run; here it is a line on Saturday, so a long run still open on
    // Sunday is listed with what is not logged and still fits
    const todayIso = toISODate(today);
    const items = weekItems(data, week, today).map(x => (x.status === 'today' && x.iso < todayIso ? { ...x, status: 'missed' } : x));
    pane.append(
      missedCard(data, items, week, today, opts) || '',
      el('div', { class: 'card', id: 'plan-weeks' }, [
        el('div', { class: 'row wk-head' }, [el('b', {}, `Week ${week} of 12`), el('span', { class: 'wk-phase' }, [el('span', { class: `phase-dot ph-${ph.id}` }), ph.name])]),
        ph.note ? el('p', { class: 'muted wk-note' }, ph.note) : null,
        strip
      ]),
      tw);
  } else if (ui.pane === 'sessions') {
    const ids = [...plan.sessions.map(s => s.id), 'runs'];
    const pick = ids.includes(ui.pick) ? ui.pick : nextSessionId(plan, settings, sessions, today);
    pane.append(el('div', { class: 'plan-chips', id: 'plan-chips' }, ids.map(id => {
      const s = plan.sessions.find(x => x.id === id);
      return el('button', { type: 'button', class: 'plan-chip' + (id === pick ? ' on' : ''), 'data-pick': id, 'aria-pressed': String(id === pick), onclick: () => go('sessions', id) }, s ? s.name.split(':')[0] : 'Runs');
    })));
    const s = plan.sessions.find(x => x.id === pick);
    pane.append(s ? sessionCard(data, s, (id, sessionId) => openLiftDetail(data, id, { ...opts, sessionId })) : runsCard(data, (id, week) => openRunDetail(data, id, { ...opts, week })));
  } else if (ui.pane === 'goals') {
    pane.append(goalsCard(goals), weeksCard(plan, week));
  } else {
    pane.append(checkinCard(data, opts));
  }
  view.appendChild(pane);
  const chat = document.getElementById('chat-list');
  if (chat) chat.scrollTop = chat.scrollHeight;
}
