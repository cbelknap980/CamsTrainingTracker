// engine.js - v1.29.0 Engine targets (Cameron, Dec 9 2026: "For engine, we don't have targets outside of row. Fix.
// First time I did it I did 15, 14, 14, 12 cals. So didnt make target. Did 35lb kettlebell, and 90lb sled push
// (2plated)").
//
// Pure functions, no DOM and no storage. Every Engine station in plan.json (the emom block's `stations` and each one's
// `alt`) has an id, a measure and a starting target:
//   cal   calories each round (Echo bike, rower)             { cal }
//   reps  reps each round, plus a fixed part (leg raises)    { reps }
//   kb    a kettlebell and its reps (swings)                 { weight, reps }
//   sled  plates on the sled and lengths (sled push)         { weight, lengths }
// v1.41.0 (Cameron, Dec 27 2026: "make sure you show all weights and reps for engine workout. What size box and
// wallball"): a reps station with a `size` in plan.json ({ kind: 'box' | 'ball', start, options }) carries it in its
// target ({ reps, size }: inches or pounds), so the size stands next to the reps wherever the station is named.
// What he did is saved on the session (record.engine, from the Review screen): for each station the target it had, the
// rounds done and one answer, Time to spare (up), Just made it (hold) or Missed some (the number each round). The next
// target comes from the latest session that logged the station (rules.json `engine`). Tested in tests/run-tests.mjs.

/** The Engine block (type emom) of the plan, or null. */
export function engineBlock(plan) {
  for (const s of (plan && plan.sessions) || []) for (const b of s.blocks || []) if (b.type === 'emom') return b;
  return null;
}

// block.schedule = [{ weeks, minutes } | { weeks, test: { name, seconds, cue } }]; weeks not listed use block.minutes.
export function emomMinutesFor(block, week) {
  const row = ((block && block.schedule) || []).find(r => r.weeks.includes(week));
  if (row && row.test) return { minutes: 0, test: row.test };
  return { minutes: row ? row.minutes : (block ? block.minutes : 0), test: null };
}

/**
 * v1.21.0: a station with `alt` = { weeks, ... } is swapped for it in those weeks (rower and sled weeks). v1.29.0: the
 * alt is a station of its own (id, measure, start), so nothing of the station it stands in for carries over except
 * the cue when it has none. `base` is the station it stands in for.
 */
export function stationFor(st, week) {
  const hit = altsOf(st).find(a => Array.isArray(a.weeks) && a.weeks.includes(week));
  if (!hit) return st;
  const { weeks, ...alt } = hit;
  return { ...alt, cue: alt.cue || st.cue, base: st };
}

/** v1.38.0: the stations that stand in for this one in their weeks (`alt` is one, or a list: the sled, then wall balls). */
export function altsOf(st) { return [].concat((st && st.alt) || []); }

/** Every station the Engine can have (alts included), each once. Only stations with an id have targets. */
export function allStations(block) {
  const out = [];
  for (const st of (block && block.stations) || []) {
    if (st.id) out.push(st);
    for (const a of altsOf(st)) if (a.id) out.push(stationFor(st, a.weeks[0]));
  }
  return out;
}
export function stationSpec(plan, id) { return allStations(engineBlock(plan)).find(s => s.id === id) || null; }

/** The target before anything is logged. Null for a station without a measure (the Extra's, older plans). */
export function startTarget(spec) {
  if (!spec) return null;
  switch (spec.measure) {
    case 'cal': return { cal: spec.start };
    case 'reps': return { reps: spec.start, ...(spec.size ? { size: spec.size.start } : {}) };
    case 'kb': return { weight: spec.start, reps: spec.reps };
    case 'sled': return { weight: spec.start, lengths: spec.lengths };
    default: return null;
  }
}

/** The number each round is judged on: calories, reps or sled lengths. */
export function countOf(spec, target) {
  if (!spec || !target) return null;
  if (spec.measure === 'cal') return target.cal;
  if (spec.measure === 'sled') return target.lengths;
  return target.reps;
}
export const unitOf = spec => (spec && spec.measure === 'cal' ? 'cal' : (spec && spec.measure === 'sled' ? 'lengths' : 'reps'));
export const hasWeight = spec => !!spec && (spec.measure === 'kb' || spec.measure === 'sled');
/** v1.41.0: what he picks up or sets out for the station: 'weight' (bell, sled plates), 'size' (box, wall ball) or null. */
export const loadKey = spec => (hasWeight(spec) ? 'weight' : (spec && spec.size ? 'size' : null));
/** v1.41.0: "20 in" for a box, "20 lb" for a ball. */
export const sizeText = (spec, size) => `${size} ${spec.size.kind === 'box' ? 'in' : 'lb'}`;
const sizeOf = (spec, t) => (t.size != null ? t.size : spec.size.start);

