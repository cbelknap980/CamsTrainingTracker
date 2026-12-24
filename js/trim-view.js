// trim-view.js - the Trim sheet (v1.39.0): what he can cut today, each part with the minutes it saves. The start page
// and the workout screen open the same one; what can be cut and what it saves come from js/trim.js.

import { el, showModal, closeModal } from './ui.js';
import { fmtMinutes, fmtTime } from './data.js';
import { minutesOf, sameCuts } from './trim.js';

/**
 * choices: from cutChoices. cuts: what is cut already (ticked when it opens, so unticking puts it back).
 * presets: [{ label, cuts }], times he can pick instead. secondsWith(cuts): the time left with those cuts.
 * finishAt(seconds): when that would end. leavesWork(cuts): is there anything left to do? left: say "63 min left" (a workout under way).
 * onApply(cuts): called with the new cuts when he applies them.
 */
export function openTrimSheet({ choices, cuts, presets = [], secondsWith, finishAt, leavesWork = () => true, left = false, onApply }) {
  const before = { ...cuts };
  let picked = { ...cuts };
  let order = Object.keys(picked);   // the order he ticked them in: the minutes on the rows add up in it
  const body = el('div', { class: 'trim-body' });
  const set = (id, value) => {
    picked = { ...picked };
    if (value === undefined) { delete picked[id]; order = order.filter(x => x !== id); } else { picked[id] = value; if (!order.includes(id)) order.push(id); }
    draw(id);
  };
  const levelOf = c => c.levels.find(l => l.value === picked[c.id]) || c.levels[0];

  const row = (c, minutes) => {
    const on = c.id in picked, l = levelOf(c);
    return el('div', { class: 'trim-item' + (on ? ' on' : '') }, [
      el('button', { type: 'button', class: 'trim-row', role: 'checkbox', 'aria-checked': String(on), 'data-id': c.id, onclick: () => set(c.id, on ? undefined : c.levels[0].value) }, [
        el('span', { class: 'trim-box', 'aria-hidden': 'true' }),
        el('span', { class: 'trim-what' }, [el('b', {}, l.title), el('span', { class: 'trim-sub' }, l.sub)]),
        el('span', { class: 'trim-saves' }, c.kind === 'extra' ? '0 min' : (minutes > 0 ? `−${minutes} min` : 'under 1 min'))
      ]),
      on && c.levels.length > 1 ? el('div', { class: 'trim-levels', role: 'radiogroup', 'aria-label': 'How much' }, c.levels.map(v =>
        el('button', { type: 'button', class: 'tag-btn trim-level' + (v === l ? ' on' : ''), role: 'radio', 'aria-checked': String(v === l), 'data-level': String(v.value), onclick: () => set(c.id, v.value) }, v.label))) : null
    ]);
  };

  function draw(focusId) {
    const { rows, full, now } = minutesOf({ choices, cuts: picked, order, secondsWith });
    const none = !Object.keys(picked).length;
    const same = sameCuts(picked, before);
    const ok = leavesWork(picked);
    const sheet = body.closest('.sheet'), y = sheet ? sheet.scrollTop : 0;
    body.innerHTML = '';
    body.appendChild(el('div', { class: 'trim-sum', id: 'trim-sum', 'aria-live': 'polite' }, [
      el('b', { class: 'trim-min' }, `${now} min`),
      el('span', { class: 'trim-done' }, `${left ? 'left, ' : ''}done ${fmtTime(finishAt(secondsWith(picked)))}`),
      full > now ? el('span', { class: 'trim-total' }, `saves ${full - now} min`) : null
    ]));
    body.appendChild(el('div', { class: 'trim-list', role: 'group', 'aria-label': 'What to cut' }, choices.map(c => row(c, rows[c.id]))));
    if (presets.length) {
      body.appendChild(el('p', { class: 'muted trim-or' }, 'Or pick a time, and the app picks the cuts:'));
      body.appendChild(el('div', { class: 'trim-opts' }, presets.map(p => {
        const on = sameCuts(p.cuts, picked);
        return el('button', { type: 'button', class: 'tag-btn trim-opt' + (on ? ' on' : ''), 'aria-pressed': String(on), 'data-key': p.key, onclick: () => { picked = { ...p.cuts }; order = choices.map(c => c.id).filter(id => id in picked); draw(); } }, p.label);
      })));
    }
    body.appendChild(el('p', { class: 'muted trim-note' }, 'The warm-up and your main lifts stay whole. Sets and Engine minutes you cut go on your catch-up list.'));
    body.appendChild(el('div', { class: 'btn-row trim-actions' }, [
      el('button', { type: 'button', class: 'btn ghost', id: 'trim-cancel', onclick: () => closeModal() }, 'Cancel'),
      el('button', { type: 'button', class: 'btn primary', id: 'trim-apply', disabled: same || !ok, onclick: () => { closeModal(); onApply({ ...picked }); } },
        !ok ? 'That leaves nothing to do' : same ? (none ? 'Tick what to cut' : 'No change') : none ? 'Back to the full workout' : full > now ? `Trim ${full - now} min` : 'Apply')
    ]));
    if (sheet) sheet.scrollTop = y;
    if (focusId) { const f = body.querySelector(`[data-id="${focusId}"]`); if (f) f.focus({ preventScroll: true }); }
  }
  draw();
  showModal(el('div', { id: 'trim-sheet' }, [el('h2', {}, 'What do you want to cut?'), body]), { className: 'trim-wrap' });
}

/** The times to pick from, longest first: the whole workout, then the shorter versions (shortOptions), each with its cuts. */
export const timePresets = (options, fullSeconds) => (options.length
  ? [{ key: 'full', label: `Full · ${fmtMinutes(fullSeconds)}`, cuts: {} }, ...options.map(o => ({ key: String(o.minutes), label: o.fastest ? `Fastest · ${o.minutes} min` : `${o.minutes} min`, cuts: o.res.cuts }))] : []);
