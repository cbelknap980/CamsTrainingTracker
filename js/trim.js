// trim.js - what can be cut from a workout, what each cut saves, and the workout without it. Pure functions, no DOM,
// no storage; the sheet that shows them is js/trim-view.js.
// v1.39.0 (Cameron, Dec 23: "Lets make the trim feature more intuitive. Explain more simply what we ate cutting for
// example, today i want to cut engine, i should have that option and then it shows how much that saves"): he picks the
// parts himself. Up to v1.38.0 he could only pick a time, and the app cut in its own order with the Engine last, so on
// Dec 23 leaving out the Engine meant losing everything else first (75 min to 38).

/**
 * The cuts he picked, a plain object: { [id]: level }. No key = that part stays whole.
 *   'engine:<block>': 'all' | 'half'      'stretch': true       'rounds:<block>': rounds kept (0 = none)
 *   'sets': true (one set off every smaller lift that has 3 or more)      'rests': true      'extra': true
 * The warm-up, the ramp-ups and every main-lift work set can never be cut.
 */
const ENGINE = 'engine:', ROUNDS = 'rounds:';
/** a set-up step between two parts (not the short count in front of a set, a change of stretch or the Extra's own) */
const isSetUp = s => s.kind === 'transition' && !s.lead && !s.change && !s.iftime;
const isEngineMinute = s => s.blockType === 'emom' && s.kind === 'timed' && !s.iftime;
const isRound = s => s.blockType === 'finisher' && s.kind === 'set' && s.round != null;
const isAccessorySet = (s, isMain) => s.kind === 'set' && !s.ramp && !s.baseline && !s.retest && !!s.exerciseId && !isMain(s.exerciseId) && ['straight', 'superset'].includes(s.blockType);
const mainLiftOf = plan => id => !!(id && plan.exercises[id] && plan.exercises[id].mainLift);
const plural = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
const unique = list => [...new Set(list)];
const lower = name => (/^[A-Z][a-z]/.test(name) && !/^(Romanian|Bulgarian)/.test(name) ? name[0].toLowerCase() + name.slice(1) : name);
/** "Curl, triceps extension, ab wheel": only the first keeps its capital */
const listOf = names => names.map((n, i) => (i ? lower(n) : n)).join(', ');
const keepHalf = (rounds, cfg) => Math.max(1, Math.ceil(rounds * (cfg.engineKeepFraction || 0.5)));

/** Is any work or the stretch cut (not only rests, or the Extra that is never in the time)? Then the day is a short version. */
export const cutsWork = cuts => Object.keys(cuts || {}).some(k => k !== 'rests' && k !== 'extra');
/** The same cuts, whatever order they were picked in? */
export function sameCuts(a, b) {
  const ka = Object.keys(a || {}), kb = Object.keys(b || {});
  return ka.length === kb.length && ka.every(k => k in b && a[k] === b[k]);
}

/**
 * The workout without the parts in `cuts`. steps after fromIdx only (-1 = none started); anything done or under way
 * stays. Cut steps are removed, so they are not logged as sets and never judged by progression; the record keeps what
 * was cut (catchup.js cutFrom) and the catch-up list offers it. A shorter rest keeps its step, marked trimmed.
 * Returns { steps, lines, remainingSeconds, fullSeconds, savedSeconds }: the seconds left after fromIdx with and
 * without the cuts (the optional Extra is in neither), and what was cut, one line each.
 */
