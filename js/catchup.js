// catchup.js - what was left out of the lifts, what is still owed, and a catch-up session built from it.
// v1.8: sets skipped or never reached in a session saved this week, plus whole lifts whose day has passed.
// v1.37.0 (Cameron, Dec 21: "for trimmed sets and workouts keep a log of that and allow me to do a 'catch-up' workout
// that hits all these sets. For example i skipped engine last workout, this should be added next time"): what a trim
// cut is written down too (record.cut) and owed, the Engine included, and it stays on the list for a week
// (rules.catchUp.keepDays) or until he does that lift again. Pure functions, no DOM, no storage.

import { emomMinutesFor } from './engine.js';
import { weekNumber } from './data.js';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const weekPos = dow => (dow + 6) % 7; // the plan's week starts on Monday
export const CATCHUP_ID = 'catchup';
export const shortName = lift => (lift.name.includes(': ') ? lift.name.split(': ')[1] : lift.name);
const isWorkStep = st => !st.ramp;
const plural = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;

/** The weekday a lift is planned on, from plan.calendar: { dow, name } or null. */
export function plannedDay(plan, liftId) {
  const hit = Object.entries(plan.calendar || {}).find(([, id]) => id === liftId);
  return hit ? { dow: Number(hit[0]), name: DAYS[Number(hit[0])] } : null;
}

// ---- v1.39.4: which lift a day is for when he swaps days ----

/** He did this lift: it is complete, or has a work set done (one opened and closed again does not count). */
const didLift = s => s.status === 'complete' || (s.sets || []).some(st => isWorkStep(st) && st.done && !st.skipped);

/** Whether a plan lift is done in a week. */
export const liftDone = (sessions, id, week) => (sessions || []).some(s => s.sessionId === id && s.week === week && didLift(s));

/** The plan lift he did on a date (the newest, `sessions` being newest first), whichever day it was planned for, or null. */
export function liftDoneOn(plan, sessions, date) {
  const iso = isoOf(date);
  return (sessions || []).find(s => s.date === iso && plan.sessions.some(l => l.id === s.sessionId) && didLift(s)) || null;
}

/**
 * v1.39.4 (Cameron, Dec 23: Upper on Monday, Legs on Wednesday, and Home still said "Today: Lift 2: Upper"): the lift a
 * lift day is for. The planned one, or once that is done this week, the first lift of the week still open. Null on a day
 * with no lift planned and when the week's lifts are all done. { id, from: null | the day it was planned, early: that
 * day is still to come }
 */
export function liftForDay(plan, sessions, date, week) {
  const planned = (plan.calendar || {})[String(date.getDay())];
  if (!plan.sessions.some(l => l.id === planned)) return null;
  if (!liftDone(sessions, planned, week)) return { id: planned, from: null, early: false };
  const open = plan.sessions.map(l => ({ id: l.id, day: plannedDay(plan, l.id) })).filter(l => l.day && !liftDone(sessions, l.id, week))
    .sort((a, b) => weekPos(a.day.dow) - weekPos(b.day.dow))[0];
  return open ? { id: open.id, from: open.day.name, early: weekPos(open.day.dow) > weekPos(date.getDay()) } : null;
}

/** The next lift to do and its day, from today on (from tomorrow once he has lifted today): { id, iso, from, early } or null. */
export function nextLift(plan, settings, sessions, today) {
  for (let i = 0; i < 8; i++) {
    const d = new Date(today); d.setDate(d.getDate() + i);
    const week = weekNumber(d, settings.startDate);
    if (week < 1 || (i === 0 && liftDoneOn(plan, sessions, d))) continue;
    const lift = liftForDay(plan, sessions, d, week);
    if (lift) return { ...lift, iso: isoOf(d) };
  }
  return null;
}

/** Days with nothing planned, in week order: the Slack days. */
export function slackDays(plan) {
  return Object.entries(plan.calendar || {}).filter(([, id]) => !id).map(([d]) => Number(d)).sort((a, b) => weekPos(a) - weekPos(b)).map(d => DAYS[d]);
}

// ---- v1.37.0: what a workout left out (record.cut) ----

/**
 * What a list of steps holds: work sets by block and exercise, Engine minutes (or its test) and the stretch, each as
 * the item record.cut uses. The optional Extra, warm-ups, ramp-ups and rests are never counted.
 */
