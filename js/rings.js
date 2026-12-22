// rings.js (v1.14) - the week at a glance: three rings on Home and on Session done.
// Lifts done of the plan's three, runs done of the two planned, and the VO2 max sessions (the Wednesday Engine
// finisher and the interval run) of two. Rules for what counts are in rules.json under "weekRings".
// v1.32.0 (Cameron, Dec 13: "Lets name it VO2 max or something if thats what its doing. Add abs section in here too"):
// the Hard efforts ring is called VO2 max and a tap on it says what counts; Home adds an Abs ring for the home core
// session (one a week).

import { el, showModal, closeModal } from './ui.js';
import { fmtDate, toISODate } from './data.js';
import { weekRuns, runDay, weekRange } from './runs.js';

const NS = 'http://www.w3.org/2000/svg';

/**
 * What the week holds so far. Returns [{ key, label, done, of, detail }] in ring order.
 * A lift counts once per week when a session for it is saved (complete or ended early). The Engine counts when
 * any session that week has engine minutes: Lift 2, or since v1.37.0 a catch-up or a lift it was added to (sessions
 * saved before v1.14 count when Lift 2 was completed).
 */
export function weekRings({ plan, rules, settings, sessions, runs, week, today }) {
  const cfg = (rules && rules.weekRings) || {};
  const inWeek = (sessions || []).filter(s => s.week === week && !s.catchUp);
  const liftIds = plan.sessions.map(s => s.id);
  const liftsDone = liftIds.filter(id => inWeek.some(s => s.sessionId === id));
  const rows = weekRuns({ plan, settings, runs: runs || [], week, today });
  const runsDone = rows.filter(r => r.status === 'done');
  const engineSession = cfg.engineSession || 'lift2';
  const engineHit = (sessions || []).filter(s => s.week === week && (s.engineMinutes > 0 || (s.sessionId === engineSession && s.engineMinutes == null && s.status === 'complete')))
    .sort((a, b) => (a.date < b.date ? -1 : 1))[0] || null;
  const engineDone = !!engineHit;
  const hardRun = cfg.hardRun || 'run1';
  const intervalsRow = rows.find(r => r.id === hardRun) || null;
  const intervalsDone = runsDone.some(r => r.id === hardRun);
  const hard = [engineDone ? 'Engine' : null, intervalsDone ? 'Intervals' : null].filter(Boolean);
  // v1.32.0: what the VO2 max sheet lists, one row a session, with the day it was done or is planned
  const liftName = (plan.sessions.find(s => s.id === engineSession) || {}).name || 'Lift 2';
  const runName = (plan.runs || []).find(r => r.id === hardRun);
  const items = [
    { key: 'engine', name: 'Engine', what: `${liftName.split(': ')[0]} finisher`, done: engineDone,
      date: engineHit ? engineHit.date : (plan.calendar ? runDay(plan, settings, engineSession, week) : null),
      minutes: engineHit && engineHit.engineMinutes > 0 ? engineHit.engineMinutes : null },
    { key: 'intervals', name: 'Intervals', what: runName ? runName.name.split(': ')[0] : 'Run 1', done: intervalsDone,
      date: intervalsDone && intervalsRow.run ? intervalsRow.run.date : (intervalsRow ? intervalsRow.date : null),
      status: intervalsRow ? intervalsRow.status : null }
  ];
  return [
    { key: 'lifts', label: 'Lifts', done: liftsDone.length, of: liftIds.length,
      detail: liftsDone.length ? plan.sessions.filter(s => liftsDone.includes(s.id)).map(s => (s.name.split(': ')[1] || s.name)).join(', ') : 'None yet' },
    { key: 'runs', label: 'Runs', done: runsDone.length, of: rows.length || (plan.runs || []).length,
      detail: runsDone.length ? runsDone.map(r => r.short).join(', ') : 'None yet' },
    { key: 'hard', label: 'VO2 max', done: hard.length, of: 2, detail: hard.length ? hard.join(', ') : 'Engine and Intervals to come', items, today: toISODate(today), weekEnd: weekRange(settings, week).end }
  ];
}

/**
 * v1.32.0: the Abs ring, the home core session done this week (one a week). `w` is core-view.js coreWeek(); null
 * before the core session starts (week 4), so no ring then.
 */
export function coreRing(w) {
  if (!w) return null;
  return { key: 'core', label: 'Abs', done: w.done ? 1 : 0, of: 1,
    detail: w.done ? `Home core ${w.version}, ${fmtDate(w.done.date)}` : `Home core ${w.version} to come` };
}