export function applyCuts({ steps, fromIdx = -1, cuts, rules, plan }) {
  const cfg = rules.shortOnTime || {};
  const isMain = mainLiftOf(plan);
  const pick = cuts || {};
  const out = steps.map(s => ({ ...s }));
  const open = i => i > fromIdx && !out[i].removed && !out[i].done && !out[i].skipped;
  const left = () => out.reduce((a, s, i) => a + (open(i) && !s.iftime ? (s.seconds || 0) : 0), 0);
  const fullSeconds = left();
  const r5 = v => Math.round(v / 5) * 5;
  /** the step before position i that is still in the session */
  const prevLive = i => { for (let j = i - 1; j >= 0; j--) if (!out[j].removed) return j; return -1; };
  /**
   * Drop a whole part: every open step pred picks, and the set-up step that leads into it. A set-up out of the part
   * stays for what comes next, and moves to the block before (v1.38.0: the Engine is not always last).
   */
  const dropPart = pred => {
    let first = -1;
    out.forEach((s, i) => { if (pred(s) && !isSetUp(s) && open(i)) { if (first < 0) first = i; s.removed = true; } });
    if (first < 0) return;
    const j = prevLive(first);
    if (j >= 0 && open(j) && isSetUp(out[j]) && !pred(out[j])) out[j].removed = true;
    out.forEach((s, i) => {
      if (!pred(s) || !isSetUp(s) || !open(i)) return;
      const k = prevLive(i);
      if (k >= 0 && !pred(out[k])) Object.assign(s, { blockId: out[k].blockId, blockName: out[k].blockName, blockType: out[k].blockType });
    });
  };

  // shorter rests: a third off in front of a smaller lift (45 s stay), a quarter off in front of a main lift (2 min stay)
  if (pick.rests) {
    out.forEach((s, i) => {
      if (!open(i) || s.kind !== 'rest' || s.trimKind == null || s.iftime || s.blockType === 'warmup') return;
      const main = isMain((nextSet(out, i) || {}).exerciseId);
      const setup = s.setupSeconds || 0;
      const restPart = (s.seconds || 0) - setup;
      const floor = main ? (cfg.mainRestFloorSeconds || 120) : (cfg.minRestSeconds || 45);
      const want = Math.max(floor, r5(restPart * (1 - (main ? (cfg.mainRestCutFraction || 0.25) : (cfg.restCutFraction || 0.33)))));
      if (want < restPart) { s.seconds = want + setup; s.trimmed = true; }
    });
  }
  if (pick.extra && !out.some((s, i) => s.iftime && i <= fromIdx)) dropPart(s => s.blockType === 'iftime');
  if (pick.stretch && !out.some((s, i) => s.kind === 'stretch' && i <= fromIdx)) dropPart(s => s.blockType === 'stretch');

  for (const [id, keep] of Object.entries(pick)) {
    if (!id.startsWith(ROUNDS)) continue;
    const bid = id.slice(ROUNDS.length);
    for (let last = maxRound(out, bid); last > keep; last--) {
      const round = out.map((s, i) => [s, i]).filter(([s]) => s.blockId === bid && s.round === last && !s.removed && s.kind !== 'rest');
      if (!round.length || round.some(([, i]) => !open(i))) break;   // that round has started
      if (last === 1) { dropPart(s => s.blockId === bid); break; }
      round.forEach(([s]) => { s.removed = true; });
      const rest = out.findIndex((s, i) => s.blockId === bid && s.kind === 'rest' && s.round === last - 1 && open(i));
      if (rest >= 0) out[rest].removed = true;
    }
    // the counts in the names that are left ("Rest, round 1 of 2 done")
    const n = maxRound(out, bid);
    out.filter(s => s.blockId === bid && !s.removed && s.round != null).forEach(s => {
      s.roundCount = n; if (s.kind === 'set') s.setCount = n;
      if (s.kind === 'rest' && s.name) s.name = s.name.replace(/ of \d+ done$/, ` of ${n} done`);
    });
  }

  if (pick.sets) {
    const groups = {};
    out.forEach((s, i) => { if (!s.removed && isAccessorySet(s, isMain)) (groups[`${s.blockId}|${s.exerciseId}`] = groups[`${s.blockId}|${s.exerciseId}`] || []).push(i); });
    // the second lift of a superset first, so each removed set takes the rest in front of it
    for (const idxs of Object.values(groups).sort((a, b) => b[b.length - 1] - a[a.length - 1])) {
      if (idxs.length <= (cfg.accessoryMinSets || 2)) continue;
      const i = idxs[idxs.length - 1], j = prevLive(i);
      if (!open(i) || j < 0 || !open(j)) continue;   // its set or the rest before it is under way
      out[i].removed = true;
      if (out[j].kind === 'rest' && !(out[j].setupSeconds > 0)) out[j].removed = true;
      idxs.slice(0, -1).forEach(k => { out[k].setCount = idxs.length - 1; });
    }
  }

  for (const [id, how] of Object.entries(pick)) {
    if (!id.startsWith(ENGINE)) continue;
    const bid = id.slice(ENGINE.length);
    const minute = s => s.blockId === bid && isEngineMinute(s);
    const begun = out.some((s, i) => minute(s) && i <= fromIdx);
    if (how === 'all' && !begun) { dropPart(s => s.blockId === bid && s.blockType === 'emom'); continue; }
    const rounds = Math.max(0, ...out.filter(minute).map(s => s.round || 0));
    out.forEach((s, i) => { if (minute(s) && open(i) && (how === 'all' || (s.round || 0) > keepHalf(rounds, cfg))) s.removed = true; });
    const live = out.filter(s => minute(s) && !s.removed && s.round != null);
    const n = Math.max(0, ...live.map(s => s.round));
    live.forEach(s => { s.setCount = live.length; s.roundCount = n; s.name = s.name.replace(/^Min (\d+) of \d+:/, `Min $1 of ${live.length}:`); });
  }

  const remainingSeconds = left();
  const kept = out.filter(s => !s.removed);
  const lines = cutLines(steps, i => !!out[i].removed, i => out[i].seconds || 0);
  kept.forEach((s, i) => { s.idx = i; });
  return { steps: kept, lines, remainingSeconds, fullSeconds, savedSeconds: fullSeconds - remainingSeconds };
}

