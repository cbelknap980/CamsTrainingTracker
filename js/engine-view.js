// engine-view.js - v1.29.0: the Engine on the Review screen and on a saved session in Progress.
// One block per station: its target, the bell or sled load he used, and one tap for how it went (Time to spare, Just
// made it, Missed some with the number each round). The numbers are checked like a set's (engine.js
// engineNumberCheck): one that can't be right is refused, one that looks wrong is flagged and does not move a target
// until he says it is right. The next target is shown under each station as he answers.

import { el } from './ui.js';
import { stationSpec, stationLabel, targetText, countOf, unitOf, loadKey, fill, engineNumberCheck, nextFromEntry, nextWeekOfStation, emomMinutesFor, engineBlock, counts, decides, assumable } from './engine.js';

const CHOICES = [
  { key: 'spare', label: 'Time to spare', hint: '10 s+ left', cls: 'effort-easy' },
  { key: 'made', label: 'Just made it', hint: 'little left', cls: 'effort-hard' },
  { key: 'missed', label: 'Missed some', hint: 'enter numbers', cls: 'effort-maxed' }
];

/** What the next target will be for one station of this session, as the answer stands. */
export function nextPreview(entry, engine, plan, rules, week) {
  const spec = stationSpec(plan, entry.id);
  const block = engineBlock(plan);
  if (!spec || !block) return null;
  const nw = nextWeekOfStation(block, entry.id, week || engine.week || 0);
  const n = nextFromEntry(spec, entry, engine, rules, nw ? emomMinutesFor(block, nw).minutes : null);
  return { ...n, week: nw, text: targetText(spec, n.target) };
}

/**
 * The editable Engine card. engine = record.engine or draft.engine (changed in place); onChange() after every change
 * (the Review keeps the draft, Progress saves the session). Returns the card, or null when no station was done.
 */
