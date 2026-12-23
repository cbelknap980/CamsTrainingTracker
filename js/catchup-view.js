// catchup-view.js (v1.37.0) - what the catch-up list and the "Trimmed and skipped" log look like. Home and Progress
// both draw from here; the rules (what is owed, for how long, what became of it) are in catchup.js.
import { el, infoBtn, showModal, closeModal } from './ui.js';
import { fmtDate } from './data.js';
import { owedLines, leftOutLog, engineRecord } from './catchup.js';

const rowsShown = 4;

/** The catch-up list, one line per lift: "Upper · Mon, Dec 21: Engine 12 min", then "Open until Sun, Dec 27" */
export function owedList(owed) {
  return el('ul', { class: 'lines owed-list' }, owedLines(owed).map(l => el('li', { 'data-owed': l.id }, [
    el('b', {}, `${l.short}${l.date ? ` · ${fmtDate(l.date)}` : ''}: `), l.text,
    l.until ? el('span', { class: 'muted owed-until' }, `Open until ${fmtDate(l.until)}`) : null
  ])));
}

/** What became of one entry of the log, in words, and the color it gets. */
export function stateText(e) {
  switch (e.state) {
    case 'open': return ['open', `On the catch-up list until ${fmtDate(e.on)}`];
    case 'part': return ['open', `Partly made up, the rest is on the list until ${fmtDate(e.on)}`];
    case 'made': return ['good', `✓ Made up ${fmtDate(e.on)}`];
    case 'again': return ['', `${e.short} was done again ${fmtDate(e.on)}`];
    case 'dropped': return ['', `You dropped it ${fmtDate(e.on)}`];
    case 'expired': return ['', `Not made up by ${fmtDate(e.on)}`];
    case 'closed': return ['', `Off the list: ${e.why}`];
    default: return ['', 'Only the stretch, which is never owed'];
  }
}

function logRows(entries, onOpen) {
  return el('ul', { class: 'left-log' }, entries.map(e => {
    const [cls, words] = stateText(e);
    return el('li', { 'data-state': e.state }, [
      el('button', { type: 'button', class: 'left-row', onclick: () => onOpen && onOpen(e.id) }, [
        el('span', { class: 'left-head' }, [el('b', {}, `${e.short} · ${fmtDate(e.date)}`), el('span', { class: 'muted' }, `week ${e.week}`)]),
        el('span', { class: 'left-items' }, e.items.join(', ')),
        el('span', { class: 'left-state' + (cls ? ` ${cls}` : ' muted') }, words)
      ])
    ]);
  }));
}

/** "Engine done on 1 of your last 4 Upper days." Null before the first one. */
export function engineFact(plan, sessions) {
  const r = engineRecord(plan, sessions);
  return r ? `Engine done on ${r.done} of your last ${r.of} ${r.short} ${r.of === 1 ? 'day' : 'days'}.` : null;
}

const aboutLog = keepDays => infoBtn('Trimmed and skipped', [
  'Every lift that left something out: sets or rounds a trim cut, sets you skipped or did not reach, Engine minutes and the stretch. Rests that a trim made shorter are not work, so they are not listed, and neither is the optional Extra.',
  `Work stays on the catch-up list for ${keepDays} days, the day of the workout included, or until you do that lift again.`
]);

/** The whole log on a sheet. data = { plan, rules, sessions, week, today, clearedAt } */
export function openLeftOutSheet(data, onOpen) {
  const entries = leftOutLog(data);
  const fact = engineFact(data.plan, data.sessions);
  showModal(el('div', { id: 'left-sheet' }, [
    el('h2', {}, 'Trimmed and skipped'),
    fact ? el('p', { class: 'muted' }, fact) : null,
    entries.length ? logRows(entries, onOpen) : el('p', { class: 'muted' }, 'Nothing left out so far.'),
    el('button', { class: 'btn ghost', style: 'margin-top:12px', onclick: () => closeModal() }, 'Close')
  ]));
}

/** The Progress card: the newest few and a button for the rest. Null while no lift has left anything out. */
export function leftOutCard(data, onOpen) {
  const entries = leftOutLog(data);
  if (!entries.length) return null;
  const fact = engineFact(data.plan, data.sessions);
  return el('div', { class: 'card', id: 'left-out' }, [
    el('h3', {}, ['Trimmed and skipped', aboutLog((data.rules.catchUp || {}).keepDays || 7)]),
    fact ? el('p', { class: 'left-fact' }, fact) : null,
    logRows(entries.slice(0, rowsShown), onOpen),
    entries.length > rowsShown ? el('button', { type: 'button', class: 'link-btn', id: 'left-all', onclick: () => openLeftOutSheet(data, onOpen) }, `All ${entries.length} workouts`) : null
  ]);
}