function nextSet(steps, i) {
  for (let j = i + 1; j < steps.length; j++) {
    if (steps[j].removed) continue;
    if (steps[j].kind === 'set') return steps[j];
    if (steps[j].kind !== 'rest' && steps[j].kind !== 'transition') return null;
  }
  return null;
}
const maxRound = (steps, bid) => Math.max(0, ...steps.filter(s => s.blockId === bid && isRound(s) && !s.removed).map(s => s.round));
const engineName = s => (s.fromDay ? `${s.fromDay}'s ${s.blockName || 'Engine'}` : (s.blockName || 'Engine'));

/** What was cut, one line each, from the full steps: gone(i) = step i was cut, now(i) = the seconds step i has now. */
function cutLines(full, gone, now) {
  const parts = new Map();
  const part = (key, kind) => { if (!parts.has(key)) parts.set(key, { kind, seconds: 0, steps: [] }); return parts.get(key); };
  let lead = 0, rests = 0;   // lead: a cut set-up step belongs to the part it led into
  full.forEach((s, i) => {
    if (!gone(i)) { if (s.kind === 'rest' && now(i) < (s.seconds || 0)) rests += s.seconds - now(i); lead = 0; return; }
    if (isSetUp(s)) { lead += s.seconds || 0; return; }
    const p = s.iftime ? part('extra', 'extra') : s.blockType === 'stretch' ? part('stretch', 'stretch')
      : s.blockType === 'emom' ? part(`engine|${s.blockId}`, 'engine') : s.blockType === 'finisher' ? part(`rounds|${s.blockId}`, 'rounds') : part('sets', 'sets');
    p.seconds += (s.seconds || 0) + lead; lead = 0;
    p.steps.push(s);
  });
  const rows = [];
  // a part's own time: 12 Engine minutes and the 30 s set-up into them read as 12
  const say = (rank, text, seconds) => rows.push([rank, seconds >= 60 ? `${text} (saves ${Math.ceil(seconds / 60 - 0.5)} min)` : text]);
  for (const p of parts.values()) {
    const first = p.steps[0], of = pred => full.filter(s => s.blockId === first.blockId && pred(s));
    if (p.kind === 'engine') {
      const all = of(isEngineMinute).length, cut = p.steps.filter(isEngineMinute).length;
      say(0, first.round == null ? `${first.name} skipped` : cut === all ? `${engineName(first)} skipped` : `${engineName(first)}: ${all - cut} min instead of ${all}`, p.seconds);
    } else if (p.kind === 'stretch') say(1, 'Stretch left for home', p.seconds);
    else if (p.kind === 'rounds') {
      const cut = p.steps.filter(isRound).map(s => s.round);
      if (!cut.length) continue;
      const all = maxRound(full, first.blockId), kept = Math.min(...cut) - 1;
      say(2, kept ? `${first.blockName || 'Finisher'}: ${plural(kept, 'round')} instead of ${all}` : `${first.blockName || 'Finisher'} skipped`, p.seconds);
    } else if (p.kind === 'sets') {
      const lifts = setsCut(p.steps, full);
      if (lifts.length) say(3, setsText(lifts, ' instead of '), p.seconds);
    } else if (p.kind === 'extra') say(5, 'Extra left out (it was not in your time)', 0);
  }
  if (rests) say(4, 'Shorter rests', rests);
  return rows.sort((a, b) => a[0] - b[0]).map(r => r[1]);
}
/** each lift with sets cut: { name, was, left } */
function setsCut(cut, full) {
  const work = cut.filter(s => s.kind === 'set' && !s.ramp && s.exerciseId);
  return unique(work.map(s => `${s.blockId}|${s.exerciseId}`)).map(k => {
    const mine = s => `${s.blockId}|${s.exerciseId}` === k && s.kind === 'set' && !s.ramp;
    const was = full.filter(mine).length;
    return { name: work.find(mine).name, was, left: was - work.filter(mine).length };
  });
}
function setsText(lifts, sep) {
  const same = lifts.every(l => l.left === lifts[0].left && l.was === lifts[0].was);
  return `${listOf(lifts.map(l => l.name))}: ${same ? `${plural(lifts[0].left, 'set')}${sep}${lifts[0].was}` : 'one set less each'}`;
}
/** The same lines for a workout under way: full = the steps before the first trim, now = the steps as they stand (by uid). */
export function cutLinesBetween(full, now) {
  const by = new Map(now.filter(s => s.uid != null).map(s => [s.uid, s]));
  return cutLines(full, i => !full[i].done && !by.has(full[i].uid), i => { const n = by.get(full[i].uid); return n && n.trimmed ? n.seconds || 0 : full[i].seconds || 0; });
}

