// builder.js - Session Builder: expands a plan session into a flat timeline of timed steps.
// Pure functions, no DOM, no storage. Tested in tests/builder.test.mjs.

import { effortText, effortToRpe, roundTo, equipmentFor, easyLoad, snapLoad, fmtWeight, heightOf } from './data.js';
import { effectiveTarget, targetRepBounds, holdSecondsFor } from './progression.js';
import { emomMinutesFor, stationFor, stationLabel, targetFor as stationTargetFor, assumedFor, engineGear } from './engine.js';

// v1.29.0: the Engine's week and station helpers live in engine.js; Plan and the tests still import them from here
export { emomMinutesFor, stationFor };

/**
 * v1.9: coach check-ins move rest times in small steps. restAdjust = { exerciseId | 'session:<id>': seconds }.
 * An exercise's rests (or its finisher's round rest) move by its own number plus the session's. Returns a copy.
 */
export function applyRestAdjust(session, restAdjust) {
  if (!restAdjust || !Object.keys(restAdjust).length) return session;
  const s = JSON.parse(JSON.stringify(session));
  const whole = restAdjust[`session:${s.id}`] || 0;
  const move = v => Math.max(15, v);
  for (const b of s.blocks) {
    let roundDelta = null;
    for (const it of b.items || []) {
      if (!it.exercise) continue;
      const d = (restAdjust[it.exercise] || 0) + whole;
      if (it.restSeconds) it.restSeconds = move(it.restSeconds + d);
      else if (b.roundRestSeconds && d && (roundDelta === null || Math.abs(d) > Math.abs(roundDelta))) roundDelta = d;
    }
    if (roundDelta) b.roundRestSeconds = move(b.roundRestSeconds + roundDelta);
  }
  return s;
}

/**
 * buildTimeline({ plan, rules, settings, sessionId, week, targets })
 * returns { session, week, phase, steps: [...], plannedSeconds }
 *
 * A step:
 * { idx, kind, blockId, blockName, blockType, name, cue,
 *   exerciseId, setIndex, setCount, round, roundCount,
 *   target: { weight, reps } | null, repRange, effort, effortText, rpeDefault,
 *   seconds, countdown, perSide, holdSeconds,
 *   ramp, baseline, retest, fillFromBaseline, iftime,
 *   trimKind: 'rest' | 'finisherRound' | 'iftime' | null, protectedBlock,
 *   v1.4: auto (the set ends on its own timer), startSeconds, repSeconds, tips, equipment,
 *         setupSeconds / setupFor (on the rest or transition before an exercise's first set), lead (inserted set-up step)
 *   v1.18: sideSeconds (a stretch done one side at a time: one step, left then right), change (the short change-over
 *         before the next stretch), where (a line under the name, "Both legs at once"), setupExercise, learned
 *         (the set's time follows Cameron's pace, see pacing.js) }
 * `pacing` (v1.18) = { exerciseId: { repSeconds, setupSeconds } } from pacing.js; left out, every time comes from the rules.
 * `engine` (v1.29.0) = engine.js engineTargets() for this week; left out, the Engine shows the plan's starting targets.
 */
export function buildTimeline({ plan, rules, settings, sessionId, session: custom, week, targets, history, pacing, engine }) {
  // v1.8: `session` can be passed in directly (the catch-up session is built on the fly, it is not in plan.json)
  const raw = custom || plan.sessions.find(s => s.id === sessionId);
  if (!raw) throw new Error(`Unknown session ${sessionId}`);
  // v1.9: rest offsets from coach check-ins
  const session = applyRestAdjust(raw, settings && settings.restAdjust);
  const phase = phaseFor(plan, week);
  const t = rules.timing;
  const transitionSeconds = (settings && settings.transitionSeconds) || t.transitionSeconds;
  const steps = [];
  const ctx = { plan, rules, settings, week, phase, targets: targets || {}, history: history || {}, steps, transitionSeconds, exactSets: !!session.catchUp, pacing: pacing || null, engine: engine || null };

  const blocks = session.blocks;
  blocks.forEach((block, bi) => {
    const before = steps.length;
    switch (block.type) {
      case 'warmup': addWarmup(ctx, block); break;
      case 'straight': addStraight(ctx, block); break;
      case 'superset': addSuperset(ctx, block); break;
      case 'finisher': addFinisher(ctx, block); break;
      case 'stretch': addStretch(ctx, block); break;
      case 'iftime': addIfTime(ctx, block); break;
      case 'emom': addEmom(ctx, block); break;
      default: throw new Error(`Unknown block type ${block.type}`);
    }
    // retest extras for week 12, upper day
    if (phase.id === 'retest' && session.id === 'lift2' && block.id === 'B') addRetestExtras(ctx, block);
    const isLast = bi === blocks.length - 1;
    const added = steps.length > before;
    if (added && !isLast && blocks[bi + 1].type !== 'iftime') {
      const next = blocks[bi + 1];
      // v1.29.0: into the Engine, the bell and the sled load to have ready ("Grab the 35 lb kettlebell. ...")
      const gear = next.type === 'emom' ? emomGear(ctx, next) : '';
      push(ctx, {
        kind: 'transition', blockId: block.id, blockName: block.name, blockType: block.type,
        name: `Set up for ${nextBlockLabel(plan, next)}`, seconds: transitionSeconds, countdown: true, trimKind: null,
        ...(gear ? { cue: gear } : {})
      });
    }
  });

  const withLeads = leadIns(ctx, steps);
  steps.length = 0; steps.push(...withLeads);
  // v1.35.0: uid = which step this is for good; trims and swaps copy steps, so Undo trim finds them again by it
  steps.forEach((s, i) => { s.idx = i; s.uid = i; });
  // v1.27.0 (Cameron, Dec 2: "dont add extra workout to time"): the optional If time / Extra part is not in the plan's
  // time; extraSeconds is what it takes if he does it
  const plannedSeconds = steps.reduce((a, s) => a + (s.iftime ? 0 : (s.seconds || 0)), 0);
  const extraSeconds = steps.reduce((a, s) => a + (s.iftime ? (s.seconds || 0) : 0), 0);
  return { sessionId: session.id, sessionName: session.name, logName: session.logName, week, phase, planVersion: plan.planVersion,
    plannedMinutes: session.plannedMinutes, plannedSeconds, extraSeconds, steps, ...(session.catchUp ? { catchUp: true, catchUpInfo: session.catchUpInfo || {}, ...(session.catchUpFrom ? { catchUpFrom: session.catchUpFrom } : {}) } : {}) };
}

export function phaseFor(plan, week) {
  return plan.phases.find(p => p.weeks.includes(week)) || { id: week > 12 ? 'after' : 'before', name: week > 12 ? 'After the block' : 'Before the block' };
}

export function blankStep() {
  return { target: null, repRange: null, effort: null, effortText: '', rpeDefault: null, cue: '', exerciseId: null, last: null,
    setIndex: null, setCount: null, round: null, roundCount: null, perSide: false, holdSeconds: null, sideSeconds: null,
    ramp: false, baseline: false, retest: false, fillFromBaseline: false, iftime: false, trimKind: null, protectedBlock: false,
    countdown: false, seconds: 0 };
}

