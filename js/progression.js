// progression.js - Progression Engine: runs once after a session saves.
// Pure function. Every number comes from rules.json; this file only knows how to apply a rule.
// v1.18.1: the rules are R4 from the Nov 20 plan review, approved by Cameron (rules_R4.txt and its reference
// ref4.mjs are in the project files; diff_engine4.mjs checks this file against them on random sessions). A session is
// read against its planned sets; a flat session is a miss at the target weight, or a Hard or Maxed set when
// rules.stall.flatAtRpe says so; rules.stall.sessionsBeforeDrop flat sessions in a row take dropFraction off.

import { roundTo, fmtWeight, snapLoad } from './data.js';

/** data/settings.json's bodyweight: the pull-up's percentages use it when Settings has none (R4 rule 8, never 0). */
const DEFAULT_BODYWEIGHT = 165;
const EPS = 1e-9;
const okNum = x => typeof x === 'number' && Number.isFinite(x);
/** A set the rules can read: reps and a weight (0 is a weight: a pull-up at bodyweight). */
const usable = s => !!s && okNum(s.reps) && okNum(s.weight);
const clampTo = (r, [lo, hi]) => Math.max(lo, Math.min(hi, r));

/** The power clean (and any lift the plan marks autoProgress false): the app never raises it. */
export function isExcluded(rules, exerciseId, ex) {
  return !!((ex && ex.autoProgress === false) || ((rules && rules.excludeFromAutoProgression) || []).includes(exerciseId));
}

/** v1.18.6 (rules R5): the weekly-step settings for a main lift listed in rules.mainLiftTest.weekly, else null. */
export function weeklyFor(rules, exerciseId) {
  const w = rules && rules.mainLiftTest && rules.mainLiftTest.weekly;
  return w && Array.isArray(w.exercises) && w.exercises.includes(exerciseId) ? w : null;
}

/**
 * v1.28.5 (Cameron, Dec 11: "bias towards progress and let me pull it back"): rules.progressBias when it is switched
 * on, else null. An unrated last set counts as Hard (unratedAs), a Maxed one holds an accessory (maxedHolds), bodyweight
 * moves climb past their range (bodyweightExtraTopReps), timed holds add seconds (holds), the clean steps on Easy.
 */
export function progressBias(rules) {
  const b = rules && rules.progressBias;
  return b && b.on ? b : null;
}

/**
 * v1.28.5: the seconds a timed hold asks for: its stored target (rules.progressBias.holds moves it after each session),
 * else the plan's seconds, never past holds.maxSeconds. With the rule off, always the plan's seconds.
 */
export function holdSecondsFor(rules, ex, planSeconds, target) {
  const H = progressBias(rules) && progressBias(rules).holds;
  if (!H || !ex || !ex.timed || !target || !okNum(target.reps) || target.reps <= 0) return planSeconds;
  return H.maxSeconds ? Math.min(target.reps, Math.max(H.maxSeconds, planSeconds || 0)) : target.reps;
}

/** v1.18.7: rules.lastSetRating when it is switched on (decides: true), else null. */
export function lastSetRule(rules) {
  const r = rules && rules.lastSetRating;
  return r && r.decides ? r : null;
}

/**
 * v1.18.11 (Cameron, Nov 25: "Allow me to edit and override as an option if I want to push towards a goal"): extra
 * pounds on a weekly main lift's step up while he pushes toward a goal he set in Plan (settings.liftGoals[id] =
 * { weight, reps, push }). 0 when there is no goal, it does not push, the lift is not on the weekly rule, or the target
 * already reaches the goal's estimated max (then the lift is back on its normal step). A Hard set or a missed rep
 * still holds the weight; only the size of a clean session's step changes.
 */
export function goalPushFor(rules, exerciseId, ex, settings, target) {
  const g = settings && settings.liftGoals && settings.liftGoals[exerciseId];
  if (!g || !(g.push > 0) || !okNum(g.weight) || !okNum(g.reps) || g.reps < 1) return 0;
  if (!ex || !ex.mainLift || isExcluded(rules, exerciseId, ex) || !weeklyFor(rules, exerciseId)) return 0;
  if (!target || !okNum(target.weight) || !okNum(target.reps) || target.reps < 1) return 0;
  const add = ex.equipment === 'weighted_bw' ? bodyweightOf(settings) : 0;
  return goalMax(g.weight + add, g.reps) > (epley(target.weight + add, target.reps) || 0) ? g.push : 0;
}

/** A goal's estimated max on the load moved: a single is its own weight, more reps go through epley. */
export function goalMax(load, reps) {
  return reps === 1 ? load : epley(load, reps);
}

/** Share of a week-1 benchmark a lift trains at. v1.18.1 (R4 rule 9): the power clean trains at the weight itself. */
export function trainingFractionFor(rules, exerciseId, ex) {
  return isExcluded(rules, exerciseId, ex) ? 1 : rules.baseline.trainingFraction;
}

/** v1.18.1: the reset rule in words, from rules.stall ("Three flat sessions in a row (...) take 5% off."). */
export function flatWords(rules) {
  const st = (rules && rules.stall) || {};
  const n = ['', 'One', 'Two', 'Three', 'Four', 'Five'][st.sessionsBeforeDrop] || String(st.sessionsBeforeDrop);
  const how = st.flatAtRpe == null ? 'short of the target reps' : (st.flatAtRpe >= 10 ? 'short of the target reps, or a Maxed set to make them' : 'short of the target reps, or a Hard or Maxed set to make them');
  return `${n} flat sessions in a row (${how}) take ${Math.round((st.dropFraction || 0) * 100)}% off.`;
}

/** Bodyweight for the pull-up's percentages (R4 rule 8): Settings, else data/settings.json's 165, never 0. */
export function bodyweightOf(settings) {
  const b = Number(settings && settings.bodyweightLb);
  return b > 0 ? b : DEFAULT_BODYWEIGHT;
}

/**
 * Targets from a benchmark entered by hand: "a set of 5 with 2 reps left" (the clean: a crisp, fast double).
 * Training weight = benchmark x the lift's training fraction, rounded to the lift's increment; reps = bottom of the
 * lift's rep range (passed in). Also seeds the bests so PR checks work from day one.
 */
export function targetFromBenchmark({ rules, exerciseId, ex, benchmark, repRange, bodyweightAdd, existing }) {
  const inc = incrementFor(rules, exerciseId, ex);
  const w = snapLoad(rules, ex, roundTo(benchmark * trainingFractionFor(rules, exerciseId, ex), inc));
  const e = epley(benchmark + (bodyweightAdd || 0), isExcluded(rules, exerciseId, ex) ? rules.baseline.cleanTopSetReps : rules.baseline.topSetReps);
  const cur = { ...(existing || {}) };
  cur.weight = w;
  cur.reps = repRange ? repRange[0] : (cur.reps != null ? cur.reps : 5);
  cur.stall = 0;
  cur.source = 'benchmark';
  cur.benchmarkWeight = benchmark;
  cur.benchmarkDate = new Date().toISOString();
  if (cur.baselineE1rm == null) cur.baselineE1rm = e;
  if (cur.bestE1rm == null || e > cur.bestE1rm) cur.bestE1rm = e;
  if (cur.bestWeight == null || benchmark > cur.bestWeight) cur.bestWeight = benchmark;
  cur.updated = new Date().toISOString();
  return cur;
}

/** Live check used by the Player as a set is logged. Returns [] or a list of PR kinds. */
export function checkPR(target, weight, reps, bodyweightAdd) {
  const kinds = [];
  if (!target || weight == null || !reps) return kinds;
  const e = epley(weight + (bodyweightAdd || 0), reps);
  if (target.bestE1rm != null && e > target.bestE1rm) kinds.push('e1rm');
  if (target.bestWeight != null && weight > target.bestWeight) kinds.push('weight');
  return kinds;
}

/**
 * Estimated 1RM (Epley). v1.18.10 (Cameron, Nov 25: "How is 248lb or 242lbs friendly"): rounded to the nearest 5 lb,
 * the same as every weight the app shows; an estimate is not good to a pound anyway.
 */
export function epley(weight, reps) {
  if (!weight || !reps) return null;
  return Math.round(weight * (1 + reps / 30) / 5) * 5;
}

/** Weight step for an exercise. v1.5: a two-dumbbell lift (ex.pair) is stored as a total, so its step is doubled. */
export function incrementFor(rules, exerciseId, ex) {
  if (rules.increments.byExercise[exerciseId] != null) return rules.increments.byExercise[exerciseId];
  // v1.39.1: a lift whose weights at his gym come in bigger steps (plan.json stepLb: the triceps extension's 10s)
  if (ex && ex.stepLb > 0) return ex.pair ? ex.stepLb * pairCount(rules) : ex.stepLb;
  if (ex && !ex.mainLift) {
    const j = rules.smallestJump[ex.equipment] != null ? rules.smallestJump[ex.equipment] : rules.increments.default;
    return ex.pair ? j * pairCount(rules) : j;
  }
  return rules.increments.default;
}
export function pairCount(rules) { return (rules.dumbbellPairs && rules.dumbbellPairs.count) || 2; }

// ---- v1.18.1: R4, reading a session against its target ----

/** The next weight on the lift's grid above w: w + inc on the grid, the nearest grid weight off it (27.5 -> 30). */
export const stepUp = (w, inc) => (Math.floor(w / inc + EPS) + 1) * inc;
/** The next weight on the lift's grid below w (187.5 -> 185 on a 5 lb grid). */
export const stepDown = (w, inc) => (Math.ceil(w / inc - EPS) - 1) * inc;
/** A percentage change on the load moved (R4 rule 8): the pull-up's bodyweight goes in, then comes back out. */
export const scaleLoad = (weight, factor, inc, add = 0) => roundTo((weight + add) * factor - add, inc);

