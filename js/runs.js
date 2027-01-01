// runs.js - v1.10: the numbers behind the Runs tab, and turning Garmin activities into runs.
// What each run is this week comes from plan.runs (intervals by week, long-run distance steps); which Garmin
// activities count comes from rules.garmin. Pure functions, no DOM, no storage.

import { toISODate, parseISODate, weekNumber } from './data.js';

const METERS_PER_MILE = 1609.344;
const FEET_PER_METER = 3.28084;
const fmtShort = iso => parseISODate(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
const round = (v, places) => { const f = 10 ** places; return Math.round(v * f) / f; };
const num = v => (v === null || v === undefined || v === '' || Number.isNaN(Number(v)) ? null : Number(v));
const pick = (o, ...paths) => {
  for (const p of paths) {
    const v = p.split('.').reduce((a, k) => (a === null || a === undefined ? undefined : a[k]), o);
    if (v !== null && v !== undefined && v !== '') return v;
  }
  return null;
};

// ---- time and pace ----

/** "28:40", "1:02:30" or "28.5" to minutes. null when it is not a time. */
export function parseMinutes(text) {
  const t = String(text === null || text === undefined ? '' : text).trim();
  if (!t) return null;
  if (t.includes(':')) {
    const parts = t.split(':').map(Number);
    if (parts.some(Number.isNaN) || parts.length > 3) return null;
    const [h, m, s] = parts.length === 3 ? parts : [0, parts[0], parts[1]];
    return round(h * 60 + m + s / 60, 2);
  }
  return num(t);
}

/** Minutes as a clock: 28.67 -> "28:40", 62.5 -> "1:02:30". */
export function fmtDuration(minutes) {
  if (minutes === null || minutes === undefined) return '';
  const total = Math.round(minutes * 60);
  const h = Math.floor(total / 3600), m = Math.floor((total % 3600) / 60), s = total % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
}

export const paceOf = (distance, minutes) => (distance && minutes ? round(minutes / distance, 3) : null);

/** Types whose distance is not running miles (a bike or a ski day), from rules.runLog. */
export const countsMiles = (rules, type) => !(((rules && rules.runLog && rules.runLog.milesExclude) || []).includes(type));

/** "3.1 mi · 27:30 · 8:52/mi · HR 152" from whatever the run has. `short` leaves the heart rate off. */
export function runLine(r, rules, short = false) {
  const pace = countsMiles(rules, r.type) ? (r.pace || paceOf(r.distance, r.minutes)) : null;
  return [
    r.distance ? `${round(r.distance, 2)} mi` : null,
    r.minutes ? fmtDuration(r.minutes) : null,
    pace ? `${fmtDuration(pace)}/mi` : null,
    r.hr && !short ? `HR ${Math.round(r.hr)}` : null
  ].filter(Boolean).join(' · ');
}

// ---- the plan's runs ----

/** The plan run a logged type counts for: its own type, or one it accepts in its place (a ski day for the long run). */
export function planRunForType(plan, type) {
  return (plan.runs || []).find(r => r.type === type) || (plan.runs || []).find(r => (r.alsoCounts || []).includes(type)) || null;
}

/**
 * v1.18.1 (Cameron, Nov 21: "Maybe make me log it to take credit"): an activity that came in from Garmin counts toward
 * miles but for no planned run until he says which one it was (Count it, or its type on the run sheet). A ski day is
 * the exception the plan makes: it counts for the long run by itself (rules.garmin.types[].countsForPlan).
 */
export function needsCredit(r) {
  return !!r && String(r.id || '').startsWith('garmin-') && !r.typeLocked && !r.planId;
}

/** v1.18.1: does logged run r count for planned run `run`? Its planId says so; a run logged by hand may go by its type. */
export function countsFor(plan, r, run) {
  if (!r || !run) return false;
  if (r.planId) return r.planId === run.id;
  if (needsCredit(r)) return false;
  return planRunForType(plan, r.type) === run;
}

/** v1.18.1: the planned runs a Garmin activity of this type could be counted as (an easy run: either one). */
export function creditOptions(plan, r) {
  if (!r) return [];
  if (r.type === 'Easy run') return [...(plan.runs || [])];
  return (plan.runs || []).filter(run => run.type === r.type || (run.alsoCounts || []).includes(r.type));
}

/** v1.18.1: the record of Cameron's tap: this activity was that planned run (a bike or rower session stays one). */
export function countAs(r, run) {
  // v1.23.0: in a 5K check-in week (run.tests), the run counted for the intervals is the 5K test
  const testWeek = (run.tests || []).some(t => t.week === r.week) && (run.alsoCounts || []).includes('5K test') && !['Bike/rower sub', 'Ski day'].includes(r.type);
  const type = testWeek ? '5K test' : (r.type !== 'Easy run' && (run.alsoCounts || []).includes(r.type) ? r.type : run.type);
  return { ...r, type, planId: run.id, typeLocked: true, autoType: false, autoWhy: null };
}

/**
 * v1.18.1: his other answer, Side run: the activity was a run on the side ("just a secondary run", Nov 21). It keeps
 * counting toward miles, counts for no planned run and is not asked about again (a bike or rower session keeps its type).
 */
export function keepAsSide(r) {
  return { ...r, type: r.type || 'Easy run', planId: null, typeLocked: true, autoType: false, autoWhy: null };
}

/**
 * v1.18.1: this week's Garmin activities waiting for his tap that could be this planned run, oldest first.
 * `runs` = every logged run; `range` = { start, end } ISO dates of the week.
 */
export function countCandidates(plan, runs, run, { start, end }) {
  return (runs || []).filter(r => r.date >= start && r.date <= end && needsCredit(r) && creditOptions(plan, r).some(x => x.id === run.id))
    .sort((a, b) => (`${a.date} ${a.startTime || ''}` < `${b.date} ${b.startTime || ''}` ? -1 : 1));
}

const isLong = (run, r) => r.type === run.type || r.planId === run.id && !(run.alsoCounts || []).includes(r.type);

// ---- v1.23.0: 5K check-ins (Cameron, Nov 26: "regular 5k time trial check-ins as benchmarks to measure my performance...
// This should then dynamically update our training plan"). Weeks in run.tests; each good one sets the interval paces. ----

const FIVE_K_MILES = 5000 / METERS_PER_MILE;

/** A 5K check-in's time in seconds: Garmin's fastest 5K inside the run when it has one, else the run scaled to 5K when it was 3.0-3.5 mi. */
export function fiveKSeconds(r) {
  if (!r || r.type !== '5K test') return null;
  if (r.best5k) return Math.round(r.best5k);
  if (r.distance >= 3 && r.distance <= 3.5 && r.minutes) return Math.round(r.minutes * 60 * FIVE_K_MILES / r.distance);
  return null;
}

/** "26:40" from seconds. */
export const fmtSeconds = sec => fmtDuration(sec / 60);

/**
 * Every 5K check-in, oldest first: { id, date, week, seconds, change (vs the last good one), flagged, why }.
 * A time outside check.minSeconds-maxSeconds, or more than check.maxChange (a share) off the last good one, waits for
 * Cameron's OK (run.fiveKConfirmed = those seconds) before it moves the paces (his Nov 19 rule on numbers that look wrong).
 */
export function fiveKTests(runs, check = {}) {
  const lo = check.minSeconds || 840, hi = check.maxSeconds || 2700, jump = check.maxChange || 0.05;
  const list = (runs || []).map(r => ({ r, seconds: fiveKSeconds(r) })).filter(x => x.seconds)
    .sort((a, b) => (`${a.r.date} ${a.r.startTime || ''}` < `${b.r.date} ${b.r.startTime || ''}` ? -1 : 1));
  let last = null;
  return list.map(({ r, seconds }) => {
    const change = last ? seconds - last.seconds : null;
    let why = null;
    if (seconds < lo || seconds > hi) why = `a 5K of ${fmtSeconds(seconds)} is outside ${fmtSeconds(lo)}-${fmtSeconds(hi)}`;
    else if (last && Math.abs(change) > last.seconds * jump) why = `${fmtSeconds(Math.abs(change))} ${change < 0 ? 'faster' : 'slower'} than your last 5K (${fmtSeconds(last.seconds)})`;
    const flagged = !!why && r.fiveKConfirmed !== seconds;
    const t = { id: r.id, date: r.date, week: r.week || null, seconds, change, flagged, why, garmin: !!r.best5k };
    if (!flagged) last = t;
    return t;
  });
}

// Daniels & Gilbert (Oxygen Power, 1979): oxygen cost of a speed (m/min) and the share of VO2max held for t minutes
const vo2Cost = v => -4.6 + 0.182258 * v + 0.000104 * v * v;
const shareHeld = t => 0.8 + 0.1894393 * Math.exp(-0.012778 * t) + 0.2989558 * Math.exp(-0.1932605 * t);
const speedFor = vo2 => { const a = 0.000104, b = 0.182258, c = -4.6 - vo2; return (-b + Math.sqrt(b * b - 4 * a * c)) / (2 * a); };

/** VDOT from a 5K time in seconds. */
export const vdotFrom5k = seconds => vo2Cost(5000 / (seconds / 60)) / shareHeld(seconds / 60);

/** Seconds per mile at a share of VDOT. */
const secPerMileAt = (share, vdot) => METERS_PER_MILE / speedFor(share * vdot) * 60;

/**
 * The fast-part pace for a rep length, from a 5K time: Daniels' interval pace (cfg.upper to cfg.lower of VDOT, 100%
 * to 97%), shifted by cfg.stages[hardMin] seconds (shorter reps a little faster), to the nearest 5 s. "8:20-8:45".
 */
export function paceFrom5k(seconds, hardMin, cfg) {
  const r = paceRange(vdotFrom5k(seconds), hardMin, cfg);
  return `${fmtSeconds(r.fast)}-${fmtSeconds(r.slow)}`;
}

/** v1.33.0: the same range from a VDOT, in seconds per mile: { fast, slow }, each to the nearest 5 s. */
export function paceRange(vdot, hardMin, cfg) {
  const off = (cfg.stages || {})[String(hardMin)] || [0, 5];
  const r5 = x => Math.round(x / 5) * 5;
  return { fast: r5(secPerMileAt(cfg.upper || 1, vdot) + off[0]), slow: r5(secPerMileAt(cfg.lower || 0.97, vdot) + off[1]) };
}

/** v1.33.0: the VDOT whose range for this rep length starts (fast end) at `sec` seconds per mile, unrounded. */
export function vdotForFastEnd(sec, hardMin, cfg) {
  const off = (cfg.stages || {})[String(hardMin)] || [0, 5];
  const speed = METERS_PER_MILE / ((sec - off[0]) / 60);
  return vo2Cost(speed) / (cfg.upper || 1);
}

/** "7:45-8:15" to { fast, slow } seconds per mile, or null. */
export function parsePaceRange(text) {
  const [a, b] = String(text || '').split('-');
  const fast = parseMinutes(a), slow = parseMinutes(b === undefined ? a : b);
  return fast && slow ? { fast: Math.round(fast * 60), slow: Math.round(slow * 60) } : null;
}

// ---- v1.33.0: interval paces follow the fast parts he runs (Cameron, Dec 13: "I Just left a note saying that the interval
// run was easy and I could go for 7:30 pace next time. Ensure that logic is in moving forward"). Between 5K check-ins,
// each interval run the watch measured moves the range (run.paceFromRuns):
// - fast parts at or faster than the slow end of the ask, not rated Hard: the range moves so its fast end is the pace he
//   ran (never past it: Daniels trains at current fitness, not goal fitness). Rated Easy, with heart rate never over the
//   top of its range, it starts 5 s faster still (McMillan: the fast end on days you feel great).
// - rated Hard: the range holds; Hard and short of the slow end: it eases 5 s.
// - a move more than maxChange (5%) faster than the ask waits for his OK (his Nov 19 rule on numbers that look wrong).
// - the newest of a good 5K check-in and an interval run sets the range; a 5K stays the stronger test (Daniels, VDOT O2).
// The rep length comes from the watch (fast seconds / fast reps), so 3-minute reps are compared with the 3-minute range. ----

const stageOf = (run, hardMin) => (run.intervals || []).find(i => i.hardMin === hardMin) || null;

/** The fast parts of an interval run as the watch saw them: { reps, minutes (each), pace (s/mi), stage } or null. */
export function fastParts(run, r) {
  if (!r || !r.fastPace || !r.fastReps || r.fastReps < 2) return null;
  const each = r.fastSeconds ? r.fastSeconds / r.fastReps / 60 : null;
  const stages = (run.intervals || []).map(i => i.hardMin);
  const hardMin = each ? stages.reduce((b, h) => (Math.abs(h - each) < Math.abs(b - each) ? h : b), stages[0]) : null;
  const fits = hardMin && each >= hardMin * 0.8 && each <= hardMin * 1.2;
  return { reps: r.fastReps, minutes: each ? Math.round(each * 100) / 100 : null, pace: Math.round(r.fastPace * 60), hardMin: fits ? hardMin : null, stage: fits ? stageOf(run, hardMin) : null };
}

const isIntervalRun = (run, r) => r && (r.planId ? r.planId === run.id : !needsCredit(r)) && r.type === run.type;
const runOrder = (a, b) => (`${a.date} ${a.startTime || ''}` < `${b.date} ${b.startTime || ''}` ? -1 : 1);

// ---- v1.36.0: each rep (Cameron, Dec 17: "Yes, lets add that in. Then when coach reviews the data you set goals for
// the next session"). Rules and sources in plan.json run1.paceFromReps. ----

const median = xs => { const a = xs.filter(x => x !== null && x !== undefined).sort((p, q) => p - q); if (!a.length) return null; const m = Math.floor(a.length / 2); return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; };
const mean = xs => (xs.length ? xs.reduce((m, x) => m + x, 0) / xs.length : null);
const repsCfgOf = run => (run && run.paceFromReps && run.paceFromReps.on !== false ? run.paceFromReps : null);
/** The plan's interval stage for a week (reps, rep length, easy, pace). */
export const weekStage = (run, week) => (run.intervals || []).find(i => week >= i.weeks[0] && week <= i.weeks[1]) || null;

/**
 * Each rep of a run against a pace range (s/mi, { fast, slow }, for the length of rep he ran), with what looks wrong:
 * { reps: [{ n, sec, mi, paceSec, hr, maxHr, vs: 'fast' | 'in' | 'near' | 'slow' | null, flag, why, hrOver, out }],
 *   avg (s/mi, time-weighted over the reps that count), fade (share, + slower), faded, flagged (reps waiting for his OK),
 *   used (reps that count), atPace (reps at or faster than the slow end, GPS margin included), hrFirst (rep n where heart
 *   rate first passed the top) } or null when the run has no reps from laps.
 * r.repsOk (he said the numbers are right) clears the flags; r.repsOut (rep numbers) leaves those reps out.
 * v1.36.1: a run from before the rep rules started (paceFromReps.from) set no pace from its reps, so a rep far off the
 * others is not flagged there (his Nov 26 last rep at 6:40, max HR 185, was a hard finish); impossible numbers still are.
 */
export function repStats(run, r, range) {
  const reps = lapReps(r);
  if (!reps) return null;
  const cfg = repsCfgOf(run) || {};
  const tol = cfg.gpsTol ?? 0.03, flagOff = cfg.flagOff ?? 0.1, fadeMax = cfg.fadeMax ?? 0.05;
  const hrTop = run.hr && run.hr.fastEnd ? run.hr.fastEnd[1] : null;
  const out = (r.repsOut || []).map(Number);
  const vsOthers = !cfg.from || !r.date || r.date >= cfg.from;
  const rows = reps.map((x, i) => {
    let flag = null, why = null;
    const med = median(reps.filter((_, j) => j !== i).map(y => y.paceSec));
    if (!x.paceSec) { flag = 'pace'; why = `rep ${x.n} has no distance`; }
    else if (x.paceSec < 240 || x.paceSec > 900) { flag = 'pace'; why = `rep ${x.n} at ${fmtSeconds(x.paceSec)} a mile can't be right`; }
    else if (vsOthers && med && Math.abs(x.paceSec - med) / med > flagOff) {
      const pct = Math.round(100 * Math.abs(x.paceSec - med) / med);
      flag = 'pace'; why = `rep ${x.n} at ${fmtSeconds(x.paceSec)} is ${pct}% ${x.paceSec < med ? 'faster' : 'slower'} than your other reps (${fmtSeconds(Math.round(med))})`;
    }
    const hrBad = (x.hr !== null && (x.hr < 90 || x.hr > 210)) || (x.maxHr !== null && x.maxHr > 215);
    if (!flag && hrBad) { flag = 'hr'; why = `rep ${x.n}'s heart rate (${x.hr ?? '?'} avg, ${x.maxHr ?? '?'} max) can't be right`; }
    let vs = null;
    if (range && x.paceSec) vs = x.paceSec < range.fast * (1 - tol) ? 'fast' : (x.paceSec <= range.slow ? 'in' : (x.paceSec <= range.slow * (1 + tol) ? 'near' : 'slow'));
    return { ...x, vs, flag, why, hrOver: !!(hrTop && !hrBad && x.maxHr && x.maxHr > hrTop), out: out.includes(x.n) };
  });
  // a heart-rate reading that can't be right only stops the heart-rate check; a pace that can't be right waits for him
  const flagged = r.repsOk ? [] : rows.filter(x => x.flag === 'pace' && !x.out);
  const used = rows.filter(x => !x.out && x.paceSec && (r.repsOk || x.flag !== 'pace'));
  const miles = used.reduce((m, x) => m + (x.mi || 0), 0);
  const secs = used.reduce((m, x) => m + x.sec, 0);
  const avg = miles ? Math.round(secs / miles) : null;
  // fade: the last two reps against the first two (the last against the first with 3 reps), so one GPS hiccup can't do it
  const k = used.length >= 4 ? 2 : 1;
  const fade = used.length >= 3 ? round((mean(used.slice(-k).map(x => x.paceSec)) - mean(used.slice(0, k).map(x => x.paceSec))) / mean(used.slice(0, k).map(x => x.paceSec)), 3) : null;
  const atPace = range ? rows.filter(x => x.vs && x.vs !== 'slow').length : null;
  const hrFirst = (rows.find(x => x.hrOver) || {}).n || null;
  return { reps: rows, avg, fade, faded: fade !== null && fade > fadeMax, flagged, used, atPace, hrTop, hrFirst, hrEarly: !!(hrFirst && hrFirst < rows.length), range: range || null, tol };
}

/** The range (s/mi) the app asked for a rep length just before a run: from the last 5K or interval run before it. */
export function rangeBefore(run, runs, r, hardMin) {
  if (!hardMin) return null;
  const prior = (runs || []).filter(x => x.id !== r.id && runOrder(x, r) < 0);
  const a = run.paceFrom5k ? paceAnchors(run, prior).anchor : null;
  if (a) return paceRange(a.vdot, hardMin, run.paceFrom5k);
  const st = stageOf(run, hardMin);
  return st ? parsePaceRange(st.pace) : null;
}

/**
 * v1.36.0: a logged interval run rep by rep, for the run page, the plan check and the coach: repStats against the range
 * for the length of rep he ran, plus { hardMin, each (min a rep), ask (the week's stage) }. Null without reps.
 */
export function repCheck(run, runs, r) {
  if (!run || !run.intervals || !lapReps(r)) return null;
  const fp = fastParts(run, r) || {};
  const reps = lapReps(r);
  const each = reps.reduce((m, x) => m + x.sec, 0) / reps.length / 60;
  const stages = (run.intervals || []).map(i => i.hardMin);
  const near = stages.reduce((b, h) => (Math.abs(h - each) < Math.abs(b - each) ? h : b), stages[0]);
  const hardMin = fp.hardMin || (each >= near * 0.8 && each <= near * 1.2 ? near : null);
  const rs = repStats(run, r, rangeBefore(run, runs, r, hardMin));
  const week = r.week || null;
  return rs && { ...rs, hardMin, each: round(each, 2), ask: week ? weekStage(run, week) : null };
}

/**
 * Every 5K check-in and interval run that could set the interval paces, oldest first, with what each did, and the range
 * the next run starts from. anchor = { vdot, kind: '5k' | 'run', date, id } or null (the plan's own paces).
 * events: [{ kind, id, date, ... }]; an interval run's event has { fast, ask: { fast, slow }, hardMin, feel, hrOver,
 * moved: 'faster' | 'slower' | null, why, flagged, to: { fast, slow } at that rep length }.
 */
export function paceAnchors(run, runs) {
  const cfg = run.paceFromRuns || null;
  const repsCfg = repsCfgOf(run);
  const p5 = run.paceFrom5k;
  if (!p5) return { anchor: null, events: [] };
  const tests = fiveKTests(runs, run.fiveKCheck);
  const items = tests.map(t => ({ t, date: t.date, startTime: ((runs || []).find(r => r.id === t.id) || {}).startTime }));
  if (cfg && cfg.on !== false) {
    for (const r of runs || []) if (isIntervalRun(run, r) && r.date >= (cfg.from || '') && r.fastPace) items.push({ r, date: r.date, startTime: r.startTime });
  }
  items.sort(runOrder);
  const hrTop = run.hr && run.hr.fastEnd ? run.hr.fastEnd[1] : null;
  const step = (cfg && cfg.step) || 5;
  let anchor = null;
  const events = [];
  for (const it of items) {
    if (it.t) {
      if (!it.t.flagged) anchor = { vdot: vdotFrom5k(it.t.seconds), kind: '5k', date: it.t.date, id: it.t.id, seconds: it.t.seconds };
      events.push({ kind: '5k', id: it.t.id, date: it.t.date, seconds: it.t.seconds, flagged: it.t.flagged, why: it.t.why });
      continue;
    }
    const r = it.r;
    const fp = fastParts(run, r);
    if (!fp || !fp.stage) {
      events.push({ kind: 'run', id: r.id, date: r.date, used: false, fast: fp ? fp.pace : null, why: 'the fast parts were not one of the plan\'s rep lengths' });
      continue;
    }
    const h = fp.hardMin;
    const ask = anchor ? paceRange(anchor.vdot, h, p5) : parsePaceRange(fp.stage.pace);
    if (!ask) continue;
    // v1.36.0: from paceFromReps.from the run is read rep by rep: the reps' average, reps that look wrong wait for his
    // OK, fewer reps than asked hold, a fade counts as Hard
    const byReps = repsCfg && r.date >= (repsCfg.from || '');
    const rs = byReps ? repStats(run, r, ask) : null;
    const stage = byReps && r.week ? weekStage(run, r.week) : null;
    const done = rs ? rs.reps.length : fp.reps;
    if (rs && rs.flagged.length) {
      const x = rs.flagged[0];
      events.push({ kind: 'run', id: r.id, date: r.date, used: true, fast: rs.avg || fp.pace, reps: done, hardMin: h, ask, feel: r.feel || null, hrOver: false, maxHr: r.maxHr || null, moved: null, flagged: true, repsFlag: true, why: x.why, rs, to: anchor ? paceRange(anchor.vdot, h, p5) : ask });
      continue;
    }
    const pace = rs && rs.avg ? rs.avg : fp.pace;
    const short = !!(stage && done < stage.reps);
    const faded = !!(rs && rs.faded);
    const feel = r.feel || null;
    const hrOver = rs && rs.hrTop ? !!rs.hrFirst : !!(hrTop && r.maxHr && r.maxHr > hrTop);
    let fastEnd = null, moved = null, why;
    if (short && pace <= ask.slow) why = `${done} of ${stage.reps} reps, so the range holds until a full session`;
    else if (faded && pace <= ask.slow) why = `the last reps were ${Math.round(rs.fade * 100)}% slower than the first, so the range holds`;
    else if (faded) { fastEnd = ask.fast + step; moved = 'slower'; why = `short of the pace and fading (last reps ${Math.round(rs.fade * 100)}% slower than the first), so the range eases 5 s`; }
    else if (pace <= ask.slow) {
      if (feel === 'hard') why = 'rated Hard, so the range holds';
      else {
        const extra = feel === 'easy' && !hrOver ? step : 0;
        fastEnd = fp.pace - extra;
        if (fastEnd < ask.fast - 2) { moved = 'faster'; why = extra ? 'faster than asked and Easy, so the range starts 5 s past it' : 'faster than asked, so the range starts at the pace you ran'; }
        else { fastEnd = null; why = 'in the range, so it holds'; }
      }
    } else if (feel === 'hard') { fastEnd = ask.fast + step; moved = 'slower'; why = 'short of the pace and Hard, so the range eases 5 s'; }
    else why = 'short of the pace, so the range holds (Hard would ease it 5 s)';
    let flagged = false;
    // the check is on the pace he ran, not the Easy step on top of it
    if (moved === 'faster' && (ask.fast - pace) / ask.fast > ((cfg && cfg.maxChange) || 0.05) && r.paceOk !== pace) {
      flagged = true;
      why = `${fmtSeconds(pace)} is ${Math.round(100 * (ask.fast - pace) / ask.fast)}% faster than the ${fmtSeconds(ask.fast)}-${fmtSeconds(ask.slow)} asked`;
    }
    if (moved && !flagged) anchor = { vdot: vdotForFastEnd(fastEnd, h, p5), kind: 'run', date: r.date, id: r.id, fast: pace };
    events.push({ kind: 'run', id: r.id, date: r.date, used: true, fast: pace, reps: done, repsAsked: stage ? stage.reps : null, hardMin: h, ask, feel, hrOver, hrRep: rs ? rs.hrFirst : null, maxHr: r.maxHr || null, moved: flagged ? null : moved, flagged, short, faded, fade: rs ? rs.fade : null, why, rs, to: anchor ? paceRange(anchor.vdot, h, p5) : ask });
  }
  return { anchor, events };
}

/** Long run: the distance to aim for next, one step past the longest one done so far, up to the cap. */
// v1.22.0 (Nov 26 run plan review): with distance.maxJump the step is measured from the longest run of any kind
// (intervals, easy runs and 5K tests too; not ski days or bike/rower sessions) in the windowDays before asOf, and is
// at most maxJump of it (rounded down to roundMiles), so a long run is never more than 10% past what his legs did
// in the last month (Frandsen et al., BJSM 2025: single runs 10-30% past that raised injury risk 64%). With no run in
// the window it starts again at startMiles. asOf defaults to the day after the latest run given.
const NOT_RUNNING = ['Ski day', 'Bike/rower sub'];
export function longRunTarget(run, runs, asOf) {
  const d = run.distance;
  if (!d) return null;
  const done = (runs || []).filter(r => isLong(run, r) && r.distance);
  const longestEver = done.reduce((m, r) => Math.max(m, r.distance), 0);
  if (d.maxJump) {
    const dated = (runs || []).filter(r => r.date && r.distance && !NOT_RUNNING.includes(r.type));
    const latest = dated.reduce((m, r) => (r.date > m ? r.date : m), '');
    const endIso = asOf || (latest ? toISODate(new Date(parseISODate(latest).getTime() + 86400000)) : null);
    let longest = 0;
    if (endIso) {
      const from = parseISODate(endIso); from.setDate(from.getDate() - (d.windowDays || 30));
      const fromIso = toISODate(from);
      longest = dated.filter(r => r.date >= fromIso && r.date < endIso).reduce((m, r) => Math.max(m, r.distance), 0);
    }
    const step = d.roundMiles || 0.25;
    const raw = longest ? Math.min(longest + d.stepMiles, longest * (1 + d.maxJump)) : d.startMiles;
    const next = longest ? Math.floor((raw + 1e-9) / step) * step : raw;
    const miles = Math.min(d.capMiles, Math.max(next, longest ? 0 : d.startMiles));
    return { miles: round(miles, 2), longest: longest || null, longestEver: longestEver || null, windowDays: d.windowDays || 30, count: done.length, atCap: next >= d.capMiles };
  }
  const next = longestEver ? Math.round((longestEver + d.stepMiles) * 2) / 2 : d.startMiles;
  return { miles: Math.min(d.capMiles, Math.max(d.startMiles, next)), longest: longestEver || null, count: done.length, atCap: Math.max(d.startMiles, next) >= d.capMiles };
}

/** What a plan run asks for in a given week, as one short line plus the pieces it was built from. */
export function prescription(run, week, runs, asOf, thisWeek) {
  const w = Math.min(12, Math.max(1, week || 1));
  // v1.22.0 (Nov 26 run plan review): a test week (5K time trial in weeks 3 and 12) replaces the intervals
  const test = (run.tests || []).find(t => t.week === w);
  if (test) return { kind: 'test', ...test, text: test.name, lines: test.lines.slice(), detail: test.lines.join(' ') };
  if (run.intervals) {
    const iv = run.intervals.find(i => w >= i.weeks[0] && w <= i.weeks[1]) || run.intervals[0];
    // v1.18.4 (Cameron, Nov 24: "Put a pace target. Instead of RPE can we use heartrate"): the fast parts go by pace,
    // with heart rate as the check at the end of each one (it lags on a 2-4 min rep); numbers from his Garmin runs
    const hr = run.hr || {};
    // v1.23.0: once there is a 5K check-in, the fast parts go at the pace it gives (run.paceFrom5k). v1.33.0: or at the
    // pace his last interval run set (run.paceFromRuns), whichever is newer
    const a = run.paceFrom5k ? paceAnchors(run, runs) : { anchor: null, events: [] };
    const from = a.anchor && a.anchor.kind === '5k' ? { id: a.anchor.id, date: a.anchor.date, seconds: a.anchor.seconds } : null;
    const fromRun = a.anchor && a.anchor.kind === 'run' ? { id: a.anchor.id, date: a.anchor.date, fast: a.anchor.fast } : null;
    const range = a.anchor ? paceRange(a.anchor.vdot, iv.hardMin, run.paceFrom5k) : parsePaceRange(iv.pace);
    const pace = a.anchor ? `${fmtSeconds(range.fast)}-${fmtSeconds(range.slow)}` : iv.pace;
    // the last interval run the watch measured: how it felt picks where in the range to aim, and its heart rate
    const lastRun = a.events.filter(e => e.kind === 'run' && e.used).pop() || null;
    const lastRunOk = lastRun && !a.events.slice(a.events.indexOf(lastRun) + 1).some(e => e.kind === '5k' && !e.flagged);
    const aim = lastRunOk && range ? (lastRun.feel === 'easy' ? range.fast : (lastRun.feel === 'hard' ? range.slow : null)) : null;
    if (pace && hr.fastEnd) {
      const said = from ? ` (from your ${fmtShort(from.date)} 5K, ${fmtSeconds(from.seconds)})` : (fromRun ? ` (from your ${fmtShort(fromRun.date)} intervals: fast parts ${fmtSeconds(fromRun.fast)})` : '');
      const lines = [
        `Fast: ${pace} per mile${said}. Heart rate ${hr.fastEnd[0]}-${hr.fastEnd[1]} by the end of each one.`,
        aim ? `Aim: ${fmtSeconds(aim)}, the ${aim === range.fast ? 'fast' : 'slow'} end, since your last intervals felt ${lastRun.feel === 'easy' ? 'easy' : 'hard'}.` : null,
        lastRunOk && lastRun.hrOver ? `Last time heart rate ${lastRun.hrRep ? `passed ${hr.fastEnd[1]} on rep ${lastRun.hrRep} of ${lastRun.reps}` : `reached ${Math.round(lastRun.maxHr)}`}. If it passes ${hr.fastEnd[1]} before the last 30 s of a fast part, ease toward ${fmtSeconds(range.slow)}.` : null,
        `Easy: jog or walk until heart rate is under ${hr.easyUnder}.`,
        `Warm up ${run.warmupMin} min easy first, cool down ${run.cooldownMin} min after.`
      ].filter(Boolean);
      return { kind: 'intervals', ...iv, pace, range, aim, paceFrom: from, paceRun: fromRun, lastRun: lastRunOk ? lastRun : null, text: `${iv.reps} × ${iv.hardMin} min fast, ${iv.easyMin} min easy`, lines, detail: lines.join(' ') };
    }
    return { kind: 'intervals', ...iv, text: `${iv.reps} × ${iv.hardMin} min hard, ${iv.easyMin} min easy`, detail: `${run.warmupMin} min easy first, ${run.cooldownMin} min easy after · ${run.effort}` };
  }
  if (run.distance) {
    const t = longRunTarget(run, runs, asOf);
    // v1.41.4: this week's distance goes by the 30 days before the week, so a longer run since Monday is not in it
    const said = t.windowDays ? (thisWeek ? `longest run in the ${t.windowDays} days before this week:` : `longest run in the last ${t.windowDays} days:`) : 'longest so far';
    return { kind: 'distance', ...t, text: `${t.miles} mi`, detail: `${run.effort}${t.longest ? ` · ${said} ${round(t.longest, 1)} mi` : ''}` };
  }
  return { kind: 'time', text: `${run.plannedMinutes} min`, detail: run.effort || '' };
}

/** The first and last day of a plan week as ISO dates. */
export function weekRange(settings, week) {
  const start = parseISODate(settings.startDate);
  start.setDate(start.getDate() + (week - 1) * 7);
  const end = new Date(start); end.setDate(start.getDate() + 6);
  return { start: toISODate(start), end: toISODate(end) };
}

/**
 * This week's planned runs with where each stands.
 * returns [{ id, name, short, day, date, type, plan: prescription, status: 'done'|'today'|'open'|'later', run }]
 * 'open' = its day has passed and it is not logged, but the week is not over.
 */
export function weekRuns({ plan, settings, runs, week, today }) {
  const { start, end } = weekRange(settings, week);
  const todayIso = toISODate(today);
  const inWeek = (runs || []).filter(r => r.date >= start && r.date <= end);
  const before = (runs || []).filter(r => r.date < start);
  // v1.22.0: a later week's long run is worked out from the last 30 days as of today (its own runs are not known yet)
  const tomorrow = new Date(today); tomorrow.setDate(tomorrow.getDate() + 1); const afterToday = toISODate(tomorrow);
  return (plan.runs || []).map(run => {
    const dow = Number(Object.keys(plan.calendar || {}).find(k => plan.calendar[k] === run.id));
    const d = parseISODate(start); d.setDate(d.getDate() + ((dow + 6) % 7));
    const date = toISODate(d);
    const weekend = /weekend/i.test(run.day || '');
    const lastDay = weekend ? end : date;
    const hit = inWeek.filter(r => countsFor(plan, r, run)).sort((a, b) => (a.date < b.date ? -1 : 1))[0] || null;
    const status = hit ? 'done' : (todayIso >= date && todayIso <= lastDay ? 'today' : (todayIso > lastDay ? 'open' : 'later'));
    const ask = prescription(run, week, before, start <= todayIso ? start : afterToday, start <= todayIso);
    // v1.23.0: a check-in week names the run for what it is that week
    const short = ask.kind === 'test' ? ask.text : (run.name.includes(': ') ? run.name.split(': ')[1] : run.name);
    return { id: run.id, name: run.name, short, day: run.day, date, type: run.type, plan: ask, status, run: hit };
  });
}

/** Miles and run count for each of the 12 weeks. */
export function weeklyMiles(runs, settings, rules, weeks = 12) {
  const rows = Array.from({ length: weeks }, (_, i) => ({ week: i + 1, miles: 0, runs: 0 }));
  for (const r of runs || []) {
    const w = r.week || weekNumber(parseISODate(r.date), settings.startDate);
    if (w < 1 || w > weeks || !countsMiles(rules, r.type)) continue;
    rows[w - 1].miles = round(rows[w - 1].miles + (r.distance || 0), 1);
    rows[w - 1].runs += 1;
  }
  return rows;
}

// ---- v1.24.0: each run over the 12 weeks (Cameron, Nov 26: "lets put these 5k tests in the plan as defined points...
// show the plan over the 12 week sprints (similar to how we show the plan for weights)"). Read by run-detail.js. ----

/** The day of plan week `week` a run falls on: its calendar day (Saturday for the weekend long run). ISO date. */
export function runDay(plan, settings, runId, week) {
  const dow = Number(Object.keys(plan.calendar || {}).find(k => plan.calendar[k] === runId));
  const d = parseISODate(weekRange(settings, week).start);
  d.setDate(d.getDate() + ((dow + 6) % 7));
  return toISODate(d);
}

const testWeek = (t, settings) => t.week || weekNumber(parseISODate(t.date), settings.startDate);

/** The plan's 5K check-ins (run.tests) with where each stands: [{ week, date, name, why, result: a fiveKTests row or null }]. */
export function checkIns(plan, settings, runs, run) {
  const done = fiveKTests(runs, run.fiveKCheck).map(t => ({ ...t, week: testWeek(t, settings) }));
  return (run.tests || []).map(t => ({
    week: t.week, date: runDay(plan, settings, run.id, t.week), name: t.name, why: t.why,
    result: done.filter(x => x.week === t.week).pop() || null
  }));
}

/**
 * Where the 5K could be each week to week 12, from the latest good check-in, in three cases: run.projection.perWeek
 * is the share faster a week for each (doing well, steady, struggling). Null before the first good check-in.
 * returns { from: { week, seconds, date }, cases: { well: [{ week, seconds }], steady: [...], struggle: [...] } }
 */
export function fiveKProjection(run, runs, settings) {
  const cfg = run.projection;
  if (!cfg || !cfg.perWeek) return null;
  const good = fiveKTests(runs, run.fiveKCheck).filter(t => !t.flagged);
  const last = good[good.length - 1];
  if (!last) return null;
  const week = Math.max(1, Math.min(12, testWeek(last, settings)));
  const cases = {};
  for (const [k, rate] of Object.entries(cfg.perWeek)) {
    cases[k] = [];
    for (let w = week; w <= 12; w++) cases[k].push({ week: w, seconds: Math.round(last.seconds * (1 - rate) ** (w - week)) });
  }
  return { from: { week, seconds: last.seconds, date: last.date }, cases };
}

/**
 * Run 1 week by week: [{ week, date, kind: 'intervals' | 'test', text, reps, hardMin, pace, paceFrom, waitsFor, done }].
 * pace is what that week asks, from the latest good 5K before it (or the plan's pace before the first one). A week
 * after a check-in that has not happened yet gets pace null and waitsFor that check-in's week: its time sets the pace.
 */
export function intervalPlan(plan, settings, runs, run, today) {
  const todayIso = toISODate(today);
  const tested = fiveKTests(runs, run.fiveKCheck).map(x => testWeek(x, settings));
  // v1.33.0: a week after a check-in still to come gets an estimate (est) for the Runs tab's weeks ahead: today's range
  // moved on at the plan's steady rate (run.projection.perWeek.steady, 0.3% a week) from the week it was set
  const now = run.paceFrom5k ? paceAnchors(run, (runs || []).filter(r => r.date <= todayIso)) : { anchor: null };
  const rate = ((run.projection || {}).perWeek || {}).steady || 0;
  const fromWeek = now.anchor ? Math.max(1, weekNumber(parseISODate(now.anchor.date), settings.startDate)) : null;
  const estFor = (w, hardMin, stagePace) => {
    const base = now.anchor ? paceRange(now.anchor.vdot, hardMin, run.paceFrom5k) : parsePaceRange(stagePace);
    if (!base) return null;
    const k = now.anchor ? (1 - rate) ** Math.max(0, w - fromWeek) : 1;
    const r5 = x => Math.round(x * k / 5) * 5;
    return { fast: r5(base.fast), slow: r5(base.slow), text: `${fmtSeconds(r5(base.fast))}-${fmtSeconds(r5(base.slow))}` };
  };
  // check-in weeks still to come (not over yet, no 5K logged in them)
  const ahead = (run.tests || []).map(t => t.week).filter(tw => !tested.includes(tw) && weekRange(settings, tw).end >= todayIso);
  const out = [];
  for (let w = 1; w <= 12; w++) {
    const { start, end } = weekRange(settings, w);
    const p = prescription(run, w, (runs || []).filter(r => r.date < start));
    const hit = (runs || []).filter(r => r.date >= start && r.date <= end && countsFor(plan, r, run)).sort((a, b) => (a.date < b.date ? -1 : 1))[0] || null;
    // a check-in still to come before this week: its time will set this week's pace
    const waits = ahead.filter(tw => tw < w);
    const waitsFor = p.kind === 'intervals' && waits.length ? waits[waits.length - 1] : null;
    out.push({
      week: w, date: runDay(plan, settings, run.id, w), kind: p.kind, name: p.kind === 'test' ? p.name : null,
      text: p.kind === 'test' ? p.name : `${p.reps} × ${p.hardMin} min`, reps: p.reps || null, hardMin: p.hardMin || null,
      pace: waitsFor ? null : (p.pace || null), paceFrom: waitsFor ? null : (p.paceFrom || null), paceRun: waitsFor ? null : (p.paceRun || null), waitsFor, done: hit,
      est: waitsFor && p.kind === 'intervals' ? estFor(w, p.hardMin, p.pace) : null, range: waitsFor ? null : (p.range || null), aim: waitsFor ? null : (p.aim || null)
    });
  }
  return out;
}

/**
 * The long run week by week: [{ week, start, end, date, miles, done, past, now }]. Past weeks and this one: what the
 * app asked (the 10% rule on the 30 days before the week). Later weeks: the same rule run forward as if each long
 * run were done at its distance on its Saturday. done is the run logged that week (a ski day counts, with no miles).
 */
export function longRunPlan(plan, settings, runs, run, today) {
  const todayIso = toISODate(today);
  const sim = (runs || []).slice();
  const out = [];
  for (let w = 1; w <= 12; w++) {
    const { start, end } = weekRange(settings, w);
    const t = longRunTarget(run, sim.filter(r => r.date < start), start);
    const hit = (runs || []).filter(r => r.date >= start && r.date <= end && countsFor(plan, r, run)).sort((a, b) => (b.distance || 0) - (a.distance || 0))[0] || null;
    if (!hit && end >= todayIso) sim.push({ date: runDay(plan, settings, run.id, w), type: run.type, distance: t.miles, planId: run.id });
    out.push({ week: w, start, end, date: runDay(plan, settings, run.id, w), miles: t.miles, done: hit, past: end < todayIso, now: start <= todayIso && todayIso <= end });
  }
  return out;
}

// ---- Garmin ----

/** The list of activities in a Garmin file, whatever wraps it. */
export function garminList(data) {
  if (Array.isArray(data)) return data;
  if (!data || typeof data !== 'object') return [];
  if (Array.isArray(data.activities)) return data.activities;
  const list = Object.values(data).find(v => Array.isArray(v));
  return list || [];
}

function garminStart(a) {
  const local = pick(a, 'startTimeLocal', 'summaryDTO.startTimeLocal');
  if (typeof local === 'string' && /^\d{4}-\d{2}-\d{2}/.test(local)) return { date: local.slice(0, 10), time: (local.slice(11, 16) || null) };
  const secs = num(pick(a, 'startTimeInSeconds'));
  if (secs !== null) {
    const d = new Date((secs + (num(pick(a, 'startTimeOffsetInSeconds')) || 0)) * 1000);
    return { date: d.toISOString().slice(0, 10), time: d.toISOString().slice(11, 16) };
  }
  const ms = num(pick(a, 'beginTimestamp'));
  if (ms !== null) { const d = new Date(ms); return { date: toISODate(d), time: `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` }; }
  return null;
}

/**
 * One Garmin activity as a run record, or null when it is not one the log keeps (strength work, a walk, too short).
 * Garmin sends meters and seconds; the log keeps miles and minutes. The type is left for mergeGarmin to settle
 * (`guess: true`) when rules.garmin does not name one.
 */
export function garminToRun(a, { rules }) {
  const cfg = (rules && rules.garmin) || {};
  const id = pick(a, 'activityId', 'summaryId', 'id');
  const when = garminStart(a);
  const kindRaw = pick(a, 'activityType.typeKey', 'activityTypeDTO.typeKey', 'activityType', 'activityTypeDTO');
  const kind = String(typeof kindRaw === 'object' && kindRaw ? (kindRaw.typeKey || '') : (kindRaw || '')).toLowerCase();
  if (id === null || !when || !kind) return null;
  const rule = (cfg.types || []).find(t => new RegExp(t.match).test(kind));
  if (!rule) return null;
  const meters = num(pick(a, 'distance', 'distanceInMeters', 'summaryDTO.distance'));
  const seconds = num(pick(a, 'duration', 'durationInSeconds', 'movingDuration', 'summaryDTO.duration'));
  const minutes = seconds === null ? null : round(seconds / 60, 2);
  if (minutes !== null && minutes < (rule.minMinutes || 0)) return null;
  const distance = meters ? round(meters / METERS_PER_MILE, 2) : null;
  const climb = num(pick(a, 'elevationGain', 'totalElevationGainInMeters', 'summaryDTO.elevationGain'));
  const cadence = num(pick(a, 'averageRunningCadenceInStepsPerMinute', 'averageRunCadenceInStepsPerMinute', 'summaryDTO.averageRunCadence'));
  return {
    id: `garmin-${id}`, garminId: String(id), source: 'garmin', date: when.date, startTime: when.time,
    type: rule.type || null, guess: !rule.type, countsForPlan: !!rule.countsForPlan, garminType: kind, name: pick(a, 'activityName', 'summaryDTO.activityName') || '',
    distance, minutes, pace: paceOf(distance, minutes),
    hr: num(pick(a, 'averageHR', 'averageHeartRateInBeatsPerMinute', 'summaryDTO.averageHR')),
    maxHr: num(pick(a, 'maxHR', 'maxHeartRateInBeatsPerMinute', 'summaryDTO.maxHR')),
    climbFt: climb === null ? null : Math.round(climb * FEET_PER_METER),
    cadence: cadence === null ? null : Math.round(cadence),
    // v1.23.0: Garmin's fastest 5K inside the activity (seconds), so a 5K check-in with a warm-up still reads right
    best5k: num(pick(a, 'fastestSplit_5000')),
    intervalLike: intervalSignal(a, (cfg.assign || {})),
    // v1.33.0: the fast parts of an interval workout on the watch (Garmin's INTERVAL_ACTIVE split: reps, total seconds,
    // average speed). A run with no workout on the watch has one "active" split, the whole run, so it gets none.
    ...fastSplit(a),
    // v1.36.0: each lap of that workout (warm-up, each rep, each easy part, cool-down), when the job brought them
    laps: garminLaps(a)
  };
}

// v1.36.0 (Cameron, Dec 17: "Yes, lets add that in", about Garmin's rep-by-rep paces): the job saves each lap of a run
// done as a workout on the watch: { intensity, seconds, meters, speed, hr, maxHr, step } (Garmin's lap list or the FIT
// file). Garmin names a lap by its workout step: WARMUP, ACTIVE (a run step, a rep), RECOVERY or REST, COOLDOWN.
// v1.36.1: his FIT files mark the watch's own auto laps (every 0.5 mi, no workout step) INTERVAL; those are not reps.
const LAP_KIND = { WARMUP: 'warm', COOLDOWN: 'cool', RECOVERY: 'easy', REST: 'easy', ACTIVE: 'fast', INTERVAL: 'fast' };

/**
 * The laps of a Garmin workout as the log keeps them: [{ kind: 'warm' | 'fast' | 'easy' | 'cool' | 'other', sec, mi,
 * pace (min/mi), hr, maxHr }], or null. Two laps in a row from the same workout step are one (a lap button pressed in
 * the middle of a rep). A run lap before the warm-up ends or after the cool-down starts (running on after the workout)
 * is 'other', not a rep. Pace comes from time and distance.
 */
export function garminLaps(a) {
  const raw = Array.isArray(a && a.laps) ? a.laps : [];
  const rows = [];
  for (const l of raw) {
    const sec = num(l && l.seconds);
    if (!sec) continue;
    const m = num(l.meters), hr = num(l.hr), mx = num(l.maxHr), step = Number.isInteger(l.step) ? l.step : null;
    const said = String(l.intensity || '').toUpperCase();
    const kind = said === 'INTERVAL' && step === null ? 'other' : (LAP_KIND[said] || 'other');
    const prev = rows[rows.length - 1];
    // v1.36.1: cool-down laps in a row are one cool-down (his Dec 17 watch split it at 0.5 mi, then 31 s more)
    if (prev && prev.kind === kind && ((step !== null && prev.step === step) || kind === 'cool')) {
      prev.hr = prev.hr !== null && hr !== null ? (prev.hr * prev.sec + hr * sec) / (prev.sec + sec) : (prev.hr ?? hr);
      prev.maxHr = prev.maxHr !== null && mx !== null ? Math.max(prev.maxHr, mx) : (prev.maxHr ?? mx);
      prev.m = prev.m !== null && m !== null ? prev.m + m : null;
      prev.sec += sec;
      continue;
    }
    rows.push({ kind, step, sec, m, hr, maxHr: mx });
  }
  if (!rows.length) return null;
  const kinds = rows.map(r => r.kind);
  const lastWarm = kinds.lastIndexOf('warm');
  const firstCool = kinds.indexOf('cool');
  rows.forEach((r, i) => { if (r.kind === 'fast' && ((lastWarm >= 0 && i < lastWarm) || (firstCool >= 0 && i > firstCool))) r.kind = 'other'; });
  return rows.map(r => {
    const mi = r.m ? r.m / METERS_PER_MILE : null;
    return { kind: r.kind, sec: round(r.sec, 1), mi: mi ? round(mi, 4) : null, pace: mi ? round(r.sec / 60 / mi, 3) : null, hr: r.hr === null ? null : Math.round(r.hr), maxHr: r.maxHr === null ? null : Math.round(r.maxHr) };
  });
}

/**
 * v1.36.0: the reps of a logged run from its laps: [{ n, sec, mi, pace (min/mi), paceSec (s/mi), hr, maxHr }], or null
 * when there are none or they don't line up with the watch's count of fast parts (then the run is read from the total).
 */
export function lapReps(r) {
  const laps = Array.isArray(r && r.laps) ? r.laps : [];
  const fast = laps.filter(l => l && l.kind === 'fast');
  if (fast.length < 2 || !r.fastReps || fast.length !== r.fastReps) return null;
  return fast.map((l, i) => ({ n: i + 1, sec: l.sec, mi: l.mi, pace: l.pace, paceSec: l.pace ? Math.round(l.pace * 60) : null, hr: l.hr ?? null, maxHr: l.maxHr ?? null }));
}

/** v1.33.0: { fastReps, fastSeconds, fastPace (min/mi) } from Garmin's interval split, or nulls. */
export function fastSplit(a) {
  const list = Array.isArray(a && a.splitSummaries) ? a.splitSummaries : [];
  const s = list.find(x => x && x.splitType === 'INTERVAL_ACTIVE');
  const reps = s ? num(s.noOfSplits) : null;
  const secs = s ? num(s.duration) : null;
  const speed = s ? (num(s.averageSpeed) || (num(s.distance) && secs ? num(s.distance) / secs : null)) : null;
  if (!reps || reps < 2 || !secs || !speed) return { fastReps: null, fastSeconds: null, fastPace: null };
  return { fastReps: reps, fastSeconds: Math.round(secs), fastPace: round(METERS_PER_MILE / speed / 60, 3) };
}

/**
 * v1.12: does the activity look like an interval session? true / false from whatever Garmin sent, null when it sent
 * nothing to judge by. Garmin's training-effect label or anaerobic effect when present, else max speed against average.
 */
function intervalSignal(a, cfg) {
  const label = String(pick(a, 'trainingEffectLabel', 'summaryDTO.trainingEffectLabel') || '').toUpperCase();
  const anaerobic = num(pick(a, 'anaerobicTrainingEffect', 'summaryDTO.anaerobicTrainingEffect'));
  const avg = num(pick(a, 'averageSpeed', 'averageSpeedInMetersPerSecond', 'summaryDTO.averageSpeed'));
  const max = num(pick(a, 'maxSpeed', 'maxSpeedInMetersPerSecond', 'summaryDTO.maxSpeed'));
  if (label) return (cfg.intervalLabels || []).includes(label);
  if (anaerobic !== null) return anaerobic >= (cfg.anaerobicEffectAtLeast || 99);
  if (avg && max) return max / avg >= (cfg.speedRatioAtLeast || 99);
  return null;
}

const MEASURED = ['date', 'startTime', 'distance', 'minutes', 'pace', 'hr', 'maxHr', 'climbFt', 'cadence', 'garminType', 'name', 'intervalLike', 'best5k', 'fastReps', 'fastSeconds', 'fastPace', 'laps'];
// v1.36.0: laps are a list, so a measured number is compared by value
const sameValue = (x, y) => JSON.stringify(x === undefined ? null : x) === JSON.stringify(y === undefined ? null : y);

/**
 * Work out what the log needs from a Garmin file.
 * - an activity already in the log has its measured numbers refreshed (type, effort and notes stay as Cameron set them)
 * - a run typed in by hand on the same day takes the activity's numbers instead of being logged twice
 * - anything else is a new run. v1.18.1: a run lands as an Easy run and counts for no planned run until Cameron taps
 *   Count it (it used to take the planned run it most likely was, and took the intervals for an easy run on Nov 18).
 *   Ski days and bike or rower sessions keep the type rules.garmin gives them; only a ski day counts by itself.
 * `ignored` = Garmin ids Cameron deleted; they stay out.
 * returns { put: [run records to save], added, updated, seen }
 */
export function mergeGarmin(runs, activities, { plan, rules, settings, ignored = [], appVersion }) {
  const cfg = (rules && rules.garmin) || {};
  const all = (runs || []).map(r => ({ ...r }));
  const put = new Map();
  let added = 0, updated = 0, seen = 0;
  const mapped = garminList(activities).map(a => garminToRun(a, { rules })).filter(Boolean)
    .filter(g => g.date >= settings.startDate && !ignored.includes(g.garminId))
    .sort((a, b) => (`${a.date} ${a.startTime || ''}` < `${b.date} ${b.startTime || ''}` ? -1 : 1));
  const running = type => !(cfg.types || []).some(t => t.type === type);
  for (const g of mapped) {
    seen += 1;
    const week = weekNumber(parseISODate(g.date), settings.startDate);
    const known = all.find(r => r.garminId === g.garminId);
    if (known) {
      if (MEASURED.some(k => !sameValue(known[k], g[k]))) {
        MEASURED.forEach(k => { known[k] = g[k]; });
        known.week = week;
        put.set(known.id, known); updated += 1;
      }
      continue;
    }
    const typed = all.find(r => !r.garminId && r.date === g.date && (g.guess ? running(r.type) : r.type === g.type));
    if (typed) {
      MEASURED.forEach(k => { if (g[k] !== null && g[k] !== undefined) typed[k] = g[k]; });
      Object.assign(typed, { garminId: g.garminId, source: 'garmin', week });
      put.set(typed.id, typed); updated += 1;
      continue;
    }
    const type = g.guess ? 'Easy run' : g.type;
    // v1.18.1: a run, or a bike or rower session, waits for Cameron's tap; a ski day counts for the long run by itself
    const planRun = g.countsForPlan ? planRunForType(plan, type) : null;
    const rec = { ...g, type, planId: planRun ? planRun.id : null, week, rpe: null, notes: '', appVersion, autoType: !!g.guess };
    if (g.guess) rec.autoWhy = WHY.garmin;
    delete rec.guess; delete rec.countsForPlan;
    all.push(rec); put.set(rec.id, rec); added += 1;
  }
  const weeks = [...new Set(all.filter(isAuto).map(r => r.week || weekNumber(parseISODate(r.date), settings.startDate)))];
  for (const w of weeks) for (const r of settleWeek(all, w, { plan, rules, settings })) put.set(r.id, r);
  return { put: [...put.values()], added, updated, seen };
}

// ---- v1.12: which planned run each run counts as (v1.18.1: only the one Cameron taps) ----

/**
 * A run whose type the app chose and may change again: a Garmin run Cameron has not re-typed. A run logged by hand,
 * or one whose type he tapped (typeLocked), is fixed. A Garmin run saved before v1.12 counts as automatic only while
 * it still has the old default type, Easy run.
 */
export function isAuto(r) {
  if (!r || r.typeLocked) return false;
  if (r.autoType !== undefined) return !!r.autoType;
  return String(r.id || '').startsWith('garmin-') && r.type === 'Easy run';
}

const WHY = {
  garmin: 'a run from Garmin counts for a planned run only when you say which one it was'
};

/**
 * v1.18.1: every automatic run in a week is an Easy run that counts for no planned run (Cameron, Nov 21: "dont
 * automatically count the Garmin run as intervals ... Maybe make me log it to take credit"). Until v1.18.0 this
 * guessed the planned run from the day, the distance and Garmin's interval signs. Runs he typed or counted stay as
 * they are. Returns the records that changed (edited in place).
 */
export function settleWeek(all, week, { rules, settings }) {
  const { start, end } = weekRange(settings, week);
  return all.filter(x => x.date >= start && x.date <= end && settleRun(x, rules));
}

/**
 * v1.18.1: one Garmin activity put right: an automatic run becomes an Easy run for no planned run; a bike or rower
 * session the old app counted by itself loses that credit (a ski day keeps it). A type he chose is never touched.
 * Returns true when it changed (edited in place). Also the one-time upgrade of runs saved before v1.18.1.
 */
export function settleRun(r, rules) {
  if (!r || r.typeLocked) return false;
  if (isAuto(r)) {
    if (r.type === 'Easy run' && (r.planId || null) === null && r.autoWhy === WHY.garmin && r.autoType === true) return false;
    Object.assign(r, { type: 'Easy run', planId: null, autoWhy: WHY.garmin, autoType: true });
    return true;
  }
  // a type from rules.garmin (not his), with credit the old app gave by itself
  const rule = rules && rules.garmin && String(r.id || '').startsWith('garmin-') && r.autoType === false ? (rules.garmin.types || []).find(t => t.type && t.type === r.type) : null;
  if (rule && !rule.countsForPlan && r.planId) { r.planId = null; return true; }
  return false;
}

/**
 * v1.12: where an open run can still go this week. rules.runSchedule.moveTo lists, per plan run, the days it can move
 * to (0 = Sunday). Days already past and lift days are left out. Returns weekday names in week order.
 */
export function openRunDays({ plan, rules, settings, runId, week, today }) {
  const days = ((rules && rules.runSchedule && rules.runSchedule.moveTo) || {})[runId] || [];
  const { start } = weekRange(settings, week);
  const todayIso = toISODate(today);
  const names = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const lift = id => (plan.sessions || []).some(s => s.id === id);
  return days.map(d => {
    const at = parseISODate(start); at.setDate(at.getDate() + ((d + 6) % 7));
    return { d, iso: toISODate(at) };
  }).filter(x => x.iso >= todayIso && !lift(plan.calendar[x.d])).sort((a, b) => (a.iso < b.iso ? -1 : 1)).map(x => ({ name: names[x.d], iso: x.iso, today: x.iso === todayIso }));
}

// ---- v1.25.0: the Runs tab cleaned up (Cameron, Nov 26: "lets clean up the run tab. look into running apps that
// track progress towards a goal and get inspiration"). The goals card, the intervals as blocks, and the plan check on
// each run. Read by runs-view.js. ----

const easyOf = iv => { const p = String(iv.easyMin).split('-').map(Number).filter(n => !Number.isNaN(n)); return p.length ? p.reduce((a, b) => a + b, 0) / p.length : 0; };

/** Minutes a week's intervals take: warm-up, reps × (fast + easy), cool-down. An easy of "2-3" counts as 2.5. */
export function intervalMinutes(run, iv) {
  if (!run || !iv || !iv.reps) return null;
  return round((run.warmupMin || 0) + iv.reps * ((iv.hardMin || 0) + easyOf(iv)) + (run.cooldownMin || 0), 1);
}

/**
 * v1.39.6: the line under a planned run's name on its own page and on the computer's Plan page: its day, and the
 * minutes that week's intervals take, the same number as on the Runs tab ("Tuesday · about 33 min"). A long run goes by
 * miles and a 5K check-in by his own time, so those say the day alone. (plan.json's plannedMinutes, 35 and 55, stood
 * here in every week and matched none.)
 */
export function runDayLine(run, ask) {
  const min = ask && ask.kind === 'intervals' ? intervalMinutes(run, ask) : null;
  return min ? `${run.day} · about ${Math.round(min)} min` : run.day;
}

/** v1.39.6: the shortest and longest a run's intervals get over the 12 weeks, "28 to 34 min"; '' for a long run. */
export function runMinutesRange(run) {
  const all = (run.intervals || []).map(iv => Math.round(intervalMinutes(run, iv)));
  if (!all.length) return '';
  const lo = Math.min(...all), hi = Math.max(...all);
  return lo === hi ? `${lo} min` : `${lo} to ${hi} min`;
}

/**
 * The intervals as blocks, the way TrainingPeaks, Runna and Garmin lay out a workout's steps:
 * [{ kind: 'warm' | 'fast' | 'easy' | 'cool', min }], or null for anything but intervals.
 */
export function workoutBlocks(run, ask) {
  if (!run || !ask || ask.kind !== 'intervals' || !ask.reps) return null;
  const easy = easyOf(ask);
  const out = [];
  if (run.warmupMin) out.push({ kind: 'warm', min: run.warmupMin });
  for (let i = 0; i < ask.reps; i++) { out.push({ kind: 'fast', min: ask.hardMin }); if (easy) out.push({ kind: 'easy', min: easy }); }
  if (run.cooldownMin) out.push({ kind: 'cool', min: run.cooldownMin });
  return out;
}

/** The planned run a logged run counts for, or null (a side run, a Garmin run not counted yet). */
export function planRunOf(plan, r) {
  return (plan.runs || []).find(run => countsFor(plan, r, run)) || null;
}

/**
 * How a logged run measured up to what its planned run asked that week (rules.runCheck), the way TrainingPeaks and
 * Final Surge color a finished workout and COROS scores one: the amount (intervals by minutes, the long run by miles)
 * within 80-120% of the ask is on plan, 50-150% a bit off, past that well off. From rules.runCheck.hrFrom on, the long
 * run's average heart rate is checked against its easy range too (over it by up to hrNear is a bit off, more is off).
 * A 5K check-in is on plan once it has a 5K time. Nothing for a run that counts for no planned run, a ski or bike day,
 * a week outside the 12, or a run with no numbers.
 * returns { level: 'good' | 'near' | 'off', label, detail, ratio, hr: { level, label, detail } | null } or null.
 */
export function planCheck(plan, rules, settings, runs, r) {
  const cfg = rules && rules.runCheck;
  if (!cfg || !r || NOT_RUNNING.includes(r.type)) return null;
  const run = planRunOf(plan, r);
  if (!run) return null;
  const week = r.week || weekNumber(parseISODate(r.date), settings.startDate);
  if (week < 1 || week > 12) return null;
  const { start } = weekRange(settings, week);
  const ask = prescription(run, week, (runs || []).filter(x => x.date < start), start);
  if (ask.kind === 'test' || r.type === '5K test') {
    const s = fiveKSeconds(r);
    return s ? { level: 'good', label: '5K done', detail: `5K in ${fmtSeconds(s)}`, ratio: 1, hr: null, ask, run, week }
      : { level: 'near', label: 'No 5K time', detail: 'No 5K time in this run yet', ratio: null, hr: null, ask, run, week };
  }
  // v1.36.0: intervals with fast parts from the watch are checked on the fast parts: the fast minutes run against the
  // minutes asked, and the reps at pace (each rep against the range for its length, or the reps' average without laps)
  if (ask.kind === 'intervals' && (r.fastReps || lapReps(r))) {
    const ivc = intervalCheck(plan, run, cfg, runs, r, ask);
    if (ivc) return { ...ivc, ask, run, week };
  }
  let planned = null, did = null, unit = '';
  if (ask.kind === 'intervals') { planned = intervalMinutes(run, ask); did = r.minutes; unit = 'min'; }
  else if (ask.kind === 'distance') { planned = ask.miles; did = r.distance; unit = 'mi'; }
  else if (ask.kind === 'time') { planned = run.plannedMinutes; did = r.minutes; unit = 'min'; }
  if (!planned || !did) return null;
  const ratio = did / planned;
  const [gLo, gHi] = cfg.onPlan || [0.8, 1.2];
  const [nLo, nHi] = cfg.near || [0.5, 1.5];
  const level = ratio >= gLo && ratio <= gHi ? 'good' : (ratio >= nLo && ratio <= nHi ? 'near' : 'off');
  const label = level === 'good' ? 'On plan' : (level === 'near' ? (ratio < 1 ? 'A bit short' : 'A bit long') : (ratio < 1 ? 'Well short' : 'Well over'));
  const detail = unit === 'min' ? `${Math.round(did)} min of about ${Math.round(planned)}` : `${round(did, 2)} of ${planned} mi`;
  // the long run's heart rate, from the day the plan's heart rates started (runs before were asked by effort)
  let hr = null;
  const easy = run.hr && run.hr.easy;
  if (easy && r.hr && (!cfg.hrFrom || r.date >= cfg.hrFrom)) {
    const over = Math.round(r.hr) - easy[1];
    hr = over <= 0 ? { level: 'good', label: 'HR easy', detail: `avg HR ${Math.round(r.hr)}, aim ${easy[0]}-${easy[1]}` }
      : { level: over <= (cfg.hrNear || 10) ? 'near' : 'off', label: 'HR high', detail: `avg HR ${Math.round(r.hr)}, aim ${easy[0]}-${easy[1]}` };
  }
  const rank = { good: 0, near: 1, off: 2 };
  const worst = hr && rank[hr.level] > rank[level] ? hr.level : level;
  const both = hr && hr.level !== 'good' ? (level === 'good' ? hr.label : `${label} · ${hr.label}`) : label;
  // v1.30.0: what was asked and what was done, for the run page's Plan / You side by side
  return { level: worst, label: both, detail: hr ? `${detail} · ${hr.detail}` : detail, ratio: round(ratio, 2), hr, ask, planned, did: round(did, 2), unit, run, week };
}

/**
 * v1.36.0: the plan check of an interval run on its fast parts. Two parts, each colored as the run check colors an amount
 * (TrainingPeaks' 80-120% green; COROS scores the time done and the pace held the same way): the fast minutes run
 * against the minutes asked, and the share of reps at or faster than the slow end of the range for the length of rep
 * he ran (within the GPS margin, plan.json run1.paceFromReps.gpsTol). The run takes the worse of the two.
 * A rep that looks wrong and waits for his OK makes it "Check reps". Null when the watch gave no fast parts.
 */
function intervalCheck(plan, run, cfg, runs, r, ask) {
  const rc = repCheck(run, runs, r);
  const fp = fastParts(run, r);
  if (!rc && !fp) return null;
  const n = rc ? rc.reps.length : fp.reps;
  const each = rc ? rc.each : fp.minutes;
  if (!n || !each) return null;
  const planned = ask.reps * ask.hardMin;
  const did = round(n * each, 1);
  const ratio = did / planned;
  const [gLo, gHi] = cfg.onPlan || [0.8, 1.2];
  const [nLo, nHi] = cfg.near || [0.5, 1.5];
  const volLevel = ratio >= gLo && ratio <= gHi ? 'good' : (ratio >= nLo && ratio <= nHi ? 'near' : 'off');
  const tol = (run.paceFromReps && run.paceFromReps.gpsTol) || 0.03;
  let range = rc ? rc.range : null, atPace = rc ? rc.atPace : null, avg = rc ? rc.avg : (fp ? fp.pace : null);
  if (!rc && fp && fp.hardMin) {
    range = rangeBefore(run, runs, r, fp.hardMin);
    atPace = range ? (fp.pace <= range.slow * (1 + tol) ? n : 0) : null;
  }
  const share = atPace === null ? null : atPace / n;
  const paceLevel = share === null ? null : (share >= 0.8 ? 'good' : (share >= 0.5 ? 'near' : 'off'));
  const rank = { good: 0, near: 1, off: 2 };
  let level = paceLevel && rank[paceLevel] > rank[volLevel] ? paceLevel : volLevel;
  const volLabel = volLevel === 'good' ? null : (volLevel === 'near' ? (ratio < 1 ? 'A bit short' : 'A bit long') : (ratio < 1 ? 'Well short' : 'Well over'));
  const paceLabel = paceLevel && paceLevel !== 'good' ? 'Pace slow' : null;
  let label = [volLabel, paceLabel].filter(Boolean).join(' · ') || 'On plan';
  const flagged = rc && rc.flagged.length ? rc.flagged : [];
  if (flagged.length) { level = rank[level] < 1 ? 'near' : level; label = 'Check reps'; }
  const repLen = fmtDuration(each);
  const detail = [`${n} × ${repLen}${avg ? ` at ${fmtSeconds(avg)} avg` : ''}`, `${Math.round(did)} of ${planned} fast min`, atPace === null ? null : `${atPace} of ${n} reps at pace`].filter(Boolean).join(' · ');
  return { level, label, detail, ratio: round(ratio, 2), hr: null, planned, did, unit: 'fast min', reps: rc, fast: fp, range, atPace, n, each, avg, volLevel, paceLevel, flagged };
}

const DAY_MS = 86400000;
const daysBetween = (fromIso, toIso) => Math.round((parseISODate(toIso) - parseISODate(fromIso)) / DAY_MS);

/** "today", "tomorrow", "in 5 days", "in 4 weeks" from today to an ISO date ahead. */
export function inDays(fromIso, toIso) {
  const n = daysBetween(fromIso, toIso);
  if (n <= 0) return 'today';
  if (n === 1) return 'tomorrow';
  if (n < 14) return `in ${n} days`;
  return `in ${Math.round(n / 7)} weeks`;
}

/**
 * The two run goals for the top of the Runs tab, from the plan (run1.goal, run2.distance.capMiles) and his runs:
 * fiveK: { goal, goalSec, tests, first, latest, flagged, share (0-1 of the way from the first check-in to the goal),
 *          next: { week, date, when, today, passed } | null }
 * long:  { cap, longest: { miles, date } | null, share, ask (this week's long run in miles), reachWeek (first week the
 *          long run reaches the cap if every one is done) }
 * done:  { runs, missed } planned runs done in the block so far, and missed in weeks that are over.
 */
export function runGoals({ plan, settings, runs, today }) {
  const todayIso = toISODate(today);
  const week = weekNumber(today, settings.startDate);
  const run1 = (plan.runs || []).find(r => r.tests && r.tests.length) || null;
  const run2 = (plan.runs || []).find(r => r.distance && r.distance.capMiles) || null;
  let fiveK = null;
  if (run1 && run1.goal && run1.goal.fiveK) {
    const tests = fiveKTests(runs, run1.fiveKCheck);
    const good = tests.filter(t => !t.flagged);
    const first = good[0] || null, latest = good[good.length - 1] || null;
    const goalSec = Math.round(parseMinutes(run1.goal.fiveK) * 60);
    const share = first && latest ? (latest.seconds <= goalSec ? 1 : (first.seconds <= goalSec ? 0 : Math.max(0, Math.min(1, (first.seconds - latest.seconds) / (first.seconds - goalSec))))) : 0;
    const doneWeeks = tests.map(t => t.week || weekNumber(parseISODate(t.date), settings.startDate));
    const nw = run1.tests.map(t => t.week).find(w => !doneWeeks.includes(w) && weekRange(settings, w).end >= todayIso);
    let next = null;
    if (nw) {
      const date = runDay(plan, settings, run1.id, nw);
      next = { week: nw, date, when: inDays(todayIso, date), today: date === todayIso, passed: date < todayIso };
    }
    // v1.30.0: check-ins whose week is over with no 5K in it, so the tile can say so instead of only "No time yet"
    const missed = run1.tests.map(t => t.week).filter(w => !doneWeeks.includes(w) && weekRange(settings, w).end < todayIso)
      .map(w => ({ week: w, date: runDay(plan, settings, run1.id, w) }));
    fiveK = { goal: run1.goal.fiveK, goalSec, tests, first, latest, flagged: tests.filter(t => t.flagged), share, next, missed, runId: run1.id };
  }
  let long = null;
  if (run2) {
    const cap = run2.distance.capMiles;
    const startIso = settings.startDate;
    const ran = (runs || []).filter(r => r.date >= startIso && r.date <= todayIso && r.distance && !NOT_RUNNING.includes(r.type));
    const best = ran.reduce((m, r) => (!m || r.distance > m.distance ? r : m), null);
    const lp = week >= 1 && week <= 12 ? longRunPlan(plan, settings, runs, run2, today) : [];
    const now = lp.find(w => w.now) || null;
    const reach = lp.find(w => w.miles >= cap && !w.past);
    long = {
      cap, longest: best ? { miles: round(best.distance, 2), date: best.date } : null,
      share: best ? Math.min(1, best.distance / cap) : 0,
      ask: now ? now.miles : null, askDone: !!(now && now.done), reachWeek: reach ? reach.week : null, runId: run2.id
    };
  }
  let doneCount = 0, missed = 0;
  if (week >= 1) {
    for (let w = 1; w <= Math.min(week, 12); w++) {
      const rows = weekRuns({ plan, settings, runs, week: w, today });
      doneCount += rows.filter(r => r.status === 'done').length;
      if (w < week) missed += rows.filter(r => r.status !== 'done').length;
    }
  }
  return { week, fiveK, long, done: { runs: doneCount, missed } };
}

// ---- v1.26.0: the Runs tab's layout and look (Cameron, Nov 26: "5 more things. Focus on latout and attentive this
// time"). One color per run type (Garmin's activity colors), a Monday-to-Sunday strip (Strava's calendar widget,
// Runna's plan week), miles stacked by type (Strava's weekly bars). ----

/** The color key of a run type: lr (long run), iv (intervals), fk (5K test), other (easy runs, subs, ski days). */
export const typeKey = type => ({ 'Long run': 'lr', 'Intervals': 'iv', '5K test': 'fk' })[type] || 'other';
/** The keys in their fixed order: the miles chart stacks them bottom up and the legend lists them in it. */
export const TYPE_KEYS = ['lr', 'iv', 'fk', 'other'];

/** weeklyMiles split by type: [{ week, miles, runs, parts: { lr, iv, fk, other } }] (parts in miles). */
export function weeklyMilesByType(runs, settings, rules, weeks = 12) {
  const rows = Array.from({ length: weeks }, (_, i) => ({ week: i + 1, miles: 0, runs: 0, parts: { lr: 0, iv: 0, fk: 0, other: 0 } }));
  for (const r of runs || []) {
    const w = r.week || weekNumber(parseISODate(r.date), settings.startDate);
    if (w < 1 || w > weeks || !countsMiles(rules, r.type)) continue;
    const row = rows[w - 1], k = typeKey(r.type);
    row.parts[k] = round(row.parts[k] + (r.distance || 0), 2);
    row.miles = round(row.miles + (r.distance || 0), 1);
    row.runs += 1;
  }
  return rows;
}

/**
 * The plan week as seven days, Monday first, for the strip on top of This week.
 * returns [{ date, today, past, marks: [{ key, state: 'done'|'planned', either, id, type }] }]
 * A planned run that is not done sits on its day; the weekend long run sits on both Saturday and Sunday with
 * either: true. A done run sits on the day it was run. Runs logged outside the plan sit on their day too.
 */
export function weekDays({ plan, rules, settings, runs, week, today }) {
  const { start } = weekRange(settings, week);
  const todayIso = toISODate(today);
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = parseISODate(start); d.setDate(d.getDate() + i);
    const iso = toISODate(d);
    return { date: iso, today: iso === todayIso, past: iso < todayIso, marks: [] };
  });
  const at = iso => days.find(d => d.date === iso);
  const used = new Set();
  for (const row of weekRuns({ plan, settings, runs, week, today })) {
    if (row.run) {
      used.add(row.run.id);
      const d = at(row.run.date);
      if (d) d.marks.push({ key: typeKey(row.run.type), state: 'done', either: false, id: row.id, type: row.run.type });
      continue;
    }
    const key = row.plan && row.plan.kind === 'test' ? 'fk' : typeKey(row.type);
    const either = /weekend/i.test(row.day || '');
    const type = key === 'fk' ? '5K test' : row.type;
    // v1.30.0 (the Plan tab's "isn't logged" and its days it still fits): a run whose day passed is marked missed on
    // that day, and the days it can still go to (rules.runSchedule.moveTo) get a dashed ring
    if (row.status === 'open' && !either) {
      const d = at(row.date);
      if (d) d.marks.push({ key, state: 'missed', either: false, id: row.id, type });
      if (rules) openRunDays({ plan, rules, settings, runId: row.id, week, today }).forEach(f => { const x = at(f.iso); if (x) x.marks.push({ key, state: 'planned', either: true, fits: true, id: row.id, type }); });
      continue;
    }
    const spots = either ? [row.date, days[6].date] : [row.date];
    spots.forEach(iso => { const d = at(iso); if (d) d.marks.push({ key, state: 'planned', either, id: row.id, type }); });
  }
  for (const r of runs || []) {
    if (used.has(r.id)) continue;
    const d = at(r.date);
    if (d) d.marks.push({ key: typeKey(r.type), state: 'done', either: false, id: r.id, type: r.type });
  }
  return days;
}