/**
 * What he can cut from here, in the order the sheet lists it: the parts first (the Engine, the stretch, the finisher),
 * then a set off the smaller lifts and shorter rests, then the optional Extra. Only what is still ahead and saves 30 s
 * or more. Each: { id, kind, levels: [{ value, label, title, sub }] }; a tick picks the first level, and the others are
 * there when a part can be cut by more or less.
 */
export function cutChoices({ steps, fromIdx = -1, rules, plan }) {
  const cfg = rules.shortOnTime || {};
  const isMain = mainLiftOf(plan);
  const isOpen = i => i > fromIdx && !steps[i].done && !steps[i].skipped;
  const begun = pred => steps.some((s, i) => pred(s) && !isOpen(i));
  const saves = (id, value) => applyCuts({ steps, fromIdx, cuts: { [id]: value }, rules, plan }).savedSeconds;
  const out = [];
  const add = (id, kind, levels) => {
    const seen = [];
    const ok = levels.filter(l => { const s = saves(id, l.value); if (kind !== 'extra' && (s < 30 || seen.includes(s))) return false; seen.push(s); return true; });
    if (ok.length) out.push({ id, kind, levels: ok });
  };
  const blocks = pred => unique(steps.filter((s, i) => pred(s) && isOpen(i)).map(s => s.blockId));

  for (const bid of blocks(isEngineMinute)) {
    const mine = s => s.blockId === bid && isEngineMinute(s);
    const all = steps.filter(mine), first = all[0];
    const name = first.round == null ? first.name : (first.blockName || 'Engine');
    const started = begun(mine);
    const what = first.round == null ? 'The benchmark.' : `${listOf(unique(all.map(s => s.stationName || s.name.replace(/^Min \d+ of \d+:\s*/, ''))))}.`;
    const from = first.fromDay ? `Left over from ${first.fromDay}: ` : '';
    const rounds = Math.max(...all.map(s => s.round || 0));
    const half = all.filter(s => s.round <= keepHalf(rounds, cfg)).length;
    add(`${ENGINE}${bid}`, 'engine', [
      started ? { value: 'all', label: 'Stop here', title: `Stop the ${name} here`, sub: 'The minute you are in is the last one.' }
        : { value: 'all', label: 'Skip it', title: `Skip the ${name}`, sub: from + what },
      ...(first.round != null && half < all.length ? [{ value: 'half', label: `Do ${half} min`, title: `Cut the ${name} to ${half} min`, sub: from + what }] : [])
    ]);
  }
  if (!begun(s => s.kind === 'stretch')) {
    add('stretch', 'stretch', [{ value: true, label: 'Skip it', title: 'Skip the stretch', sub: 'Do it at home tonight.' }]);
  }
  for (const bid of blocks(isRound)) {
    const mine = s => s.blockId === bid && isRound(s);
    const all = maxRound(steps, bid), from = Math.max(0, ...steps.filter((s, i) => mine(s) && !isOpen(i)).map(s => s.round));
    const names = listOf(unique(steps.filter(mine).map(s => s.name)));
    const levels = [];
    for (let keep = all - 1; keep >= from; keep--) {
      levels.push({ value: keep, label: keep ? `Do ${plural(keep, 'round')}` : 'Skip it', title: !keep ? 'Skip the finisher' : all - keep === 1 ? 'Drop a finisher round' : `Drop ${all - keep} finisher rounds`, sub: `${names}.` });
    }
    add(`${ROUNDS}${bid}`, 'rounds', levels);
  }
  const fewer = applyCuts({ steps, fromIdx, cuts: { sets: true }, rules, plan }).steps;
  const uids = new Set(fewer.map(s => s.uid));
  const lifts = setsCut(steps.filter(s => isAccessorySet(s, isMain) && !uids.has(s.uid)), steps);
  if (lifts.length) add('sets', 'sets', [{ value: true, label: 'One less', title: 'Drop a set of each', sub: `${setsText(lifts, ', not ')}.` }]);
  const mainAhead = steps.some((s, i) => isOpen(i) && s.kind === 'rest' && isMain((nextSet(steps, i) || {}).exerciseId));
  add('rests', 'rests', [{ value: true, label: 'Shorter', title: 'Shorten the rests', sub: `Up to a third off between the smaller lifts.${mainAhead ? ' Main lifts still get 2 min or more.' : ''}` }]);
  const ex = steps.find((s, i) => s.iftime && isOpen(i));
  if (ex && !begun(s => s.iftime)) add('extra', 'extra', [{ value: true, label: 'Skip it', title: 'Skip the Extra', sub: 'Optional, and not in your time.' }]);
  return out;
}