/**
 * Read one lift's session against its target (W, R) and range [lo, hi] (R4, "Reading the session").
 * planned: how many work sets the session planned. sets: the done work sets.
 * Returns { kind: 'heavier' | 'target' | 'lighter', weight, reps, full, missed, effortSets }
 *   heavier: more than half the planned sets (2 of 3, 3 of 4) were done heavier than W with reps in the range;
 *            weight = the lower median of the planned sets, reps = the fewest reps on a set at that weight, and a set
 *            heavier still counts as done when it matched those reps (or the top of the range).
 *   target:  the same, at W. Sets at W all count; a heavier set counts as done when it reached R.
 *   lighter: neither (a lighter day, or too few sets done at W or above).
 * Sets with no reps or no weight, and heavier sets below the range, read as not done. A miss is a set at exactly W
 * with fewer than R reps, whatever kind of day it was.
 */
export function readSession(sets, planned, W, R, [lo, hi]) {
  const good = sets.filter(usable);
  const counts = s => s.weight === W || (s.weight > W && s.reps >= lo);           // a lighter set never counts
  const list = good.filter(counts).map(s => s.weight);
  while (list.length < planned) list.push(-Infinity);                            // a set not done is below everything
  list.sort((a, b) => a - b);
  const median = list[Math.floor((list.length - 1) / 2)];
  const atW = good.filter(s => s.weight === W);
  const missed = atW.some(s => s.reps < R);
  if (median > W) {
    const core = good.filter(s => s.weight === median);
    const reps = Math.min(...core.map(s => s.reps));
    const above = good.filter(s => s.weight > median && s.reps >= Math.min(reps, hi));
    return { kind: 'heavier', weight: median, reps, full: core.length + above.length, missed, effortSets: core };
  }
  if (median === W) {
    const done = atW.concat(good.filter(s => s.weight > W && s.reps >= R));
    return { kind: 'target', weight: W, reps: Math.min(...done.map(s => s.reps)), full: done.length, missed, effortSets: atW };
  }
  return { kind: 'lighter', weight: null, reps: null, full: 0, missed, effortSets: atW };
}

/** R4 rule 7: a main lift's target that has not had its heavy start yet, in a heavy-week session. */
export function heavyStartDue(rules, exerciseId, ex, target, phaseId) {
  return phaseId === 'heavy' && !!(ex && ex.mainLift) && !isExcluded(rules, exerciseId, ex) && !!target && target.weight != null && !target.heavyStart;
}

/**
 * R4 rule 7: the first heavy-week session of each main lift starts at the target going into the heavy weeks
 * x rules.phases.heavy.startWeightFactor (on the load moved, rule 8), rounded to the grid, at the bottom of the heavy
 * rep range, flat count 0, whether or not the lighter week was logged. It is applied once: from then on the target
 * carries heavyStart = { week, from: { weight, reps } }.
 */
export function heavyStartTarget(rules, exerciseId, ex, target, settings) {
  const heavy = rules.phases.heavy;
  const add = ex && ex.equipment === 'weighted_bw' ? bodyweightOf(settings) : 0;
  return { weight: scaleLoad(target.weight, heavy.startWeightFactor, incrementFor(rules, exerciseId, ex), add), reps: heavy.mainLiftReps[0], stall: 0 };
}

/** The target a session in phase `phaseId` asks for: the stored one, or its heavy start while that is due. */
export function effectiveTarget({ rules, plan, settings, exerciseId, target, phaseId }) {
  const ex = plan && plan.exercises ? plan.exercises[exerciseId] : null;
  if (!heavyStartDue(rules, exerciseId, ex, target, phaseId)) return target;
  return { ...target, ...heavyStartTarget(rules, exerciseId, ex, target, settings) };
}

/**
 * v1.38.0: the next box height. ex.height = { start, step, goal, max } in inches; planned and done = the session's sets
 * ({ height, reps, rpe, unconfirmed, target }). He jumped what the last set says (he can change it on the set). Up one
 * step when every planned set made its reps and the last one was not Maxed; a last set nobody rated still counts
 * (rules.progressBias), up to unratedInARow times in a row. The lighter week, a set short and Maxed hold.
 * Returns { height, reps, verdict, why, text, assumed }.
 */
export function heightNext(ex, cur, planned, done, { phase, bias, caught } = {}) {
  const H = ex.height;
  const asked = planned[0] && planned[0].target ? planned[0].target : {};
  const reps = asked.reps || cur.reps || 5;
  const last = done[done.length - 1];
  const stored = cur.height != null ? cur.height : (asked.height != null ? asked.height : H.start);
  const at = last && last.height != null ? last.height : stored;
  const did = `${at} in × ${done.map(s => s.reps).join(', ')}`;
  const hold = (height, why, text) => ({ height, reps, verdict: 'hold', why, text, assumed: 0 });
  if (!done.length) return hold(stored, 'nothing logged', `no sets logged, ${stored} in again next time.`);
  if (caught) return hold(stored, 'catch-up sets', `${did} made up. Next height stays ${stored} in.`);
  if (phase === 'light') return hold(at, 'lighter week', `${did}. Lighter week, ${at} in again next time.`);
  if (done.length < planned.length || done.some(s => s.reps == null || s.reps < reps)) return hold(at, 'not every jump made', `${did}, not every jump made. ${at} in again next time.`);
  const guess = !!last.unconfirmed;
  if (!guess && last.rpe != null && last.rpe > 9.9) return hold(at, 'last set Maxed', `${did}, last set Maxed. ${at} in again next time.`);
  if (guess && !bias) return hold(at, 'effort not rated', `${did}, last set not rated. ${at} in again next time.`);
  if (guess && (cur.assumed || 0) >= (bias.unratedInARow || Infinity)) return { ...hold(at, 'not rated again', `${did}, not rated ${(cur.assumed || 0) + 1} times in a row. ${at} in again; rate the last set and it moves.`), assumed: cur.assumed };
  const up = Math.min(H.max || Infinity, at + (H.step || 2));
  if (up <= at) return hold(at, `at ${at} in, the plan's top`, `${did}. That is the highest box the plan asks for.`);
  const goal = H.goal && at < H.goal && up >= H.goal ? `, the block's goal` : '';
  return { height: up, reps, verdict: 'up', why: `every jump made: +${up - at} in`, text: `${did}. Next time ${up} in${goal}.`, assumed: guess ? (cur.assumed || 0) + 1 : 0 };
}

/**
 * R4 rules 1 to 6 for one main lift, one session. target = { weight, reps, stall }; sets = the done work sets
 * ({ weight, reps, rpe, unconfirmed, amrap }); o = { phase, range, planned, inc, add (bodyweight on the pull-up),
 * floor (the empty bar, or 0), stall: rules.stall, maxRpe }.
 * Returns the next { weight, reps, stall } with verdict ('up' | 'hold' | 'drop') and key (the rule that decided).
 */