export function workOf(steps) {
  const by = new Map();
  const at = (key, init) => { if (!by.has(key)) by.set(key, init); return by.get(key); };
  for (const s of steps || []) {
    if (s.iftime) continue;
    if (s.kind === 'set' && s.exerciseId && !s.ramp) at(`set|${s.blockId}|${s.exerciseId}`, { kind: 'set', blockId: s.blockId, exerciseId: s.exerciseId, name: s.name, sets: 0 }).sets += 1;
    else if (s.blockType === 'emom' && s.kind === 'timed') {
      const test = s.round == null;   // the 2,000 m row in weeks 2 and 12
      const e = at(`engine|${s.blockId}|${test ? 'test' : ''}`, { kind: 'engine', blockId: s.blockId, name: test ? s.name : (s.blockName || 'Engine'), minutes: 0, ...(test ? { test: true } : {}) });
      e.minutes += Math.round((s.seconds || 0) / 60);
    } else if (s.blockType === 'stretch') at(`stretch|${s.blockId}|`, { kind: 'stretch', blockId: s.blockId, name: 'Stretch', seconds: 0 }).seconds += s.seconds || 0;
  }
  return [...by.values()];
}

const sameWork = (a, b) => a.kind === b.kind && a.blockId === b.blockId && (a.exerciseId || null) === (b.exerciseId || null) && !!a.test === !!b.test;

/**
 * What the finished workout left out of the full one: `full` = workOf() of the steps it was built with, before any
 * trim; `steps` = the steps as they ended. Sets a trim took out (sets he skipped are on the record already), Engine
 * minutes trimmed or skipped (they have no set records), the stretch when it was trimmed. why: 'trim' | 'skip'.
 * Work made up from another day (block ids "lift:block") is left out: it is still owed where it came from.
 */
export function cutFrom(full, steps) {
  const now = workOf(steps);
  const done = workOf((steps || []).filter(s => s.done && !s.skipped));
  const out = [];
  for (const f of full || []) {
    if (String(f.blockId).includes(':')) continue;
    const kept = now.find(x => sameWork(x, f));
    if (f.kind === 'set') {
      const sets = f.sets - (kept ? kept.sets : 0);
      if (sets > 0) out.push({ kind: 'set', blockId: f.blockId, exerciseId: f.exerciseId, name: f.name, sets, why: 'trim' });
    } else if (f.kind === 'engine') {
      const did = done.find(x => sameWork(x, f));
      const minutes = f.minutes - (did ? did.minutes : 0);
      if (minutes > 0) out.push({ kind: 'engine', blockId: f.blockId, name: f.name, minutes, of: f.minutes, ...(f.test ? { test: true } : {}), why: kept && kept.minutes >= f.minutes ? 'skip' : 'trim' });
    } else if (!kept && f.seconds > 0) out.push({ kind: 'stretch', blockId: f.blockId, name: 'Stretch', minutes: Math.round(f.seconds / 60), why: 'trim' });
  }
  return out;
}

/**
 * record.cut for a session saved before v1.37.0, read from its trim notes ("Dropped finisher round 3", "Engine left
 * out today") and its Engine minutes. Used once, by upgrade1370. Null when the session already has it, is not a plan
 * lift, or left nothing out.
 */
