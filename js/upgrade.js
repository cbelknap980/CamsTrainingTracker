// upgrade.js (v1.18.1) - one-time changes to data an older version saved. They run when the app starts, and again
// after a restore or (on the computer) a pull brings in data an older version wrote: importAll keeps that data's
// appVersion as dataVersion, and every change for a newer version runs once.

import { getTargets, setTargets, getRuns, putRun, getSessions, putSession, kvGet, kvSet, getSettings, getCheckins } from './store.js';
import { APP_VERSION, getData, snapLoad, roundEst } from './data.js';
import { settleRun } from './runs.js';
import { rerunBeatPlan, rerunExtraRepCredit, rerunProgressBias, rerunRampedDay, rerunLift, rateSavedSet, applyNumberFix } from './sanity.js';
import { epley } from './progression.js';
import { stationSpec } from './engine.js';
import { cutFromNotes } from './catchup.js';

/** a < b for versions like 1.9 and 1.18.1. */
export function olderThan(a, b) {
  const x = String(a || '0').split('.').map(Number), y = String(b || '0').split('.').map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] || 0) - (y[i] || 0);
    if (d) return d < 0;
  }
  return false;
}

/**
 * v1.18.1, on plain data (no storage): every flat count starts again at 0 under the new reset rule (rules R4, rule 11:
 * counts from the old two-misses rule do not carry over), and Garmin activities lose credit for a planned run the app
 * gave by itself (Cameron, Nov 21). Runs he typed or counted stay as they are.
 * Returns { targets, zeroed, runs } with runs = the run records that changed (new objects).
 */
export function upgrade1181({ targets, runs, rules }) {
  const next = JSON.parse(JSON.stringify(targets || {}));
  let zeroed = 0;
  for (const t of Object.values(next)) if (t && t.stall) { t.stall = 0; zeroed += 1; }
  const changed = [];
  for (const r of runs || []) {
    const copy = { ...r };
    if (settleRun(copy, rules)) changed.push(copy);
  }
  return { targets: next, zeroed, runs: changed };
}

/**
 * v1.18.5 (Cameron, Nov 24: the gym has no 27.5 lb dumbbells): a stored dumbbell target the rack can't make moves to
 * the nearest weight it can (the lighter one on a tie), so Home, Plan and the next workout agree. Reps stay.
 * Returns { targets, zeroed (targets changed), runs: [] }.
 */
export function upgrade1185({ targets, rules, plan }) {
  const next = JSON.parse(JSON.stringify(targets || {}));
  let moved = 0;
  for (const [id, t] of Object.entries(next)) {
    const ex = plan && plan.exercises ? plan.exercises[id] : null;
    if (!t || t.weight == null || !ex) continue;
    const w = snapLoad(rules, ex, t.weight);
    if (w !== t.weight) { t.rackFrom = t.weight; t.weight = w; moved += 1; }
  }
  return { targets: next, zeroed: moved, runs: [] };
}

/**
 * v1.18.10 (Cameron, Nov 25: "Smallest increment for these types of weights should be 5lb"): every stored target lands
 * on a weight he can load (a strict press at 92.5 goes to 90), and the estimated maxes kept with it go to the nearest
 * 5 lb, so Home, Plan and the PR checks read the same numbers. Returns { targets, zeroed (targets changed), runs: [] }.
 */
export function upgrade11810({ targets, rules, plan }) {
  const before = targets || {};
  const out = upgrade1185({ targets, rules, plan });
  let changed = 0;
  for (const [id, t] of Object.entries(out.targets)) {
    if (!t) continue;
    let touched = before[id] && t.weight !== before[id].weight;
    for (const k of ['e1rm', 'bestE1rm', 'baselineE1rm', 'retestE1rm']) {
      if (typeof t[k] === 'number') { const r = roundEst(t[k], rules); if (r !== t[k]) { t[k] = r; touched = true; } }
    }
    if (touched) changed += 1;                                        // each lift counted once
  }
  return { targets: out.targets, zeroed: changed, runs: [] };
}

/**
 * v1.18.13 (Cameron, Nov 25: "if I skip stretching it still count as a workout"): a saved session marked ended early
 * with every set done (none skipped or missing) and the Engine done where the session has one only left out the
 * stretch, so it becomes complete. His Lift 1 on Nov 24 is one. Sessions with a skipped set stay as they are.
 * Returns { targets, zeroed: 0, runs: [], sessions } with sessions = the records that changed (new objects).
 */
