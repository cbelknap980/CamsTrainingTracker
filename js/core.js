// core.js (v1.31.0, rebuilt in v1.34.0) - the home core session's rules, with no screen in them (core-view.js draws it). Cameron, Dec 12:
// "lets notionally plan for abs to be done on thursday but this one can float if needed ... Confrim we have a
// progression plan for this." The session is data (data/core.json): three versions that take turns by week, each move
// on a ladder of harder versions. This file picks the week's version, turns it into steps for the timer, and works
// out what the next session asks for from how this one went.
//
// v1.34.0 (Cameron, Dec 13: "too much breaks and downtime ... high-tempo back to back workouts, limited rest ...
// Should function similar to workout app where I start it and it goes"): there are no rest steps any more. Every step
// is work with a short count before it (`ready`), every step has a clock, and the timer moves on by itself.
//
// What is kept on the phone (the `core` entry): { gear: { wheel, weight }, slots: { ladder: { level, target, short } },
// carryLb, log: [record...], tests: [{ date, week, plank, sideLeft, sideRight }] }. A slot is where a ladder stands:
// its level (from 1), the reps or seconds it asks for, and how many sessions running fell short.

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const copy = x => JSON.parse(JSON.stringify(x));
const RPE_KEY = rpe => (rpe == null ? 'unrated' : rpe <= 6.9 ? 'easy' : rpe <= 8.4 ? 'solid' : rpe <= 9.4 ? 'hard' : 'maxed');

export const emptyCore = () => ({ gear: {}, slots: {}, carryLb: null, log: [], tests: [] });
export const withDefaults = s => ({ ...emptyCore(), ...(s || {}) });

/**
 * The state brought up to the session data it is used with. When data/core.json changes a ladder's moves (2.0 took
 * the plank walkouts off the front ladder and re-timed the circuit), a level kept from the old ladder would point at
 * a different move, so those ladders go back to their start. Everything else he earned stays.
 */
export function migrate(core, state) {
  const st = withDefaults(state);
  if (st.v === core.coreVersion) return st;
  const out = copy(st);
  (core.resetOnUpgrade || []).forEach(id => { delete out.slots[id]; });
  out.v = core.coreVersion;
  return out;
}

/** Is the session on the plan this week? It starts in its first week and carries on after week 12. */
export const coreActive = (core, week) => week >= core.weeks[0];

/** A, B or C for a week: they take turns from rotationStartWeek. */
export function versionForWeek(core, week) {
  const n = core.rotation.length;
  return core.rotation[(((week - core.rotationStartWeek) % n) + n) % n];
}
export const isLightWeek = (core, week) => (core.lightWeeks || []).includes(week);

/** The record of this week's session, if one is saved (the latest when there are two). */
export function doneInWeek(state, week) {
  return (withDefaults(state).log || []).filter(r => r.week === week).sort((a, b) => (b.endedAt || 0) - (a.endedAt || 0))[0] || null;
}

/** Plank tests are due at the first session and in the test weeks (once each). */
export function testDue(core, state, week) {
  const tests = withDefaults(state).tests || [];
  if (!tests.length) return true;
  return (core.testWeeks || []).includes(week) && !tests.some(t => t.week === week);
}

/** The date of the planned day in a week (week 1 starts on startDate, a Monday). */
export function plannedDate(core, startDate, week) {
  const [y, m, d] = startDate.split('-').map(Number);
  const mon = new Date(y, m - 1, d + (week - 1) * 7);
  mon.setDate(mon.getDate() + ((core.plannedDow + 6) % 7));
  return mon;
}

// ---- ladders ----
const startLevel = (ladder, gear) => {
  for (const [k, v] of Object.entries(ladder.start || {})) if (k !== 'else' && gear && gear[k]) return v;
  return (ladder.start && ladder.start.else) || 1;
};
/** A level as it is done today: with the gear it needs, or its stand-in without. */
function entryOf(lv, gear) {
  if (lv.needs && !(gear && gear[lv.needs]) && lv.else) return { ...lv.else, alt: true, needs: lv.needs };
  const { else: _drop, ...rest } = lv;
  return rest;
}
const rangeOf = e => e.reps || e.seconds || null;
const unitOf = e => (e.holds ? 'holds' : e.reps ? 'reps' : e.seconds ? 's' : e.workSeconds ? 's' : null);

