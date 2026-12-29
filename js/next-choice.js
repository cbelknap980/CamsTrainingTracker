// next-choice.js (v1.41.0) - after a workout: go up or hold, lift by lift. Cameron, Dec 27 2026: "at the end of workout
// summery it asks if we should keep or hold weight or reps. Add this into the logic for the plan. For example, I could
// probably go up in weight for front squat."
// For every lift in a saved session, and every Engine station, the choices for next time around what he did: hold, one
// more rep, more weight (or a higher box, a longer hold, a bigger bell). What the plan would do (progression.js,
// engine.js) is one of them, marked and already chosen, so not answering changes nothing. Why the plan's is the
// default: people left to pick their own load go lighter than they need to grow (Steele et al. 2022, 18 studies: about
// half of a max), while lifting by feel on top of a plan builds as much strength as the plan alone or slightly more
// (Hickmott et al. 2022); adding reps and adding weight both work (Plotkin et al. 2022).
// A choice becomes the lift's next target (source 'you', as one set on the lift's page) and the rules go on from it. The
// numbers shown are the ones the next workout asks for. Pure functions, no DOM, no storage. Tested in tests/run-tests.mjs.

import { rerunLift, takeRerun, putLine, isLatestFor, numberFlag } from './sanity.js';
import { incrementFor, stepUp, stepDown, targetRepBounds, weeklyFor, isExcluded, progressBias, heavyStartDue } from './progression.js';
import { nextNumbers } from './lift-goal.js';
import { nextLift } from './catchup.js';
import { weightRunsText } from './builder.js';
import { fmtWeight, snapLoad, phaseForWeek, weekNumber, parseISODate } from './data.js';
import { engineBlock, stationSpec, nextWeekOfStation, engineTargets, baseOf, stepTarget, nextSize, stationDiff, targetText, entryText, loadKey, countOf, unitOf, decides } from './engine.js';

const EPS = 1e-9;
const copy = x => JSON.parse(JSON.stringify(x));
const okNum = n => typeof n === 'number' && !Number.isNaN(n);
const clamp = (n, lo, hi) => Math.min(Math.max(n, lo), hi);
const signed = (n, unit) => `${n > 0 ? '+' : '−'}${fmtWeight(Math.abs(n))} ${unit}`;
const workSets = (record, id) => (record.sets || []).filter(st => st.exerciseId === id && st.done && !st.skipped && !st.ramp && !st.baseline && !st.retest);

/** The same ask: weight, reps (seconds on a hold) and box height. */
export function sameTarget(a, b) {
  const v = x => (x == null ? null : x);
  return !!a && !!b && ['weight', 'reps', 'height'].every(k => v(a[k]) === v(b[k]));
}

/** The same ask with the same marks: a jump in weight whose reps may stay low, and a heavier week's start already in it. */
const sameStored = (a, b) => sameTarget(a, b) && !a.heavyStart === !b.heavyStart && (a.jumpedTo != null && a.jumpedTo === a.weight) === (b.jumpedTo != null && b.jumpedTo === b.weight);

/**
 * Where the lift comes up next: { session, block, item, week, phaseId }, or null (the block is over). The lifts to come
 * are the ones Home offers day by day (nextLift), so swapped days and a lift still open this week count.
 */
export function nextPlace(plan, settings, sessions, exerciseId, today) {
  const done = [...sessions];
  let from = today;
  for (let i = 0; i < 3 * 12; i++) {
    const next = nextLift(plan, settings, done, from);
    if (!next) return null;
    const day = parseISODate(next.iso), week = weekNumber(day, settings.startDate);
    if (week > 12) return null;
    const session = plan.sessions.find(s => s.id === next.id);
    const block = session.blocks.find(b => (b.items || []).some(it => it.exercise === exerciseId));
    if (block) return { session, block, item: block.items.find(it => it.exercise === exerciseId), week, phaseId: phaseForWeek(plan, week).id };
    done.push({ id: `ahead-${i}`, sessionId: next.id, week, date: next.iso, status: 'complete', sets: [] });   // as if done that day
    from = day;
  }
  return null;
}