export function mainLiftNext(target, sets, o) {
  const { phase, range, planned, inc, add = 0, floor = 0, maxRpe = 8 } = o;
  // v1.18.6 (rules R5, Cameron Nov 24: "not ramping up enough... I want to be pushed"): a lift listed in
  // rules.mainLiftTest.weekly steps up after every session whose sets all made the reps at Solid or easier, and the
  // reps stay at weekly.reps (the bottom of the range in the heavy weeks) instead of climbing 4, 5, 6 first.
  const weekly = o.weekly || null;
  // v1.18.11: a goal he set adds this much to a clean session's step (goalPushFor); only on the weekly rule
  const push = weekly && okNum(o.push) && o.push > 0 ? o.push : 0;
  const st = o.stall || {};
  const resetAfter = st.sessionsBeforeDrop, resetFraction = st.dropFraction, resetReps = st.resetReps || 'keep';
  const flatAtRpe = st.flatAtRpe == null ? null : st.flatAtRpe;
  const [lo, hi] = range;
  const cur = { weight: target.weight, reps: target.reps, stall: target.stall || 0 };
  const out = (verdict, key, extra) => ({ ...cur, reps: clampTo(cur.reps, range), verdict, key, ...(extra || {}) });  // reps always in the range
  if (!sets.filter(usable).length) return out('hold', 'nothing');
  if (phase === 'light') return out('hold', 'light');                                                 // rule 6
  if (sets.some(s => s.unconfirmed)) return out('hold', 'unrated');                                 // rule 1
  const W = cur.weight;
  const R = clampTo(cur.reps, range);
  const S = readSession(sets, planned, W, R, range);
  const allDone = S.full >= planned;
  // an all-out set (v1.19) is left out of every effort test; its reps count like any other set's
  const worst = Math.max(0, ...S.effortSets.filter(s => !s.amrap).map(s => (okNum(s.rpe) ? s.rpe : 0)));
  const cleanRated = worst <= maxRpe;
  // v1.28.2 (Cameron, Dec 11: "Didnt we do 95x5lb last upper day?... i was surprised we werent going up"): on a weekly
  // lift, a Hard set (1 rep left) that went past the reps asked had 2 left at the reps asked, which is Solid, so it
  // counts as Solid (rules.mainLiftTest.weekly.extraRepCredit). His Dec 9 press, 95 x 5, 6, 6, 5 with the 6 on set 3
  // rated Hard, held for it. Maxed still holds. RIR scale: Zourdos et al. 2016, Helms et al. 2016.
  const credit = weekly && weekly.extraRepCredit && weekly.extraRepCredit.on ? weekly.extraRepCredit : null;
  const effortOf = s => {
    if (!okNum(s.rpe)) return 0;
    if (credit && s.rpe > maxRpe && s.rpe <= (credit.upToRpe != null ? credit.upToRpe : 9.9) && okNum(s.reps) && s.reps > clampTo(cur.reps, range)) return maxRpe;
    return s.rpe;
  };
  const clean = Math.max(0, ...S.effortSets.filter(s => !s.amrap).map(effortOf)) <= maxRpe;
  const credited = clean && !cleanRated;
  // v1.18.16 (Cameron, Nov 25: "If I put easy vs max, if I push for more reps than the workout said. Lets examine
  // logic"): a clean session on a weekly lift steps weekly.bigStep.steps increments instead of one when every rated
  // set was Easy, or the last set beat the reps asked by bigStep.extraReps or more (APRE: the next load follows how
  // many reps he got; Mann et al. 2010). Hard and Maxed still hold.
  const big = weekly && weekly.bigStep && weekly.bigStep.steps > 1 ? weekly.bigStep : null;
  const bigStepFor = (atWeight, asked) => {
    if (!big || !cleanRated) return 0;                                                                // a credited Hard set never earns two steps
    const rated = S.effortSets.filter(s => !s.amrap && okNum(s.rpe));
    const allEasy = rated.length > 0 && rated.every(s => s.rpe <= (big.easyUpTo != null ? big.easyUpTo : 6.9));
    const lastSet = sets.filter(s => usable(s) && s.weight >= atWeight).slice(-1)[0];
    const moreReps = !!lastSet && lastSet.reps >= asked + (big.extraReps || 2);
    return allEasy || moreReps ? (big.steps - 1) * inc : 0;
  };
  const week2 = phase === 'baseline' && !weekly;                                                      // rule 5 (R5: a weekly lift moves in week 2 too)
  const want = weekly ? clampTo(phase === 'heavy' ? lo : (weekly.reps || R), range) : hi;             // the reps a step up asks for
  const base = { W, R, S, lo, hi, resetAfter, resetFraction };
  const flat = key => {                                                                               // rules 3c, 3d, 4
    if (week2) return out('hold', key, { ...base, week2: true });
    cur.stall += 1;
    if (cur.stall < resetAfter) return out('hold', key, { ...base, flat: cur.stall });
    const down = Math.max(floor, Math.min(scaleLoad(W, 1 - resetFraction, inc, add), stepDown(W, inc)));
    const atFloor = !(down < W);
    if (!atFloor) { cur.weight = down; cur.reps = resetReps === 'bottom' ? lo : R; }
    else cur.reps = lo;                                                                               // at the floor: reps come down instead
    cur.stall = 0;
    return out('drop', 'reset', { ...base, because: key, atFloor });
  };
  if (S.kind === 'heavier') {                                                                         // rule 2
    const up = !week2 && allDone && S.reps >= want && clean;
    const extra = up && weekly ? push : 0;
    const bigH = up ? bigStepFor(S.weight, want) : 0;
    // v1.41.0 (weekly.rampedDay; Cameron, Dec 27: "I could probably go up in weight for front squat"): the first set at
    // the weight asked and the rest heavier (160 x 5, 165 x 6, 165 x 5 on a 160 target) came out at 165, the same as a
    // day that only met the target. With every planned set made at the target or over, all Solid or easier and one of
    // the heavier sets rated by him, it steps up from the weight he worked at. Never a double step.
    const rd = weekly && weekly.rampedDay && weekly.rampedDay.on ? weekly.rampedDay : null;
    const over = rd && !up && !week2 && !S.missed ? sets.filter(s => usable(s) && s.weight >= W) : [];
    if (over.length >= planned && over.every(s => s.reps >= want && (!okNum(s.rpe) || s.rpe <= maxRpe)) && over.some(s => s.weight >= S.weight && okNum(s.rpe) && !s.guessed)) {
      cur.weight = stepUp(S.weight, inc); cur.reps = want; cur.stall = 0;
      return out('up', 'ramped', { ...base, used: S.weight });
    }
    if (up) { cur.weight = stepUp(S.weight, inc) + extra + bigH; cur.reps = weekly ? want : lo; } else { cur.weight = S.weight; cur.reps = weekly ? Math.min(S.reps, want) : Math.min(S.reps, hi); }
    cur.stall = 0;
    return out('up', up ? (weekly ? 'heavierWeekly' : 'heavierTop') : 'heavier', { ...base, ...(extra ? { pushed: extra } : {}), ...(bigH ? { big: bigH } : {}), ...(up && credited ? { credited: true } : {}) });
  }
  if (S.kind === 'lighter') return S.missed ? flat('miss') : out('hold', 'lighter', base);            // rule 2, lighter
  // v1.28.3 (rules.mainLiftTest.weekly.hardStep, Cameron Dec 11: "Does it make sense to bias more towards increasing
  // weight? Like if i was at hard should we add just 5lb next time or a single rep?"): after a Hard day a weekly lift
  // moves by the smaller step, a rep at the same weight or one weight step. A target above weekly.reps is a rep step
  // still being worked on: every planned set done at the weight with weekly.reps or more but short of it holds the
  // target and is not a flat session (the base reps were made).
  const hs = weekly && weekly.hardStep && weekly.hardStep.on ? weekly.hardStep : null;
  if (hs && S.missed && S.kind === 'target' && R > want) {
    const atW = sets.filter(s => usable(s) && s.weight === W);
    if (atW.length >= planned && atW.every(s => s.reps >= want)) return out('hold', 'repShort', { ...base, want });
  }
  if (S.missed) return flat('miss');                                                                  // 3d
  if (!allDone) return out('hold', 'notAll', base);                                                   // 3e
  if (weekly && clean) {                                                                              // R5: 3a and 3b for a weekly lift
    cur.stall = 0;
    if (S.reps >= want) { const bigW = bigStepFor(W, R); cur.weight = stepUp(W, inc) + push + bigW; cur.reps = want; return out('up', 'weekly', { ...base, ...(push ? { pushed: push } : {}), ...(bigW ? { big: bigW } : {}), ...(credited ? { credited: true } : {}) }); }
    cur.reps = Math.min(S.reps + 1, want);
    return out('up', 'oneMore', { ...base, ...(credited ? { credited: true } : {}) });
  }
  // v1.28.3 hardStep: every rep made, a set Hard, none Maxed. When one weight step is repStepPct or more of the load
  // moved (bodyweight in on the pull-up), about a rep's worth of strength (NSCA load chart: 5 reps 87%, 6 reps 85%;
  // Epley 2.9%, Brzycki 3.2%), one more rep at the same weight, up to weekly.reps + 1 inside the plan's range; at that
  // cap it holds as before. Otherwise one weight step at weekly.reps (never a double step, never a goal push).
  if (hs && worst <= (hs.upToRpe != null ? hs.upToRpe : 9.9)) {
    const pct = inc / Math.max(1, W + add);
    const cap = Math.min(hi, want + 1);
    const byReps = R < want || pct >= (hs.repStepPct != null ? hs.repStepPct : 0.03);
    if (byReps) {
      if (R < cap) { cur.reps = R + 1; cur.stall = 0; return out('up', 'hardRep', { ...base, pct, cap, step: inc }); }
      return out('hold', 'hard', { ...base, atCap: true });
    }
    cur.weight = stepUp(W, inc); cur.reps = want; cur.stall = 0;
    return out('up', 'hardWeight', { ...base, pct, step: inc });
  }
  if (clean && S.reps >= hi) {                                                                        // 3a
    cur.stall = 0;
    if (week2) { cur.reps = hi; return out('hold', 'week2Top', base); }
    cur.weight = stepUp(W, inc); cur.reps = lo;
    return out('up', 'top', base);
  }
  if (clean) { cur.reps = Math.min(S.reps + 1, hi); cur.stall = 0; return out('up', 'oneMore', base); }   // 3b
  // 3c, first half. v1.18.16: a weekly lift keeps its reps at weekly.reps (a Hard day at 195 x 7 asked 6 next time)
  if (S.reps > R) { const r = weekly ? Math.min(S.reps, want) : Math.min(S.reps, hi); if (r > R) { cur.reps = r; cur.stall = 0; return out('up', 'moreReps', base); } }
  if (weekly && S.reps > R) { cur.stall = 0; return out('hold', 'hard', base); }
  if (flatAtRpe != null && worst >= flatAtRpe) return flat('hardFlat');                               // 3c, the switch
  return out('hold', 'hard', base);
}

/**
 * R4 rule 9: the power clean. The app never raises it; the target mirrors the weight he used (the lower median of
 * the doubles done against the planned sets), up or down. Reps stay at the range (2). Rules 1 and 6 apply.
 */