function push(ctx, step) {
  const s = { target: null, repRange: null, effort: null, effortText: '', rpeDefault: null, cue: '', exerciseId: null, last: null,
    setIndex: null, setCount: null, round: null, roundCount: null, perSide: false, holdSeconds: null, sideSeconds: null,
    ramp: false, baseline: false, retest: false, fillFromBaseline: false, iftime: false, trimKind: null, protectedBlock: false,
    countdown: false, seconds: 0, ...step };
  ctx.steps.push(s);
  return s;
}

function nextBlockLabel(plan, block) {
  if (block.type === 'stretch') return 'the stretch block';
  if (block.type === 'emom') return `${block.name.toLowerCase()}${block.room ? ` (${block.room.toLowerCase()})` : ''}`;
  if (block.type === 'finisher') return `${block.name.toLowerCase()}: ${block.items.map(i => plan.exercises[i.exercise].name).join(', ')}`;
  if (block.items && block.items.length) return block.items.map(i => plan.exercises[i.exercise].name).join(' + ');
  return block.name;
}

function setsFor(ctx, n) {
  if (ctx.exactSets) return n; // catch-up: the owed count is already what the week asked for
  const light = ctx.rules.phases.light;
  if (ctx.phase.id === 'light' && n) return Math.max(1, Math.ceil(n * light.setFactor));
  return n;
}

function repRangeFor(ctx, item, ex) {
  const heavy = ctx.rules.phases.heavy;
  if (ctx.phase.id === 'heavy' && ex && ex.mainLift && ex.autoProgress !== false && item.reps) return [...heavy.mainLiftReps];
  return item.reps ? [...item.reps] : null;
}

function targetFor(ctx, exerciseId, repRange) {
  // v1.18.1 (rules R4 rule 7): a main lift's first heavy-week session shows its heavy start (5% over, 3 reps)
  const t = effectiveTarget({ rules: ctx.rules, plan: ctx.plan, settings: ctx.settings, exerciseId, target: ctx.targets[exerciseId], phaseId: ctx.phase.id });
  // v1.18.5: a dumbbell weight the rack can't make (2 x 27.5) shows as the nearest one it can
  let weight = t && t.weight != null ? snapLoad(ctx.rules, ctx.plan.exercises[exerciseId], t.weight) : null;
  let reps = t && t.reps != null ? t.reps : (repRange ? repRange[0] : null);
  // v1.18.15: a weighted accessory may ask past the top of its range, or under the bottom just after a big jump
  const b = targetRepBounds(ctx.rules, ctx.plan.exercises[exerciseId], repRange, t);
  if (b && reps != null) reps = Math.min(Math.max(reps, b[0]), b[1]);
  const height = heightOf(ctx.plan.exercises[exerciseId], ctx.targets[exerciseId]);   // v1.38.0: box jumps
  return { weight, reps, ...(height != null ? { height } : {}) };
}

// ---- v1.4 set timing: start-of-set seconds + reps x tempo, plus a margin ----
export function repSecondsFor(rules, ex) {
  const tempo = (ex && ex.tempo) || rules.timing.defaultTempo;
  return tempo.reduce((a, b) => a + b, 0);
}

/** v1.18: `learned` = { repSeconds } from pacing.js replaces the tempo's seconds per rep when Cameron's pace differs. */
export function setTiming(rules, ex, reps, perSide, learned) {
  const t = rules.timing;
  const tempoSeconds = repSecondsFor(rules, ex);
  const isLearned = !!(learned && learned.repSeconds > 0);
  const repSeconds = isLearned ? learned.repSeconds : tempoSeconds;
  const startSeconds = (t.setStartSeconds && t.setStartSeconds[ex && ex.equipment]) || 3;
  const sides = perSide ? 2 : 1;
  const work = (reps || 8) * repSeconds * sides + (perSide ? t.sideSwitchSeconds : 0);
  const seconds = Math.round(startSeconds + work * (1 + t.setMarginFraction));
  return { seconds, repSeconds, startSeconds, tempoSeconds, learned: isLearned };
}

function timedSet(ctx, ex, reps, perSide, exerciseId) {
  const tm = setTiming(ctx.rules, ex, reps, perSide, ctx.pacing && exerciseId ? ctx.pacing[exerciseId] : null);
  return { seconds: tm.seconds, repSeconds: tm.repSeconds, startSeconds: tm.startSeconds, auto: true,
    ...(tm.learned ? { learned: true } : {}), tips: (ex && ex.tips) || [], equipment: equipmentFor(ex) };
}

/** v1.18: set-up seconds before an exercise's first set: by equipment, or what pacing.js learned for that exercise. */
export function setupSecondsFor(rules, ex, learned) {
  const t = rules.timing;
  if (learned && learned.setupSeconds > 0) return learned.setupSeconds;
  // v1.27.0: an exercise can ask for its own set-up time (the machine preacher curl: the walk to the machine and the seat)
  if (ex && ex.setupSeconds > 0) return ex.setupSeconds;
  return (t.firstSetSetupSeconds && t.firstSetSetupSeconds[ex && ex.equipment]) || t.switchSeconds;
}

/**
 * v1.35.0: does the countdown before this exercise's first set start the set by itself, with no Set-up done tap?
 * Since v1.21.0 that is every lift on rules.timing.noConfirmEquipment (plan.json confirmSetup on the exercise wins),
 * and every lift when Settings has the taps off. The player asks the same question (needsConfirm).
 */
export function setupStartsItself(rules, ex, settings) {
  const t = (rules && rules.timing) || {};
  if ((settings && settings.confirmSetup === false) || !t.confirmSetup || t.confirmSetup === 'off') return true;
  return !!ex && (ex.confirmSetup != null ? ex.confirmSetup === false : (t.noConfirmEquipment || []).includes(ex.equipment));
}

/**
 * Every set gets a countdown step in front of it, so there is always a get-ready count and room to set up.
 * The first set of each exercise gets set-up time by equipment: added to the rest before it, or used as the
 * length of the transition before it. A set that follows another set directly (finisher rounds) gets a short
 * switch step.
 * v1.18: exported and safe to run again on part of a timeline (the Equipment taken swaps reorder sets and then
 * rebuild the lead-ins): inserted steps that are not done are dropped and set-up time is taken back out of rests
 * and transitions first. `seenBefore` = exercises whose first set comes earlier in the session.
 */
export function leadIns(env, steps, seenBefore) {
  const { plan, rules, pacing } = env;
  const t = rules.timing;
  const out = [];
  const seen = new Set(seenBefore || []);
  for (const s of steps) {
    if (s.lead && !s.done && !s.skipped) continue;
    if ((s.kind === 'rest' || s.kind === 'transition') && !s.lead && !s.done && !s.skipped && s.setupFor != null) {
      if (s.kind === 'transition') { if (s.baseSeconds != null) s.seconds = s.baseSeconds; }
      else s.seconds = Math.max(10, s.seconds - (s.setupSeconds || 0));
      s.setupFor = null; s.setupSeconds = 0; s.setupExercise = null;
    }
    if (s.kind === 'set' && s.exerciseId) {
      const ex = plan.exercises[s.exerciseId];
      const first = !seen.has(s.exerciseId);
      seen.add(s.exerciseId);
      const setup = first ? setupSecondsFor(rules, ex, pacing && pacing[s.exerciseId]) : 0;
      const prev = out[out.length - 1];
      const label = `${s.name}${ex && equipmentFor(ex) ? ' (' + equipmentFor(ex).toLowerCase() + ')' : ''}`;
      if (prev && (prev.kind === 'rest' || prev.kind === 'transition') && !prev.lead && !prev.change && !prev.done && !prev.skipped) {
        if (first) {
          if (prev.kind === 'transition') { prev.baseSeconds = prev.baseSeconds != null ? prev.baseSeconds : prev.seconds; prev.seconds = Math.max(prev.seconds, setup); prev.setupSeconds = prev.seconds; }
          else { prev.seconds += setup; prev.setupSeconds = setup; }
          prev.setupFor = label; prev.setupExercise = s.exerciseId;
        }
      } else {
        const seconds = first ? Math.max(setup, t.switchSeconds) : t.switchSeconds;
        out.push({ ...blankStep(), kind: 'transition', blockId: s.blockId, blockName: s.blockName, blockType: s.blockType,
          name: first ? `Set up: ${label}` : `Switch to ${s.name}`, seconds,
          countdown: true, lead: true, setupFor: first ? label : null, setupSeconds: first ? seconds : 0, setupExercise: first ? s.exerciseId : null,
          round: s.round, roundCount: s.roundCount,
          iftime: s.iftime, trimKind: s.iftime ? 'iftime' : null, protectedBlock: s.protectedBlock });
      }
    }
    out.push(s);
  }
  return out;
}