/** The weight on most of these sets; when no weight leads, the one asked if he used it, else the lightest of the leaders. */
function mostUsed(sets, asked) {
  const n = new Map();
  for (const s of sets) if (s.weight != null) n.set(s.weight, (n.get(s.weight) || 0) + 1);
  const top = Math.max(0, ...n.values()), lead = [...n].filter(([, c]) => c === top).map(([w]) => w);
  return !lead.length ? null : (asked != null && lead.includes(asked) ? asked : Math.min(...lead));
}

/**
 * The targets worth offering, easiest first, and the one that means hold. o: { ex, exerciseId, rules, sets (done),
 * planned (how many were planned), range, asked, P (the plan's next target), phase (the session's) }.
 */
function candidates({ ex, exerciseId, rules, sets, planned, range, asked, P, phase }) {
  const inc = incrementFor(rules, exerciseId, ex);
  const last = sets[sets.length - 1];
  const maxed = okNum(last.rpe) && !last.unconfirmed && last.rpe > 9.9;
  if (ex.timed) {
    const H = progressBias(rules) && progressBias(rules).holds;
    const hold = { weight: null, reps: asked.hold || P.reps };
    const up = hold.reps + ((H && H.stepSeconds) || 5);
    return { hold, list: [hold, ...(!H || up <= (H.maxSeconds || up) ? [{ weight: null, reps: up }] : [])] };
  }
  if (ex.height) {   // every jump is all-out, so the box moves and the reps stay (v1.38.0)
    const at = last.height != null ? last.height : (asked.height != null ? asked.height : P.height), step = ex.height.step || 2;
    const at2 = h => ({ weight: null, reps: P.reps, height: h });
    const short = sets.length < planned || sets.some(s => s.reps < (asked.reps || 0));
    return { hold: at2(at), list: [...(short || maxed ? [at2(at - step)] : []), at2(at), ...(at + step <= (ex.height.max || Infinity) ? [at2(at + step)] : [])] };
  }
  const bounds = targetRepBounds(rules, ex, range, P) || range;
  if (P.weight == null) {
    const hold = { weight: null, reps: clamp(Math.max(asked.reps || 0, Math.min(...sets.map(s => s.reps))), 1, bounds[1]) };
    return { hold, list: [...(maxed && hold.reps > 1 ? [{ ...hold, reps: hold.reps - 1 }] : []), hold, ...(hold.reps < bounds[1] ? [{ ...hold, reps: hold.reps + 1 }] : [])] };
  }
  const weekly = weeklyFor(rules, exerciseId), clean = isExcluded(rules, exerciseId, ex);
  const [lo, hi] = range;
  const want = weekly ? clamp(phase === 'heavy' ? lo : (weekly.reps || lo), lo, hi) : lo;     // the reps a step up asks for, as mainLiftNext
  const top = clean ? lo : (ex.mainLift ? (weekly ? Math.min(hi, want + 1) : hi) : bounds[1]);
  let used = mostUsed(sets, asked.weight);
  if (clean) {   // the power clean ramps up over its doubles: the plan trains at their middle weight (cleanNext)
    const ws = sets.filter(s => s.reps >= lo && s.weight != null).map(s => s.weight).sort((a, b) => a - b);
    if (ws.length) used = ws[Math.floor((ws.length - 1) / 2)];
  }
  const made = Math.min(...sets.filter(s => s.weight === used).map(s => s.reps));
  used = snapLoad(rules, ex, used);   // 95 on a stack that goes by 10s is offered as 90, the way the workout would ask it
  const lighter = asked.weight != null && used < asked.weight && !clean;
  const W = lighter ? asked.weight : used;
  const R = clamp(lighter ? (asked.reps || lo) : (used > (asked.weight == null ? used : asked.weight) ? made : Math.max(asked.reps || 0, made)), Math.min(lo, bounds[0], made), top);
  const hold = { weight: W, reps: clean ? lo : R };
  const missed = lighter || sets.length < planned || made < (asked.reps || 0);
  const list = [];
  // a missed rep, a lighter day or a Maxed last set: a step back is on offer too
  if (missed || maxed) {
    const floor = ex.equipment === 'barbell' ? rules.rampUp.barWeightLb : (ex.equipment === 'weighted_bw' ? 0 : inc);
    const w = lighter ? used : snapLoad(rules, ex, stepDown(W, inc));
    // one weight down is a big step back on a small dumbbell lift (30 to 20): a rep fewer instead
    if (!lighter && !ex.mainLift && (W - w) / W > 0.1 && hold.reps > 1) list.push({ weight: W, reps: hold.reps - 1 });
    else if (w >= floor && w < W) list.push({ weight: w, reps: ex.mainLift ? (clean ? lo : want) : clamp(hold.reps, lo, top) });
  }
  list.push(hold);
  // nothing harder than a weight he did not get to, or whose reps he missed
  if (lighter || (W === asked.weight && made < (asked.reps || 0))) return { hold, list };
  if (hold.reps < top) list.push({ weight: W, reps: hold.reps + 1 });
  const N = snapLoad(rules, ex, stepUp(W, inc));
  if (N > W) {
    if (ex.mainLift) list.push({ weight: N, reps: want });
    else {   // as accessoryNext: only when these sets say he can make at least the bottom of the range less minBelowBottom
      const J = rules.accessoryJump && rules.accessoryJump.on ? rules.accessoryJump : null;
      const p = J ? Math.floor((W * (30 + hold.reps)) / N - 30 + EPS) : lo;
      if (!J || p >= lo - (J.minBelowBottom || 0)) { const reps = Math.max(1, Math.min(lo, p)); list.push({ weight: N, reps, ...(J && (reps < lo || ex.stepLb) ? { jumpedTo: N } : {}) }); }
    }
  }
  if (clean) { const best = snapLoad(rules, ex, Math.max(...sets.filter(s => s.reps >= lo).map(s => s.weight || 0))); if (best > N) list.push({ weight: best, reps: lo }); }   // his heaviest double today
  return { hold, list };
}