/**
 * Where a ladder stands: { ladderId, ladder, level, max, entry, unit, range, target, weightLb }. opts.offset and
 * opts.maxLevel are for the circuit, which uses the side ladder one level down.
 */
export function resolve(core, state, ladderId, opts = {}) {
  const st = withDefaults(state);
  const ladder = core.ladders[ladderId];
  const slot = st.slots[ladderId] || {};
  const max = Math.min(ladder.levels.length, opts.maxLevel || ladder.levels.length);
  const level = clamp((slot.level || startLevel(ladder, st.gear)) + (opts.offset || 0), 1, max);
  const entry = entryOf(ladder.levels[level - 1], st.gear);
  const range = rangeOf(entry);
  const unit = unitOf(entry);
  let target = null;
  if (entry.workSeconds) target = entry.workSeconds;
  // a ladder nobody has done yet can start above the bottom of its range (startTarget); a level reached later starts at the bottom
  else if (range) target = clamp(opts.offset ? range[0] : slot.target != null ? slot.target : slot.level == null && ladder.startTarget ? ladder.startTarget : range[0], range[0], range[1]);
  const weightLb = entry.loaded ? (st.carryLb || core.carry.startLb) : (entry.weightLb || null);
  return { ladderId, ladder, level, max, entry, unit, range, target, weightLb, short: slot.short || 0 };
}

/** "3 × 10", "3 × 25 s a side", "4, 3, 2 a side, 10 s holds", "up to 60 s". */
export function doseText(r, rounds) {
  const e = r.entry;
  const side = e.perSide ? ' a side' : '';
  if (e.holds) return `${e.holds.slice(0, rounds || e.holds.length).join(', ')}${side}, ${e.holdSeconds} s holds`;
  if (e.upTo) return e.total ? `${r.target} s in all` : `up to ${r.target} s`;
  if (r.unit === 'reps') return `${rounds ? rounds + ' × ' : ''}${r.target}${side}${e.holdSeconds ? `, ${e.holdSeconds} s holds` : ''}`;
  if (e.loaded) return `${rounds ? rounds + ' × ' : ''}${r.target} s a hand, ${r.weightLb} lb`;
  return `${rounds ? rounds + ' × ' : ''}${r.target} s${side}`;
}

// ---- the session as steps ----
const repSeconds = (core, moveId) => ((core.moves[moveId] || {}).repSeconds || core.timing.secondsPerRep);

/**
 * The session for a version: { version, name, items, steps, seconds, flexionReps }.
 * opts: { version, light, short, test }. items are the moves that progress (one per ladder). steps are what the timer
 * walks through, all of them work: { kind: 'work', mode: 'timed' | 'reps' | 'test', move, section, ready, seconds, ... }.
 * `ready` is the count before the step (10 s to change moves, 5 s to switch sides, 20 s before a new block) and
 * `seconds` is how long the step runs: a hold's time, or the time a set of reps gets (reps x seconds a rep). Only a
 * plank test has no end of its own.
 */