export function upgrade11813({ targets, sessions, plan }) {
  const changed = [];
  for (const s of sessions || []) {
    const sets = s && s.sets ? s.sets : [];
    if (!s || s.status !== 'ended_early' || !sets.length || sets.some(x => x.skipped || !x.done)) continue;
    const lift = plan && plan.sessions ? plan.sessions.find(l => l.id === s.sessionId) : null;
    const engine = lift && (lift.blocks || []).some(b => b.type === 'emom');
    if (engine && !(s.engineMinutes > 0)) continue;
    changed.push({ ...s, status: 'complete', stretchSkipped: true, upgradedFrom: 'ended_early' });
  }
  return { targets, zeroed: 0, runs: [], sessions: changed };
}

/**
 * v1.21.0 (rules.lastSetRating.beatPlan, Cameron Nov 25): sessions saved before the rule are worked out again where
 * he beat the plan and left the last set unrated, so his Nov 25 row (55 x 8, 60 x 8, 60 x 8: it held at 55) and arm
 * lifts move on from what he did. Only each lift's latest session, and only when he or the coach has not set the
 * target since. Returns { targets, zeroed (lifts changed), runs: [], sessions, lifts }.
 */
export function upgrade1210({ targets, sessions, rules, plan, settings }) {
  const out = rerunBeatPlan({ sessions, targets, plan, rules, settings });
  return { targets: out.targets, zeroed: out.lifts.length, runs: [], sessions: out.sessions, lifts: out.lifts };
}

/**
 * v1.27.0 (Cameron, Dec 2 2026: "are we doing machine preacher curl? I like them better than dumbell", "I ended up
 * doing 55lb on machine preacher curl, good starting weight could do more"): his Dec 2 Lift 3 logged the dumbbell
 * preacher curl at 25 lb x 8 three times (the timer logged the target), but he did them on the machine at 55. Those
 * sets become the machine preacher curl at 55 lb, rated Solid from his words ("good starting weight", "could do
 * more"), and the machine's first target is worked out from them by the plan's rules (Solid adds two reps: 55 x 10).
 * Only that session, only while its preacher curl sets still read 25 lb, and a machine target he or the coach set
 * since is left as it is. Returns { targets, zeroed, runs: [], sessions }.
 */
export const MACHINE_PREACHER = { from: 'preacher_curl', to: 'machine_preacher_curl', date: '2026-12-02', sessionId: 'lift3', loggedLb: 25, didLb: 55, rpe: 8 };
export function upgrade1270({ targets, sessions, plan, rules, settings }) {
  const M = MACHINE_PREACHER;
  const next = JSON.parse(JSON.stringify(targets || {}));
  const none = { targets: next, zeroed: 0, runs: [], sessions: [] };
  const ex = plan && plan.exercises ? plan.exercises[M.to] : null;
  const src = (sessions || []).find(s => s && s.sessionId === M.sessionId && s.date === M.date && (s.sets || []).some(x => x.exerciseId === M.from));
  if (!ex || !src) return none;
  const record = JSON.parse(JSON.stringify(src));
  const mine = record.sets.filter(x => x.exerciseId === M.from && !x.ramp);
  if (!mine.length || mine.some(x => !x.done || x.skipped || x.weight !== M.loggedLb)) return none;
  for (const x of mine) {
    const reps = x.target && x.target.reps != null ? x.target.reps : x.reps;
    x.fixedFrom = { exerciseId: x.exerciseId, name: x.name, weight: x.weight, rpe: x.rpe, why: 'Cameron, Dec 2: did 55 lb on the machine preacher curl, good starting weight, could do more' };
    Object.assign(x, { exerciseId: M.to, name: ex.name, logName: ex.logName || ex.name, weight: M.didLb, target: { weight: M.didLb, reps }, rpe: M.rpe, numberOk: true });
    delete x.unconfirmed;
  }
  record.targetsBefore = { ...(record.targetsBefore || {}), [M.to]: { weight: M.didLb, reps: mine[0].target.reps, stall: 0 } };
  record.whatChanged = (record.whatChanged || []).filter(l => l.exerciseId !== M.from);
  const cur = next[M.to];
  if (cur && cur.weight != null && (cur.source === 'you' || cur.source === 'coach')) return { targets: next, zeroed: 0, runs: [], sessions: [record] };
  const run = rerunLift({ record, exerciseId: M.to, plan, rules, settings });
  if (run.line) record.whatChanged.push({ ...run.line, text: `${run.line.text} (machine at 55 lb from your note; the timer had logged the dumbbell target)` });
  const best = Math.max(...mine.map(x => epley(x.weight, x.reps) || 0));
  next[M.to] = { ...(cur || {}), ...run.target, bestWeight: M.didLb, bestE1rm: best, sessionId: record.id };
  return { targets: next, zeroed: 1, runs: [], sessions: [record] };
}