export function cleanNext(target, sets, o) {
  const { phase, range, planned } = o;
  const cur = { weight: target.weight, reps: target.reps, stall: target.stall || 0 };
  const out = (verdict, key, extra) => ({ ...cur, reps: clampTo(cur.reps, range), verdict, key, ...(extra || {}) });
  if (!sets.filter(usable).length) return out('hold', 'nothing');
  if (phase === 'light') return out('hold', 'light');
  if (sets.some(s => s.unconfirmed)) return out('hold', 'unrated');
  const ws = sets.filter(s => usable(s) && s.reps >= range[0]).map(s => s.weight);                   // singles never count
  while (ws.length < planned) ws.push(-Infinity);
  ws.sort((a, b) => a - b);
  const med = ws[Math.floor((ws.length - 1) / 2)];
  // v1.28.5 (rules.progressBias.cleanEasyStep): every double done and every one rated Easy (fast, 4+ left) at the weight
  // he used: stepLb more next time. The plan asks for fast doubles at RPE 7, so Solid or harder only follows.
  const ce = o.bias && o.bias.cleanEasyStep && o.bias.cleanEasyStep.on ? o.bias.cleanEasyStep : null;
  const done = sets.filter(s => usable(s) && s.reps >= range[0]);
  const allEasy = ce && Number.isFinite(med) && done.length >= planned && done.every(s => okNum(s.rpe) && s.rpe <= (o.easyUpTo != null ? o.easyUpTo : 6.9));
  if (allEasy) {
    const from = cur.weight;
    cur.weight = stepUp(med, ce.stepLb || 5); cur.stall = 0;
    return out('up', 'cleanEasy', { W: from, used: med });
  }
  if (Number.isFinite(med) && med !== cur.weight) {
    const from = cur.weight;
    cur.weight = med; cur.stall = 0;
    return out(med > from ? 'up' : 'drop', 'cleanFollows', { W: from });
  }
  return out('hold', 'cleanHold', { W: cur.weight, easyStep: !!ce });
}

/**
 * R4 rule 10: an accessory, one session. Same reading of the session (a lighter day holds); then reps to the top,
 * then the smallest jump. Bodyweight moves (no weight, or no increment) move reps only. No flat count.
 */
export function accessoryNext(target, sets, o) {
  const { phase, range, planned, inc, maxRpe = 8 } = o;
  const [lo, hi] = range;
  // v1.18.15 (audit Nov 25, approved by Cameron): rules.accessoryJump. A weighted accessory's reps may run past the top
  // of the range (to hi + extraTopReps) until the next weight is reachable, and sit under the bottom just after a jump.
  const J = o.jump || null;
  const bounds = o.bounds || range;
  const cur = { weight: target.weight == null ? null : target.weight, reps: target.reps == null ? lo : target.reps, short: target.short || 0 };
  // v1.28.5 (rules.progressBias): a bodyweight move climbs past the top of its range by bodyweightExtraTopReps
  const B = o.bias || null;
  const bwTop = hi + (B && B.bodyweightExtraTopReps ? B.bodyweightExtraTopReps : 0);
  const out = (verdict, key, extra) => ({ ...cur, reps: clampTo(cur.reps, cur.weight == null || !inc ? [lo, bwTop] : bounds), verdict, key, lo0: lo, ...(extra || {}) });
  const bw = cur.weight == null || !inc;
  const good = sets.filter(s => s && okNum(s.reps) && (bw || okNum(s.weight)));
  if (!good.length) return out('hold', 'nothing');
  if (phase === 'light') return out('hold', 'light');
  if (sets.some(s => s.unconfirmed)) return out('hold', 'unrated');
  // v1.18.7 (rules.lastSetRating): the effort he picked on the last set sets the pace. Easy: add weight now.
  // Solid: solidReps more reps. Hard or Maxed, or no rating: one more rep, as before. Week 2 no longer holds the weight.
  const L = o.lastSet || null;
  const lastRpe = L && okNum(good[good.length - 1].rpe) && !good[good.length - 1].unconfirmed ? good[good.length - 1].rpe : null;
  const easy = lastRpe != null && lastRpe <= (L.easyUpTo != null ? L.easyUpTo : 6.9);
  const solid = lastRpe != null && !easy && lastRpe <= (L.solidUpTo != null ? L.solidUpTo : 8.7);
  const more = solid ? (L.solidReps || 2) : 1;
  const week2 = phase === 'baseline' && !L;
  const clean = good.every(s => !okNum(s.rpe) || s.rpe <= maxRpe);
  // v1.28.5 (rules.progressBias.maxedHolds; Cameron: "let me pull it back (w/ max functionality)"): a Maxed last set
  // (0 left) adds nothing: same weight, and the reps he made (the target's, when he made fewer). It was one more rep.
  const maxed = !!(B && B.maxedHolds && lastRpe != null && lastRpe > 9.9);
  if (bw) {
    const rs = Math.min(...good.map(s => s.reps));
    const allTop = good.length >= planned && rs >= bwTop;
    if (maxed && !allTop) {
      cur.reps = Math.max(target.reps != null ? target.reps : lo, Math.min(rs, bwTop));
      return out(cur.reps > (target.reps || 0) ? 'up' : 'hold', 'maxedHold', { lo, hi, R: target.reps });
    }
    cur.reps = allTop ? bwTop : Math.min(rs + (easy ? Math.max(more, L.solidReps || 2) : more), bwTop);
    return out(cur.reps > (target.reps || 0) ? 'up' : 'hold', 'bodyweight', { allTop, lo, hi: bwTop });
  }
  const W = cur.weight;
  const R = clampTo(cur.reps, bounds);                                // under the bottom only just after a jump (bounds)
  const S = readSession(good, planned, W, R, [Math.min(lo, bounds[0]), Math.max(hi, bounds[1])]);
  if (S.kind === 'lighter') {
    // v1.18.15: two sessions in a row done lighter than the target: the target comes down to the weight he used
    const used = good.filter(s => s.weight < W).map(s => s.weight).sort((a, b) => a - b);
    if (J && used.length) {
      cur.short += 1;
      if (cur.short >= (J.backOffAfter || 2)) {
        cur.weight = used[Math.floor((used.length - 1) / 2)];
        cur.reps = Math.min(...good.filter(s => s.weight === cur.weight).map(s => s.reps));
        cur.short = 0;
        return out('drop', 'backOffLighter', { W });
      }
      return out('hold', 'lighter', { W, short: cur.short });
    }
    return out('hold', 'lighter', { W });
  }
  cur.weight = S.weight;
  if (week2) { cur.reps = Math.min(S.reps + (clean ? 1 : 0), hi); return out(cur.weight > W ? 'up' : 'hold', 'week2', { W }); }
  // v1.18.15: 2+ reps short of the target at the target weight, two sessions in a row: back one step, at the reps made
  const atW = good.filter(s => s.weight === W);
  const farShort = J && S.kind === 'target' && atW.length && Math.min(...atW.map(s => s.reps)) <= R - (J.shortBy || 2);
  if (farShort) {
    cur.short += 1;
    if (cur.short >= (J.backOffAfter || 2)) {
      cur.weight = Math.max(inc, stepDown(W, inc));
      cur.reps = Math.min(...atW.map(s => s.reps));
      cur.short = 0;
      return out('drop', 'backOff', { W, R });
    }
    cur.reps = R;
    return out('hold', 'farShort', { W, R, short: cur.short });
  }
  cur.short = 0;
  if (maxed) {
    cur.reps = S.kind === 'target' ? Math.max(R, S.reps) : S.reps;
    return out(cur.weight > W ? 'up' : 'hold', 'maxedHold', { W, R });
  }
  // the next weight: only when the sets just done say he can make at least (bottom - minBelowBottom) reps there; the
  // reps it asks for are the bottom of the range, or fewer when that is what the numbers predict (lateral raises 15 -> 20)
  const jumpTo = (reps, bonus) => {
    const N = stepUp(cur.weight, inc);
    if (!J) return { ok: true, weight: N, reps: lo };
    const p = Math.floor((cur.weight * (30 + reps + (bonus || 0))) / N - 30 + EPS);
    const top = hi + (J.extraTopReps || 0);
    const ok = p >= lo - (J.minBelowBottom || 0) || reps >= top;
    return { ok, weight: N, reps: Math.max(1, Math.min(lo, p)), top };
  };
  // marked as a jump when it asks for fewer reps than the range. v1.39.1: always on a lift with its own weight step
  // (plan.json stepLb), so a 10 lb jump to 110 x 8 on Lift 2 (8-12) is 110 x 8 on Lift 1 (10-12) too, not x 10
  const jumpedTo = j => !!J && (j.reps < lo || !!o.ownStep);
  const full = S.full >= planned;
  if (full && S.reps >= hi) {
    const j = jumpTo(S.reps, easy ? (J && J.easyBonusReps) || 0 : 0);
    if (j.ok) { cur.weight = j.weight; cur.reps = j.reps; return { ...out('up', 'top', { W, lo, hi, after: j.reps }), reps: j.reps, jumped: jumpedTo(j), lo0: lo }; }
    cur.reps = Math.min(S.reps + more, j.top);
    return out('hold', 'pastTop', { W, lo, hi, next: j.weight });
  }
  if (easy && full && !S.missed) {
    const j = jumpTo(S.reps, (J && J.easyBonusReps) || 0);
    if (j.ok) { cur.weight = j.weight; cur.reps = j.reps; return { ...out('up', 'easyUp', { W, lo, hi, after: j.reps }), reps: j.reps, jumped: jumpedTo(j), lo0: lo }; }
  }
  // an Easy last set whose weight can't move yet adds solidReps + 1 reps (never fewer than Solid)
  const add = S.missed ? 1 : (easy && J ? (L.solidReps || 2) + 1 : more);
  cur.reps = Math.min(S.reps + add, J ? hi + (J.extraTopReps || 0) : hi);
  return out(cur.weight > W ? 'up' : 'hold', more > 1 && !S.missed ? 'solidMore' : 'oneMore', { W });
}