/** candidates() for one lift of a session, from its sets and what they asked. reps: the range for sets saved without one. */
function around({ record, id, ex, plan, rules, sets, P, reps }) {
  const plannedSets = record.sets.filter(st => st.exerciseId === id && !st.ramp && !st.baseline && !st.retest);
  const first = plannedSets[0], ask = first.target || {};
  const range = (plannedSets.find(s => s.repRange) || {}).repRange || reps || [1, 99];
  return { range, ...candidates({ ex, exerciseId: id, rules, sets, planned: plannedSets.length, range, asked: { weight: ask.weight, reps: ask.reps, height: ask.height, hold: first.holdSeconds }, P, phase: record.phase && record.phase.id ? record.phase.id : phaseForWeek(plan, record.week).id }) };
}

/** "Hold", "+5 lb", "+1 rep", "−2 in", "+5 s": one set of numbers against the one that holds. */
function stepLabel(ex, hold, n) {
  const dh = (n.height || 0) - (hold.height || 0), dw = (n.weight || 0) - (hold.weight || 0), dr = (n.reps || 0) - (hold.reps || 0);
  if (dh) return signed(dh, 'in');
  if (dw) return signed(dw, 'lb');
  return dr ? signed(dr, ex.timed ? 's' : (Math.abs(dr) === 1 ? 'rep' : 'reps')) : 'Hold';
}
const dirOf = (hold, t) => Math.sign((t.height || 0) - (hold.height || 0)) || Math.sign((t.weight || 0) - (hold.weight || 0)) || Math.sign((t.reps || 0) - (hold.reps || 0));

/**
 * v1.41.2: how the plan's next target (P) compares with holding, in the words of the buttons: { label, dir }, for the
 * badge on Review, so it and the card after Save say the same. Null when a set still misses a number, and for sets made
 * up from an earlier day, which leave the target as it is.
 */
export function planStep({ record, exerciseId, P, plan, rules }) {
  const ex = plan.exercises[exerciseId], sets = workSets(record, exerciseId), made = record.catchUpInfo && record.catchUpInfo[exerciseId];
  if (!ex || (made && made.hadDone) || !P || !sets.length || (P.weight == null && P.reps == null) || sets.some(s => s.reps == null || (P.weight != null && s.weight == null))) return null;
  const { hold } = around({ record, id: exerciseId, ex, plan, rules, sets, P });
  return { label: stepLabel(ex, hold, P), dir: dirOf(hold, P) };
}