export function cutFromNotes(plan, r) {
  const lift = r && !r.cut ? plan.sessions.find(l => l.id === r.sessionId) : null;
  if (!lift) return null;
  const notes = (r.trims || []).map(t => t.replace(/\s*\(saves \d+ min\)$/, ''));
  const undone = !!(r.short && r.short.undone) || notes.some(n => n.startsWith('Trim undone'));
  const out = [];
  const add = (blockId, st, n) => {
    const e = out.find(x => x.kind === 'set' && x.blockId === blockId && x.exerciseId === st.exerciseId);
    if (e) e.sets += n; else out.push({ kind: 'set', blockId, exerciseId: st.exerciseId, name: st.name, sets: n, why: 'trim' });
  };
  const work = (r.sets || []).filter(isWorkStep);
  const once = list => list.filter((st, i) => list.findIndex(x => x.exerciseId === st.exerciseId && x.blockId === st.blockId) === i);
  for (const n of undone ? [] : notes) {
    const fin = lift.blocks.find(b => b.type === 'finisher' && (n.startsWith(`${b.name}: `) || n.startsWith(`Dropped ${b.name.toLowerCase()} round`)));
    const rounds = n.match(/: (\d+) rounds? instead of (\d+)$/);
    if (fin) { once(work.filter(st => st.blockId === fin.id)).forEach(st => add(fin.id, st, rounds ? rounds[2] - rounds[1] : 1)); continue; }
    const acc = n.match(/^(.+): (?:\d+ sets? instead of \d+|one set fewer each)$/);
    if (acc) { const names = acc[1].split(', '); once(work.filter(st => names.includes(st.name))).forEach(st => add(st.blockId, st, 1)); continue; }
    const str = n.match(/^Stretch moved to later: do the (\d+) min/);
    if (str) out.push({ kind: 'stretch', blockId: 'stretch', name: 'Stretch', minutes: Number(str[1]), why: 'trim' });
  }
  const eng = lift.blocks.find(b => b.type === 'emom');
  if (eng && r.engineMinutes != null) {       // null: saved before the app kept Engine minutes
    const { minutes, test } = emomMinutesFor(eng, r.week);
    const of = test ? Math.round(test.seconds / 60) : minutes;
    const left = test ? (r.engineMinutes > 0 ? 0 : of) : of - r.engineMinutes;
    if (left > 0) out.push({ kind: 'engine', blockId: eng.id, name: test ? test.name : eng.name, minutes: left, of, ...(test ? { test: true } : {}), why: notes.some(n => n.startsWith(`${eng.name} left out`) || n.startsWith(`${eng.name}: `)) ? 'trim' : 'skip' });
  }
  const order = id => lift.blocks.findIndex(b => b.id === id);
  return out.length ? out.sort((a, b) => order(a.blockId) - order(b.blockId)) : null;
}

/** The week a made-up part belongs to: the catch-up's own, unless it says it came from an earlier one. */
export const sourceWeek = (s, liftId) => (s.catchUpFrom && s.catchUpFrom[liftId] != null ? s.catchUpFrom[liftId] : s.week);

/** What has been made up for a lift's week: { sets: { "block:exercise": n }, engine: minutes, date: the last day } */
function madeUpFor(sessions, liftId, week) {
  const out = { sets: {}, engine: 0, date: null };
  const saw = s => { if (!out.date || s.date > out.date) out.date = s.date; };
  for (const s of sessions || []) {
    if (s.sessionId === CATCHUP_ID && sourceWeek(s, liftId) === week) {
      for (const st of s.sets || []) {
        if (!isWorkStep(st) || !st.done || st.skipped || !String(st.blockId || '').startsWith(`${liftId}:`)) continue;
        const key = `${st.blockId.slice(liftId.length + 1)}:${st.exerciseId}`;
        out.sets[key] = (out.sets[key] || 0) + 1; saw(s);
      }
    }
    const e = s.madeUpEngine;
    if (e && e.lift === liftId && e.week === week && e.minutes > 0) { out.engine += e.minutes; saw(s); }
  }
  return out;
}

/**
 * What one week's sessions of a lift left undone, less what was made up since. trimmed: count what a trim took out as
 * well as what was skipped. Returns { blocks: [{ blockId, items }], sets, engine: { blockId, name, minutes, test } | null }.
 */
function leftOver(plan, lift, recs, made, trimmed) {
  const out = { blocks: [], sets: 0, engine: null };
  const cutOf = (r, pred) => (trimmed && r.cut ? r.cut.filter(pred) : []);
  for (const block of lift.blocks) {
    if (block.type === 'emom' && trimmed) {
      // a session from before the app kept Engine minutes says nothing about it
      const known = recs.filter(r => r.engineMinutes != null);
      const left = known.map(r => cutOf(r, c => c.kind === 'engine' && c.blockId === block.id)[0] || null);
      const best = left.length && !left.includes(null) ? left.reduce((a, b) => (b.minutes < a.minutes ? b : a)) : null;
      const minutes = best ? best.minutes - made.engine : 0;
      if (minutes > 0) out.engine = { blockId: block.id, name: best.name, minutes, ...(best.test ? { test: true } : {}) };
      continue;
    }
    if (!block.items || block.type === 'warmup' || block.type === 'stretch' || block.type === 'iftime') continue;
    const items = [];
    for (const item of block.items) {
      if (!item.exercise) continue;
      // v1.15: a lift done twice in a week owes only what is still missing after the better attempt (Cameron ended
      // Monday's Legs early with nothing done, then did all of it Tuesday; it used to owe Monday's sets as well)
      const per = recs.map(r => {
        const mine = (r.sets || []).filter(st => st.exerciseId === item.exercise && st.blockId === block.id && isWorkStep(st));
        const cut = cutOf(r, c => c.kind === 'set' && c.exerciseId === item.exercise && c.blockId === block.id).reduce((a, c) => a + c.sets, 0);
        return { n: mine.length + cut, left: mine.filter(st => st.skipped || !st.done).length + cut };
      }).filter(a => a.n);
      const left = (per.length ? Math.min(...per.map(a => a.left)) : 0) - (made.sets[`${block.id}:${item.exercise}`] || 0);
      if (left <= 0) continue;
      const ex = plan.exercises[item.exercise];
      items.push({
        exerciseId: item.exercise, name: ex ? ex.name : item.exercise, sets: left,
        // v1.18.1 (rules R4 rule 11): no undoStall any more. A skipped set never adds to the flat count, so making
        // it up has nothing to take back.
        hadDone: recs.some(r => (r.sets || []).some(st => st.exerciseId === item.exercise && isWorkStep(st) && st.done && !st.skipped))
      });
    }
    if (items.length) { out.blocks.push({ blockId: block.id, items }); out.sets += items.reduce((a, i) => a + i.sets, 0); }
  }
  return out;
}