/**
 * v1.21.0 (rules.lastSetRating.beatPlan): did these sets beat the target? Every planned set done (no fewer done sets
 * than planned), each at the target weight or heavier (a lift with no weight: reps only) with the target reps or more
 * (the target's reps inside `bounds`), and at least one set heavier or with more reps.
 */
export function beatThePlan(sets, planned, target, bounds) {
  const W = target && okNum(target.weight) ? target.weight : null;
  if (!target || target.reps == null || !okNum(target.reps)) return false;
  const R = clampTo(target.reps, bounds || [0, Infinity]);
  const good = (sets || []).filter(s => s && okNum(s.reps) && (W == null || okNum(s.weight)));
  if (!good.length || good.length < planned) return false;
  if (!good.every(s => (W == null || s.weight >= W) && s.reps >= R)) return false;
  return good.some(s => (W != null && s.weight > W) || s.reps > R);
}

/**
 * v1.18.15 (audit Nov 25, approved by Cameron): a weekly main lift that has asked for the same weight and reps for
 * rules.stallNote.sessions sessions in a row (Hard days hold without counting toward a reset, so nothing else would
 * say so). Returns [{ exerciseId, name, weight, reps, sessions, offer: { weight, reps } }]: the offer is one rep fewer
 * when the range allows it, else one step lighter. A lift he answered at this target (settings.stallNoteSeen[id] ===
 * 'WxR') is left out. Light-week sessions are skipped, not counted.
 */
export function stalledLifts({ sessions, targets, plan, rules, settings }) {
  const cfg = rules && rules.stallNote;
  const w = rules && rules.mainLiftTest && rules.mainLiftTest.weekly;
  if (!cfg || !cfg.sessions || !w || !Array.isArray(w.exercises)) return [];
  const seen = (settings && settings.stallNoteSeen) || {};
  const out = [];
  for (const id of w.exercises) {
    const t = targets && targets[id];
    const ex = plan.exercises[id];
    if (!ex || !t || t.weight == null || t.reps == null || isExcluded(rules, id, ex)) continue;
    if (seen[id] === `${t.weight}x${t.reps}`) continue;
    const runs = (sessions || [])
      .filter(s => !(s.phase && s.phase.id === 'light'))
      .map(s => ({ s, work: (s.sets || []).filter(st => st.exerciseId === id && st.done && !st.skipped && !st.ramp && !st.baseline && !st.retest && st.target) }))
      .filter(x => x.work.length)
      .sort((a, b) => String(b.s.endedAt || b.s.startedAt).localeCompare(String(a.s.endedAt || a.s.startedAt)))
      .slice(0, cfg.sessions);
    if (runs.length < cfg.sessions) continue;
    if (!runs.every(x => x.work[0].target.weight === t.weight && x.work[0].target.reps === t.reps)) continue;
    const range = runs[0].work[0].repRange || [t.reps, t.reps];
    const inc = incrementFor(rules, id, ex);
    const offer = t.reps - 1 >= range[0] ? { weight: t.weight, reps: t.reps - 1 } : { weight: Math.max(0, stepDown(t.weight, inc)), reps: t.reps };
    out.push({ exerciseId: id, name: ex.name, weight: t.weight, reps: t.reps, sessions: runs.length, offer });
  }
  return out;
}

/**
 * v1.18.15: the reps a target may ask for on this lift: the plan's range, or for a weighted accessory under
 * rules.accessoryJump, from half the bottom (just after a big dumbbell jump) to the top + extraTopReps.
 */
export function targetRepBounds(rules, ex, range, target) {
  const J = rules && rules.accessoryJump;
  // v1.28.5 (rules.progressBias.bodyweightExtraTopReps): a bodyweight move may ask past the top of its range
  const B = progressBias(rules);
  if (range && B && B.bodyweightExtraTopReps && ex && !ex.mainLift && !ex.timed && ex.equipment === 'bodyweight') return [range[0], range[1] + B.bodyweightExtraTopReps];
  if (!range || !J || !J.on || !ex || ex.mainLift || ex.timed || ex.equipment === 'bodyweight') return range;
  // under the bottom only at the weight a jump just set (another session's lighter range still shows its own bottom)
  const low = target && target.jumpedTo != null && target.jumpedTo === target.weight ? Math.max(1, Math.ceil(range[0] / 2)) : range[0];
  return [low, range[1] + (J.extraTopReps || 0)];
}

/**
 * applyProgression({ session, targets, rules, plan, settings })
 * returns { targets, lines: [{ exerciseId, name, text, verdict, reason, next }], e1rms: { exerciseId: number },
 *           prs: [{ exerciseId, name, kind, value, prev }], before: { exerciseId: { weight, reps, stall, heavyStart } | null } }
 * Personal records: best estimated 1RM and heaviest weight per exercise, kept on the target record
 * (bestE1rm, bestWeight). A PR is only reported when a previous best existed.
 * `before` (v1.18.1, R4 rule 12): each lift's stored target as the session found it (null: it had none). The session
 * record keeps it as targetsBefore, so a correction later re-runs the session from there instead of from what the
 * session already produced (sanity.js rerunLift).
 * Does not mutate its inputs.
 */