/**
 * The question for each lift of a saved session, in the order done. Only where the answer sets the next target: this is
 * the lift's latest session, the plan has it again, and no number of it waits for a check. No question on a baseline day, before a lighter
 * week or the retest of a main lift. Returns [{ id, name, main, did, options: [{ t, nums, label, dir, plan, on }], dir,
 * why, text, week, heavyStart }]: t is the target to store, nums what the next workout will ask.
 */
export function liftQuestions({ record, sessions, targets, plan, rules, settings, today }) {
  const all = [...(sessions || []).filter(s => s.id !== record.id), record];
  const out = [];
  for (const id of [...new Set((record.sets || []).map(st => st.exerciseId))]) {
    const ex = plan.exercises[id], sets = workSets(record, id), cur = (targets || {})[id];
    if (!ex || !sets.length || !cur || sets.some(s => s.reps == null || numberFlag(s, ex, rules)) || !isLatestFor(all, id, record)) continue;
    if (record.catchUpInfo && record.catchUpInfo[id] && record.catchUpInfo[id].hadDone) continue;
    if (record.sets.some(s => s.exerciseId === id && s.baseline && s.done)) continue;   // week 1's work-up set the training weight
    const place = nextPlace(plan, settings, all, id, today);
    if (!place || place.phaseId === 'light' || (place.phaseId === 'retest' && ex.mainLift)) continue;
    const run = rerunLift({ record, exerciseId: id, plan, rules, settings });
    const P = run.target;
    if (P.weight == null && P.reps == null) continue;
    const { hold, list, range } = around({ record, id, ex, plan, rules, sets, P, reps: place.item.reps });
    // the plan's own step takes the place of the plain one of its kind (+2 reps for +1 rep, its reps at the new weight)
    // What the numbers need with them to mean the same next time: the mark of a big jump in weight, which lets the reps
    // stay under the range (targetRepBounds), and a heavier week's start already in the number (heavyStart)
    const low = Math.max(range[0], ex.stepLb && place.item.reps ? place.item.reps[0] : 0);
    const jumped = t => (t.jumpedTo != null ? t.jumpedTo : (t.weight != null && t.reps < low && [run.going.jumpedTo, P.jumpedTo].includes(t.weight) ? t.weight : null));
    const pick = (t, from = P, mark = t.jumpedTo) => ({ weight: t.weight != null ? t.weight : null, reps: t.reps, ...(ex.height ? { height: t.height } : {}), ...(mark != null ? { jumpedTo: mark } : {}), ...(from.heavyStart ? { heavyStart: from.heavyStart } : {}) });
    const same = sameStored;
    const opts = list.map(t => pick(t, P, jumped(t))), plans = pick(P), now = pick(cur, cur);
    for (const t of [plans, now]) {
      if (opts.some(o => same(o, t))) continue;
      const at = opts.findIndex(o => !sameTarget(o, hold) && !o.keep && o.weight === t.weight && !o.heavyStart === !t.heavyStart && (o.height || 0) === (t.height || 0) && dirOf(hold, o) === dirOf(hold, t));
      if (at >= 0) opts.splice(at, 1, { ...t, keep: true }); else opts.push({ ...t, keep: true });
    }
    // the numbers each one makes the next workout ask, and those are what the buttons and their labels say
    const asks = t => { const n = nextNumbers({ plan, rules, settings }, place.item, place.block, t, place.phaseId); return ex.timed ? { reps: n.hold } : (ex.height ? { height: t.height } : { weight: n.weight, reps: n.reps }); };
    const holds = asks(pick(hold, P, jumped(hold)));
    const rows = [];
    for (const { keep, ...t } of opts) {
      const n = asks(t);
      const nums = ex.timed ? `${n.reps} s` : (ex.height ? `${n.height} in` : (n.weight != null ? `${ex.equipment === 'weighted_bw' && n.weight > 0 ? '+' : ''}${fmtWeight(n.weight)} × ${n.reps}` : `${n.reps} reps`));
      const row = { t, n, nums, label: stepLabel(ex, holds, n), dir: dirOf(holds, n), plan: same(t, plans), on: same(t, now) };
      const twin = rows.find(r => r.nums === nums);   // the heavier weeks ask 3 reps whatever the reps were: one button
      if (!twin) rows.push(row);
      else if (row.on || (row.plan && !twin.on)) Object.assign(twin, row, { plan: row.plan || twin.plan });
      else twin.plan = twin.plan || row.plan;
    }
    rows.sort((a, b) => dirOf(b.n, a.n));
    const heavyStart = heavyStartDue(rules, id, ex, P, place.phaseId);
    while (rows.length > 4) { const i = rows.findIndex(r => !r.plan && !r.on && r.dir !== 0); if (i < 0) break; rows.splice(i, 1); }
    if (rows.length < 2) continue;   // the next session's rep range leaves one number: nothing to ask
    const line = (record.whatChanged || []).find(l => l.exerciseId === id) || run.line || {};
    const on = rows.find(r => r.on);
    out.push({ id, name: ex.name, main: !!ex.mainLift || !!ex.height, did: didText(ex, sets), options: rows.map(({ n, ...r }) => r), dir: on ? on.dir : 0, why: (run.line && run.line.reason) || '', text: line.text || '', week: place.week, heavyStart, picked: (record.picks || {})[id] || null });
  }
  return out;
}