/**
 * v1.30.0: the block's planned runs week by week, for the strip under the goals (the Plan tab's 12-week strip, with
 * what was done). returns { weeks: [{ week, now, runs: [{ id, key, state: 'done'|'missed'|'open'|'today'|'later', date }] }],
 * done, missed: [{ week, id, short }] } (missed = in a week that is over).
 */
export function blockWeeks({ plan, settings, runs, today }) {
  const now = weekNumber(today, settings.startDate);
  const out = { weeks: [], done: 0, missed: [] };
  for (let w = 1; w <= 12; w++) {
    const rows = weekRuns({ plan, settings, runs, week: w, today });
    out.weeks.push({ week: w, now: w === now, runs: rows.map(r => {
      const key = r.plan && r.plan.kind === 'test' ? 'fk' : typeKey(r.type);
      const state = r.status === 'done' ? 'done' : (w < now ? 'missed' : (w > now ? 'later' : r.status));
      if (state === 'done') out.done += 1;
      if (state === 'missed') out.missed.push({ week: w, id: r.id, short: key === 'fk' ? '5K' : (/long/i.test(r.short) ? 'long run' : r.short.toLowerCase()) });
      return { id: r.id, key, state, date: r.date };
    }) });
  }
  return out;
}

// ---- v1.33.0: how an interval run felt, and what the next one asks (Cameron, Dec 13) ----