export function applyProgression({ session, targets, rules, plan, settings }) {
  const next = JSON.parse(JSON.stringify(targets || {}));
  const lines = [];
  const e1rms = {};
  const prs = [];
  const before = {};
  const bodyweight = (settings && settings.bodyweightLb) || 0;
  const week = session.week;
  const phase = session.phase && session.phase.id ? session.phase.id : phaseIdFor(plan, week);
  const heavy = rules.phases.heavy;
  const stallRules = rules.stall || {};

  // group work sets by exercise, in order of appearance
  const order = [];
  const groups = {};
  for (const s of session.sets || []) {
    if (s.ramp) continue;
    if (!groups[s.exerciseId]) { groups[s.exerciseId] = []; order.push(s.exerciseId); }
    groups[s.exerciseId].push(s);
  }

  for (const id of order) {
    const sets = groups[id];
    const ex = plan.exercises[id];
    const name = ex ? ex.name : (sets[0].name || id);
    // verdict: 'up' | 'hold' | 'drop' | 'set' | 'none'; reason: short phrase for the review screen
    const say = (text, verdict, reason) => lines.push({ exerciseId: id, name, text, verdict, reason: reason || '' });
    const done = sets.filter(s => s.done && !s.skipped && !s.baseline && !s.retest);
    const planned = sets.filter(s => !s.baseline && !s.retest);
    const baselineSet = sets.find(s => s.baseline && s.done);
    const retestSet = sets.find(s => s.retest && s.done);
    const cur = next[id] || {};
    // null: the lift had no target going in (a re-run then starts it from what was logged, as the save did)
    const t0 = targets && targets[id];
    before[id] = t0 ? { weight: t0.weight != null ? t0.weight : null, reps: t0.reps != null ? t0.reps : null, stall: t0.stall || 0, ...(t0.short ? { short: t0.short } : {}), ...(t0.jumpedTo != null ? { jumpedTo: t0.jumpedTo } : {}), ...(t0.assumed ? { assumed: t0.assumed } : {}), ...(t0.heavyStart ? { heavyStart: { ...t0.heavyStart } } : {}) } : null;
    const inc = incrementFor(rules, id, ex);
    // v1.18.5: a dumbbell target the rack can't make (2 x 27.5) is read, and kept, as the nearest one it can
    if (cur.weight != null) cur.weight = snapLoad(rules, ex, cur.weight);
    const isBw = ex && ex.equipment === 'weighted_bw';
    const loadOf = s => (s.weight || 0) + (isBw ? bodyweight : 0);

    // e1RM and personal records for any weighted exercise (benchmark lifts show e1RM on the summary)
    if (ex && !ex.timed) {
      const cands = sets.filter(s => s.done && !s.skipped && s.weight != null && s.reps);
      const best = cands.reduce((m, s) => Math.max(m, epley(loadOf(s), s.reps) || 0), 0);
      const heaviest = cands.reduce((m, s) => Math.max(m, s.weight || 0), 0);
      if (best > 0) {
        if (ex.benchmark) { e1rms[id] = best; cur.e1rm = best; }
        if (cur.bestE1rm != null && best > cur.bestE1rm) prs.push({ exerciseId: id, name, kind: 'e1rm', value: best, prev: cur.bestE1rm });
        if (cur.bestE1rm == null || best > cur.bestE1rm) cur.bestE1rm = best;
      }
      if (heaviest > 0) {
        if (cur.bestWeight != null && heaviest > cur.bestWeight) prs.push({ exerciseId: id, name, kind: 'weight', value: heaviest, prev: cur.bestWeight });
        if (cur.bestWeight == null || heaviest > cur.bestWeight) cur.bestWeight = heaviest;
      }
    }

    // retest extras (max pull-ups, max T2B)
    if (!ex) {
      const s = sets.find(x => x.done);
      if (s) say(`${name}: ${s.reps} reps.`, 'none', 'retest');
      continue;
    }

    // holds (side plank etc.). v1.28.5 (rules.progressBias.holds; Cameron, Dec 11: "why hav3 we not been increasing side
    // plank times?"): every round held for the full time adds stepSeconds a side, up to maxSeconds; before, nothing moved
    if (ex.timed) {
      const H = progressBias(rules) && progressBias(rules).holds;
      const caught = session.catchUpInfo && session.catchUpInfo[id] && session.catchUpInfo[id].hadDone;
      if (!H || !done.length || caught) {
        say(`${name}: ${done.length} of ${planned.length} ${planned.length === 1 ? 'round' : 'rounds'} done. Progress by adding seconds when it feels easy.`, 'none', 'timed hold');
        next[id] = cur;
        continue;
      }
      const asked = (planned.find(s => okNum(s.holdSeconds)) || {}).holdSeconds || cur.reps || 0;
      const T = okNum(cur.reps) && cur.reps > 0 ? cur.reps : asked;
      const side = planned.some(s => s.perSide) ? ' a side' : '';
      const sec = n => `${n} s${side}`;
      const rounds = `${done.length} of ${planned.length} ${planned.length === 1 ? 'round' : 'rounds'}`;
      const full = done.length >= planned.length && done.every(s => okNum(s.reps) && s.reps >= asked);
      const last = done[done.length - 1];
      const lastRpe = last && okNum(last.rpe) ? last.rpe : null;
      const max = Math.max(H.maxSeconds || Infinity, asked);
      let verdict = 'hold', why, text;
      if (phase === 'light') { why = 'lighter week'; text = `${name}: ${rounds} at ${sec(asked)}. Lighter week, same time next time.`; }
      else if (!full) { why = 'a round cut short: time holds'; text = `${name}: ${rounds}, ${done.some(s => okNum(s.reps) && s.reps < asked) ? 'a round shorter than' : 'not every round at'} ${sec(asked)}. Same time next time.`; }
      else if (lastRpe != null && lastRpe > 9.9) { why = 'last round Maxed: time holds'; text = `${name}: ${rounds} at ${sec(asked)}, last round Maxed. Same time next time.`; }
      else if (asked >= max) { why = `at ${max} s: try the ${H.next || 'harder version'}`; text = `${name}: ${rounds} at ${sec(asked)}, the most the plan asks. Time for the ${H.next || 'harder version'} instead of a longer hold.`; }
      else {
        const steps = lastRpe != null && lastRpe <= 6.9 ? (H.easySteps || 1) : 1;
        const n = Math.min(max, asked + steps * (H.stepSeconds || 5));
        cur.reps = n; cur.weight = null; verdict = 'up';
        why = steps > 1 ? 'Easy: two steps longer' : `every round held: +${n - asked} s`;
        text = `${name}: ${rounds} at ${sec(asked)}${steps > 1 ? ', last round Easy' : ''}. Next time ${sec(n)}.`;
      }
      if (verdict === 'hold') { cur.reps = T; cur.weight = null; }
      cur.source = 'engine'; cur.updated = session.endedAt; cur.sessionId = session.id;
      say(text, verdict, why);
      lines[lines.length - 1].hold = true;
      next[id] = cur;
      continue;
    }

    // v1.38.0 (Cameron, Dec 23: "I can easily do 36 inches. You need to give me higher targets here"): box jumps move by
    // height. Every set made and the last one not Maxed raises the box; the reps stay (each one is an all-out jump).
    if (ex.height) {
      const caught = session.catchUpInfo && session.catchUpInfo[id] && session.catchUpInfo[id].hadDone;
      const o = heightNext(ex, cur, planned, done, { phase, bias: progressBias(rules), caught });
      cur.height = o.height; cur.reps = o.reps; cur.weight = null; cur.stall = 0;
      if (o.assumed) cur.assumed = o.assumed; else delete cur.assumed;
      cur.source = 'engine'; cur.updated = session.endedAt; cur.sessionId = session.id;
      say(`${name}: ${o.text}`, o.verdict, o.why);
      next[id] = cur;
      continue;
    }

    // 1. baseline top set -> training weight (90%; the power clean trains at the weight itself, R4 rule 9).
    //    A new baseline starts a new block, so the heavy start (rule 7) is due again in its heavy weeks.
    if (baselineSet && baselineSet.weight != null) {
      const fraction = trainingFractionFor(rules, id, ex);
      const w = snapLoad(rules, ex, roundTo(baselineSet.weight * fraction, inc));
      const bottom = planned.length && planned[0].repRange ? planned[0].repRange[0] : (baselineSet.reps || 5);
      Object.assign(cur, { weight: w, reps: bottom, stall: 0, source: 'baseline', baselineWeight: baselineSet.weight, baselineE1rm: e1rms[id] || null, updated: session.endedAt, sessionId: session.id });
      delete cur.heavyStart;
      say(fraction === 1
        ? `${name} baseline: ${fmtWeight(baselineSet.weight)} lb x ${baselineSet.reps}. That is the target through week 2.`
        : `${name} baseline: ${fmtWeight(baselineSet.weight)} lb x ${baselineSet.reps}. Training weight ${fmtWeight(w)} lb through week 2.`,
      'set', fraction === 1 ? `baseline ${fmtWeight(baselineSet.weight)} x ${baselineSet.reps}` : `baseline ${fmtWeight(baselineSet.weight)} x ${baselineSet.reps}, train at ${Math.round(fraction * 100)}%`);
      next[id] = cur;
      continue;
    }

    // 2. retest top set
    if (retestSet && retestSet.weight != null) {
      const e = epley(loadOf(retestSet), retestSet.reps);
      const base = cur.baselineE1rm;
      const vs = base ? `, up from ${base} in week 1` : '';
      say(`${name} retest: ${fmtWeight(retestSet.weight)} lb x ${retestSet.reps} (e1RM ${e}${vs}).`, 'none', 'retest');
      cur.retestE1rm = e;
      next[id] = cur;
      continue;
    }

    // first time this exercise is logged with a weight and no target: adopt what was used
    if (cur.weight == null && done.length && done[done.length - 1].weight != null) {
      const last = done[done.length - 1];
      cur.weight = last.weight;
      cur.reps = clampReps(minReps(done), last.repRange);
      cur.stall = 0; cur.source = 'engine'; cur.updated = session.endedAt; cur.sessionId = session.id;
      say(`${name}: logged at ${fmtWeight(last.weight)} lb, that is your starting target.`, 'set', 'first time logged');
      next[id] = cur;
      continue;
    }

    if (!done.length) {
      say(`${name}: no sets logged, targets unchanged.`, 'hold', 'nothing logged');
      next[id] = cur;
      continue;
    }

    const range = (planned.find(s => s.repRange) || done[done.length - 1]).repRange || [done[0].reps, done[0].reps];
    const detail = describe(done);

    // v1.8 catch-up: when the session these sets came from already logged this exercise, it set the next target.
    // The made-up sets are logged (and count for records) but do not move the target a second time. v1.18.1 (R4
    // rule 11): they take nothing off the flat count either, since a skipped set never added to it.
    const cu = session.catchUpInfo && session.catchUpInfo[id];
    if (cu && cu.hadDone) {
      say(`${name}: ${detail} made up. Next target stays as the session it came from set it.`, 'hold', 'catch-up sets');
      next[id] = cur;
      continue;
    }

    // 3. lighter week: nothing changes, the flat count neither rises nor clears (R4 rule 6)
    if (phase === 'light') {
      say(`${name}: ${detail}. Lighter week, same weight next time.`, 'hold', 'lighter week');
      next[id] = cur;
      continue;
    }

    // v1.18.1 (R4 rule 7): the first heavy-week session of a main lift starts 5% over the target it had going in,
    // at 3 reps, and this session is read against that. It is applied once (the target keeps heavyStart).
    let heavyNote = '';
    if (heavyStartDue(rules, id, ex, cur, phase) && done.some(usable)) {
      const from = { weight: cur.weight, reps: cur.reps };
      Object.assign(cur, heavyStartTarget(rules, id, ex, cur, settings), { heavyStart: { week, from } });
      heavyNote = ` Heavy weeks are ${heavy.mainLiftReps[0]}-${heavy.mainLiftReps[1]} reps: this lift started at ${fmtWeight(cur.weight)} lb x ${cur.reps}, ${Math.round((heavy.startWeightFactor - 1) * 100)}% over ${fmtWeight(from.weight)} lb.`;
    }

    // v1.18 (rules R4, rule 1; Cameron: bad numbers must not move the plan): a set the timer logged before an effort
    // was picked carries the app's guess. Saved without a rating, the target and the flat count stay as they are for
    // the next session (v1.18.1: rating it later, on the saved session, re-runs this).
    // v1.18.7 (rules.lastSetRating, Cameron Nov 24: "You should be taking into account how i rates the... Last set"):
    // when the last work set of the lift has an effort he picked, it stands for the lift: the app's guesses on earlier
    // unrated sets are dropped, and they no longer hold the target. An unrated last set still holds it.
    const lastRule = lastSetRule(rules);
    const lastWork = done[done.length - 1];
    let judged = done;
    if (lastRule && lastWork && !lastWork.unconfirmed && done.some(s => s.unconfirmed)) judged = done.map(s => (s.unconfirmed ? { ...s, unconfirmed: false, rpe: null } : s));
    let unrated = judged.filter(s => s.unconfirmed).length;
    // v1.21.0 (rules.lastSetRating.beatPlan; Cameron, Nov 25: "if I increase weight than plan or reps that likely
    // indicates I could do more next time"): with the last set unrated, a lift that beat its target (every planned set
    // at the target weight or heavier with the target reps or more, at least one over) counts the timer's guesses, the
    // effort the plan asked for, as his ratings, and the rules below run from what he did.
    let beatNote = '';
    if (unrated && lastRule && lastRule.beatPlan && !ex.timed) {
      const bounds = targetRepBounds(rules, ex, (planned.find(s => s.repRange) || {}).repRange || [0, Infinity], cur) || [0, Infinity];
      if (beatThePlan(judged, planned.length, cur, bounds)) {
        judged = judged.map(s => (s.unconfirmed ? { ...s, unconfirmed: false, guessed: true } : s));
        unrated = 0;
        beatNote = ' You beat the plan, so the sets you did not rate count at the effort the plan asked for.';
      }
    }
    // v1.28.5 (rules.progressBias.unratedAs; Cameron, Dec 11: "bias towards progress and let me pull it back"): the
    // sets he did not rate count as Hard (1 left), so the lift takes the smallest step its rule has instead of holding.
    // A missed rep, a Maxed set he picked, the light week and the rest of the rules still apply as rated.
    // Guard: after unratedInARow steps in a row taken on no rating (cur.assumed), an unrated session holds again until a
    // rated one, so a lift can't run away from him on numbers nobody checked (a missed rep the timer logged as made).
    let unratedNote = '', assumedStep = false, assumedCap = false;
    const bias = progressBias(rules);
    if (unrated && lastRule && bias && okNum(bias.unratedAs)) {
      if ((cur.assumed || 0) < (bias.unratedInARow || Infinity)) {
        judged = judged.map(s => (s.unconfirmed ? { ...s, unconfirmed: false, rpe: bias.unratedAs } : s));
        unrated = 0; assumedStep = true;
        unratedNote = ' The last set had no effort picked, so it counts as Hard (1 left)';
      } else assumedCap = true;
    }
    // v1.18.15 (audit Nov 25, approved by Cameron: his curl held at 50 after 60 x 10 on every set): with the last set
    // unrated, a lift done heavier than its target on every planned set, with the target reps or more, takes the weight
    // he used and keeps the reps. Nothing is added on a guessed effort.
    if (unrated && lastRule && lastRule.unratedHeavierFollows && cur.weight != null && !ex.timed) {
      const R0 = clampTo(cur.reps != null ? cur.reps : 0, targetRepBounds(rules, ex, (planned.find(s => s.repRange) || {}).repRange || [0, Infinity], cur) || [0, Infinity]);
      const all = judged.filter(usable);
      const heavier = all.length >= planned.length && all.length > 0 && all.every(s => s.weight > cur.weight && s.reps >= R0);
      if (heavier) {
        const ws = all.map(s => s.weight).sort((a, b) => a - b);
        const w = snapLoad(rules, ex, ws[Math.floor((ws.length - 1) / 2)]);
        const from = cur.weight;
        cur.weight = w;
        if (ex.mainLift) cur.stall = 0;
        cur.source = 'engine'; cur.updated = session.endedAt; cur.sessionId = session.id;
        say(`${name}: ${detail}, heavier than the ${fmtWeight(from)} lb target on every set. The last set has no effort picked, so the weight follows what you used and the reps stay: next time ${fmtWeight(w)} lb x ${cur.reps}.${heavyNote}`, 'up', 'did more: weight follows, rate it to add reps');
        next[id] = cur;
        continue;
      }
    }
    if (unrated) {
      if (assumedCap) say(`${name}: ${detail}. The last set had no effort picked, and the last ${cur.assumed} steps were taken on sets nobody rated, so it holds this time. Rate the last set and it moves again.${heavyNote}`, 'hold', `${cur.assumed} unrated steps in a row: rate it`);
      else say(`${name}: ${detail}. ${unrated === 1 ? 'One set had' : `${unrated} sets had`} no effort picked, so the target stays the same next time.${heavyNote}`, 'hold', 'effort not rated');
      if (heavyNote) { cur.source = 'engine'; cur.updated = session.endedAt; cur.sessionId = session.id; }
      next[id] = cur;
      continue;
    }

    const target = { weight: cur.weight, reps: cur.reps, stall: cur.stall || 0 };
    const opts = { phase, range, planned: planned.length, inc, maxRpe: rules.mainLiftTest.maxRpe, weekly: weeklyFor(rules, id) };
    let outcome;
    if (isExcluded(rules, id, ex)) outcome = cleanNext(target, judged, { ...opts, bias: progressBias(rules) });     // rule 9
    else if (ex.mainLift) outcome = mainLiftNext(target, judged, { ...opts, add: isBw ? bodyweightOf(settings) : 0, floor: ex.equipment === 'barbell' ? rules.rampUp.barWeightLb : 0, stall: stallRules, push: goalPushFor(rules, id, ex, settings, target) });
    else {
      const jr = rules.accessoryJump && rules.accessoryJump.on ? rules.accessoryJump : null;
      outcome = accessoryNext({ ...target, short: cur.short || 0 }, judged, { ...opts, lastSet: lastRule, jump: jr, bounds: targetRepBounds(rules, ex, range, cur), bias: progressBias(rules), ownStep: !!ex.stepLb });   // rule 10
    }
    // R4 rule 13: the v1.19 all-out check goes here, on `outcome`, after these rules and before the target is written.

    const text = lineFor(outcome, { name, detail, stall: stallRules, made: Math.min(...judged.filter(s => okNum(s.reps)).map(s => s.reps)) });
    // v1.41.1: "the smaller step" only when it took one (a push press that held at 120 x 5 said it too)
    if (unratedNote) unratedNote += outcome.weight !== target.weight || outcome.reps !== target.reps ? ': the smaller step.' : '.';
    say(`${text.text}${beatNote}${unratedNote}${heavyNote}`, outcome.verdict, beatNote ? `you beat the plan: ${text.reason}` : (unratedNote ? `not rated, counted as Hard: ${text.reason}` : text.reason));
    if (beatNote) lines[lines.length - 1].beat = true;
    if (unratedNote) lines[lines.length - 1].assumed = true;
    if (outcome.credited) lines[lines.length - 1].credited = true;
    if (outcome.key === 'ramped') lines[lines.length - 1].ramped = true;
    // v1.28.5: count steps taken on no rating in a row; a rated session clears the count
    if (assumedStep && (outcome.weight !== target.weight || outcome.reps !== target.reps)) cur.assumed = (cur.assumed || 0) + 1;
    else if (!assumedStep) delete cur.assumed;
    cur.weight = snapLoad(rules, ex, outcome.weight);
    cur.reps = outcome.reps;
    if (ex.mainLift) cur.stall = outcome.stall;
    else if (outcome.short != null) { if (outcome.short) cur.short = outcome.short; else delete cur.short; }
    if (!ex.mainLift) { if (outcome.jumped) cur.jumpedTo = cur.weight; else if (cur.jumpedTo != null && (cur.weight !== cur.jumpedTo || cur.reps >= outcome.lo0)) delete cur.jumpedTo; }
    if (outcome.key !== 'nothing') { cur.source = 'engine'; cur.updated = session.endedAt; cur.sessionId = session.id; }
    next[id] = cur;
  }

  for (const l of lines) { const t = next[l.exerciseId] || {}; l.next = { weight: t.weight != null ? t.weight : null, reps: t.reps != null ? t.reps : null }; }
  return { targets: next, lines, e1rms, prs, before };
}