/** The target alone: "14 cal", "35 lb × 12", "20 in × 13" (a box or a ball), "8 + 5 slam balls (20 lb)", "90 lb, 2 lengths". */
export function targetText(spec, target) {
  const t = target || startTarget(spec);
  if (!spec || !t) return '';
  switch (spec.measure) {
    case 'cal': return `${t.cal} cal`;
    case 'reps': return spec.size ? `${sizeText(spec, sizeOf(spec, t))} × ${t.reps}` : `${t.reps}${spec.plus ? ` + ${spec.plus}` : ' reps'}`;
    case 'kb': return `${t.weight} lb × ${t.reps}`;
    case 'sled': return `${t.weight} lb, ${t.lengths} lengths`;
    default: return '';
  }
}

/** "Row, 14 cal", "Kettlebell swings, 35 lb × 12", "Box step-overs, 20 in × 13", "Leg raises × 8 + 5 slam balls (20 lb)", "Sled push, 90 lb, 2 lengths". */
export function stationLabel(spec, target) {
  if (!spec) return '';
  const t = target || startTarget(spec);
  if (!t) return spec.name;
  switch (spec.measure) {
    case 'cal': return `${spec.name}, ${t.cal} cal`;
    case 'reps': return `${spec.name}${spec.size ? `, ${sizeText(spec, sizeOf(spec, t))}` : ''} × ${t.reps}${spec.plus ? ` + ${spec.plus}` : ''}`;
    case 'kb': return `${spec.name}, ${t.weight} lb × ${t.reps}`;
    case 'sled': return `${spec.name}, ${t.weight} lb, ${t.lengths} lengths`;
    default: return spec.name;
  }
}

/** Plates in pairs for a sled load: 90 -> "two 45s", 100 -> "two 45s and two 5s". Null when pairs can't make it. */
export function sledPlates(lb) {
  if (lb == null || lb < 0) return null;
  if (lb === 0) return 'the empty sled';
  let half = lb / 2;
  const parts = [];
  for (const p of [45, 35, 25, 10, 5]) {
    const n = Math.floor(half / p + 1e-9);
    if (n) { parts.push(`${['', 'two', 'four', 'six', 'eight'][n] || n * 2} ${p}s`); half -= n * p; }
  }
  if (half > 1e-9) return null;
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts[0];
}

/** What to have ready before the Engine starts: the bell and the sled, from this week's targets. '' when nothing. */
export function engineGear(stations) {
  const out = [];
  for (const { spec, target } of stations) {
    if (!spec || !target) continue;
    // v1.38.0: the box and the wall ball; v1.41.0: at the size this week's target has
    if (spec.size) out.push(spec.size.kind === 'box' ? `Set out a ${sizeText(spec, sizeOf(spec, target))} box.` : `Grab a ${sizeText(spec, sizeOf(spec, target))} wall ball.`);
    if (spec.measure === 'kb') out.push(`Grab the ${target.weight} lb kettlebell.`);
    if (spec.measure === 'sled') { const p = sledPlates(target.weight); out.push(`Load the sled with ${target.weight} lb${p && target.weight ? ` (${p})` : ''}.`); }
  }
  return out.join(' ');
}

/**
 * A number on an Engine station that cannot be right (refused) or looks wrong (flagged until he says it is right).
 * value: a round's count, or the weight when `weight` is true. Returns { refuse } | { flag } | null.
 */