// ---- warm-up ----
function addWarmup(ctx, block) {
  block.items.forEach(item => {
    const sets = item.sets || 1;
    for (let k = 0; k < sets; k++) {
      push(ctx, { kind: 'timed', blockId: block.id, blockName: block.name, blockType: 'warmup',
        name: item.name, setIndex: sets > 1 ? k + 1 : null, setCount: sets > 1 ? sets : null,
        seconds: item.seconds, countdown: true, cue: item.cue || '' });
      if (item.restSeconds && k < sets - 1) {
        push(ctx, { kind: 'rest', blockId: block.id, blockName: block.name, blockType: 'warmup', name: 'Rest',
          seconds: item.restSeconds, countdown: true, trimKind: null });
      }
    }
  });
}

// ---- main-lift entry: baseline top set, retest top set, or ramp-up ----
function addMainLiftEntry(ctx, block, item, ex, target, repRange) {
  const r = ctx.rules;
  const isBaseline = ctx.phase.id === 'baseline' && ex.mainLift && target.weight == null;
  const isRetest = ctx.phase.id === 'retest' && ex.mainLift && ex.autoProgress !== false;
  if (isBaseline) {
    const reps = item.exercise === 'power_clean' ? r.baseline.cleanTopSetReps : r.baseline.topSetReps;
    const label = item.exercise === 'power_clean'
      ? 'Baseline: work up in doubles to a crisp, fast weight'
      : `Baseline: work up to a set of ${reps} with ${r.baseline.topSetRir} reps left`;
    push(ctx, { kind: 'set', blockId: block.id, blockName: block.name, blockType: block.type, name: ex.name,
      exerciseId: item.exercise, setIndex: 0, setCount: null, baseline: true,
      target: { weight: null, reps }, repRange: [reps, reps], effort: { kind: 'rir', min: r.baseline.topSetRir, max: r.baseline.topSetRir },
      effortText: label, rpeDefault: 10 - r.baseline.topSetRir, seconds: item.rampUp ? 240 : 150, cue: ex.cue || '',
      tips: ex.tips || [], equipment: equipmentFor(ex) });
    push(ctx, { kind: 'rest', blockId: block.id, blockName: block.name, blockType: block.type, name: 'Rest',
      seconds: item.restSeconds, countdown: true, trimKind: 'rest' });
    return { derived: true };
  }
  if (isRetest) {
    push(ctx, { kind: 'set', blockId: block.id, blockName: block.name, blockType: block.type, name: ex.name,
      exerciseId: item.exercise, setIndex: 0, setCount: null, retest: true,
      target: { weight: target.weight, reps: 5 }, repRange: [5, 5], effort: { kind: 'rpe', min: 8, max: 9 },
      effortText: 'Retest: work up to a 5-rep set with 1-2 reps left', rpeDefault: 8.5, seconds: item.rampUp ? 240 : 150, cue: ex.cue || '',
      tips: ex.tips || [], equipment: equipmentFor(ex) });
    push(ctx, { kind: 'rest', blockId: block.id, blockName: block.name, blockType: block.type, name: 'Rest',
      seconds: item.restSeconds, countdown: true, trimKind: 'rest' });
    return { derived: false };
  }
  if (item.rampUp && target.weight != null && target.weight >= r.rampUp.skipBelowLb) {
    const bar = r.rampUp.barWeightLb;
    // v1.18.5: easy plate loads (135 = bar + a 45 a side, not 130); a step that lands on the one before it is left out
    // v1.21.0 (Cameron, Nov 25: "Make ramp ups faster"): a step with minWorkLb only when the work weight reaches it
    // (strict press 95: the bar and 65), betweenSeconds between two ramp-ups, restSeconds before the first work set,
    // and ramp-up reps timed at rampUp.repSeconds instead of the lift's work tempo
    const steps = [];
    for (const rs of r.rampUp.steps) {
      if (rs.minWorkLb != null && target.weight < rs.minWorkLb) continue;
      const w = rs.fraction === 0 ? bar : easyLoad(r, target.weight * rs.fraction, target.weight);
      if (!steps.length || steps[steps.length - 1].w !== w) steps.push({ ...rs, w });
    }
    const rampTempo = r.rampUp.repSeconds ? { ...ex, tempo: [r.rampUp.repSeconds] } : ex;
    steps.forEach((rs, i) => {
      const w = rs.w;
      const lastRamp = i === steps.length - 1;
      push(ctx, { kind: 'set', blockId: block.id, blockName: block.name, blockType: block.type, name: ex.name,
        exerciseId: item.exercise, setIndex: null, setCount: null, ramp: true,
        target: { weight: w, reps: rs.reps }, repRange: [rs.reps, rs.reps], effort: null,
        effortText: rs.label ? `Ramp-up: ${rs.label.toLowerCase()}` : `Ramp-up ${i} of ${steps.length - 1}`, rpeDefault: null,
        cue: '', ...timedSet(ctx, rampTempo, rs.reps, false, null), tips: [] });
      push(ctx, { kind: 'rest', blockId: block.id, blockName: block.name, blockType: block.type, name: 'Rest',
        seconds: lastRamp || r.rampUp.betweenSeconds == null ? r.rampUp.restSeconds : r.rampUp.betweenSeconds, countdown: true, trimKind: 'rest' });
    });
  }
  return { derived: false };
}

function workSet(ctx, block, item, ex, k, sets, target, repRange, derived, extra) {
  const last = ctx.history[item.exercise] || null;
  return push(ctx, {
    last,
    kind: 'set', blockId: block.id, blockName: block.name, blockType: block.type, name: ex.name,
    exerciseId: item.exercise, setIndex: k + 1, setCount: sets,
    target: { weight: derived ? null : target.weight, reps: target.reps, ...(target.height != null ? { height: target.height } : {}) }, repRange,
    effort: item.effort, effortText: effortText(item.effort), rpeDefault: effortToRpe(item.effort),
    ...timedSet(ctx, ex, target.reps, !!ex.perSide, item.exercise), perSide: !!ex.perSide, fillFromBaseline: derived,
    cue: ex.cue || '', protectedBlock: !!block.protected, ...(extra || {})
  });
}

function rest(ctx, block, seconds, trimKind = 'rest', extra) {
  return push(ctx, { kind: 'rest', blockId: block.id, blockName: block.name, blockType: block.type, name: 'Rest',
    seconds, countdown: true, trimKind, ...(extra || {}) });
}