/** The cuts that are in the workout now, for what is still ahead: full = the steps with nothing cut from here on. */
export function cutsBetween({ full, now, fromIdx = -1, rules, plan }) {
  const cfg = rules.shortOnTime || {};
  const isMain = mainLiftOf(plan);
  const out = {};
  const ahead = pred => s => pred(s) && !s.done && !s.skipped;
  const count = (steps, pred) => steps.filter(ahead(pred)).length;
  if (now.some((s, i) => i >= fromIdx && s.kind === 'rest' && s.trimmed && !s.done)) out.rests = true;
  if (count(full, s => s.kind === 'stretch') && !count(now, s => s.kind === 'stretch')) out.stretch = true;
  if (count(full, s => s.iftime) && !count(now, s => s.iftime)) out.extra = true;
  for (const bid of unique(full.filter(isRound).map(s => s.blockId))) if (maxRound(now, bid) < maxRound(full, bid)) out[`${ROUNDS}${bid}`] = maxRound(now, bid);
  for (const bid of unique(full.filter(isEngineMinute).map(s => s.blockId))) {
    const mine = s => s.blockId === bid && isEngineMinute(s);
    const was = full.filter(mine), is = now.filter(mine);
    if (is.length === was.length) continue;
    const rounds = Math.max(...was.map(s => s.round || 0));
    out[`${ENGINE}${bid}`] = now.some((s, i) => i > fromIdx && mine(s)) && is.length === was.filter(s => s.round <= keepHalf(rounds, cfg)).length ? 'half' : 'all';
  }
  if (count(full, s => isAccessorySet(s, isMain)) > count(now, s => isAccessorySet(s, isMain))) out.sets = true;
  return out;
}