export function engineCard(engine, { plan, rules, onChange, week, title = 'Engine' } = {}) {
  const stations = ((engine && engine.stations) || []).filter(e => e.rounds > 0 && stationSpec(plan, e.id));
  if (!stations.length) return null;
  const card = el('div', { class: 'card review-card engine-card', id: 'review-engine' });
  const paint = () => {
    card.innerHTML = '';
    const left = stations.filter(e => !e.result).length;
    card.appendChild(el('div', { class: 'row' }, [
      el('div', {}, [el('b', {}, title), el('div', { class: 'muted', style: 'font-size:var(--t-small)' }, `${engine.minutes} min · ${left ? `${left} to answer` : 'all answered'}`)]),
      el('span', { class: 'verdict ' + (left ? 'set' : 'up') }, left ? 'Sets next targets' : '✓ Logged')
    ]));
    card.appendChild(el('p', { class: 'muted eng-help', style: 'margin:6px 0 4px' }, 'One tap a station. Time to spare moves it up, Just made it keeps it, Missed some takes each round’s number. Left blank with every round done, it takes the smallest step up.'));
    for (const entry of stations) card.appendChild(stationBlock(entry));
  };
  // v1.41.0: a new answer or number asks the plan again, so his earlier pick for the station (next-choice.js) goes
  const changed = entry => { if (entry) delete entry.pick; paint(); if (onChange) onChange(); };

  function stationBlock(entry) {
    const spec = stationSpec(plan, entry.id);
    const target = fill(spec, entry.target);
    const need = countOf(spec, target);
    const box = el('div', { class: 'eng-st' + (entry.result ? ' answered' : ''), 'data-station': entry.id });
    box.appendChild(el('div', { class: 'row eng-head' }, [
      el('b', {}, stationLabel(spec, target)),
      el('span', { class: 'muted' }, `${entry.rounds} ${entry.rounds === 1 ? 'round' : 'rounds'}${entry.planned > entry.rounds ? ` of ${entry.planned}` : ''}`)
    ]));
    const refused = el('div', { class: 'num-flag eng-refused', role: 'alert', hidden: true });
    const load = loadKey(spec);   // v1.41.0: 'weight' (bell, sled) or 'size' (box, wall ball)
    if (load) {
      const w = entry[load] != null ? entry[load] : target[load];
      const isBox = load === 'size' && spec.size.kind === 'box', unit = isBox ? 'in' : 'lb';
      const input = el('input', { type: 'number', step: load === 'size' ? '1' : '5', inputmode: 'numeric', value: w == null ? '' : w, 'aria-label': `${spec.name} ${load === 'size' ? (isBox ? 'box height' : 'ball weight') : 'weight'}`, class: 'eng-weight-in',
        onchange: e => {
          const v = e.target.value === '' ? null : Number(e.target.value);
          const c = engineNumberCheck(spec, target, v, { rules, weight: true });
          if (c && c.refuse) { refused.textContent = `${c.refuse}. Kept ${w} ${unit}.`; refused.hidden = false; e.target.value = w == null ? '' : w; return; }
          entry[load] = v;
          setFlag(entry, spec, target, rules);
          changed(entry);
        } });
      box.appendChild(el('div', { class: 'field eng-weight' }, [el('label', {}, load === 'size' ? (isBox ? 'Box you used (in)' : 'Ball you used (lb)') : (spec.measure === 'kb' ? 'Bell you used (lb)' : 'Plates on the sled (lb)')), input]));
    }
    box.appendChild(el('div', { class: 'effort-chips eng-choices' }, CHOICES.map(c => el('button', {
      type: 'button', class: `effort-chip ${c.cls}${entry.result === c.key ? ' on' : ''}`, 'data-choice': c.key,
      onclick: () => {
        entry.result = entry.result === c.key ? null : c.key;
        if (entry.result === 'missed' && !(entry.values && entry.values.length === entry.rounds)) entry.values = Array.from({ length: entry.rounds }, (_, i) => (entry.values && entry.values[i] != null ? entry.values[i] : need));
        delete entry.from;
        setFlag(entry, spec, target, rules);
        changed(entry);
      }
    }, [el('span', { class: 'ec-label' }, c.label), el('span', { class: 'ec-hint' }, c.hint)]))));
    if (entry.result === 'missed') {
      const row = el('div', { class: 'eng-rounds' });
      (entry.values || []).forEach((v, i) => {
        row.appendChild(el('label', { class: 'eng-round' }, [el('span', { class: 'muted' }, `R${i + 1}`), el('input', { type: 'number', step: '1', inputmode: 'numeric', value: v == null ? '' : v, 'aria-label': `${spec.name} round ${i + 1} ${unitOf(spec)}`, 'data-round': String(i + 1),
          onchange: e => {
            const nv = e.target.value === '' ? null : Number(e.target.value);
            const c = engineNumberCheck(spec, target, nv, { rules });
            if (c && c.refuse) { refused.textContent = `Round ${i + 1}: ${c.refuse}. Kept ${v == null ? 'it blank' : v}.`; refused.hidden = false; e.target.value = v == null ? '' : v; return; }
            entry.values[i] = nv;
            setFlag(entry, spec, target, rules);
            changed(entry);
          } })]));
      });
      box.appendChild(el('div', { class: 'eng-rounds-wrap' }, [el('div', { class: 'muted', style: 'font-size:var(--t-small)' }, `${unitOf(spec) === 'cal' ? 'Calories' : (unitOf(spec) === 'lengths' ? 'Lengths' : 'Reps')} each round (target ${need})`), row]));
    }
    box.appendChild(refused);
    if (entry.flag && !entry.numberOk) {
      box.appendChild(el('div', { class: 'num-flag eng-flag' }, [el('b', {}, 'Check this number. '), `${entry.flag}. It won't move your target until you say it's right.`,
        el('button', { type: 'button', class: 'btn small', style: 'margin-top:8px', 'data-number-ok': entry.id, onclick: () => { entry.numberOk = true; changed(entry); } }, "It's right")]));
    }
    const n = nextPreview(entry, engine, plan, rules, week);
    if (n) {
      const blank = !entry.result && assumable(entry, rules) ? ' if left blank' : '';
      const word = !decides(entry, rules) ? `${n.text} again (${entry.flag && !entry.numberOk ? 'a number needs a look' : 'not answered yet'})` : (n.verdict === 'up' ? `up to ${n.text}${blank}` : (n.verdict === 'down' ? `down to ${n.text}` : `${n.text} again${blank}`));
      box.appendChild(el('div', { class: 'eng-next' }, [el('span', { class: 'muted' }, n.week ? `Week ${n.week}: ` : 'Next time: '), el('b', {}, word)]));
    }
    return box;
  }
  paint();
  return card;
}

/** A number on the station that looks wrong (the weight or any round), kept on the entry until he says it is right. */
function setFlag(entry, spec, target, rules) {
  const flags = [];
  const load = loadKey(spec);
  if (load && entry[load] != null) { const c = engineNumberCheck(spec, target, entry[load], { weight: true, rules }); if (c && c.flag) flags.push(c.flag); }
  if (entry.result === 'missed') for (const v of entry.values || []) { const c = engineNumberCheck(spec, target, v, { rules }); if (c && c.flag) { flags.push(c.flag); break; } }
  const text = flags.join('; ') || null;
  if (text !== (entry.flag || null)) { entry.flag = text; delete entry.numberOk; }
  if (!text) { delete entry.flag; delete entry.numberOk; }
}