// ---- straight block (A: one exercise) ----
function addStraight(ctx, block) {
  block.items.forEach(item => {
    const ex = ctx.plan.exercises[item.exercise];
    const repRange = repRangeFor(ctx, item, ex);
    const target = targetFor(ctx, item.exercise, repRange);
    const { derived } = addMainLiftEntry(ctx, block, item, ex, target, repRange);
    const sets = setsFor(ctx, item.sets);
    for (let k = 0; k < sets; k++) {
      workSet(ctx, block, item, ex, k, sets, target, repRange, derived);
      if (k < sets - 1) rest(ctx, block, item.restSeconds);
    }
  });
}

// ---- superset (B1/B2): alternate, short rest after B1, longer after B2 ----
function addSuperset(ctx, block) {
  const [i1, i2] = block.items;
  const ex1 = ctx.plan.exercises[i1.exercise];
  const ex2 = ctx.plan.exercises[i2.exercise];
  const rr1 = repRangeFor(ctx, i1, ex1);
  const rr2 = repRangeFor(ctx, i2, ex2);
  const t1 = targetFor(ctx, i1.exercise, rr1);
  const t2 = targetFor(ctx, i2.exercise, rr2);
  const e1 = addMainLiftEntry(ctx, block, i1, ex1, t1, rr1);
  const e2 = addMainLiftEntry(ctx, block, i2, ex2, t2, rr2);
  const s1 = setsFor(ctx, i1.sets);
  const s2 = setsFor(ctx, i2.sets);
  const n = Math.max(s1, s2);
  for (let k = 0; k < n; k++) {
    const last1 = k >= s1 - 1;
    const last2 = k >= s2 - 1;
    if (k < s1) {
      workSet(ctx, block, i1, ex1, k, s1, t1, rr1, e1.derived);
      if (last1 && i1.afterLastSet) pushAfter(ctx, block, i1.afterLastSet);
      if (k < s2 || !last1) rest(ctx, block, i1.restSeconds);
    }
    if (k < s2) {
      workSet(ctx, block, i2, ex2, k, s2, t2, rr2, e2.derived);
      if (last2 && i2.afterLastSet) pushAfter(ctx, block, i2.afterLastSet);
      const moreToCome = (k + 1 < s1) || (k + 1 < s2);
      if (moreToCome) rest(ctx, block, i2.restSeconds);
    }
  }
}

function pushAfter(ctx, block, item) {
  push(ctx, { kind: 'timed', blockId: block.id, blockName: block.name, blockType: block.type,
    name: item.name, seconds: item.seconds, countdown: true, cue: item.cue || '' });
}

// ---- finisher: rounds of items back to back, round rest between ----
function addFinisher(ctx, block) {
  const rounds = setsFor(ctx, block.rounds);
  for (let r = 1; r <= rounds; r++) {
    block.items.forEach(item => {
      if (item.rounds && !item.rounds.includes(r)) return;
      const ex = ctx.plan.exercises[item.exercise];
      const repRange = item.reps ? [...item.reps] : null;
      // v1.28.5 (rules.progressBias.holds): a hold asks for its stored target's seconds, which grow after each session
      const secs = item.seconds ? holdSecondsFor(ctx.rules, ex, item.seconds, ctx.targets[item.exercise]) : null;
      const target = secs ? { weight: null, reps: secs } : targetFor(ctx, item.exercise, repRange);
      const perSide = !!(item.perSide || (ex && ex.perSide));
      // v1.18: a hold done one side at a time is left, a short change-over, then right (the player splits the clock)
      const holdPlan = perSide ? secs * 2 + (ctx.rules.timing.holdSwitchSeconds || 0) + 4 : secs + 10;
      push(ctx, {
        kind: 'set', blockId: block.id, blockName: block.name, blockType: 'finisher', name: ex.name,
        exerciseId: item.exercise, setIndex: r, setCount: rounds, round: r, roundCount: rounds,
        // v1.35.0: what he did last time shows on the finisher's sets too (it was only on the blocks before it)
        last: ctx.history[item.exercise] || null,
        target, repRange: secs ? [secs, secs] : repRange,
        effort: item.effort, effortText: effortText(item.effort), rpeDefault: effortToRpe(item.effort),
        holdSeconds: secs || null, perSide,
        ...(secs
          ? { seconds: holdPlan, tips: (ex && ex.tips) || [], equipment: equipmentFor(ex) }
          : timedSet(ctx, ex, target.reps, perSide, item.exercise)),
        countdown: !!secs, cue: ex.cue || '', protectedBlock: !!block.protected
      });
    });
    if (r < rounds) rest(ctx, block, block.roundRestSeconds, 'finisherRound', { round: r, roundCount: rounds, name: `Rest, round ${r} of ${rounds} done` });
  }
}

// ---- v1.11 EMOM (the Engine): one 60 s timed step per minute, stations in rotation ----
// Week minutes (block.schedule) and the rower/sled weeks (station alt) are in engine.js.
// v1.37.0: an Engine being made up (catchup.js) keeps the stations of the week it was cut from (block.forWeek) and asks
// only the minutes still owed (block.onlyMinutes); its steps carry makesUp = { lift, week }.
/** v1.29.0: the gear line for the set-up into the Engine this week ('' in a test week or with nothing to load). */
function emomGear(ctx, block) {
  const week = block.forWeek || ctx.week;
  const { minutes } = emomMinutesFor(block, week);
  if (!minutes) return '';
  const used = block.onlyMinutes ? block.stations.slice(0, block.onlyMinutes) : block.stations;
  return engineGear((used || []).map(st => { const spec = stationFor(st, week); return { spec, target: stationTargetFor(spec, ctx.engine) }; }));
}
function addEmom(ctx, block) {
  const week = block.forWeek || ctx.week;
  const { minutes: planned, test } = emomMinutesFor(block, week);
  const makesUp = block.makesUp ? { makesUp: block.makesUp } : {};
  if (test) {
    push(ctx, { kind: 'timed', blockId: block.id, blockName: block.name, blockType: 'emom',
      name: test.name, seconds: test.seconds, countdown: true, cue: test.cue || '', ...makesUp });
    return;
  }
  const minutes = block.onlyMinutes || planned;
  const stations = block.stations || [];
  if (!minutes || !stations.length) return;
  const n = stations.length;
  const rounds = Math.ceil(minutes / n);
  for (let m = 0; m < minutes; m++) {
    const st = stationFor(stations[m % n], week);
    // v1.29.0 (Cameron, Dec 9: "For engine, we don't have targets outside of row. Fix."): every station names its
    // target ("Kettlebell swings, 35 lb × 12"), from his last Engine (engine.js) or the plan's start
    const target = st.id ? stationTargetFor(st, ctx.engine) : null;
    push(ctx, { kind: 'timed', blockId: block.id, blockName: block.name, blockType: 'emom',
      name: `Min ${m + 1} of ${minutes}: ${target ? stationLabel(st, target) : st.name}`, seconds: 60, countdown: true,
      cue: st.cue || block.cue || '', setIndex: m + 1, setCount: minutes,
      round: Math.floor(m / n) + 1, roundCount: rounds, ...makesUp,
      ...(target ? { stationId: st.id, stationName: st.name, measure: st.measure, stationTarget: target, ...(assumedFor(st, ctx.engine) ? { stationAssumed: assumedFor(st, ctx.engine) } : {}) } : {}) });
  }
}