export function buildSession(core, state, opts) {
  const st = withDefaults(state);
  const v = core.versions[opts.version];
  const T = core.timing;
  const steps = [], items = [];
  const rounds = n => (opts.light ? Math.ceil(n / 2) : n);
  let gap = T.readySeconds, gapLabel = null;   // the count before the next step, and what it is called
  const work = x => {
    const ready = x.second ? T.switchSeconds : gap;
    steps.push({ kind: 'work', ...x, ready, readyLabel: x.second ? null : gapLabel, est: Math.round(ready + (x.mode === 'test' ? 100 : x.seconds)) });
    gap = T.changeSeconds; gapLabel = null;
  };
  const pause = (seconds, label) => { gap = Math.max(gapLabel ? gap : 0, seconds); gapLabel = label; };
  const timed = (x, seconds) => {
    if (x.perSide) {
      work({ ...x, mode: 'timed', seconds, side: 'left' });
      work({ ...x, mode: 'timed', seconds, side: 'right', second: true });
    } else work({ ...x, mode: 'timed', seconds });
  };

  // warm-up: the same three moves every time, 5 s apart
  core.warmup.forEach(w => {
    work({ mode: 'reps', move: w.move, section: 'Warm-up', reps: w.reps, perSide: !!w.perSide, big: `${w.reps}${w.perSide ? ' a side' : ''}`, warmup: true,
      seconds: w.reps * (w.perSide ? 2 : 1) * T.warmupSecondsPerRep });
    gap = T.warmupChangeSeconds;
  });

  // plank tests, on the days they are due, before the work. They are the only steps that wait for a tap.
  if (opts.test) {
    core.tests.items.forEach((t, i) => {
      if (i === 0) pause(T.changeSeconds, 'Plank tests');
      work({ mode: 'test', move: t.move, section: 'Plank tests', testId: t.id, side: t.side || null, title: t.name });
      const lastTest = i === core.tests.items.length - 1;
      pause(lastTest ? T.afterTestsSeconds : T.testRestSeconds, lastTest ? 'Rest, then the session' : 'Rest before the next test');
    });
  }

  const addItem = (r, n, extra = {}) => {
    items.push({ ladderId: r.ladderId, name: r.ladder.name, level: r.level, move: r.entry.move || null, unit: r.unit, target: r.target, range: r.range, rounds: n, perSide: !!r.entry.perSide, weightLb: r.weightLb, flexion: !!r.ladder.flexion, done: [], rpe: null, ...extra });
    return items.length - 1;
  };
  const doItem = (r, idx, round, n, section) => {
    const e = r.entry;
    const base = { move: e.move, section, item: idx, round, rounds: n, perSide: !!e.perSide, tempo: e.tempo || null, weightLb: r.weightLb };
    const sides = e.perSide ? 2 : 1;
    if (e.holds || (r.unit === 'reps' && e.holdSeconds)) {
      // reps that are short holds: a beep every `pace` seconds says when to switch
      const reps = e.holds ? e.holds[round - 1] : r.target;
      const pace = e.holdSeconds + T.paceGapSeconds;
      work({ ...base, mode: 'reps', reps, big: `${reps}${e.perSide ? ' a side' : ''}`, note: `${e.holdSeconds} s holds`, pace, seconds: reps * sides * pace });
    } else if (r.unit === 'reps') {
      work({ ...base, mode: 'reps', reps: r.target, big: `${r.target}${e.perSide ? ' a side' : ''}`, note: null, seconds: r.target * sides * repSeconds(core, e.move) });
    } else timed({ ...base, upTo: !!e.upTo, total: !!e.total }, r.target);
  };

  if (v.pairs) {
    const pairs = opts.short ? v.pairs.slice(0, 1) : v.pairs;
    pairs.forEach((p, pi) => {
      const n = rounds(p.rounds);
      const section = pairs.length > 1 ? `Block ${pi + 1} of ${pairs.length}` : 'Block 1';
      const rs = p.items.map(it => resolve(core, st, it.ladder));
      const idx = rs.map(r => addItem(r, n));
      pause(T.blockSeconds, section);
      for (let round = 1; round <= n; round++) rs.forEach((r, i) => doItem(r, idx[i], round, n, section));
    });
    // the finisher is left out on a test day (the tests are the long holds)
    if (v.finisher && !opts.test) {
      const r = resolve(core, st, v.finisher.ladder);
      const idx = addItem(r, 1, { finisher: true });
      pause(T.blockSeconds, 'Finisher');
      doItem(r, idx, 1, 1, 'Finisher');
    }
  }
  if (v.circuit) {
    const c = v.circuit;
    const r = resolve(core, st, c.ladder);
    const n = opts.short ? 2 : rounds(c.rounds);
    const workS = r.entry.workSeconds, sw = r.entry.switchSeconds;
    const idx = addItem(r, n, { name: 'Circuit', circuit: true, switchSeconds: sw });
    for (let round = 1; round <= n; round++) {
      pause(round === 1 ? T.blockSeconds : c.roundRestSeconds, `Round ${round} of ${n}`);
      c.stations.forEach((s, si) => {
        const move = s.move || resolve(core, st, s.ladder, { offset: s.offset, maxLevel: s.maxLevel }).entry.move;
        if (si > 0) gap = sw;
        work({ mode: 'timed', move, section: `Round ${round} of ${n}`, seconds: workS, side: s.side || null, station: si + 1, stations: c.stations.length,
          cue: s.cue || null, item: si === c.stations.length - 1 ? idx : null, round, rounds: n, circuit: true });
      });
    }
  }
  const flexionReps = items.filter(i => i.flexion && i.unit === 'reps').reduce((a, i) => a + i.target * i.rounds, 0);
  const seconds = steps.reduce((a, s) => a + s.est, 0);
  return { coreVersion: core.coreVersion, version: opts.version, name: v.name, light: !!opts.light, short: !!opts.short, test: !!opts.test, items, steps, seconds,
    workSeconds: steps.reduce((a, s) => a + (s.est - s.ready), 0), flexionReps };
}