const entryFor = (plan, lift) => { const day = plannedDay(plan, lift.id); return { id: lift.id, name: lift.name, short: shortName(lift), missed: false, day: day ? day.name : null, sets: 0, blocks: [], engine: null }; };
const passed = (plan, lift, today) => { const day = plannedDay(plan, lift.id); return !!(today && day && weekPos(day.dow) < weekPos(today.getDay())); };
const summed = (week, lifts) => ({ week, lifts, totalSets: lifts.reduce((a, l) => a + l.sets, 0), engineMinutes: lifts.reduce((a, l) => a + (l.engine ? l.engine.minutes : 0), 0), missed: lifts.filter(l => l.missed).map(l => l.id) });

/**
 * weekOwed({ plan, sessions, week, today }): the sets skipped or not reached in one week and not made up since, plus the
 * lifts whose day passed (only with `today`). Trimmed work is not in it: Progress reads this to tell a lift that was
 * ended early from one made whole. Home and the catch-up use owedNow.
 * returns { week, lifts: [{ id, name, short, missed, day, sets, blocks: [{ blockId, items: [{ exerciseId, name, sets, hadDone }] }] }],
 *           totalSets, missed: [lift ids] }
 */
export function weekOwed({ plan, sessions, week, today }) {
  const inWeek = (sessions || []).filter(s => s.week === week);
  const lifts = [];
  for (const lift of plan.sessions) {
    const recs = inWeek.filter(s => s.sessionId === lift.id);
    const out = entryFor(plan, lift);
    if (!recs.length) {
      out.missed = passed(plan, lift, today);
      if (out.missed) lifts.push(out);
      continue;
    }
    Object.assign(out, leftOver(plan, lift, recs, madeUpFor(sessions, lift.id, week), false));
    if (out.sets) lifts.push(out);
  }
  return summed(week, lifts);
}

const dayNumber = iso => { const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number); return Math.round(Date.UTC(y, m - 1, d) / 86400000); };
const isoOf = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const addDays = (iso, n) => new Date(dayNumber(iso) * 86400000 + n * 86400000).toISOString().slice(0, 10);
/** The last day something left out on `iso` can be made up. */
const lastDayFor = (rules, iso) => addDays(iso, (((rules && rules.catchUp) || {}).keepDays || 7) - 1);
/** Weeks that start clean (rules.catchUp.startFresh): nothing from an earlier week is added to the retest (or a lighter week, when the plan has one). */
const startsFresh = (plan, rules, week) => (plan.phases || []).some(p => p.weeks.includes(week) && (((rules && rules.catchUp) || {}).startFresh || []).includes(p.id));

/**
 * v1.37.0: everything on the catch-up list today. For each lift, its latest week in the log: what was trimmed, skipped
 * or not reached, Engine minutes too, less what was made up since. It stays for rules.catchUp.keepDays days (the day of
 * the workout is the first), so a Friday's sets no longer go on Sunday night; doing the lift again replaces it, and
 * clearedAt (settings.catchUpClearedAt, his Drop these) takes off everything saved before it. A lift whose day passed
 * this week with nothing logged is offered whole, as before. Same shape as weekOwed, plus per lift { week, date, until,
 * engine: { blockId, name, minutes, test } | null } and engineMinutes.
 */