// ---- stretch block ----

// v1.18: a stretch done one side at a time is one step (left, a short change-over, right) so the screen can show
// both sides; a short change-over step sits between two stretches so each hold gets its full time.
function addStretch(ctx, block) {
  const sb = ctx.plan.stretchBlock;
  const t = ctx.rules.timing;
  sb.items.forEach((item, i) => {
    const base = { blockId: block.id, blockName: block.name, blockType: 'stretch' };
    if (i > 0 && t.stretchSwitchSeconds) {
      push(ctx, { ...base, kind: 'transition', name: `Next: ${item.name}`, seconds: t.stretchSwitchSeconds, countdown: true, change: true });
    }
    push(ctx, { ...base, kind: 'stretch', name: item.name, countdown: true, cue: item.cue || '', where: item.where || '',
      ...(item.perSide
        ? { perSide: true, sideSeconds: item.seconds, seconds: item.seconds * 2 + (t.holdSwitchSeconds || 0) }
        : { seconds: item.seconds }) });
  });
}

/**
 * v1.27.0 (Cameron, Dec 2: "Why is it always leg curl? Lets have extra be something gymnastics or crossfit like
 * handstand push-ups, jumpropes, wallballs"): an If time block with a `rotation` offers one option a week in turn,
 * week 1 the first, week 2 the second and round again. Returns the option ({ id, name, stations, minutes? }) or null.
 */
export function extraFor(block, week) {
  const list = (block && block.rotation) || [];
  if (!list.length) return null;
  const n = list.length;
  const i = (((Math.round(week) || 1) - 1) % n + n) % n;
  return list[i];
}

// ---- if time: a decision, then the sets (or, v1.27.0, this week's Extra EMOM) ----
function addIfTime(ctx, block) {
  const opt = extraFor(block, ctx.week);
  if (opt) { addExtra(ctx, block, opt); return; }
  const item = block.items[0];
  const ex = ctx.plan.exercises[item.exercise];
  const repRange = repRangeFor(ctx, item, ex);
  const target = targetFor(ctx, item.exercise, repRange);
  const sets = setsFor(ctx, item.sets);
  push(ctx, { kind: 'decision', blockId: block.id, blockName: block.name, blockType: 'iftime', iftime: true, trimKind: 'iftime',
    name: `If time: ${ex.name} ${sets} x ${repRange[0]}-${repRange[1]}`, seconds: 0,
    cue: `About ${block.minutes} minutes. Do it only if you are ahead of plan.` });
  for (let k = 0; k < sets; k++) {
    workSet(ctx, block, item, ex, k, sets, target, repRange, false, { iftime: true, trimKind: 'iftime' });
    if (k < sets - 1) rest(ctx, block, item.restSeconds, 'iftime', { iftime: true });
  }
}

/**
 * v1.27.0: the Extra. A decision (not in the time), a set-up step that waits for Ready (the walk to the functional
 * room), then one 60 s step a minute, the option's stations in turn. Every step is marked iftime, so it is left out of
 * the planned time, the time left and Trim, and Skip it passes all of it.
 */
function addExtra(ctx, block, opt) {
  const minutes = setsFor(ctx, opt.minutes || block.minutes || 6);
  const stations = opt.stations || [];
  if (!minutes || !stations.length) return;
  const base = { blockId: block.id, blockName: block.name, blockType: 'iftime', iftime: true, trimKind: 'iftime', extraName: opt.name, extraId: opt.id || null };
  const what = stations.length > 1 ? stations.map(st => st.name).join(' / ') : stations[0].name;
  push(ctx, { ...base, kind: 'decision', name: `Extra: ${opt.name}`, seconds: 0,
    cue: `EMOM ${minutes} min: ${what}. Not counted in your time, so do it if you have the time and the energy.` });
  push(ctx, { ...base, kind: 'transition', name: `Set up: ${opt.name}${block.room ? ` (${block.room.toLowerCase()})` : ''}`,
    seconds: block.setupSeconds || ctx.transitionSeconds, countdown: true, confirm: true, cue: block.cue || '' });
  for (let m = 0; m < minutes; m++) {
    const st = stations[m % stations.length];
    push(ctx, { ...base, kind: 'timed', name: `Min ${m + 1} of ${minutes}: ${st.name}`, seconds: 60, countdown: true, emom: true,
      cue: st.cue || block.cue || '', setIndex: m + 1, setCount: minutes });
  }
}

// ---- retest extras (week 12, upper day) ----
function addRetestExtras(ctx, block) {
  push(ctx, { kind: 'set', blockId: 'retest', blockName: 'Retest', blockType: 'straight', name: 'Max strict pull-ups',
    exerciseId: 'max_pullups', setIndex: 1, setCount: 1, retest: true, target: { weight: null, reps: null }, repRange: null,
    effortText: 'One set, as many strict reps as you can', rpeDefault: 10, seconds: 60, cue: '' });
  rest(ctx, { id: 'retest', name: 'Retest', type: 'straight' }, 120);
  push(ctx, { kind: 'set', blockId: 'retest', blockName: 'Retest', blockType: 'straight', name: 'Max unbroken toes-to-bar',
    exerciseId: 'max_t2b', setIndex: 1, setCount: 1, retest: true, target: { weight: null, reps: null }, repRange: null,
    effortText: 'One set, unbroken', rpeDefault: 10, seconds: 60, cue: '' });
}

// ---- trim to fit: returns a new step list and a description of what was cut ----
export function trimToFit({ steps, fromIdx, overBySeconds, rules }) {
  const tr = rules.trim;
  const out = steps.map(s => ({ ...s }));
  const notes = [];
  let saved = 0;
  const remaining = () => out.slice(fromIdx).filter(s => !s.done);

  // 1. rests
  if (tr.order.includes('rests') && saved < overBySeconds) {
    let cut = 0;
    for (const s of remaining()) {
      // v1.27.0: the If time part is not in the time, so shortening its rests saves nothing
      if (s.kind !== 'rest' || s.trimKind == null || s.iftime) continue;
      if (s.seconds <= tr.minRestSeconds) continue;
      const newSec = Math.max(tr.minRestSeconds, Math.round(s.seconds * (1 - tr.restCutFraction) / 5) * 5);
      cut += s.seconds - newSec;
      s.seconds = newSec;
      s.trimmed = true;
    }
    if (cut > 0) { saved += cut; notes.push(`Shortened remaining rests by up to 25% (saves ${Math.round(cut / 60)} min)`); }
  }
  // 2. finisher rounds, last round first, keep minFinisherRounds
  if (tr.order.includes('finisherRounds') && saved < overBySeconds) {
    // v1.11: Engine (EMOM) rounds trim the same way, a round = one pass through its stations
    const roundTypes = ['finisher', 'emom'];
    // v1.38.0 (Cameron, Dec 23, on the Engine: "Yes, I can protect it"): the arm finisher gives its rounds first,
    // though the Engine now comes before it in Lift 2
    const blockIds = roundTypes.flatMap(t => [...new Set(remaining().filter(s => s.blockType === t).map(s => s.blockId))]);
    for (const bid of blockIds) {
      if (saved >= overBySeconds) break;
      const blockSteps = () => out.filter(s => s.blockId === bid && roundTypes.includes(s.blockType) && !s.removed);
      let roundsLeft = Math.max(...blockSteps().map(s => s.roundCount || 1));
      const minRounds = tr.minFinisherRounds;
      while (roundsLeft > minRounds && saved < overBySeconds) {
        const lastRound = roundsLeft;
        const victims = blockSteps().filter(s => s.round === lastRound && s.idx > fromIdx && !s.done);
        if (!victims.length) break;
        let cut = 0;
        victims.forEach(s => { cut += s.seconds; s.removed = true; });
        // the rest step before the removed round carried round = lastRound-1; drop it too
        const priorRest = blockSteps().find(s => s.kind === 'rest' && s.round === lastRound - 1 && s.idx > fromIdx && !s.done);
        if (priorRest) { cut += priorRest.seconds; priorRest.removed = true; }
        saved += cut;
        roundsLeft -= 1;
        const bname = victims[0].blockName;
        notes.push(`Dropped ${bname.toLowerCase()} round ${lastRound} (saves ${Math.round(cut / 60)} min)`);
      }
    }
  }
  // 3. if-time block
  if (tr.order.includes('ifTime') && saved < overBySeconds) {
    const victims = remaining().filter(s => s.iftime && !s.removed && s.idx > fromIdx);
    if (victims.length) {
      let cut = 0;
      victims.forEach(s => { cut += s.seconds; s.removed = true; });
      saved += cut;
      notes.push(`Dropped the if-time block (saves ${Math.round(cut / 60)} min)`);
    }
  }
  const kept = out.filter(s => !s.removed);
  kept.forEach((s, i) => { s.idx = i; });
  const stillOver = overBySeconds - saved;
  if (stillOver > 60) notes.push(`Still about ${Math.round(stillOver / 60)} min over the cap after trimming; the rest is your call.`);
  return { steps: kept, notes, savedSeconds: saved };
}