/** The three answers to "How did the fast parts feel?", as the lifts rate a last set. */
export const FEELS = [
  { id: 'easy', label: 'Easy', say: 'could have gone faster' },
  { id: 'solid', label: 'Solid', say: 'about right' },
  { id: 'hard', label: 'Hard', say: 'barely held it' }
];

/** True when a logged run is the plan's interval run (Run 1 counted as Intervals), the one whose feel moves the paces. */
export function isPacedRun(plan, r) {
  const run = (plan.runs || []).find(x => x.paceFromRuns && x.paceFromRuns.on);
  const from = run && run.paceFromRuns.from;
  return !!(run && r && countsFor(plan, r, run) && r.type === run.type && (!from || r.date >= from));
}

/**
 * The next interval run not done yet, from today: { run, week, date, ask } (ask = prescription), or null after week 12.
 * A check-in week names the 5K; the run after it is the next with intervals.
 */
export function nextIntervals(plan, settings, runs, today) {
  const run = (plan.runs || []).find(x => x.intervals);
  if (!run) return null;
  const todayIso = toISODate(today);
  const first = Math.max(1, weekNumber(today, settings.startDate));
  for (let w = first; w <= 12; w++) {
    const row = weekRuns({ plan, settings, runs, week: w, today }).find(x => x.id === run.id);
    if (!row || row.status === 'done') continue;
    if (row.status === 'open' && weekRange(settings, w).end < todayIso) continue;
    const ask = prescription(run, w, (runs || []).filter(r => r.date <= todayIso), weekRange(settings, w).start);
    return { run, week: w, date: row.date, ask };
  }
  return null;
}