/** The what-changed line for one R4 outcome: { text, reason }. */
function lineFor(o, { name, detail, stall, made }) {
  const lb = w => `${fmtWeight(w)} lb`;
  // v1.41.4: sets past the top of the range (targets go there since v1.18.15) read "at 8 or more"; 3 x 9 said "every set at 8"
  const atTop = okNum(made) && made > o.hi ? `${o.hi} or more` : `${o.hi}`;
  const nextTime = `Next time ${o.weight != null ? `${lb(o.weight)} x ` : ''}${o.reps}.`;
  const flatCount = n => ` Flat sessions in a row: ${n} of ${stall.sessionsBeforeDrop}.`;
  const pushed = o.pushed ? ` That includes ${lb(o.pushed)} extra toward your goal.` : '';
  // v1.28.3: the weight step as a share of the load moved, to a tenth (2.6%, 5%)
  const pctTxt = p => `${String(Math.round(p * 1000) / 10)}%`;
  // v1.28.2: why a day with a Hard set still moved (rules.mainLiftTest.weekly.extraRepCredit)
  const credit = o.credited ? ' (a Hard set with an extra rep counts as Solid)' : '';
  switch (o.key) {
    case 'nothing': return { text: `${name}: no sets with a weight and reps, target unchanged.`, reason: 'nothing logged' };
    case 'light': return { text: `${name}: ${detail}. Lighter week, same weight next time.`, reason: 'lighter week' };
    case 'unrated': return { text: `${name}: ${detail}. A set had no effort picked, so the target stays the same next time.`, reason: 'effort not rated' };
    case 'heavierTop': return { text: `${name}: ${detail}, heavier than the ${lb(o.W)} target with every set at ${atTop}, Solid or easier. ${nextTime}`, reason: 'lifted more, every set at the top' };
    case 'ramped': return { text: `${name}: ${detail}. Every set at the ${lb(o.W)} target or heavier, Solid or easier, so it goes up from the ${lb(o.used)} you worked at. ${nextTime}`, reason: 'lifted more, every set made' };
    case 'heavier': return { text: `${name}: ${detail}, heavier than the ${lb(o.W)} target. ${nextTime}`, reason: 'lifted more than the target' };
    case 'lighter': return { text: `${name}: ${detail}, lighter than the ${lb(o.W)} target or ended early. Same target next time${o.short ? '; if the next one is lighter too, it comes down to what you used' : ''}.`, reason: 'lighter day: target holds' };
    case 'notAll': return { text: `${name}: ${detail}, a set was skipped or done lighter. Same target next time.`, reason: 'a set was skipped or done lighter' };
    case 'weekly': return { text: `${name}: ${detail}, every set made at Solid effort or easier${o.big ? ', with room to spare, so a double step' : ''}${credit}. ${nextTime}${pushed}`, reason: o.big ? 'Easy or extra reps: double step' : (o.pushed ? 'all sets made: a bigger step toward your goal' : (o.credited ? 'all sets made; a Hard set with extra reps counts as Solid' : 'all sets made, Solid or easier')) };
    case 'heavierWeekly': return { text: `${name}: ${detail}, heavier than the ${lb(o.W)} target with every set made, Solid or easier${o.big ? ', with room to spare, so a double step' : ''}${credit}. ${nextTime}${pushed}`, reason: o.big ? 'lifted more with room to spare: double step' : (o.pushed ? 'lifted more: a bigger step toward your goal' : 'lifted more, every set made') };
    case 'easyUp': return { text: `${name}: ${detail}, last set Easy. ${nextTime}`, reason: 'last set Easy: more weight' };
    case 'solidMore': return { text: `${name}: ${detail}, last set Solid. ${o.weight > o.W ? `Next time ${lb(o.weight)}, the weight you used` : 'Same weight'}, aim for ${o.reps} next time.`, reason: `last set Solid: aim for ${o.reps} reps` };
    case 'top': return { text: `${name}: ${detail}, every set at ${atTop}${o.R != null ? ' at Solid effort or easier' : ''}. ${nextTime}`, reason: `all sets at ${atTop}${o.R != null ? ', Solid or easier' : ''}` };
    case 'week2Top': return { text: `${name}: ${detail}, every set at ${atTop}. Baseline weeks, weight stays; ${o.hi} again next time.`, reason: 'baseline weeks, weight stays' };
    case 'oneMore': return o.R != null
      ? { text: `${name}: ${detail}, target met at Solid effort or easier${credit}. ${nextTime}`, reason: 'target met, one more rep' }
      : { text: `${name}: ${detail}. ${o.weight > o.W ? `Next time ${lb(o.weight)}, the weight you used` : 'Same weight'}, aim for ${o.reps} next time.`, reason: `aim for ${o.reps} reps` };
    case 'moreReps': return { text: `${name}: ${detail}, more reps than asked, with a Hard or Maxed set. ${nextTime}`, reason: 'more reps than asked' };
    case 'hard': return o.atCap
      ? { text: `${name}: ${detail}, a set was Hard at the most reps this lift asks for here. Same target next time; a Solid day (or a Hard set with an extra rep) adds the weight.`, reason: 'Hard at the top reps: holds' }
      : { text: `${name}: ${detail}, a set was Hard or Maxed. Same target next time.`, reason: 'a set was Hard or Maxed' };
    case 'hardRep': return { text: `${name}: ${detail}, every rep made with a set Hard. ${lb(o.step)} is ${pctTxt(o.pct)} of the weight you move, more than one rep's worth, so one more rep first. ${nextTime}`, reason: 'Hard day: one more rep' };
    case 'hardWeight': return { text: `${name}: ${detail}, every rep made with a set Hard. ${lb(o.step)} is only ${pctTxt(o.pct)} of the weight you move, less than one rep's worth, so the weight goes up. ${nextTime}`, reason: 'Hard day: a small weight step' };
    case 'repShort': return { text: `${name}: ${detail}, every set made ${o.want} or more but not all ${o.R}. Same target next time; it does not count toward a reset.`, reason: 'working on the extra rep' };
    case 'miss': case 'hardFlat': {
      const what = o.key === 'miss' ? `short of ${o.R} at ${lb(o.W)}` : 'made the reps, but a set was Hard or Maxed';
      if (o.week2) return { text: `${name}: ${detail}, ${what}. Baseline weeks: same target, and nothing counts toward a reset yet.`, reason: 'baseline weeks, weight stays' };
      return { text: `${name}: ${detail}, ${what}. Same target next time.${flatCount(o.flat)}`, reason: o.key === 'miss' ? 'short of the target reps' : 'made the reps, but a set was Hard or Maxed' };
    }
    case 'reset': return o.atFloor
      ? { text: `${name}: ${detail}. ${o.resetAfter} flat sessions in a row, already at the lightest weight. ${stall.message || ''} Next time ${lb(o.weight)} x ${o.reps}.`.replace(/\s+/g, ' '), reason: 'flat sessions reached the limit' }
      : { text: `${name}: ${detail}. ${o.resetAfter} flat sessions in a row. ${stall.message || ''} Next time ${lb(o.weight)} x ${o.reps} (down from ${lb(o.W)}) and build back up.`.replace(/\s+/g, ' '), reason: 'flat sessions reached the limit' };
    case 'pastTop': return { text: `${name}: ${detail}, at the top of the range. ${lb(o.next)} is too big a jump from here yet, so the reps keep climbing first. ${nextTime}`, reason: `reps first: ${lb(o.next)} is a big jump` };
    case 'farShort': return { text: `${name}: ${detail}, 2 or more reps short of ${o.R} at ${lb(o.W)}. Same target next time; if it happens again it comes down a step.`, reason: 'well short of the reps' };
    case 'backOff': return { text: `${name}: ${detail}, well short of ${o.R} at ${lb(o.W)} two sessions running. ${nextTime}`, reason: 'well short twice: one step down' };
    case 'backOffLighter': return { text: `${name}: ${detail}, lighter than the ${lb(o.W)} target two sessions running, so the target comes down to what you used. ${nextTime}`, reason: 'done lighter twice: follows you' };
    case 'cleanFollows': return { text: `${name}: ${detail}. The target follows the weight you used: ${lb(o.weight)} next time.`, reason: 'follows the weight used' };
    case 'cleanHold': return o.easyStep
      ? { text: `${name}: ${detail}. Same weight next time; rate every double Easy and it adds 5 lb, or go heavier yourself and it follows.`, reason: 'follows your doubles' }
      : { text: `${name}: ${detail}. The app never raises the clean; add weight yourself when every double is fast.`, reason: 'your call: raise when crisp' };
    case 'cleanEasy': return { text: `${name}: ${detail}, every double Easy. ${lb(o.weight)} next time; rate a double Solid or harder and it stays at the weight you used.`, reason: 'every double Easy: more weight' };
    case 'maxedHold': return { text: `${name}: ${detail}, last set Maxed. ${o.weight != null && o.W != null && o.weight > o.W ? `Next time ${lb(o.weight)}, the weight you used` : 'Same weight'}, ${o.reps} reps next time: Maxed adds nothing.`, reason: 'last set Maxed: holds' };
    case 'bodyweight': return o.allTop
      ? { text: `${name}: ${detail}, all sets at ${atTop}. Bodyweight move at its most reps; make it harder (slower, longer reach, or load) when you can.`, reason: `all sets at ${atTop}; make it harder` }
      : { text: `${name}: ${detail}. Aim for ${o.reps} next time.`, reason: `aim for ${o.reps} reps` };
    case 'week2': return { text: `${name}: ${detail}. Baseline weeks, weight stays${o.weight > o.W ? ` at the ${lb(o.weight)} you used` : ''}; aim for ${o.reps} next time.`, reason: 'baseline weeks, weight stays' };
    default: return { text: `${name}: ${detail}. ${nextTime}`, reason: o.key || '' };
  }
}