// ---- what the next session asks for ----
const moveName = (core, id) => (core.moves[id] ? core.moves[id].name : id);
const unitWord = (unit, n) => (unit === 'reps' ? (n === 1 ? 'rep' : 'reps') : 's');

/** Crunch-type reps a version would ask for with `slots` as they stand (rounds from the version's pairs). */
function flexionTotal(core, state, version) {
  const v = core.versions[version];
  let total = 0;
  (v.pairs || []).forEach(p => p.items.forEach(it => {
    const r = resolve(core, state, it.ladder);
    if (r.ladder.flexion && r.unit === 'reps') total += r.target * p.rounds;
  }));
  return total;
}

/**
 * The slots after a session: { state, changes: [{ ladderId, name, kind: 'up' | 'level' | 'down' | 'same', text }] }.
 * `state` is the state BEFORE the session (the record keeps a copy of its slots), so a rating changed later works
 * the session out again from the same start. Nothing here touches the log.
 */
export function applyResult(core, state, record) {
  const st = copy(withDefaults(state));
  const P = core.progress;
  const changes = [];
  const say = (it, kind, text) => changes.push({ ladderId: it.ladderId, name: it.name, kind, text });
  if (record.light) return { state: st, changes: [{ ladderId: null, name: 'Light week', kind: 'same', text: 'Light week: 2 rounds instead of 3, and every target stays where it was.' }] };

  for (const it of record.items || []) {
    const ladder = core.ladders[it.ladderId];
    if (!ladder) continue;
    const before = resolve(core, st, it.ladderId);
    const slot = st.slots[it.ladderId] = { level: before.level, target: before.target, short: before.short };
    const key = RPE_KEY(it.rpe);
    const done = it.done || [];
    const finished = done.length >= it.rounds;
    const label = moveName(core, it.move);

    // the circuit: one rating for the whole thing; longer work and shorter changeovers after an Easy or Solid day
    if (it.circuit) {
      if (finished && P.repStep[key] >= 2 && before.level < before.max) {
        slot.level = before.level + 1;
        const nx = ladder.levels[slot.level - 1];
        slot.target = nx.workSeconds;
        say(it, 'up', `Circuit: ${nx.workSeconds} s of work and ${nx.switchSeconds} s to change over next time (was ${before.entry.workSeconds} and ${before.entry.switchSeconds}).`);
      } else say(it, 'same', !finished ? 'Circuit: not every round done, so the same again next time.' : before.level >= before.max ? `Circuit: at the top (${before.entry.workSeconds} s of work, ${before.entry.switchSeconds} s to change over). Same again.` : `Circuit: rated ${key === 'hard' ? 'Hard' : 'Maxed'}, so the same again next time.`);
      continue;
    }
    // a carry with a weight: the time stays, the weight goes up
    if (before.entry.loaded) {
      if (finished && P.repStep[key] >= 2) {
        st.carryLb = (st.carryLb || core.carry.startLb) + core.carry.stepLb;
        say(it, 'up', `${label}: ${st.carryLb} lb next time (was ${st.carryLb - core.carry.stepLb}).`);
      } else say(it, 'same', `${label}: ${st.carryLb || core.carry.startLb} lb again.`);
      continue;
    }
    // bird dog: the holds are fixed per level, so a good day moves up a level
    if (before.entry.holds) {
      if (finished && P.repStep[key] >= 2 && before.level < before.max) {
        slot.level = before.level + 1;
        say(it, 'level', `${label}: ${ladder.levels[slot.level - 1].holds.join(', ')} holds a side next time (was ${before.entry.holds.join(', ')}).`);
      } else say(it, 'same', `${label}: ${before.entry.holds.join(', ')} holds a side again.`);
      continue;
    }
    if (!before.range) continue;
    const [lo, hi] = before.range;
    const unit = before.unit;
    const made = finished && done.every(d => d >= it.target);
    const low = done.length ? Math.min(...done) : null;
    if (!made) {
      // short of the bottom of the range twice running: down a level. An unfinished session (rounds missing) is not a miss.
      const shortOfRange = low != null && low < lo;
      slot.short = shortOfRange ? before.short + 1 : 0;
      if (slot.short >= P.shortRunsDown && before.level > 1) {
        slot.level = before.level - 1; slot.short = 0;
        const dn = entryOf(ladder.levels[slot.level - 1], st.gear), r = rangeOf(dn);
        slot.target = r ? Math.round((r[0] + r[1]) / 2) : null;
        say(it, 'down', `${it.name}: down a level to ${moveName(core, dn.move)}, ${slot.target} ${unitWord(unitOf(dn), slot.target)}${dn.perSide ? ' a side' : ''}. Two sessions short of ${lo}.`);
      } else say(it, 'same', `${label}: ${it.target} ${unitWord(unit, it.target)} again${done.length && low < it.target ? ` (you got ${low})` : ''}.`);
      continue;
    }
    slot.short = 0;
    // rated Easy: the move itself gets harder (v1.34.0, "Overall too easy too. Increase intensity.")
    if (P.easyLevelUp && key === 'easy' && before.level < before.max) {
      slot.level = before.level + 1;
      const up = entryOf(ladder.levels[slot.level - 1], st.gear), r = rangeOf(up);
      slot.target = r ? r[0] : null;
      say(it, 'level', `${it.name}: rated Easy, so up a level to ${moveName(core, up.move)}, ${slot.target} ${unitWord(unitOf(up), slot.target)}${up.perSide ? ' a side' : ''}${up.weightLb ? `, ${up.weightLb} lb` : ''}.`);
      continue;
    }
    const stepTable = it.finisher ? P.finisherStep : unit === 'reps' ? P.repStep : P.secondStep;
    const step = stepTable[key];
    // beating the target counts: the next one starts from what he did (reps only; a hold ends on its timer)
    const base = unit === 'reps' || it.finisher ? Math.max(it.target, low) : it.target;
    let next = step === 0 ? it.target : base + step;
    // crunch-type reps stay under the cap for the session: past it, the move gets harder instead of longer
    let capped = false;
    if (ladder.flexion && unit === 'reps') {
      const totalWith = t => { const trial = copy(st); trial.slots[it.ladderId] = { ...slot, target: Math.min(t, hi) }; return flexionTotal(core, trial, record.version); };
      while (next > it.target && totalWith(next) > core.flexionCapReps) { next -= 1; capped = true; }
    }
    if ((next > hi || (capped && next <= it.target)) && before.level < before.max) {
      slot.level = before.level + 1;
      const up = entryOf(ladder.levels[slot.level - 1], st.gear), r = rangeOf(up);
      slot.target = r ? r[0] : null;
      say(it, 'level', `${it.name}: up a level to ${moveName(core, up.move)}, ${slot.target} ${unitWord(unitOf(up), slot.target)}${up.perSide ? ' a side' : ''}${up.weightLb ? `, ${up.weightLb} lb` : ''}.`);
    } else {
      slot.target = clamp(next, lo, hi);
      if (slot.target > it.target) say(it, 'up', `${label}: ${slot.target} ${unitWord(unit, slot.target)}${it.perSide ? ' a side' : ''} next time (was ${it.target}).`);
      else say(it, 'same', `${label}: ${it.target} ${unitWord(unit, it.target)} again${step === 0 ? ' (rated Maxed)' : slot.target >= hi ? ' (top of the ladder)' : ''}.`);
    }
  }
  return { state: st, changes };
}