/** The interval range one run set or held: its paceAnchors event (null for a run the rule does not read). */
export function paceEventFor(plan, runs, r) {
  const run = (plan.runs || []).find(x => x.paceFromRuns);
  if (!run || !r) return null;
  return paceAnchors(run, runs).events.find(e => e.kind === 'run' && e.id === r.id) || null;
}

/**
 * v1.33.0: the app's answer to a check-in about a run, in plain words: what the run was, what it did to the interval
 * pace (an interval run) and what the next one asks. A long run says its distance, heart rate and the next distance.
 */
export function runCheckinSay(plan, settings, runs, r, today) {
  if (!r) return '';
  const day = parseISODate(r.date).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  const feel = r.feel ? (FEELS.find(f => f.id === r.feel) || {}).label : null;
  if (isPacedRun(plan, r)) {
    const ev = paceEventFor(plan, runs, r);
    const next = nextIntervals(plan, settings, runs, today);
    const out = [`Intervals ${day}${feel ? `, rated ${feel}` : ''}.`];
    // v1.36.0: each rep, when the watch's laps came in
    const rl = repLine(plan, runs, r);
    if (rl) out.push(rl);
    if (!r.fastPace) out.push('The watch has no fast-part pace for it, so the pace stays where it was.');
    else if (ev && ev.flagged) out.push(`Check it on the run's page first: ${ev.why}.`);
    else if (ev && ev.used) out.push(`Fast parts ${fmtSeconds(ev.fast)} a mile against ${fmtSeconds(ev.ask.fast)}-${fmtSeconds(ev.ask.slow)} asked: ${ev.why}.`);
    if (next && next.ask.kind === 'intervals' && !(ev && ev.flagged)) out.push(`Next intervals ${parseISODate(next.date).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}: ${next.ask.reps} × ${next.ask.hardMin} min at ${next.ask.pace}${next.ask.aim ? `, aim ${fmtSeconds(next.ask.aim)}` : ''}.`);
    if (ev && ev.hrOver && next && next.ask.kind === 'intervals') out.push(`${ev.hrRep && rl ? 'That is over' : `Heart rate reached ${Math.round(ev.maxHr)}, over`} the ${next.run.hr.fastEnd[0]}-${next.run.hr.fastEnd[1]} range, so ${feel === 'Easy' ? 'Easy aims you at the fast end without adding a step' : 'watch it'}: past ${next.run.hr.fastEnd[1]} before the last 30 s of a fast part, ease toward the slow end.`);
    return out.join(' ');
  }
  const run = planRunOf(plan, r);
  const out = [`${r.type} ${day}: ${runLine(r, null)}.`];
  if (run && run.distance) {
    const lp = longRunPlan(plan, settings, runs, run, today);
    const n = lp.find(w => !w.done && !w.past);
    if (n) out.push(`Next long run ${n.miles} mi, week ${n.week}${run.hr && run.hr.easy ? `, heart rate ${run.hr.easy[0]}-${run.hr.easy[1]}` : ''}.`);
  }
  return out.join(' ');
}