/**
 * v1.28.0 (Cameron, Dec 4: "Make sure to always offer a trim feature or fast workout feature when I have limited
 * time"): the app picks. Fit what is left after step fromIdx into budgetSeconds, cheapest cut first
 * (rules.shortOnTime.order), and stop as soon as it fits: the Extra, shorter rests, the stretch, a finisher round, a
 * set off the smaller lifts, the finisher down to one round, then the Engine to half and out (v1.38.0). It never drops
 * the whole finisher or the row test; he can. budgetSeconds 0 gives the fastest version.
 * Returns what applyCuts does, plus { cuts, fits }.
 */
export function shortenToFit({ steps, fromIdx = -1, budgetSeconds, rules, plan }) {
  const cfg = rules.shortOnTime || {};
  const choices = cutChoices({ steps, fromIdx, rules, plan });
  const run = cuts => applyCuts({ steps, fromIdx, cuts, rules, plan });
  let cuts = {}, res = run(cuts);
  const has = id => choices.some(c => c.id === id);
  const engine = how => choices.filter(c => c.kind === 'engine' && !steps.some(s => `${ENGINE}${s.blockId}` === c.id && isEngineMinute(s) && s.round == null) && c.levels.some(l => l.value === how)).map(c => ({ [c.id]: how }));
  const round = keep => choices.filter(c => c.kind === 'rounds').map(c => {
    const now = cuts[c.id] != null ? cuts[c.id] : c.levels[0].value + 1;
    return now - 1 >= keep && c.levels.some(l => l.value === now - 1) ? { [c.id]: now - 1 } : null;
  }).filter(Boolean);
  const min = cfg.minFinisherRounds || 1;
  const levels = {
    extra: () => (has('extra') ? [{ extra: true }] : []),
    rests: () => (has('rests') ? [{ rests: true }] : []),
    stretch: () => (has('stretch') ? [{ stretch: true }] : []),
    finisherRound: () => round(Math.max(min, 2)),
    accessorySets: () => (has('sets') ? [{ sets: true }] : []),
    finisherRounds: () => round(min),
    engineHalf: () => engine('half'),
    engine: () => engine('all')
  };
  if (res.fullSeconds > budgetSeconds) {
    for (const k of cfg.order || ['extra', 'rests', 'stretch', 'finisherRound', 'accessorySets', 'finisherRounds', 'engineHalf', 'engine']) {
      let more = levels[k] ? levels[k]() : [];
      while (more.length && (k === 'extra' || res.remainingSeconds > budgetSeconds)) {
        cuts = Object.assign({ ...cuts }, ...more);
        res = run(cuts);
        more = k === 'finisherRounds' ? levels[k]() : [];
      }
    }
  }
  return { ...res, cuts, fits: res.remainingSeconds <= budgetSeconds };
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
 * The minutes to show on each row of the sheet, so that they always add up to the change in the time he sees.
 * order = the ids picked, in the order he ticked them; secondsWith(cuts) = the time left with those cuts. A ticked
 * row shows what it took off when it was added; an open row what a tick would take off now.
 */
export function minutesOf({ choices, cuts, order, secondsWith }) {
  const R = c => Math.round(secondsWith(c) / 60);
  const out = {};
  let sofar = {}, was = R({});
  const ids = [...order.filter(id => id in cuts), ...Object.keys(cuts).filter(id => !order.includes(id))];
  for (const id of ids) { sofar = { ...sofar, [id]: cuts[id] }; const now = R(sofar); out[id] = was - now; was = now; }
  for (const c of choices) if (!(c.id in cuts)) out[c.id] = was - R({ ...cuts, [c.id]: c.levels[0].value });
  return { rows: out, full: R({}), now: was };
}