export function engineNumberCheck(spec, target, value, { rules, weight = false } = {}) {
  const c = (rules && rules.engine && rules.engine.check) || {};
  if (value == null || Number.isNaN(value)) return { refuse: 'Enter a number' };
  if (value < 0) return { refuse: 'Below zero' };
  if (weight && spec.size) {   // v1.41.0: the box he stepped over, the ball he threw
    const box = spec.size.kind === 'box', unit = box ? 'in' : 'lb';
    const max = box ? (c.boxMaxIn || 42) : (c.ballMaxLb || 50), off = box ? (c.boxOffIn || 10) : (c.ballOffLb || 10);
    if (value % 1 !== 0) return { refuse: 'Whole numbers only' };
    if (value === 0) return { refuse: box ? 'A box has a height' : 'A ball weighs something' };
    if (value > max) return { refuse: `Over ${max} ${unit}` };
    const was = target ? sizeOf(spec, target) : null;
    if (was != null && Math.abs(value - was) > off) return { flag: `${value} ${unit} is ${Math.abs(value - was)} ${unit} off the ${was} ${unit} target` };
    return null;
  }
  if (weight) {
    const max = spec.measure === 'kb' ? (c.kbMaxLb || 106) : (c.sledMaxLb || 400);
    if (value % 5 !== 0) return { refuse: 'Weights go in 5 lb steps' };
    if (value > max) return { refuse: `Over ${max} lb` };
    if (spec.measure === 'kb' && value === 0) return { refuse: 'A kettlebell weighs something' };
    const off = spec.measure === 'kb' ? (c.kbOffLb || 15) : (c.sledOffLb || 50);
    if (target && target.weight != null && Math.abs(value - target.weight) > off) return { flag: `${value} lb is ${Math.abs(value - target.weight)} lb off the ${target.weight} lb target` };
    return null;
  }
  if (value % 1 !== 0) return { refuse: 'Whole numbers only' };
  const max = spec.measure === 'cal' ? (c.calMax || 40) : (spec.measure === 'sled' ? (c.lengthsMax || 6) : (c.repsMax || 40));
  if (value > max) return { refuse: `Over ${max} ${unitOf(spec)} in a minute` };
  const need = countOf(spec, target);
  const off = spec.measure === 'cal' ? (c.calOff || 5) : (spec.measure === 'sled' ? (c.lengthsOff || 2) : (c.repsOff || 6));
  if (need != null && Math.abs(value - need) > off) return { flag: `${value} ${unitOf(spec)} is ${Math.abs(value - need)} off the ${need} target` };
  return null;
}

/** The plan's start with a stored target's numbers over it (a stored null keeps the start's number). */
export function fill(spec, target) {
  return { ...(startTarget(spec) || {}), ...Object.fromEntries(Object.entries(target || {}).filter(([, v]) => v != null)) };
}

/** v1.41.0: the next target he picked for the station himself (Session done, "Next time"), or null. */
export const pickOf = entry => (entry && entry.pick && !(entry.flag && !entry.numberOk) ? entry.pick : null);

/** Is a logged station usable for the next target? Answered, at least one round done, and no number left unconfirmed. */
export function counts(entry) {
  return !!(entry && entry.result && entry.rounds > 0 && !(entry.flag && !entry.numberOk));
}

/** rules.progressBias when it is switched on (v1.28.5; Cameron, Dec 11: "bias towards progress and let me pull it back"). */
function bias(rules) {
  const b = rules && rules.progressBias;
  return b && b.on ? b : null;
}

/**
 * v1.29.0 with rules.progressBias: a station left unanswered with every planned round done (and no number waiting for a
 * look) counts as done with a little to spare, so it takes the smallest step, the way an unrated last set counts as
 * Hard on the lifts. Just made it is the pull-back (it holds); after progressBias.unratedInARow steps in a row taken on
 * no answer (entry.assumed), it holds until he taps one.
 */
export function assumable(entry, rules) {
  return !!(bias(rules) && entry && !entry.result && entry.rounds > 0 && entry.rounds >= (entry.planned || entry.rounds) && !(entry.flag && !entry.numberOk));
}

/** Does this station decide the next target: answered, or unanswered with every round done while progressBias is on. */
export function decides(entry, rules) {
  return counts(entry) || assumable(entry, rules) || !!(pickOf(entry) && entry.rounds > 0);
}