// ---- v1.36.0: the reps in words, for the check-in answer, the run page and the nightly coach review ----

const runPlanOf = (plan, r) => (plan.runs || []).find(x => x.intervals && countsFor(plan, r, x)) || null;

/** "Reps 7:25, 7:15, 7:22, 7:11 and 7:22 a mile (average 7:19), even." plus where heart rate passed the top. '' without reps. */
export function repLine(plan, runs, r) {
  const run = runPlanOf(plan, r);
  const rc = run ? repCheck(run, runs, r) : null;
  if (!rc) return '';
  const paces = rc.reps.map(x => (x.paceSec ? fmtSeconds(x.paceSec) : '?'));
  const list = paces.length > 1 ? `${paces.slice(0, -1).join(', ')} and ${paces[paces.length - 1]}` : paces[0];
  const shape = rc.fade === null ? '' : (rc.faded ? `, slowing ${Math.round(rc.fade * 100)}% from the first reps to the last` : (rc.fade < -0.02 ? ', faster at the end' : ', even'));
  const out = [`Reps ${list} a mile${rc.avg ? ` (average ${fmtSeconds(rc.avg)})` : ''}${shape}.`];
  if (rc.hrFirst) out.push(`Heart rate passed ${rc.hrTop} on rep ${rc.hrFirst} of ${rc.reps.length}${r.maxHr ? ` (max ${Math.round(r.maxHr)})` : ''}.`);
  return out.join(' ');
}