export function owedNow({ plan, rules, sessions, week, today, clearedAt }) {
  const iso = isoOf(today);
  const lifts = [];
  for (const lift of plan.sessions) {
    const recs = (sessions || []).filter(s => s.sessionId === lift.id && s.week <= week);
    const out = entryFor(plan, lift);
    if (!recs.some(s => s.week === week) && passed(plan, lift, today)) { out.missed = true; lifts.push(out); continue; }
    const from = recs.length ? Math.max(...recs.map(s => s.week)) : null;
    if (from == null || (from !== week && startsFresh(plan, rules, week))) continue;
    const mine = recs.filter(s => s.week === from);
    const last = mine.reduce((a, b) => (String(b.startedAt || b.date) > String(a.startedAt || a.date) ? b : a));
    const until = lastDayFor(rules, last.date);
    if (iso > until) continue;
    if (clearedAt && String(last.endedAt || last.startedAt || last.date) <= String(clearedAt)) continue;
    Object.assign(out, leftOver(plan, lift, mine, madeUpFor(sessions, lift.id, from), true), { week: from, date: last.date, until });
    if (out.sets || out.engine) lifts.push(out);
  }
  return summed(week, lifts);
}

/** Sets a lift still owes from a week (0 when everything skipped has been made up). */
export function owedSetsFor(plan, sessions, liftId, week) {
  const l = weekOwed({ plan, sessions, week }).lifts.find(x => x.id === liftId);
  return l ? l.sets : 0;
}

const engineText = e => (e.test ? e.name : `${e.name} ${e.minutes} min`);

/** One line per lift for the Home card: "Romanian deadlift 1 set, Standing calf raise 2 sets, Engine 12 min". */
export function owedLines(owed) {
  return owed.lifts.filter(l => l.sets || l.engine).map(l => ({
    id: l.id, short: l.short, date: l.date || null, until: l.until || null,
    text: [...l.blocks.flatMap(b => b.items).map(i => `${i.name} ${plural(i.sets, 'set')}`), l.engine ? engineText(l.engine) : null].filter(Boolean).join(', ')
  }));
}

/** "6 sets and 12 Engine minutes", "12 Engine minutes", "1 set": the size of the list in words. */
export function owedSize(owed) {
  return [owed.totalSets ? plural(owed.totalSets, 'set') : null, owed.engineMinutes ? `${owed.engineMinutes} Engine minutes` : null].filter(Boolean).join(' and ');
}

/** The Engine as a block to make up: the stations of the week it was cut from and only the minutes still owed. */
function engineBlockFor(plan, l) {
  const src = plan.sessions.find(s => s.id === l.id).blocks.find(b => b.id === l.engine.blockId);
  return { ...src, id: `${l.id}:${src.id}`, forWeek: l.week, onlyMinutes: l.engine.test ? null : l.engine.minutes, minutes: l.engine.minutes, makesUp: { lift: l.id, week: l.week }, ...(l.date ? { fromDay: DAYS[new Date(dayNumber(l.date) * 86400000).getUTCDay()] } : {}) };
}

/**
 * A session made of what is owed, in the shape plan.sessions use, or null when nothing is.
 * Each block keeps its type where it can: a superset with one exercise left becomes straight sets with a full rest,
 * a finisher runs as many rounds as its most-owed exercise. Block ids are "lift:block", which is how saved sets
 * are matched back to the session they came from. v1.37.0: the Engine comes last, before the stretch.
 */