/**
 * v1.28.2 (rules.mainLiftTest.weekly.extraRepCredit; Cameron, Dec 11 2026: "Didnt we do 95x5lb last upper day?... i
 * was surprised we werent going up"): each weekly main lift's latest session is worked out again under the rule, so
 * his Dec 9 strict press (95 x 5, 6, 6, 5, the 6 on set 3 rated Hard: held at 95 x 5) asks 100 x 5. Only when the rule
 * decides it and he or the coach has not set the target since; a pick on the Holding steady card ("Try 4 reps") is
 * his own target and stays. Returns { targets, zeroed (lifts changed), runs: [], sessions, lifts }.
 */
export function upgrade1282({ targets, sessions, rules, plan, settings }) {
  const out = rerunExtraRepCredit({ sessions, targets, plan, rules, settings });
  return { targets: out.targets, zeroed: out.lifts.length, runs: [], sessions: out.sessions, lifts: out.lifts };
}

/**
 * v1.28.5 (rules.progressBias): each lift's latest session worked out again where its last set was not rated (now
 * counted as Hard) or it was a timed hold (now adds seconds). His Dec 11 data: most accessories one rep, the pull-up
 * +35 x 5, the side plank 30 s a side.
 */
export function upgrade1285({ targets, sessions, rules, plan, settings }) {
  const out = rerunProgressBias({ sessions, targets, plan, rules, settings });
  return { targets: out.targets, zeroed: out.lifts.length, runs: [], sessions: out.sessions, lifts: out.lifts };
}

/**
 * v1.29.0 (Cameron, Dec 9 2026, after his first Engine: "For engine, we don't have targets outside of row. Fix. First
 * time I did it I did 15, 14, 14, 12 cals. So didnt make target. Did 35lb kettlebell, and 90lb sled push (2plated)"):
 * his Dec 9 Lift 2 (week 4, 12 Engine minutes, saved before the app could log the Engine) gets the Engine he told us,
 * so the targets start from it: the row 15, 14, 14, 12 against the plan's 15 (short in 3 rounds, so 14 next), the
 * kettlebell 35 lb x 12 and the sled 90 lb x 2 lengths, every round, with no word on how they felt: left unanswered,
 * so with rules.progressBias (v1.28.5) they take the smallest step (40 lb bell, 100 lb sled); a tap on Just made it holds.
 * Only that session, only while it has no Engine log. Returns { targets, zeroed: 0, runs: [], sessions }.
 */
export const FIRST_ENGINE = { date: '2026-12-09', sessionId: 'lift2', week: 4, row: [15, 14, 14, 12], rowTarget: 15, reps: 12, kbLb: 35, sledLb: 90, lengths: 2 };
export function upgrade1290({ targets, sessions, plan }) {
  const F = FIRST_ENGINE;
  const none = { targets, zeroed: 0, runs: [], sessions: [] };
  const src = (sessions || []).find(s => s && s.sessionId === F.sessionId && s.date === F.date && s.week === F.week && !s.engine && s.engineMinutes >= 12);
  if (!src || !stationSpec(plan, 'row') || !stationSpec(plan, 'kb_swing') || !stationSpec(plan, 'sled')) return none;
  const record = JSON.parse(JSON.stringify(src));
  const rounds = F.row.length;
  const base = { planned: rounds, rounds, from: 'note' };
  record.engine = {
    week: F.week, minutes: src.engineMinutes, plannedMinutes: src.engineMinutes, from: 'note',
    note: 'Cameron, Dec 9: "First time I did it I did 15, 14, 14, 12 cals. So didnt make target. Did 35lb kettlebell, and 90lb sled push (2plated)"',
    stations: [
      { id: 'row', name: 'Row', measure: 'cal', target: { cal: F.rowTarget }, ...base, result: 'missed', values: [...F.row] },
      { id: 'kb_swing', name: 'Kettlebell swings', measure: 'kb', target: { weight: F.kbLb, reps: F.reps }, ...base, result: null, weight: F.kbLb },
      { id: 'sled', name: 'Sled push', measure: 'sled', target: { weight: F.sledLb, lengths: F.lengths }, ...base, result: null, weight: F.sledLb }
    ]
  };
  return { targets, zeroed: 0, runs: [], sessions: [record] };
}

