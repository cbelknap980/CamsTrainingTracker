// next-view.js (v1.41.0) - "Next time: go up or hold?" on Session done, and on Home and that session in Progress until
// the lift comes round again. Cameron, Dec 27 2026: "at the end of workout summery it asks if we should keep or hold weight or
// reps." One row a lift: what he did, then a button for each choice (next-choice.js). The plan's own is marked and
// already on; a tap on another saves it at once as the next target. Main lifts are open; the smaller lifts and the
// Engine fold to one line each. A tap on a lift's name shows the whole reason.

import { el } from './ui.js';
import { getSession, getSessions, getSettings, getTargets, putSession, replaceTarget } from './store.js';
import { liftQuestions, stationQuestions, pickLift, pickStation } from './next-choice.js';
import { engineLines } from './engine.js';

const cap = s => (s ? s.charAt(0).toUpperCase() + s.slice(1) : '');
// the rules' short reasons, two in one: "not rated, counted as Hard: Hard day: one more rep" says Hard once
const tidy = s => s.replace('Hard: Hard at the top reps: holds', 'Hard at the top reps, so it holds').replace('Hard: Hard day: ', 'Hard: ').replace(/follows (the weight used|your doubles)/, 'the middle weight of your doubles');

/** "5 up, 2 hold": what is chosen in a folded group. */
export function groupText(rows) {
  const n = d => rows.filter(r => r.dir === d).length;
  return [[n(1), 'up'], [n(0), 'hold'], [n(-1), 'down']].filter(([c]) => c).map(([c, w]) => `${c} ${w}`).join(', ');
}

/** Under the buttons: why the plan picked it, or that he picked another. */
export function whyText(q) {
  const on = q.options.find(o => o.on), plan = q.options.find(o => o.plan);
  if (on && !on.plan && plan) return `${q.picked && !q.picked.plan ? 'Your pick' : 'Set since'}. The plan said ${plan.nums}${q.why ? `: ${tidy(q.why)}` : ''}.`;
  return q.why ? `${cap(tidy(q.why))}.` : '';
}

/**
 * The part of a saved session that sets next time. record is changed in place when he picks, so the page it sits on
 * stays right. from: the workout it is about, where the page does not say; onPick: after a lift's pick is saved. canPick (a value or a promise) false (a computer that only views the phone) or nothing left to ask: the lines alone, as before.
 */