/**
 * v1.36.0 (Cameron, Dec 17: "when coach reviews the data you set goals for the next session"): an interval run reviewed
 * rep by rep, the way the nightly coach review quotes it. Everything comes from the app's own rules, so the coach never
 * works out a pace of its own. { text, lines, flagged (rep problems waiting for his OK), check (planCheck), event
 * (what it did to the range), next ({ date, reps, hardMin, pace, aim, hr }) } or null for a run that isn't intervals.
 */
export function intervalReview(plan, rules, settings, runs, r, today) {
  const run = runPlanOf(plan, r);
  if (!run || !r) return null;
  const day = parseISODate(r.date).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  const chk = planCheck(plan, rules, settings, runs, r);
  const rc = repCheck(run, runs, r);
  const ev = paceEventFor(plan, runs, r);
  const nx = nextIntervals(plan, settings, runs, today);
  const lines = [];
  const ask = chk && chk.ask && chk.ask.kind === 'intervals' ? chk.ask : null;
  const ran = rc ? `${rc.reps.length} × ${fmtDuration(rc.each)}` : (r.fastReps ? `${r.fastReps} × ${fmtDuration((r.fastSeconds || 0) / r.fastReps / 60)}` : null);
  lines.push(`Intervals ${day}: ${ran ? `${ran} fast` : runLine(r, rules)}${ask ? `, asked ${ask.reps} × ${ask.hardMin} min at ${ask.pace}` : ''}.`);
  if (ask && rc && rc.hardMin && rc.hardMin !== ask.hardMin && rc.range) lines.push(`The reps were ${rc.hardMin} min, not ${ask.hardMin}, so they are checked against the ${rc.hardMin}-min range, ${fmtSeconds(rc.range.fast)}-${fmtSeconds(rc.range.slow)}. Set the watch workout to ${ask.reps} × ${ask.hardMin} min.`);
  const rl = repLine(plan, runs, r);
  if (rl) lines.push(rl);
  else if (r.fastPace) lines.push(`The watch gave the fast parts' average only: ${fmtDuration(r.fastPace)} a mile.`);
  if (chk) lines.push(`Plan check: ${chk.label} (${chk.detail}).`);
  const flagged = rc ? rc.flagged : [];
  if (ev && ev.flagged) lines.push(`Check it on the run's page: ${ev.why}. The interval pace stays where it was until you do.`);
  else if (ev && ev.used) lines.push(`For the next one: fast parts ${fmtSeconds(ev.fast)} a mile against ${fmtSeconds(ev.ask.fast)}-${fmtSeconds(ev.ask.slow)} asked, ${ev.why}.`);
  let next = null;
  if (nx && nx.ask.kind === 'intervals' && nx.ask.pace) {
    next = { date: nx.date, week: nx.week, reps: nx.ask.reps, hardMin: nx.ask.hardMin, pace: nx.ask.pace, aim: nx.ask.aim ? fmtSeconds(nx.ask.aim) : null, hr: run.hr && run.hr.fastEnd ? run.hr.fastEnd.slice() : null };
    lines.push(`Next intervals ${parseISODate(nx.date).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}: ${next.reps} × ${next.hardMin} min at ${next.pace} a mile${next.aim ? `, aim ${next.aim}` : ''}${next.hr ? `, heart rate ${next.hr[0]}-${next.hr[1]} by the end of each rep` : ''}.`);
    const hrLine = (nx.ask.lines || []).find(l => /^Last time heart rate/.test(l));
    if (hrLine) lines.push(hrLine);
  } else if (nx && nx.ask.kind === 'test') lines.push(`Next is the 5K check-in, ${parseISODate(nx.date).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}: its time sets the paces after it.`);
  return { text: lines.join(' '), lines, flagged, check: chk, event: ev, next };
}