/** v1.32.0: the line under each VO2 max session in the sheet. */
function itemLine(it, todayIso, weekEnd) {
  if (it.done) return `Done ${it.date === todayIso ? 'today' : fmtDate(it.date)}${it.minutes ? ` · ${it.minutes} min` : ''}`;
  if (!it.date) return 'To come this week';
  if (it.date === todayIso) return 'Planned for today';
  if (it.date < todayIso) return `Planned ${fmtDate(it.date)}, not done yet. ${weekEnd && weekEnd <= todayIso ? 'Today is the last day it counts this week.' : `It counts any day until ${fmtDate(weekEnd)}.`}`;
  return `Planned ${fmtDate(it.date)}`;
}

/**
 * v1.32.0 (Cameron, Dec 13: "What are you tracking here", then "Is it giving me a benifit that no other workout is
 * doing?"): a tap on the VO2 max ring says which two sessions count, which are done, and why they get a ring.
 */
export function openVo2Sheet(ring) {
  const todayIso = ring.today || toISODate(new Date());
  showModal(el('div', { class: 'info-sheet vo2-sheet', id: 'vo2-sheet' }, [
    el('h2', {}, 'VO2 max this week'),
    el('p', { class: 'muted' }, `${ring.done} of ${ring.of} done. Two sessions a week count here.`),
    el('ul', { class: 'vo2-list' }, (ring.items || []).map(it => el('li', { class: 'vo2-item' + (it.done ? ' done' : ''), 'data-item': it.key }, [
      el('span', { class: 'vo2-mark', 'aria-hidden': 'true' }, it.done ? '✓' : ''),
      el('div', {}, [
        el('b', {}, `${it.name} · ${it.what}`),
        el('span', { class: 'muted' }, itemLine(it, todayIso, ring.weekEnd))
      ])
    ]))),
    el('p', { class: 'muted' }, 'These are the only sessions in the week that take your heart rate close to its max (170 to 180 for you). Time up there is what raises VO2 max, the most oxygen your body can use, which is the top end of your fitness. Lifting barely trains it, and the long run is kept easy on purpose to build the base under it, so neither counts here.'),
    el('p', { class: 'muted small' }, 'Helgerud et al. 2007: 4 x 4 min at 90 to 95% of max heart rate raised VO2 max, steady running did not. Milanović et al. 2015 (28 studies): intervals raised it more than steady training.'),
    el('button', { class: 'btn ghost', id: 'vo2-close', onclick: () => closeModal() }, 'Close')
  ]));
}

/** One ring as inline SVG; `k` is 0 to 1. */
function ring(k, cls) {
  const r = 26, c = 2 * Math.PI * r;
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 64 64'); svg.setAttribute('class', 'wk-ring ' + cls); svg.setAttribute('aria-hidden', 'true');
  const bg = document.createElementNS(NS, 'circle');
  Object.entries({ cx: 32, cy: 32, r, class: 'wk-ring-bg' }).forEach(([a, v]) => bg.setAttribute(a, v));
  const fg = document.createElementNS(NS, 'circle');
  Object.entries({ cx: 32, cy: 32, r, class: 'wk-ring-fg', 'stroke-dasharray': c.toFixed(1), 'stroke-dashoffset': (c * (1 - Math.max(0, Math.min(1, k)))).toFixed(1), transform: 'rotate(-90 32 32)' }).forEach(([a, v]) => fg.setAttribute(a, v));
  svg.append(bg, fg);
  return svg;
}

/**
 * v1.20.1 (Cameron, Nov 25: "I don't see nutrition added here"): today's protein as a fourth ring on Home, grams
 * against the goal, opening the Nutrition tab.
 */
export function proteinRing(total, goal) {
  return { key: 'protein', label: 'Protein today', done: Math.round(total), of: goal, unit: 'g', detail: `${Math.round(total)} of ${goal} g today` };
}

/** The card: three rings (four with protein, five with abs) with the count inside and the label under. onOpen(key) runs on a tap. */
export function ringsCard(rings, { week, onOpen, compact } = {}) {
  rings = rings.filter(Boolean);
  return el('div', { class: 'card wk-rings' + (compact ? ' compact' : '') + (rings.length >= 4 ? ' four' : '') + (rings.length === 5 ? ' five' : ''), id: compact ? null : 'week-rings' }, [
    compact ? null : el('h3', {}, `Week ${week} so far`),
    el('div', { class: 'wk-ring-row' }, rings.map(r => el(onOpen ? 'button' : 'div', {
      type: onOpen ? 'button' : null, class: 'ring-btn' + (r.done >= r.of && r.of ? ' full' : ''), 'data-ring': r.key,
      'aria-label': `${r.label}: ${r.done} of ${r.of}. ${r.detail}`,
      onclick: onOpen ? () => onOpen(r.key, r) : null
    }, [
      el('span', { class: 'wk-ring-wrap' }, [ring(r.of ? r.done / r.of : 0, 'r-' + r.key), el('span', { class: 'wk-ring-num' + (r.unit ? ' grams' : '') }, [String(r.done), el('small', {}, `/${r.of}`)])]),
      el('span', { class: 'wk-ring-label' }, r.label)
    ])))
  ]);
}