export function buildCatchUpSession(plan, rules, owed) {
  const cfg = rules.catchUp || {};
  const blocks = [];
  const engines = [];
  const info = {};
  const from = {};
  for (const l of owed.lifts) {
    if (!l.sets && !l.engine) continue;
    if (l.week != null) from[l.id] = l.week;
    if (l.engine) engines.push(engineBlockFor(plan, l));
    const lift = plan.sessions.find(s => s.id === l.id);
    for (const ob of l.blocks) {
      const src = lift.blocks.find(b => b.id === ob.blockId);
      const count = Object.fromEntries(ob.items.map(i => [i.exerciseId, i.sets]));
      ob.items.forEach(i => { const cur = info[i.exerciseId] || { hadDone: false }; info[i.exerciseId] = { hadDone: cur.hadDone || i.hadDone }; });
      const kept = src.items.filter(it => count[it.exercise]);
      const label = /^[A-Z]$/.test(src.name) ? `block ${src.name}` : src.name.toLowerCase();
      const base = { id: `${l.id}:${src.id}`, name: `${l.short} · ${label}`, minutes: src.minutes };
      if (src.type === 'finisher') {
        const rounds = Math.max(...kept.map(it => count[it.exercise]));
        blocks.push({ ...base, type: 'finisher', rounds, roundRestSeconds: src.roundRestSeconds,
          items: kept.map(it => ({ ...it, rounds: Array.from({ length: count[it.exercise] }, (_, k) => k + 1) })) });
      } else if (src.type === 'superset' && kept.length === 2) {
        blocks.push({ ...base, type: 'superset', items: kept.map(it => ({ ...it, sets: count[it.exercise] })) });
      } else {
        const restSeconds = Math.max(cfg.singleRestSeconds || 0, ...src.items.map(it => it.restSeconds || 0));
        blocks.push({ ...base, type: 'straight', items: kept.map(it => ({ ...it, sets: count[it.exercise], restSeconds: src.type === 'superset' ? restSeconds : it.restSeconds })) });
      }
    }
  }
  if (!blocks.length && !engines.length) return null;
  return {
    id: CATCHUP_ID, name: 'Catch-up', logName: 'Catch-up', catchUp: true, catchUpInfo: info, ...(Object.keys(from).length ? { catchUpFrom: from } : {}),
    goal: 'What you trimmed, skipped or did not reach, in the order it was planned.',
    blocks: [
      { id: 'warmup', type: 'warmup', name: 'Warm-up', items: cfg.warmup || [{ name: 'Bike, easy', seconds: 180 }] },
      ...blocks, ...engines,
      ...(cfg.includeStretch === false ? [] : [{ id: 'stretch', type: 'stretch', name: 'Stretch', minutes: 5 }])
    ]
  };
}

/** The owed lift whose Engine can go on the end of `session`, or null (a session with its own Engine needs no second). */
export function engineToAdd(session, owed) {
  if (!session || session.catchUp || (session.blocks || []).some(b => b.type === 'emom')) return null;
  return owed.lifts.find(l => l.engine) || null;
}

/** An interval run is logged for today: the Engine is the same kind of hard, so it is better on another day. */
export function ranIntervals({ plan, runs, today }) {
  const fast = plan.runs.filter(r => /interval/i.test(r.type)).map(r => r.type);
  return (runs || []).some(r => r.date === isoOf(today) && fast.includes(r.type));
}

/**
 * "This should be added next time": the Engine to put on the end of this lift, or null. { lift, from: 'Monday', minutes,
 * on, why }: on = added unless he takes it off; not on the day of the interval run, since the two are the same kind of
 * hard. Trim on the start page changes it either way.
 */
export function engineAddOn({ plan, session, owed, runs, today }) {
  const lift = engineToAdd(session, owed);
  if (!lift) return null;
  const ran = ranIntervals({ plan, runs, today });
  return { lift, from: lift.date === isoOf(today) ? 'today' : DAYS[new Date(dayNumber(lift.date) * 86400000).getUTCDay()], minutes: lift.engine.minutes, on: !ran, why: ran ? 'You ran intervals today, so it is left out unless you untick it.' : null };
}

/** v1.37.0: a plan session with an owed Engine after its own work, before the Extra and the stretch. */
export function withOwedEngine(plan, session, l) {
  const blocks = [...session.blocks];
  const at = blocks.findIndex(b => b.type === 'iftime' || b.type === 'stretch');
  blocks.splice(at < 0 ? blocks.length : at, 0, engineBlockFor(plan, l));
  return { ...session, blocks };
}

// ---- v1.37.0: the log of what was left out ----