/** What he did, short: "160 × 5 / 165 × 6, 5", "36 in × 5, 5, 5", "12, 12, 12 reps", "35, 35, 35 s". */
function didText(ex, sets) {
  const reps = sets.map(s => s.reps).join(', ');
  if (ex.timed) return `${reps} s`;
  if (ex.height) {
    const hs = [...new Set(sets.map(s => s.height).filter(h => h != null))];
    return `${hs.join(', ')} in × ${reps}`;
  }
  return sets.every(s => s.weight == null) ? `${reps} reps` : weightRunsText(sets);
}

/**
 * His choice for a lift, as the target to store and the session that keeps it. The plan's own choice puts the plan's
 * target back and counts as an answer (no more waiting on an unrated set); any other is his target (source 'you'),
 * which a late rating or the coach leaves alone. Returns { record, target } (new objects).
 */
export function pickLift({ record, exerciseId, t, targets, plan, rules, settings, now }) {
  const id = exerciseId, ex = plan.exercises[id] || {};
  const rec = copy(record), target = copy((targets || {})[id] || {});
  const run = rerunLift({ record, exerciseId: id, plan, rules, settings });
  takeRerun(target, run.target);
  const mine = !sameStored(run.target, t);
  const line = run.line ? { ...run.line } : { exerciseId: id, name: ex.name || id, text: '', verdict: 'hold', reason: '' };
  if (mine) {
    if (target.weight !== t.weight) target.stall = ex.mainLift ? 0 : target.stall;
    target.weight = t.weight; target.reps = t.reps;
    if (t.height != null) target.height = t.height;
    for (const k of ['jumpedTo', 'heavyStart']) { if (t[k] != null) target[k] = t[k]; else delete target[k]; }
    delete target.short; delete target.flagged;
    target.source = 'you'; target.updated = now; target.sessionId = record.id;
    line.text = `${line.text} You picked ${sayTarget(ex, t)} for next time.`.trim();
    line.verdict = 'you'; line.reason = 'your pick';
    line.next = { weight: t.weight, reps: t.reps };
  } else { target.source = 'engine'; target.updated = record.endedAt; target.sessionId = record.id; }   // the plan's again, open to a late rating
  delete target.assumed;
  if (target.stall == null) delete target.stall;
  putLine(rec, id, line, '');
  rec.picks = { ...(rec.picks || {}), [id]: { weight: t.weight, reps: t.reps, ...(t.height != null ? { height: t.height } : {}), plan: !mine, at: now } };
  return { record: rec, target };
}
const sayTarget = (ex, t) => (ex.timed ? `${t.reps} s` : (t.height != null ? `${t.height} in x ${t.reps}` : (t.weight != null ? `${fmtWeight(t.weight)} lb x ${t.reps}` : `${t.reps} reps`)));