/** What a logged station says: { verdict: 'up' | 'hold' | 'down', why, short }. Null when it does not count. */
export function judgeStation(spec, entry, rules) {
  if (assumable(entry, rules)) {
    const cap = bias(rules).unratedInARow || Infinity;
    if ((entry.assumed || 0) >= cap) return { verdict: 'hold', assumed: true, capped: true, why: `no word on how it felt ${(entry.assumed || 0) + 1} times in a row` };
    return { verdict: 'up', assumed: true, why: 'every round done, no word on how it felt' };
  }
  if (!counts(entry)) return null;
  const cfg = (rules && rules.engine) || {};
  if (entry.result === 'spare') return { verdict: 'up', why: 'time to spare every round' };
  if (entry.result === 'made') return { verdict: 'hold', why: entry.from === 'note' ? 'no word on how it felt' : 'just made every round' };
  const need = countOf(spec, entry.target);
  const vals = (entry.values || []).filter(v => v != null);
  if (need == null || !vals.length) return { verdict: 'hold', why: 'missed some' };
  const short = vals.filter(v => v < need).length;
  if (!short && vals.every(v => v > need)) return { verdict: 'up', short: 0, why: 'beat it every round' };
  if (!short) return { verdict: 'hold', short: 0, why: 'made every round' };
  if (short >= (cfg.downWhenShortRounds || 2)) return { verdict: 'down', short, why: `short in ${short} of ${vals.length} rounds` };
  return { verdict: 'hold', short, why: `short in 1 of ${vals.length} rounds` };
}

/**
 * v1.41.0: the station at the next bigger size his gym has (plan.json size.options), or null when there is none. The
 * reps come down so each round moves about the same: 14 step-overs at 20 in are 12 at 24 in, the same feet climbed.
 */
export function nextSize(spec, target) {
  if (!spec || !spec.size) return null;
  const now = sizeOf(spec, target), size = [...(spec.size.options || [])].sort((a, b) => a - b).find(x => x > now);
  if (size == null) return null;
  return { ...target, size, reps: Math.min(spec.max || 99, Math.max(spec.min || 1, Math.round(target.reps * now / size))) };
}

/** One step up (dir 1) or down (-1) from `base`. Kettlebells move to the next bell in rules.engine.kettlebellsLb. */
export function stepTarget(spec, base, dir, rules) {
  const t = { ...base };
  if (!dir) return t;
  switch (spec.measure) {
    case 'cal': t.cal = Math.max(spec.min || 1, t.cal + dir * (spec.step || 1)); break;
    case 'reps': {
      // v1.41.0: at the top of its reps a station with a bigger box or ball at the gym moves up a size (nextSize)
      const big = dir > 0 && spec.max && t.reps >= spec.max ? nextSize(spec, t) : null;
      const small = dir < 0 && spec.size && t.reps <= (spec.min || 1) ? [...(spec.size.options || [])].sort((a, b) => b - a).find(x => x < sizeOf(spec, t)) : null;
      if (big) Object.assign(t, big);
      else if (small != null) Object.assign(t, { size: small, reps: Math.min(spec.max || 99, Math.round(t.reps * sizeOf(spec, t) / small)) });   // and back down one
      else t.reps = Math.min(spec.max || 99, Math.max(spec.min || 1, t.reps + dir * (spec.step || 1)));
      break;
    }
    case 'kb': {
      const bells = [...(((rules && rules.engine) || {}).kettlebellsLb || [])].sort((a, b) => a - b);
      const up = bells.find(b => b > t.weight);
      const down = [...bells].reverse().find(b => b < t.weight);
      t.weight = dir > 0 ? (up != null ? up : t.weight) : (down != null ? down : t.weight);
      break;
    }
    case 'sled': t.weight = Math.max(spec.min || 0, t.weight + dir * (spec.step || 10)); break;
    default: break;
  }
  return t;
}

/** The week after `week` in which the station comes round again, or null. */
export function nextWeekOfStation(block, id, week) {
  for (let w = week + 1; w <= 12; w++) {
    if (!(emomMinutesFor(block, w).minutes > 0)) continue;
    if ((block.stations || []).some(st => { const x = stationFor(st, w); return x && x.id === id; })) return w;
  }
  return null;
}

/**
 * The target that follows one logged station. upcomingMinutes: the Engine's minutes the week it is for; when that is
 * more than were done here, a step up waits a week (one thing at a time: more minutes or a bigger number).
 * Returns { target, verdict, why }.
 */