/**
 * v1.28.0 (Cameron, Dec 4: "Make sure to always offer a trim feature or fast workout feature when I have limited
 * time"): fit what is left after step fromIdx into budgetSeconds, cheapest cut first, and stop as soon as it fits.
 * Order (rules.shortOnTime.order): the optional Extra; shorter rests (accessories by a third, 45 s at least; a rest
 * before a main lift keeps 2 min or more); the stretch moves to home; one finisher round; the Engine to half; the
 * last set of every accessory that has 3 or more (never below 2); the finisher down to one round; the Engine left
 * out. The warm-up, ramp-ups and every main-lift work set always stay. Cut steps are removed (as Trim to fit does),
 * so they are not logged as sets and never judged by progression; since v1.37.0 the record says what was cut
 * (catchup.js cutFrom) and the catch-up list offers it. budgetSeconds 0 gives the fastest
 * version. Returns { steps, notes, savedSeconds, remainingSeconds, fullSeconds, fits }.
 */
export function shortenToFit({ steps, fromIdx = -1, budgetSeconds, rules, plan }) {
  const cfg = rules.shortOnTime || {};
  const out = steps.map(s => ({ ...s }));
  const notes = [];
  const open = i => i > fromIdx && !out[i].removed && !out[i].done && !out[i].skipped;
  const left = () => out.reduce((a, s, i) => a + (open(i) && !s.iftime ? (s.seconds || 0) : 0), 0);
  const full = left();
  const isMain = id => !!(id && plan.exercises[id] && plan.exercises[id].mainLift);
  const r5 = v => Math.round(v / 5) * 5;
  const mins = v => Math.max(1, Math.round(v / 60));
  const started = pred => out.some((s, i) => pred(s) && i <= fromIdx);
  /** the step before position i that is still in the session */
  const prevLive = i => { for (let j = i - 1; j >= 0; j--) if (!out[j].removed) return j; return -1; };
  /** drop a whole part (the stretch, the Engine) and the set-up step that leads into it */
  const dropPart = pred => {
    let first = -1, cut = 0;
    out.forEach((s, i) => { if (pred(s) && open(i)) { if (first < 0) first = i; cut += s.iftime ? 0 : (s.seconds || 0); s.removed = true; } });
    if (first >= 0) {
      const j = prevLive(first);
      if (j >= 0 && open(j) && out[j].kind === 'transition' && !pred(out[j])) { cut += out[j].iftime ? 0 : (out[j].seconds || 0); out[j].removed = true; }
    }
    return cut;
  };
  /** the round counts in a block's names after rounds are dropped ("Rest, round 1 of 2 done", "Min 3 of 6") */
  const renumber = (bid, kind) => {
    const live = out.filter(s => s.blockId === bid && !s.removed);
    if (kind === 'finisher') {
      const n = Math.max(0, ...live.filter(s => s.kind === 'set' && s.round).map(s => s.round));
      live.forEach(s => {
        if (s.round == null) return;
        s.roundCount = n; if (s.kind === 'set') s.setCount = n;
        if (s.kind === 'rest' && s.name) s.name = s.name.replace(/ of \d+ done$/, ` of ${n} done`);
      });
    } else {
      const mins2 = live.filter(s => s.kind === 'timed' && s.round != null);
      const rounds = Math.max(0, ...mins2.map(s => s.round));
      mins2.forEach((s, k) => { s.setCount = mins2.length; s.roundCount = rounds; s.name = s.name.replace(/^Min (\d+) of \d+:/, `Min $1 of ${mins2.length}:`); });
    }
  };
  /** one round off the end of every finisher that has more than `keep` left; returns seconds saved */
  const finisherRound = keep => {
    let cut = 0;
    const ids = [...new Set(out.filter((s, i) => open(i) && s.blockType === 'finisher' && s.kind === 'set').map(s => s.blockId))];
    for (const bid of ids) {
      const sets = out.filter(s => s.blockId === bid && s.kind === 'set' && s.round && !s.removed);
      const last = Math.max(...sets.map(s => s.round));
      if (last <= keep) continue;
      const round = out.map((s, i) => [s, i]).filter(([s]) => s.blockId === bid && s.round === last && !s.removed && s.kind !== 'rest');
      if (!round.length || round.some(([, i]) => !open(i))) continue;   // that round has started
      round.forEach(([s]) => { cut += s.seconds || 0; s.removed = true; });
      const restI = out.findIndex((s, i) => s.blockId === bid && s.kind === 'rest' && s.round === last - 1 && open(i));
      if (restI >= 0) { cut += out[restI].seconds || 0; out[restI].removed = true; }
      renumber(bid, 'finisher');
      const now = last - 1;
      notes.push({ kind: 'finisher', text: `${out.find(s => s.blockId === bid).blockName || 'Finisher'}: ${now} ${now === 1 ? 'round' : 'rounds'} instead of ${last}`, cut });
    }
    return cut;
  };
  const emomIds = () => [...new Set(out.filter((s, i) => open(i) && s.blockType === 'emom' && s.kind === 'timed' && s.round != null && !s.iftime).map(s => s.blockId))];

  const levels = {
    extra: () => {
      if (out.some((s, i) => s.iftime && i <= fromIdx)) return;   // he is in it
      if (out.some((s, i) => s.iftime && open(i))) { dropPart(s => s.iftime); notes.push({ kind: 'extra', text: 'Extra left out (it was not in your time anyway)', cut: 0 }); }
    },
    rests: () => {
      let cut = 0, main = false;
      out.forEach((s, i) => {
        if (!open(i) || s.kind !== 'rest' || s.trimKind == null || s.iftime || s.blockType === 'warmup') return;
        let nxt = null;
        for (let j = i + 1; j < out.length; j++) { if (out[j].removed) continue; if (out[j].kind === 'set') { nxt = out[j]; break; } if (out[j].kind !== 'rest' && out[j].kind !== 'transition') break; }
        const setup = s.setupSeconds || 0;
        const restPart = (s.seconds || 0) - setup;
        const isM = !!(nxt && isMain(nxt.exerciseId));
        const floor = isM ? (cfg.mainRestFloorSeconds || 120) : (cfg.minRestSeconds || 45);
        const frac = isM ? (cfg.mainRestCutFraction || 0.25) : (cfg.restCutFraction || 0.33);
        const want = Math.max(floor, r5(restPart * (1 - frac)));
        if (want >= restPart) return;
        cut += restPart - want; s.seconds = want + setup; s.trimmed = true;
        if (isM) main = true;
      });
      if (cut > 0) notes.push({ kind: 'rests', text: main ? 'Shorter rests: accessories cut by a third, main lifts keep 2 min or more' : 'Shorter rests on the accessories (main lifts keep theirs)', cut });
    },
    stretch: () => {
      if (started(s => s.blockType === 'stretch' && s.kind === 'stretch')) return;
      const cut = dropPart(s => s.blockType === 'stretch');
      if (cut > 0) notes.push({ kind: 'stretch', text: `Stretch moved to later: do the ${mins(cut)} min at home tonight`, cut });
    },
    finisherRound: () => { finisherRound(Math.max(cfg.minFinisherRounds || 1, 2)); },
    engineHalf: () => {
      for (const bid of emomIds()) {
        const all = out.filter(s => s.blockId === bid && s.kind === 'timed' && s.round != null && !s.removed);
        const rounds = Math.max(...all.map(s => s.round));
        const keep = Math.max(1, Math.ceil(rounds * (cfg.engineKeepFraction || 0.5)));
        if (keep >= rounds) continue;
        let cut = 0;
        out.forEach((s, i) => { if (s.blockId === bid && s.kind === 'timed' && s.round > keep && open(i)) { cut += s.seconds || 0; s.removed = true; } });
        if (!cut) continue;
        const was = all.length;
        renumber(bid, 'emom');
        const now = out.filter(s => s.blockId === bid && s.kind === 'timed' && s.round != null && !s.removed).length;
        notes.push({ kind: 'engine', text: `${all[0].blockName || 'Engine'}: ${now} min instead of ${was}`, cut });
      }
    },
    accessorySets: () => {
      const minSets = cfg.accessoryMinSets || 2;
      const groups = {};
      out.forEach((s, i) => {
        if (s.removed || s.kind !== 'set' || s.ramp || s.baseline || s.retest || !s.exerciseId || isMain(s.exerciseId)) return;
        if (!['straight', 'superset'].includes(s.blockType)) return;
        (groups[`${s.blockId}|${s.exerciseId}`] = groups[`${s.blockId}|${s.exerciseId}`] || []).push(i);
      });
      // the second lift of a superset first, so each removed set takes the rest in front of it
      const order = Object.values(groups).sort((a, b) => b[b.length - 1] - a[a.length - 1]);
      let cut = 0; const names = [], counts = [];
      for (const idxs of order) {
        if (idxs.length <= minSets) continue;
        const i = idxs[idxs.length - 1];
        const j = prevLive(i);
        if (!open(i) || j < 0 || !open(j)) continue;   // its set or the rest before it is under way
        cut += out[i].seconds || 0; out[i].removed = true;
        if (out[j].kind === 'rest' && !(out[j].setupSeconds > 0)) { cut += out[j].seconds || 0; out[j].removed = true; }
        const n = idxs.length - 1;
        idxs.slice(0, -1).forEach(k => { out[k].setCount = n; });
        names.push([i, out[i].name]); counts.push(n);
      }
      const same = counts.every(c => c === counts[0]);
      if (cut > 0) notes.push({ kind: 'accessories', text: `${names.sort((x, y) => x[0] - y[0]).map(x => x[1]).join(', ')}: ${same ? `${counts[0]} sets instead of ${counts[0] + 1}` : 'one set fewer each'}`, cut });
    },
    finisherRounds: () => { while (finisherRound(cfg.minFinisherRounds || 1) > 0 && left() > budgetSeconds) { /* one round at a time */ } },
    engine: () => {
      for (const bid of emomIds()) {
        if (started(s => s.blockId === bid && s.kind === 'timed' && s.round != null)) continue;
        let cut = dropPart(s => s.blockId === bid && s.kind === 'timed' && s.round != null);
        if (!cut) continue;
        const name = out.find(s => s.blockId === bid).blockName || 'Engine';
        // v1.38.0: the Engine is no longer last, so the set-up out of it (for the incline press) goes to the block before
        out.forEach((s, i) => { const j = prevLive(i); if (s.blockId === bid && s.kind === 'transition' && open(i) && j >= 0) Object.assign(s, { blockId: out[j].blockId, blockName: out[j].blockName, blockType: out[j].blockType }); });
        // one line for it: "left out" takes the place of "6 min instead of 12"
        const half = notes.findIndex(n => n.kind === 'engine' && n.text.startsWith(`${name}:`));
        if (half >= 0) { cut += notes[half].cut; notes.splice(half, 1); }
        notes.push({ kind: 'engine', text: `${name} left out today`, cut });
      }
    }
  };
  const order = cfg.order || ['extra', 'rests', 'stretch', 'finisherRound', 'engineHalf', 'accessorySets', 'finisherRounds', 'engine'];
  if (full > budgetSeconds) {
    for (const k of order) {
      if (k !== 'extra' && left() <= budgetSeconds) break;
      if (levels[k]) levels[k]();
    }
  }
  const kept = out.filter(s => !s.removed);
  kept.forEach((s, i) => { s.idx = i; });
  const remaining = left();
  // two rounds dropped from one finisher read as one line
  const merged = [];
  for (const n of notes) {
    const prev = merged.find(m => m.kind === n.kind && m.kind === 'finisher' && m.text.split(':')[0] === n.text.split(':')[0]);
    if (prev) { prev.text = `${n.text.split(' instead of ')[0]} instead of ${prev.text.split(' instead of ')[1]}`; prev.cut += n.cut; } else merged.push({ ...n });
  }
  return {
    steps: kept, notes: merged.map(n => (n.cut >= 60 ? `${n.text} (saves ${mins(n.cut)} min)` : n.text)),
    savedSeconds: full - remaining, remainingSeconds: remaining, fullSeconds: full, fits: remaining <= budgetSeconds
  };
}