// ---- the Engine ----

/** The question for each Engine station of a saved session that comes round again: the same shape as liftQuestions. */
export function stationQuestions({ record, sessions, plan, rules }) {
  const block = engineBlock(plan), out = [], home = (plan.sessions.find(s => s.blocks.includes(block)) || {}).id;
  const end = s => String(s.endedAt || s.startedAt || s.date || '');
  for (const entry of (record.engine && record.engine.stations) || []) {
    const spec = stationSpec(plan, entry.id);
    if (!spec || !(entry.rounds > 0) || (entry.flag && !entry.numberOk)) continue;
    if ((sessions || []).some(s => s.id !== record.id && end(s) > end(record) && ((s.engine && s.engine.stations) || []).some(e => e.id === entry.id && decides(e, rules)))) continue;
    // an Engine made up on another lift's day: this week's own may still be to come
    const open = record.sessionId !== home && !(sessions || []).some(s => s.sessionId === home && s.week === record.week);
    const week = nextWeekOfStation(block, entry.id, (record.week || 0) - (open ? 1 : 0));
    if (!week) continue;
    // what the next Engine asks as things stand, and without his pick
    const bare = { ...record, engine: { ...record.engine, stations: record.engine.stations.map(e => { const c = { ...e }; if (e.id === entry.id) delete c.pick; return c; }) } };
    const asked = r => engineTargets({ plan, rules, sessions: [...(sessions || []).filter(s => s.id !== record.id), r], week })[entry.id];
    const hold = baseOf(spec, entry), planned = asked(bare), cur = asked(record);
    const same = (a, b) => targetText(spec, a) === targetText(spec, b);
    const bigger = nextSize(spec, hold);
    const opts = [];
    for (const t of [hold, stepTarget(spec, hold, 1, rules), bigger, planned.target, cur.target]) if (t && !opts.some(o => same(o, t))) opts.push(t);
    if (entry.result === 'missed') { const d = stepTarget(spec, hold, -1, rules); if (!opts.some(o => same(o, d))) opts.push(d); }
    if (opts.length < 2) continue;
    const rows = opts.sort((a, b) => stationDiff(spec, b, a)).map(t => ({ t, nums: shortStation(spec, t), label: stationStep(spec, hold, t), dir: stationDiff(spec, hold, t), plan: same(t, planned.target), on: same(t, cur.target) }));
    out.push({ id: entry.id, name: spec.name, did: `${entryText(spec, entry)}${entry.result === 'missed' ? '' : `, ${entry.rounds} ${entry.rounds === 1 ? 'round' : 'rounds'}`}`, options: rows, dir: (rows.find(r => r.on) || { dir: 0 }).dir, why: planned.why, week, picked: entry.pick || null });
  }
  return out;
}
/** The station's numbers on a button: "14 cal", "20 in × 13", "45 lb × 12", "10 reps", "110 lb". */
function shortStation(spec, t) {
  if (spec.measure === 'sled') return `${t.weight} lb`;
  if (spec.measure === 'reps' && !spec.size) return `${t.reps} reps`;
  return targetText(spec, t);
}
function stationStep(spec, hold, t) {
  const k = loadKey(spec), d = k ? (t[k] || 0) - (hold[k] || 0) : 0;
  if (d) return signed(d, k === 'size' && spec.size.kind === 'box' ? 'in' : 'lb');
  const n = countOf(spec, t) - countOf(spec, hold), u = unitOf(spec);
  return n ? signed(n, u === 'reps' && Math.abs(n) === 1 ? 'rep' : u) : 'Hold';
}

/** His choice for a station, kept on the saved session (entry.pick), where the next targets are worked out from. */
export function pickStation({ record, id, t }) {
  const rec = copy(record);
  const entry = ((rec.engine && rec.engine.stations) || []).find(e => e.id === id);
  if (entry) entry.pick = { ...t };
  return rec;
}