/**
 * v1.33.0, on plain data: Cameron's Dec 13 check-in, written before a check-in could be about a run ("Run felt pretty
 * good actually. Think I could probably shoot for 7:30 pace basleine next time"; to the coach he called it easy), is tied
 * to that day's interval run and rates its fast parts Easy, the way the new run tags do. The app's answer to it says what
 * that did. A run he already rated keeps its rating. Returns { runs, checkins } that changed.
 */
export const DEC13_NOTE = { checkinId: 'chk_mxmhv6os_p7hrv', date: '2026-12-13', feel: 'easy',
  reply: 'Tied to your Dec 13 intervals and rated Easy. The watch had the fast parts at 7:25 a mile against 7:45-8:15 asked, so the interval range now starts at the pace you ran: Tue Dec 15 is 5 × 3 min at 7:30-7:45, aim 7:30 as you asked. Your heart rate reached 186, over the 170-180 range, so Easy doesn\'t add a step past that: if it passes 180 before the last 30 s of a fast part, ease toward 7:45. The Dec 29 5K check-in resets the range.' };
export function upgrade1330({ runs, checkins, plan }) {
  const none = { targets: null, zeroed: 0, runs: [], sessions: [], checkins: null };
  const N = DEC13_NOTE;
  const list = checkins || [];
  const c = list.find(x => x && x.id === N.checkinId);
  const run1 = (plan.runs || []).find(x => x.paceFromRuns);
  const r = run1 && (runs || []).filter(x => x.date === N.date && x.type === run1.type && x.planId === run1.id).sort((a, b) => ((b.fastReps || 0) - (a.fastReps || 0)))[0];
  if (!c || c.runId || !r) return none;
  const outRuns = r.feel ? [] : [{ ...r, feel: N.feel, feelFrom: 'checkin' }];
  const next = list.map(x => (x.id === c.id ? { ...x, runId: r.id, changes: [{ kind: 'runFeel', runId: r.id, from: r.feel || null, to: r.feel || N.feel }], reply: N.reply } : x));
  return { ...none, runs: outRuns, checkins: next };
}

/**
 * v1.37.0 (Cameron, Dec 21 2026: "for trimmed sets and workouts keep a log of that"): sessions trimmed before the app kept
 * what was cut get it from their own trim notes and Engine minutes (catchup.js cutFromNotes), so the log starts with
 * his first weeks and Monday's Engine is on the catch-up list. No target, set or status changes.
 */
export function upgrade1370({ targets, sessions, plan }) {
  const changed = [];
  for (const s of sessions || []) {
    const cut = cutFromNotes(plan, s);
    if (cut) changed.push({ ...s, cut });
  }
  return { targets, zeroed: 0, runs: [], sessions: changed };
}

/**
 * v1.38.0 (Cameron, Dec 23 2026: "Let's really focus on this for the workout"): split squats go from 8-10 reps a leg to
 * 12-15 with no lockout, so the stored target (two 35s x 10) starts again at two 25s x 12. A target he has already set
 * at 12 or more reps stays. Returns { targets, zeroed (1 when it moved), runs: [] }.
 */
export const SKI_SPLIT_SQUAT = { exerciseId: 'bss', weight: 50, reps: 12 };
export function upgrade1380({ targets }) {
  const S = SKI_SPLIT_SQUAT;
  const next = JSON.parse(JSON.stringify(targets || {}));
  const t = next[S.exerciseId];
  if (!t || (t.reps != null && t.reps >= S.reps)) return { targets: next, zeroed: 0, runs: [] };
  next[S.exerciseId] = { ...t, weight: S.weight, reps: S.reps, stall: 0, source: 'coach', skiFrom: { weight: t.weight, reps: t.reps } };
  for (const k of ['short', 'jumpedTo', 'assumed', 'sessionId']) delete next[S.exerciseId][k];
  return { targets: next, zeroed: 1, runs: [] };
}

/**
 * v1.39.1 (Cameron, Dec 23 2026: "I did 100lb today for 10, felt fine"): his last triceps extension set that day, logged
 * by the timer with no effort picked, is rated Solid (2 left), as he rated the set before it, so the next target takes
 * the Solid step: 100 x 12, was 100 x 11. A set he has rated since stays as rated; a later session or a target set since
 * keeps the target.
 */