/** Save a finished session into the state: the record joins the log, tests join the tests, the slots move on. */
export function commitSession(core, state, record) {
  const st = copy(withDefaults(state));
  const before = { slots: copy(st.slots), carryLb: st.carryLb };
  const rec = { ...copy(record), before };
  const out = applyResult(core, st, rec);
  const next = out.state;
  rec.changes = out.changes;
  next.log = [rec, ...(st.log || []).filter(r => r.id !== rec.id)];
  if (rec.tests && Object.keys(rec.tests).length) next.tests = [{ date: rec.date, week: rec.week, ...rec.tests }, ...(st.tests || []).filter(t => !(t.date === rec.date && t.week === rec.week))];
  return { state: next, record: rec, changes: out.changes };
}

/** A rating changed after the save: work the session out again from where it started. Only the latest session can. */
export function rerate(core, state, recordId, ratings) {
  const st = copy(withDefaults(state));
  const rec = st.log.find(r => r.id === recordId);
  if (!rec || st.log[0].id !== recordId || !rec.before) return { state: st, record: rec || null, changes: rec ? rec.changes || [] : [] };
  rec.items.forEach((it, i) => { if (ratings[i] !== undefined) it.rpe = ratings[i]; });
  const out = applyResult(core, { ...st, slots: copy(rec.before.slots), carryLb: rec.before.carryLb }, rec);
  rec.changes = out.changes;
  return { state: { ...st, slots: out.state.slots, carryLb: out.state.carryLb }, record: rec, changes: out.changes };
}