function phaseIdFor(plan, week) {
  const p = plan.phases.find(ph => ph.weeks.includes(week));
  return p ? p.id : (week > 12 ? 'after' : 'before');
}

function minReps(done) {
  return done.reduce((m, s) => Math.min(m, s.reps == null ? 0 : s.reps), Infinity);
}

function clampReps(r, range) {
  if (!range) return r;
  if (!isFinite(r)) return range[0];
  return Math.min(Math.max(r, range[0]), range[1]);
}

function summarizeReps(done) {
  const reps = done.map(s => s.reps == null ? '?' : s.reps);
  const uniq = [...new Set(reps)];
  return uniq.length === 1 ? `${uniq[0]}` : reps.join('/');
}

/** "3 x 5 at 185 lb", "3 x 6/6/5 at 185 lb", or each set when the weights differ ("185 x 5, 195 x 4"). */
function describe(done) {
  const ws = done.filter(s => s.weight != null);
  if (!ws.length) return `${done.length} x ${summarizeReps(done)}`;
  if (ws.length === done.length && ws.every(s => s.weight === ws[0].weight)) return `${done.length} x ${summarizeReps(done)} at ${fmtWeight(ws[0].weight)} lb`;
  return done.map(s => `${s.weight != null ? fmtWeight(s.weight) : 'bw'} x ${s.reps == null ? '?' : s.reps}`).join(', ');
}

/**
 * v1.4: a rough first-session weight for an exercise with no target, from rules.startingEstimates
 * (a fraction of a main lift's training weight, or of bodyweight). Returns null when there is no rule
 * or nothing to base it on.
 */
export function estimateStart(rules, exerciseId, targets, settings, ex) {
  const se = rules.startingEstimates;
  const r = se && se.byExercise && se.byExercise[exerciseId];
  if (!r) return null;
  const base = r.of === 'bodyweight' ? (settings && settings.bodyweightLb) : (targets && targets[r.of] && targets[r.of].weight);
  if (!base) return null;
  const step = se.roundTo || 5;
  const one = Math.max(step, roundTo(base * r.fraction, step));
  // v1.5: the fraction is per dumbbell; a two-dumbbell lift shows the total
  return snapLoad(rules, ex, ex && ex.pair ? one * pairCount(rules) : one);
}