export const DEC23_TRICEPS = { date: '2026-12-23', sessionId: 'lift1', exerciseId: 'oh_tri_ext', weight: 100, rpe: 8 };
export function upgrade1391({ targets, sessions, rules, plan, settings }) {
  const N = DEC23_TRICEPS;
  const none = { targets, zeroed: 0, runs: [], sessions: [] };
  const src = (sessions || []).find(s => s && s.date === N.date && s.sessionId === N.sessionId && !s.catchUp);
  const index = src ? src.sets.reduce((last, st, i) => (st.exerciseId === N.exerciseId && st.done && !st.skipped ? i : last), -1) : -1;
  if (index < 0 || !src.sets[index].unconfirmed || src.sets[index].weight !== N.weight) return none;
  const r = rateSavedSet({ sessions, targets, recordId: src.id, index, rpe: N.rpe, plan, rules, settings });
  return { targets: r.retargeted ? { ...targets, [N.exerciseId]: r.target } : targets, zeroed: r.retargeted ? 1 : 0, runs: [], sessions: [r.record] };
}

/**
 * v1.39.2 (Cameron, Dec 23 2026, about the triceps extension set the app logged at the 95 it had asked for: "It was all
 * 100"): that evening's 95 lb set reads 100, so the pounds lifted, the record and the what-changed line follow it. Only
 * that session; its 95s on Dec 21 stay. A target set since stays as well.
 */
export function upgrade1392({ targets, sessions, rules, plan, settings }) {
  const N = DEC23_TRICEPS;
  const src = (sessions || []).find(s => s && s.date === N.date && s.sessionId === N.sessionId && !s.catchUp);
  const weights = {};
  if (src) src.sets.forEach((st, i) => { if (st.exerciseId === N.exerciseId && st.done && !st.skipped && st.weight === 95) weights[i] = N.weight; });
  if (!Object.keys(weights).length) return { targets, zeroed: 0, runs: [], sessions: [] };
  const r = applyNumberFix({ sessions, targets, recordId: src.id, exerciseId: N.exerciseId, weights, checked: Object.keys(weights), plan, rules, settings });
  return { targets: { ...targets, [N.exerciseId]: r.target }, zeroed: 1, runs: [], sessions: [r.record] };
}

/**
 * v1.41.0 (Cameron, Dec 27 2026: "I could probably go up in weight for front squat"): the first set at the weight asked
 * and the rest heavier, every set made at Solid or easier, steps up from the weight he worked at (rules rampedDay).
 */
export function upgrade1410({ targets, sessions, rules, plan, settings }) {
  const r = rerunRampedDay({ sessions, targets, plan, rules, settings });
  return { targets: r.targets, zeroed: r.lifts.length, runs: [], sessions: r.sessions };
}

const UPGRADES = [{ version: '1.18.1', run: upgrade1181 }, { version: '1.18.5', run: upgrade1185 }, { version: '1.18.10', run: upgrade11810 }, { version: '1.18.13', run: upgrade11813 }, { version: '1.21.0', run: upgrade1210 }, { version: '1.27.0', run: upgrade1270 }, { version: '1.28.2', run: upgrade1282 }, { version: '1.28.5', run: upgrade1285 }, { version: '1.29.0', run: upgrade1290 }, { version: '1.33.0', run: upgrade1330 }, { version: '1.37.0', run: upgrade1370 }, { version: '1.38.0', run: upgrade1380 }, { version: '1.39.1', run: upgrade1391 }, { version: '1.39.2', run: upgrade1392 }, { version: '1.41.0', run: upgrade1410 }];

/**
 * Run each upgrade newer than the data on this device, once. Returns { zeroed, runs } (counts) when something ran,
 * else null.
 */
export async function runUpgrades() {
  const from = (await kvGet('dataVersion')) || '0';
  const due = UPGRADES.filter(u => olderThan(from, u.version));
  if (!due.length) {
    if (olderThan(from, APP_VERSION)) await kvSet('dataVersion', APP_VERSION);
    return null;
  }
  const { rules, plan } = getData();
  let zeroed = 0, runsChanged = 0;
  for (const u of due) {
    const [targets, runs, sessions, settings, checkins] = await Promise.all([getTargets(), getRuns(), getSessions(), getSettings(), getCheckins()]);
    const out = u.run({ targets, runs, sessions, rules, plan, settings, checkins });
    if (out.zeroed) await setTargets(out.targets);
    for (const r of out.runs) await putRun(r);
    for (const s of out.sessions || []) await putSession(s);
    if (out.checkins) await kvSet('checkins', out.checkins);   // v1.33.0
    zeroed += out.zeroed; runsChanged += out.runs.length;
  }
  await kvSet('dataVersion', APP_VERSION);
  return { zeroed, runs: runsChanged };
}