/**
 * v1.28.0: the shorter versions to offer, longest first, each labelled with the minutes it takes: a try every 5 min
 * between the full time and the fastest (rules.shortOnTime.stepMinutes), the same result shown once, at most
 * maxChoices of them, then the fastest. nowSeconds = what is left of the step under way (it can't be cut).
 * Returns [{ minutes, fastest, res }] (res from shortenToFit), empty when there is less than 2 min to gain.
 */
export function shortOptions({ steps, fromIdx = -1, rules, plan, nowSeconds = 0 }) {
  const cfg = rules.shortOnTime || {};
  const step = cfg.stepMinutes || 5, max = cfg.maxChoices || 4;
  const fast = shortenToFit({ steps, fromIdx, budgetSeconds: 0, rules, plan });
  const full = fast.fullSeconds + nowSeconds, fastest = fast.remainingSeconds + nowSeconds;
  if (full - fastest < 120) return [];
  const fastMin = Math.round(fastest / 60);
  const out = [], seen = new Set();
  for (let m = Math.floor((full / 60 - 1) / step) * step; m * 60 > fastest && out.length < max; m -= step) {
    const res = shortenToFit({ steps, fromIdx, budgetSeconds: m * 60 - nowSeconds, rules, plan });
    const mins = Math.round((res.remainingSeconds + nowSeconds) / 60);
    if (seen.has(mins) || mins <= fastMin || full / 60 - mins < 2) continue;
    seen.add(mins); out.push({ minutes: mins, fastest: false, res });
  }
  out.push({ minutes: fastMin, fastest: true, res: fast });
  return out;
}