/** Move a ladder by hand: dir +1 harder, -1 easier (level), or set the target. Returns the new state. */
export function setByHand(core, state, ladderId, { level, target, carryLb }) {
  const st = copy(withDefaults(state));
  const r = resolve(core, st, ladderId);
  const slot = st.slots[ladderId] = { level: r.level, target: r.target, short: 0 };
  if (level != null && level !== r.level) {
    slot.level = clamp(level, 1, r.max);
    const e = entryOf(core.ladders[ladderId].levels[slot.level - 1], st.gear), rg = rangeOf(e);
    slot.target = e.workSeconds || (rg ? rg[0] : null);
  }
  if (target != null) { const rg = resolve(core, st, ladderId).range; if (rg) slot.target = clamp(target, rg[0], rg[1]); }
  if (carryLb != null) st.carryLb = Math.max(5, Math.round(carryLb / 5) * 5);
  return st;
}

/**
 * Gear switched on or off. A ladder that starts somewhere else with that gear (the ab wheel) goes back to its start
 * for the new set-up, since the levels with and without it are different moves.
 */
export function setGear(core, state, key, on) {
  const st = copy(withDefaults(state));
  st.gear = { ...st.gear, [key]: !!on };
  for (const [id, ladder] of Object.entries(core.ladders)) if (ladder.start && ladder.start[key] != null) delete st.slots[id];
  return st;
}

/** How a plank test compares: lines for the done screen and the start page. */
export function testLines(core, t) {
  if (!t) return [];
  const N = core.tests.norms, lines = [];
  const clock = s => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
  if (t.plank != null) {
    const where = t.plank >= N.plank.p90 ? 'top 10% of men tested' : t.plank >= N.plank.p80 ? 'top 20% of men tested' : t.plank >= N.plank.median ? 'above the middle of men tested' : 'below the middle of men tested';
    lines.push(`Front plank ${clock(t.plank)}: ${where} (middle ${clock(N.plank.median)}, top 20% ${clock(N.plank.p80)}).`);
  }
  if (t.sideLeft != null && t.sideRight != null) {
    const gap = Math.abs(t.sideLeft - t.sideRight) / Math.max(t.sideLeft, t.sideRight, 1);
    lines.push(`Side plank ${clock(t.sideLeft)} left, ${clock(t.sideRight)} right: ${gap <= N.sideGapMax ? 'even side to side' : `${Math.round(gap * 100)}% apart (aim for within ${Math.round(N.sideGapMax * 100)}%)`}. Typical for men: ${clock(N.side.low)} to ${clock(N.side.high)}.`);
  }
  return lines;
}