export function nextFromEntry(spec, entry, engineRec, rules, upcomingMinutes) {
  const j = judgeStation(spec, entry, rules);
  const base = baseOf(spec, entry);
  // v1.41.0: his own pick for next time stands over the rule, and it is an answer (no assumed step)
  const pick = entry && entry.rounds > 0 ? pickOf(entry) : null;
  if (pick) {
    const target = { ...base, ...pick }, d = stationDiff(spec, base, target);
    return { target, verdict: d > 0 ? 'up' : (d < 0 ? 'down' : 'hold'), why: 'your pick', picked: true, short: j ? j.short : undefined, assumed: 0 };
  }
  if (!j) return { target: base, verdict: 'hold', why: 'not logged' };
  let dir = j.verdict === 'up' ? 1 : (j.verdict === 'down' ? -1 : 0);
  let why = j.why;
  const cfg = (rules && rules.engine) || {};
  const done = (engineRec && engineRec.minutes) || 0;
  if (dir > 0 && cfg.holdWhenMinutesGrow !== false && upcomingMinutes != null && upcomingMinutes > done) {
    dir = 0; why += `; the Engine is ${upcomingMinutes} min then (${done} min this time), so it holds a week`;
  }
  const target = stepTarget(spec, base, dir, rules);
  // a step that could not move (top of the reps, the heaviest bell) is a hold
  const moved = JSON.stringify(target) !== JSON.stringify(base);
  // steps taken in a row on no answer (progressBias.unratedInARow); an answer starts the count again
  const assumed = j.assumed ? (entry.assumed || 0) + (moved && dir > 0 ? 1 : 0) : 0;
  return { target, verdict: moved ? (dir > 0 ? 'up' : 'down') : 'hold', why, short: j.short, assumed };
}

/** v1.41.0: what he did at a station, as a target: the numbers asked, with the bell, sled, box or ball he used. */
export function baseOf(spec, entry) {
  const base = fill(spec, entry && entry.target), k = loadKey(spec);
  if (k && entry && entry[k] != null) base[k] = entry[k];
  return base;
}

/** v1.41.0: is b harder than a (1), easier (-1) or the same (0): the load or size first, then the count. */
export function stationDiff(spec, a, b) {
  const k = loadKey(spec);
  return (k ? Math.sign((b[k] || 0) - (a[k] || 0)) : 0) || Math.sign((countOf(spec, b) || 0) - (countOf(spec, a) || 0));
}

/**
 * v1.41.0 (Cameron, Dec 27 2026: "Lets add progression to the plan"): where a station goes from `week` to the end of
 * the block when every round is made: one step each time it comes round. [{ week, target }], this week first.
 */
export function stationAhead(block, spec, target, week, rules) {
  const out = [{ week, target }];
  let t = target;
  for (let w = nextWeekOfStation(block, spec.id, week); w; w = nextWeekOfStation(block, spec.id, w)) { t = stepTarget(spec, t, 1, rules); out.push({ week: w, target: t }); }
  return out;
}

/** v1.41.0: that road in a line for the Plan tab: "up to 20 in × 14 in week 8, 24 in × 12 by week 11" ('' when it is the last one). */
export function aheadText(spec, ahead) {
  const later = ahead.slice(1).filter((a, i) => targetText(spec, a.target) !== targetText(spec, ahead[i].target));
  if (!later.length) return '';
  const first = later[0], end = later[later.length - 1];
  return `up to ${targetText(spec, first.target)} in week ${first.week}${end !== first ? `, ${targetText(spec, end.target)} by week ${end.week}` : ''}`;
}

/**
 * Every station's target for `week`: { [id]: { target, from: 'plan' | 'log', verdict, why, date } }. The latest session
 * (by end time) that logged a station decides it. sessions: saved records, any order.
 */
export function engineTargets({ plan, rules, sessions, week }) {
  const block = engineBlock(plan);
  const out = {};
  if (!block) return out;
  const upcoming = emomMinutesFor(block, week).minutes || 0;
  const withEngine = (sessions || []).filter(s => s && s.engine && Array.isArray(s.engine.stations))
    .sort((a, b) => String(b.endedAt || b.date || '').localeCompare(String(a.endedAt || a.date || '')));
  for (const spec of allStations(block)) {
    let entry = null, rec = null;
    for (const s of withEngine) {
      const e = s.engine.stations.find(x => x.id === spec.id && decides(x, rules));
      if (e) { entry = e; rec = s; break; }
    }
    if (!entry) { out[spec.id] = { target: startTarget(spec), from: 'plan', verdict: null, why: '', assumed: 0 }; continue; }
    const n = nextFromEntry(spec, entry, rec.engine, rules, upcoming);
    out[spec.id] = { target: n.target, from: 'log', verdict: n.verdict, why: n.why, date: rec.date, week: rec.week, assumed: n.assumed, last: entryText(spec, entry) };
  }
  return out;
}