/** What one saved lift left out, as short texts in the plan's order: ["Overhead triceps extension 1 set", "Engine 12 min", "Stretch 6 min"]. */
export function leftOutItems(plan, r) {
  const lift = plan.sessions.find(l => l.id === r.sessionId);
  if (!lift) return [];
  const sets = new Map();
  const add = (blockId, exerciseId, name, n) => { const k = `${blockId}:${exerciseId}`; const e = sets.get(k) || { blockId, name, n: 0 }; e.n += n; sets.set(k, e); };
  for (const st of r.sets || []) if (isWorkStep(st) && (st.skipped || !st.done)) add(st.blockId, st.exerciseId, st.name, 1);
  const timed = [];
  for (const c of r.cut || []) {
    if (c.kind === 'set') add(c.blockId, c.exerciseId, c.name, c.sets);
    else timed.push({ blockId: c.blockId, kind: c.kind, text: c.kind === 'engine' ? engineText(c) : `Stretch ${c.minutes} min` });
  }
  if (r.stretchSkipped && !timed.some(x => x.kind === 'stretch')) timed.push({ blockId: 'stretch', kind: 'stretch', text: 'Stretch' });
  const order = id => { const i = lift.blocks.findIndex(b => b.id === id); return i < 0 ? 98 : i; };
  return [...[...sets.values()].map(e => ({ blockId: e.blockId, kind: 'set', text: `${e.name} ${plural(e.n, 'set')}` })), ...timed]
    .sort((a, b) => order(a.blockId) - order(b.blockId));
}

/**
 * The log: every saved lift that left something out, newest first, and what became of it.
 * [{ id, date, week, short, items: [text], state, on }], state:
 *   'open' on the list until `on`; 'part' the same with some of it made up; 'made' made up on `on`; 'again' the lift was
 *   done again on `on`; 'dropped' he took it off the list on `on`; 'expired' its last day was `on`; 'closed' off the
 *   list early for the reason in `why`; 'none' only the stretch was left out, which is never owed.
 * A session with no work set done (opened and closed) is not in it.
 */
export function leftOutLog({ plan, rules, sessions, week, today, clearedAt }) {
  const open = owedNow({ plan, rules, sessions, week, today, clearedAt }).lifts;
  const out = [];
  for (const r of sessions || []) {
    const lift = plan.sessions.find(l => l.id === r.sessionId);
    if (!lift || !(r.sets || []).some(st => isWorkStep(st) && st.done && !st.skipped)) continue;
    const items = leftOutItems(plan, r);
    if (!items.length) continue;
    const e = { id: r.id, date: r.date, week: r.week, short: shortName(lift), items: items.map(i => i.text), state: 'none', on: null };
    if (items.some(i => i.kind !== 'stretch')) {
      const made = madeUpFor(sessions, lift.id, r.week);
      const rest = leftOver(plan, lift, [r], made, true);
      const listed = open.find(l => l.id === lift.id && l.week === r.week && l.date === r.date && (l.sets || l.engine));
      const again = (sessions || []).filter(s => s.sessionId === r.sessionId && s.id !== r.id && String(s.startedAt || s.date) > String(r.startedAt || r.date))
        .sort((a, b) => (String(a.startedAt || a.date) < String(b.startedAt || b.date) ? -1 : 1))[0];
      if (made.date && !rest.sets && !rest.engine) { e.state = 'made'; e.on = made.date; }
      else if (listed) { e.state = made.date ? 'part' : 'open'; e.on = listed.until; }
      else if (again) { e.state = 'again'; e.on = again.date; }
      else if (clearedAt && String(r.endedAt || r.date) <= String(clearedAt) && isoOf(new Date(clearedAt)) <= lastDayFor(rules, r.date)) { e.state = 'dropped'; e.on = isoOf(new Date(clearedAt)); }
      else if (isoOf(today) <= lastDayFor(rules, r.date)) {
        // still inside its week, but the list has something better: the whole lift is due, or the week starts clean
        e.state = 'closed'; e.on = null; e.why = startsFresh(plan, rules, week) && r.week !== week ? 'this week starts clean' : `${e.short} itself is due`;
      } else { e.state = 'expired'; e.on = lastDayFor(rules, r.date); }
    }
    out.push(e);
  }
  return out.sort((a, b) => String(b.date).localeCompare(String(a.date)));
}

/** How often the Engine really happened: { done, of } over the last `n` lifts that had one, made-up ones counted. Null with none. */
export function engineRecord(plan, sessions, n = 4) {
  const lift = plan.sessions.find(l => l.blocks.some(b => b.type === 'emom'));
  if (!lift) return null;
  const list = (sessions || []).filter(s => s.sessionId === lift.id && s.engineMinutes != null).sort((a, b) => String(b.startedAt || b.date).localeCompare(String(a.startedAt || a.date))).slice(0, n);
  if (!list.length) return null;
  return { short: shortName(lift), of: list.length, done: list.filter(s => s.engineMinutes > 0 || madeUpFor(sessions, lift.id, s.week).engine > 0).length };
}