/**
 * lastResults(sessions) -> { exerciseId: { date, week, sessionName, sets: [{ weight, reps, rpe }], topSet, target } }
 * The most recent session's work sets per exercise (ramp-ups and skipped sets excluded). sessions newest first.
 */
export function lastResults(sessions) {
  const out = {};
  for (const s of sessions || []) {
    for (const set of s.sets || []) {
      if (set.ramp || !set.done || set.skipped || !set.exerciseId) continue;
      if (!out[set.exerciseId]) out[set.exerciseId] = { date: s.date, week: s.week != null ? s.week : null, sessionName: s.sessionName, sets: [], topSet: null, target: null };
      const o = out[set.exerciseId];
      if (o.date !== s.date) continue;
      // v1.35.0: the first work set's ask, for the last-week line's arrow (as the Plan tab's vsLast reads it)
      if (!o.target && set.target && !set.baseline && !set.retest) o.target = { weight: set.target.weight != null ? set.target.weight : null, reps: set.target.reps != null ? set.target.reps : null };
      if (set.baseline || set.retest) o.topSet = { weight: set.weight, reps: set.reps, rpe: set.rpe };
      else o.sets.push({ weight: set.weight, reps: set.reps, rpe: set.rpe, ...(set.height != null ? { height: set.height } : {}) });
    }
  }
  return out;
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/**
 * v1.35.0 (Cameron, Dec 14: "I want to see last week lift on the screen (make it small somewhere) to show when I am
 * increasing"): the line under a set that says what he did last time and how today's ask compares. last = one entry
 * of lastResults; step = the set; week = this session's plan week. The arrow reads as the Plan tab's last-week line
 * (lift-goal.js vsLast): today's weight against the weight he lifted on most sets last time, then today's reps
 * against last time's ask, holds by their seconds.
 * Returns { label: 'Last week' | 'Monday' | 'Week 3', text: '95 lb × 5, 6, 6, 5', rating, dir: up|down|same|null,
 * change: '5 lb' | '1 rep' | '5 s' | '' } or null (a ramp-up, a baseline, nothing logged before).
 */
export function lastWeekLine(last, step, week) {
  if (!last || !step || step.ramp || step.baseline || step.retest) return null;
  const sets = last.sets && last.sets.length ? last.sets : (last.topSet ? [last.topSet] : []);
  if (!sets.length) return null;
  const hold = !!step.holdSeconds;
  const label = last.week != null && week != null && week - last.week === 1 ? 'Last week'
    : (last.week != null && week != null && last.week === week && last.date ? WEEKDAYS[new Date(`${last.date}T12:00:00`).getDay()]
      : (last.week != null ? `Week ${last.week}` : 'Last time'));
  const reps = sets.map(x => (x.reps == null ? '?' : x.reps));
  const ws = sets.map(x => x.weight);
  const fw = fmtWeight;
  let text;
  if (hold) text = `${reps.join(', ')} s`;
  else if (ws.every(w => w == null)) text = `${reps.join(', ')} reps`;
  else if (ws.every(w => w === ws[0])) text = `${fw(ws[0])} lb × ${reps.join(', ')}`;
  else {
    // weights that changed part-way, in runs: "165 × 2, 2 / 175 × 2, 3"
    const runs = [];
    sets.forEach(x => { const w = x.weight != null ? fw(x.weight) : 'bw'; const r = x.reps == null ? '?' : x.reps; const lastRun = runs[runs.length - 1]; if (lastRun && lastRun.w === w) lastRun.r.push(r); else runs.push({ w, r: [r] }); });
    text = runs.map(x => `${x.w} × ${x.r.join(', ')}`).join(' / ');
  }
  const out = { label, text, dir: null, change: '' };
  const say = (a, z, unit) => { if (a == null || z == null) return false; out.dir = a === z ? 'same' : (a > z ? 'up' : 'down'); out.change = a === z ? '' : `${fw(Math.abs(a - z))} ${unit(Math.abs(a - z))}`; return true; };
  const t = step.target || {};
  // v1.38.0: box jumps compare heights, last time's last set against today's box
  const hs = sets.map(x => x.height).filter(h => h != null);
  if (t.height != null && hs.length) { out.text = `${fw(hs[hs.length - 1])} in × ${reps.join(', ')}`; say(t.height, hs[hs.length - 1], () => 'in'); return out; }
  if (hold) { say(step.holdSeconds || t.reps, last.target && last.target.reps != null ? last.target.reps : Math.max(...sets.map(x => x.reps || 0)), () => 's'); return out; }
  // the weight he lifted on most sets (a tie keeps the weight asked, else the lighter), as vsLast
  const count = new Map(); ws.filter(w => w != null).forEach(w => count.set(w, (count.get(w) || 0) + 1));
  const top = Math.max(0, ...count.values());
  const modes = [...count].filter(([, c]) => c === top).map(([w]) => w);
  const asked = last.target && last.target.weight != null ? last.target.weight : null;
  const used = modes.length === 1 ? modes[0] : (asked != null && modes.includes(asked) ? asked : (modes.length ? Math.min(...modes) : null));
  if (t.weight != null && used != null && t.weight !== used) { say(t.weight, used, () => 'lb'); return out; }
  const wasReps = last.target && last.target.reps != null ? last.target.reps : sets[0].reps;
  if (t.reps != null && wasReps != null && t.reps !== wasReps) { say(t.reps, wasReps, n => (n === 1 ? 'rep' : 'reps')); return out; }
  if (t.weight == null && used == null && t.reps == null) return out;
  out.dir = 'same';
  return out;
}

// Projected remaining seconds from a step index (skipping done/removed). v1.27.0: the If time part counts only once
// he has said he will do it (withExtra).
export function remainingSeconds(steps, fromIdx, withExtra = false) {
  return steps.slice(fromIdx).reduce((a, s) => a + (s.done || s.skipped || (s.iftime && !withExtra) ? 0 : (s.seconds || 0)), 0);
}

/**
 * v1.18.13 (Cameron, Nov 25: "if I skip stretching it still count as a workout"): is any training left from step
 * fromIdx on? Sets and timed work (holds, drills, Engine minutes) count; the stretch block, rests, set-up steps and
 * the optional If time part do not. When nothing is left, ending the session saves it as complete.
 */
export function workLeft(steps, fromIdx = 0) {
  return (steps || []).some((s, i) => i >= fromIdx && !s.done && !s.skipped && !s.iftime &&
    (s.kind === 'set' || s.kind === 'timed') && s.blockType !== 'stretch');
}

/** v1.18.13: the stretch block has steps that were not done (skipped, or left when the session ended). */
export function stretchMissed(steps) {
  return (steps || []).some(s => s.blockType === 'stretch' && s.kind === 'stretch' && (!s.done || s.skipped));
}