/** The station's target as the workout shows it: from `targets` (engineTargets) or the plan's start. */
export function targetFor(spec, targets) {
  const t = targets && spec && targets[spec.id];
  return t ? t.target : startTarget(spec);
}

/** How many steps in a row the station's target took on no answer (engineTargets), for the workout to carry. */
export function assumedFor(spec, targets) {
  const t = targets && spec && targets[spec.id];
  return (t && t.assumed) || 0;
}

/**
 * The Engine part of a session draft, from the player's steps: for each station the target it had, the minutes it was
 * planned and the rounds done. Null when the session had no Engine minutes with stations.
 */
export function engineDraft(steps, week) {
  const mine = (steps || []).filter(x => x.blockType === 'emom' && x.stationId && !x.iftime && x.kind === 'timed');
  if (!mine.length) return null;
  const byId = {};
  const order = [];
  for (const x of mine) {
    if (!byId[x.stationId]) { byId[x.stationId] = { id: x.stationId, name: x.stationName, measure: x.measure, target: x.stationTarget || null, planned: 0, rounds: 0, result: null, ...(x.stationAssumed ? { assumed: x.stationAssumed } : {}) }; order.push(x.stationId); }
    const e = byId[x.stationId];
    e.planned += 1;
    if (x.done && !x.skipped) e.rounds += 1;
  }
  const minutes = mine.filter(x => x.done && !x.skipped).length;
  return { week, minutes, plannedMinutes: mine.length, stations: order.map(id => byId[id]) };
}

/** "15, 14, 14, 12 cal" or "35 lb × 12" for a logged station; '' when not logged. */
export function entryText(spec, entry) {
  if (!spec || !entry) return '';
  const t = fill(spec, entry.target);
  const k = loadKey(spec);
  const w = k ? (entry[k] != null ? entry[k] : t[k]) : null;
  if (entry.result === 'missed' && (entry.values || []).length) {
    const vals = entry.values.map(v => (v == null ? '?' : v)).join(', ');
    return `${w != null ? `${k === 'size' ? sizeText(spec, w) : `${w} lb`}, ` : ''}${vals} ${unitOf(spec)}`;
  }
  return targetText(spec, { ...t, ...(w != null ? { [k]: w } : {}) });
}

/**
 * Lines for Session done and the session in Progress: what each station did and its target the next time it comes
 * round. [{ id, name, text, verdict }]
 */
export function engineLines(record, plan, rules) {
  const eng = record && record.engine;
  const block = engineBlock(plan);
  if (!eng || !block) return [];
  const out = [];
  for (const entry of eng.stations || []) {
    const spec = stationSpec(plan, entry.id);
    if (!spec || !(entry.rounds > 0)) continue;
    const nw = nextWeekOfStation(block, entry.id, record.week || 0);
    const n = nextFromEntry(spec, entry, eng, rules, nw ? emomMinutesFor(block, nw).minutes : null);
    const next = targetText(spec, n.target);
    const target = targetText(spec, fill(spec, entry.target));
    let text;
    if (!decides(entry, rules)) {
      text = entry.flag && !entry.numberOk ? `${spec.name}: a number needs a look, so ${next} again next time.` : `${spec.name}: not logged, so ${next} again next time.`;
    } else {
      const did = entry.result === 'missed' ? `${entryText(spec, entry)} against ${target}` : entryText(spec, entry);
      const verdictText = n.verdict === 'up' ? `up to ${next}` : (n.verdict === 'down' ? `down to ${next}` : `${next} again`);
      text = `${spec.name}: ${did}. ${n.why[0].toUpperCase()}${n.why.slice(1)}, so ${verdictText}${nw ? ` in week ${nw}` : ''}.`;
    }
    out.push({ id: entry.id, name: spec.name, text, verdict: n.verdict, next: n.target });
  }
  return out;
}