export function nextPart(record, { plan, rules, canPick = true, extra = null, from = '', onPick = null, bare = false } = {}) {
  const root = el('div', { class: bare ? 'next-part' : 'card next-part', id: 'next-part' });
  const open = { small: false, engine: false, more: new Set() };
  let busy = Promise.resolve();

  const linesOnly = (lines, eng) => {
    root.innerHTML = '';
    root.append(el(bare ? 'h3' : 'h2', {}, bare ? 'What changed' : 'What changed for next time'),
      from ? el('p', { class: 'muted next-note' }, from) : '',
      lines.length ? el('ul', { class: 'lines' }, lines.map(l => el('li', {}, l.text))) : el('p', { class: 'muted' }, 'Nothing logged, nothing changed.'));
    if (eng.length) root.append(el('h3', { style: 'margin-top:12px' }, 'Engine'), el('ul', { class: 'lines', id: 'engine-lines' }, eng.map(l => el('li', {}, l.text))));
    if (extra) root.append(extra);
  };

  const row = (q, kind, save) => {
    const more = open.more.has(q.id), why = whyText(q);
    return el('div', { class: 'next-row', 'data-next': q.id }, [
      el('button', { type: 'button', class: 'next-head', 'aria-expanded': String(more), onclick: () => { if (more) open.more.delete(q.id); else open.more.add(q.id); paint(); } }, [el('b', {}, q.name), el('span', { class: 'muted' }, q.did)]),
      el('div', { class: 'segmented next-opts', role: 'group', 'aria-label': `${q.name}, next time`, style: `grid-template-columns: repeat(${q.options.length}, 1fr)` }, q.options.map(o => el('button', {
        type: 'button', class: o.on ? 'on' : '', 'aria-pressed': String(o.on), 'data-label': o.label, 'data-plan': o.plan ? '1' : null, onclick: () => save(q, o)
      }, [el('b', {}, o.nums), el('span', {}, o.label), el('small', {}, o.plan ? 'Plan' : '')]))),
      why && (kind === 'main' || more || (q.options.find(o => o.on) || {}).plan !== true) ? el('p', { class: 'muted next-why' }, why) : null,
      more && q.text ? el('p', { class: 'muted next-why' }, q.text) : null
    ]);
  };

  const pickedLift = (q, o) => { busy = busy.then(async () => {
    const [saved, targets, settings] = await Promise.all([getSession(record.id), getTargets(), getSettings()]);
    // from the session as it is saved now: the page may hold a copy from before a rating
    const r = pickLift({ record: saved || record, exerciseId: q.id, t: o.t, targets, plan, rules, settings, now: new Date().toISOString() });
    await putSession(r.record); await replaceTarget(q.id, r.target);
    Object.assign(record, r.record);
    await paint();
    if (onPick) await onPick();
  }); };
  const pickedStation = (q, o) => { busy = busy.then(async () => {
    const rec = pickStation({ record: (await getSession(record.id)) || record, id: q.id, t: o.t });
    await putSession(rec);
    Object.assign(record, rec);
    await paint();
  }); };

  async function paint() {
    Object.assign(record, await getSession(record.id).catch(() => null));
    const changed = record.whatChanged || [], eng = engineLines(record, plan, rules);
    let lifts = [], stations = [];
    if (await canPick) {
      const [sessions, targets, settings] = await Promise.all([getSessions(), getTargets(), getSettings()]);
      lifts = liftQuestions({ record, sessions, targets, plan, rules, settings, today: new Date() });
      stations = stationQuestions({ record, sessions, plan, rules });
    }
    if (!lifts.length && !stations.length) { linesOnly(changed, eng); return; }
    const main = lifts.filter(q => q.main), small = lifts.filter(q => !q.main);
    const fold = (key, name, rows, save) => {
      if (!rows.length) return null;
      const d = el('details', { class: 'next-fold', id: `next-${key}`, ...(open[key] ? { open: true } : {}) }, [el('summary', {}, [el('b', {}, name), el('span', { class: 'muted' }, groupText(rows))]), ...rows.map(q => row(q, key, save))]);
      d.addEventListener('toggle', () => { open[key] = d.open; });
      return d;
    };
    const heavy = lifts.find(q => q.heavyStart);
    const asked = new Set(lifts.map(q => q.id)), rest = changed.filter(l => !asked.has(l.exerciseId));
    const other = eng.filter(l => !stations.some(q => q.id === l.id));
    const parts = [
      el(bare ? 'h3' : 'h2', {}, 'Next time: go up or hold?'),
      el('p', { class: 'muted next-note' }, `${from ? `${from} ` : ''}The plan’s choice is on. Tap to change it.`),
      heavy ? el('p', { class: 'muted next-note', id: 'next-heavy' }, `The heavier weeks start in week ${heavy.week}: main lifts go up about ${Math.round((rules.phases.heavy.startWeightFactor - 1) * 100)}% for ${rules.phases.heavy.mainLiftReps[0]} reps, and that is in these numbers.`) : null,
      ...main.map(q => row(q, 'main', pickedLift)),
      main.length ? fold('small', `${small.length} smaller ${small.length === 1 ? 'lift' : 'lifts'}`, small, pickedLift) : null,
      ...(main.length ? [] : small.map(q => row(q, 'small', pickedLift))),
      fold('engine', 'Engine', stations, pickedStation),
      rest.length ? el('ul', { class: 'lines next-rest' }, rest.map(l => el('li', {}, l.text))) : null,
      other.length ? el('ul', { class: 'lines next-rest', id: 'engine-lines' }, other.map(l => el('li', {}, l.text))) : null,
      extra
    ];
    root.innerHTML = '';
    root.append(...parts.filter(Boolean));
  }
  paint().catch(() => linesOnly(record.whatChanged || [], []));
  return root;
}
