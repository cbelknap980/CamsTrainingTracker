// runs-view.js - v1.10: the Runs tab. v1.12: a run counts for its planned run whatever the day. v1.18.1: a run from
// Garmin counts for a planned run only when Cameron taps Count it.
// This week's two runs with what each asks for, miles by week, every run
// with its numbers, the run sheet and form, and Garmin set-up. The numbers come from runs.js.

import { el, toast, showModal, closeModal, confirmDialog, infoBtn } from './ui.js';
import { APP_VERSION, weekNumber, toISODate, parseISODate, fmtDate, getData } from './data.js';
import { getRuns, putRun, deleteRun, getSettings, newId, ignoreGarmin } from './store.js';
import { getSync, garminLinks, garminJobState, GARMIN_SECRET, GARMIN_FILE } from './sync.js';
import { getGarminState, importFromGarmin, checkGarminNow } from './garmin.js';
import { weekRuns, runLine, fmtDuration, parseMinutes, paceOf, planRunForType, countsMiles, settleWeek, openRunDays, needsCredit, creditOptions, countAs, keepAsSide, countCandidates, weekRange, fiveKSeconds, fiveKTests, fmtSeconds, workoutBlocks, planCheck, runGoals, typeKey, TYPE_KEYS, weeklyMilesByType, weekDays, blockWeeks, planRunOf, FEELS, isPacedRun, nextIntervals, paceEventFor, fastParts, intervalPlan, longRunPlan, repLine } from './runs.js';
import { svg, tooltip, yTicks } from './progress.js';
import { openRunDetail } from './run-detail.js';

const clock = iso => new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
const when = iso => (toISODate(new Date(iso)) === toISODate(new Date()) ? `today at ${clock(iso)}` : `${fmtDate(iso)} at ${clock(iso)}`);
const dayLabel = iso => { const d = parseISODate(iso); return `${d.toLocaleDateString(undefined, { weekday: 'short' })} ${d.getDate()}`; };
const startClock = t => { const [h, m] = t.split(':').map(Number); return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h >= 12 ? 'pm' : 'am'}`; };
const STATUS = { done: '✓ done', today: 'today', open: 'not logged yet', later: '' };
const lowerName = t => (/^\d/.test(t) ? t : t.toLowerCase());
const shortDay = iso => parseISODate(iso).toLocaleDateString(undefined, { weekday: 'short' });

/** v1.12: after a run is saved, settle again what the app-picked runs in that week count as. */
export async function resettle(dates) {
  const { plan, rules } = getData();
  const settings = await getSettings();
  const all = await getRuns();
  const weeks = [...new Set(dates.filter(Boolean).map(d => weekNumber(parseISODate(d), settings.startDate)))];
  for (const w of weeks) for (const r of settleWeek(all, w, { plan, rules, settings })) await putRun(r);
}

/** "Thursday or Saturday works." for a planned run whose day passed, or that it drops on Sunday night. */
export function openRunText(ctx, runId, week, today) {
  const days = openRunDays({ ...ctx, runId, week, today });
  if (!days.length) return 'No day left this week. It drops on Sunday night.';
  const names = days.map(d => (d.today ? 'today' : d.name));
  const list = names.length > 1 ? `${names.slice(0, -1).join(', ')} or ${names[names.length - 1]}` : names[0];
  return `${list[0].toUpperCase()}${list.slice(1)} works.`;
}

/**
 * v1.18.1 (Cameron, Nov 21: "Maybe make me log it to take credit"): this week's Garmin runs that could be this planned
 * run, each with Count it. Nothing when there are none. `onCounted(run)` after the tap is saved.
 */
export function countItBlock(row, ctx, onCounted) {
  const { plan, rules, settings, runs, week } = ctx;
  const run = (plan.runs || []).find(r => r.id === row.id);
  if (!run || row.status === 'done') return null;
  const cands = countCandidates(plan, runs, run, weekRange(settings, week));
  if (!cands.length) return null;
  return el('div', { class: 'count-it', 'data-count-for': row.id }, [
    el('p', { class: 'count-it-head' }, cands.length === 1 ? `From Garmin this week. Was it the ${lowerName(row.short)}?` : `From Garmin this week. Was one of these the ${lowerName(row.short)}?`),
    ...cands.map(c => el('div', { class: 'count-it-row' }, [
      el('span', {}, [el('b', {}, shortDay(c.date)), ` · ${runLine(c, rules, true) || c.type}`]),
      el('div', { class: 'count-it-btns' }, [
        el('button', { class: 'btn small', 'data-count': c.id, onclick: async e => {
          e.stopPropagation();
          const next = countAs(c, run);
          await putRun(next);
          toast(`Counted as ${row.short}`);
          if (onCounted) onCounted(next);
        } }, 'Count it'),
        // the other answer: a run on the side, which stops every planned run asking about it
        el('button', { class: 'btn small ghost', 'data-side': c.id, onclick: async e => {
          e.stopPropagation();
          const next = keepAsSide(c);
          await putRun(next);
          toast('Kept as a side run. It counts toward your miles only.');
          if (onCounted) onCounted(next);
        } }, 'Side run')
      ])
    ]))
  ]);
}

// ---- the run form ----

/** Log or edit a run. `preset` fills a new one in ({ type, date }). Time takes 27:30 or 27.5. */
export function runForm(plan, settings, existing, onSaved, preset = {}) {
  const today = toISODate(new Date());
  const r = existing || { date: preset.date || today, type: preset.type || 'Intervals', distance: '', minutes: '', rpe: '', hr: '', notes: '' };
  const f = {};
  const mk = (label, key, attrs, value) => { f[key] = el('input', { value: value !== undefined ? value : (r[key] == null ? '' : r[key]), ...attrs }); return el('div', { class: 'field' }, [el('label', {}, label), f[key]]); };
  const typeSel = el('select', { id: 'run-type' }, plan.runTypes.map(t => el('option', { value: t, selected: t === r.type }, t)));
  const paceOut = el('p', { class: 'muted', id: 'run-pace', style: 'margin:-2px 0 10px;font-size:var(--t-small)' });
  let fastField = null;
  const showFast = () => { if (fastField) fastField.style.display = typeSel.value === 'Intervals' ? '' : 'none'; };
  typeSel.addEventListener('change', showFast);
  const showPace = () => { const p = paceOf(Number(f.distance.value) || null, parseMinutes(f.minutes.value)); paceOut.textContent = p ? `Pace ${fmtDuration(p)}/mi` : ''; };
  const form = el('div', {}, [
    el('h2', {}, existing ? 'Edit run' : 'Log a run'),
    mk('Date', 'date', { type: 'date' }),
    el('div', { class: 'field' }, [el('label', {}, 'Type'), typeSel]),
    el('div', { class: 'grid2' }, [
      mk('Distance (mi)', 'distance', { type: 'number', step: '0.01', inputmode: 'decimal', id: 'run-distance', oninput: showPace }),
      mk('Time (27:30)', 'minutes', { type: 'text', inputmode: 'text', id: 'run-time', placeholder: 'min:sec', oninput: showPace }, r.minutes ? fmtDuration(r.minutes) : '')
    ]),
    paceOut,
    el('div', { class: 'grid2' }, [
      mk('Effort (1 easy, 10 all out)', 'rpe', { type: 'number', step: '0.5', min: '1', max: '10', inputmode: 'decimal', id: 'run-rpe' }),
      mk('Avg heart rate', 'hr', { type: 'number', step: '1', inputmode: 'numeric', id: 'run-hr' })
    ]),
    // v1.33.0: the fast parts' average pace moves the interval range; the watch fills it when the run was an interval
    // workout on it, otherwise it can be typed
    (fastField = el('div', { class: 'field', id: 'run-fast-field' }, [el('label', {}, 'Fast parts pace (7:25), if no watch workout'),
      (f.fast = el('input', { type: 'text', inputmode: 'text', id: 'run-fast', placeholder: 'min:sec per mile', value: r.fastPace ? fmtDuration(r.fastPace) : '' }))])),
    el('div', { class: 'field' }, [el('label', {}, 'Notes'), (f.notes = el('textarea', { rows: 2 }, r.notes || ''))]),
    el('div', { class: 'btn-row' }, [
      el('button', { class: 'btn ghost', onclick: () => closeModal() }, 'Cancel'),
      el('button', { class: 'btn primary', onclick: async () => {
        const num = x => (x.value === '' ? null : Number(x.value));
        const minutes = parseMinutes(f.minutes.value);
        if (f.minutes.value.trim() && minutes === null) { toast('Time looks off. Use 27:30 or 27.5.', 3000); return; }
        const planRun = planRunForType(plan, typeSel.value);
        const rec = { ...(existing || {}), id: r.id || newId('run'), date: f.date.value || today, type: typeSel.value, planId: planRun ? planRun.id : null, distance: num(f.distance), minutes, rpe: num(f.rpe), hr: num(f.hr), notes: f.notes.value.trim(), appVersion: APP_VERSION };
        rec.week = weekNumber(new Date(rec.date + 'T12:00:00'), settings.startDate);
        rec.pace = paceOf(rec.distance, rec.minutes);
        // v1.33.0: a typed fast-parts pace counts as that week's planned reps (the watch's own split wins when it has one)
        const fast = rec.type === 'Intervals' ? parseMinutes(f.fast.value) : null;
        if (f.fast.value.trim() && rec.type === 'Intervals' && (fast === null || fast < 4 || fast > 15)) { toast('Fast parts pace looks off. Use 7:25.', 3000); return; }
        if (fast && fast !== rec.fastPace) {
          const run1 = (plan.runs || []).find(x => x.intervals);
          const iv = run1 && (run1.intervals.find(i => rec.week >= i.weeks[0] && rec.week <= i.weeks[1]) || run1.intervals[0]);
          Object.assign(rec, { fastPace: fast, fastReps: rec.fastReps || (iv ? iv.reps : null), fastSeconds: rec.fastSeconds || (iv ? iv.reps * iv.hardMin * 60 : null) });
        } else if (!fast && rec.type === 'Intervals' && !rec.garminId) Object.assign(rec, { fastPace: null, fastReps: null, fastSeconds: null });
        await putRun(rec);
        await resettle([rec.date, existing && existing.date]);
        closeModal(); toast('Run saved'); onSaved && onSaved(rec);
      } }, 'Save run')
    ])
  ]);
  showModal(form);
  showPace(); showFast();
}

// ---- one run, opened ----
// v1.30.0: a full page like a lift's (lift-detail.js): back arrow and title on top, then what the plan asked beside what
// he did with the plan check, the numbers, the 5K and Count it questions, effort, what it counts as, and Edit / Delete.
const shortName = run => (run.name.includes(': ') ? run.name.split(': ')[1] : run.name);

/** Plan | You, side by side, from the plan check. Null when the run counts for no planned run. */
function compareCard(r, chk, ctx, credits) {
  const { plan, rules } = ctx;
  if (!chk) {
    const pr = planRunOf(plan, r);
    let why;
    if (credits.length) why = null;
    else if (!pr) why = countsMiles(rules, r.type) ? 'A run on the side: it adds to your miles and counts for no planned run.' : 'It counts for no planned run and adds no miles.';
    else why = `Counts for ${shortName(pr).toLowerCase()} that week.`;
    return why ? el('p', { class: 'muted rp-none', id: 'run-compare' }, why) : null;
  }
  const { ask, run } = chk;
  const pace = countsMiles(rules, r.type) ? (r.pace || paceOf(r.distance, r.minutes)) : null;
  const col = (label, big, small) => el('div', { class: 'rp-col' }, [el('span', { class: 'rp-k' }, label), el('b', { class: 'rp-big' }, big), small ? el('span', { class: 'rp-small muted' }, small) : null]);
  let planCol, youCol;
  const hrText = r.hr ? `avg HR ${Math.round(r.hr)}` : null;
  if (ask.kind === 'test' || r.type === '5K test') {
    const fk = fiveKSeconds(r);
    planCol = col('Plan', '5K', 'check-in, all out');
    youCol = col('You', fk ? fmtSeconds(fk) : 'No 5K time', [r.distance ? `${r.distance} mi` : null, hrText].filter(Boolean).join(' · '));
  } else if (ask.kind === 'intervals' && chk.unit === 'fast min') {
    // v1.36.0: the reps beside the reps asked (count × length, pace, heart rate at the end)
    const hrEnd = run.hr && run.hr.fastEnd;
    planCol = col('Plan', `${ask.reps} × ${ask.hardMin} min`, [ask.pace ? `${ask.pace}/mi` : null, hrEnd ? `HR ${hrEnd[0]}-${hrEnd[1]} at the end` : null].filter(Boolean).join(' · '));
    youCol = col('You', `${chk.n} × ${fmtDuration(chk.each)}`, [chk.avg ? `${fmtSeconds(chk.avg)}/mi avg` : null, r.maxHr ? `max HR ${Math.round(r.maxHr)}` : hrText].filter(Boolean).join(' · '));
  } else if (ask.kind === 'intervals') {
    // v1.33.0: the fast parts as the watch measured them, beside the pace asked (the whole run's pace mixes in the
    // warm-up and the easy parts, so it says little about the intervals)
    const fp = fastParts(run, r);
    planCol = col('Plan', `about ${Math.round(chk.planned)} min`, [`${ask.reps} × ${ask.hardMin} min fast`, ask.pace ? `${ask.pace}/mi` : null].filter(Boolean).join(' · '));
    youCol = fp ? col('You', `${Math.round(chk.did)} min`, [`${fp.reps} × ${fmtDuration(fp.minutes || 0)} fast`, `${fmtSeconds(fp.pace)}/mi`, r.maxHr ? `max HR ${Math.round(r.maxHr)}` : hrText].filter(Boolean).join(' · '))
      : col('You', `${Math.round(chk.did)} min`, [pace ? `${fmtDuration(pace)}/mi` : null, hrText].filter(Boolean).join(' · '));
  } else if (ask.kind === 'distance') {
    // the plan's heart rates started on rules.runCheck.hrFrom (v1.22.0); runs before were asked by effort
    const hrFrom = rules.runCheck && rules.runCheck.hrFrom;
    const easy = run.hr && run.hr.easy && (!hrFrom || r.date >= hrFrom) ? run.hr.easy : null;
    planCol = col('Plan', `${chk.planned} mi`, easy ? `HR ${easy[0]}-${easy[1]}` : null);
    youCol = col('You', `${chk.did} mi`, [pace ? `${fmtDuration(pace)}/mi` : null, hrText].filter(Boolean).join(' · '));
  } else {
    planCol = col('Plan', `${chk.planned} min`, null);
    youCol = col('You', `${Math.round(chk.did)} min`, hrText);
  }
  return el('div', { class: 'lift-card rp-compare', id: 'run-compare' }, [
    el('div', { class: 'row lc-top' }, [el('h3', {}, `${shortName(run)} · week ${chk.week}`), checkChip(chk)]),
    el('div', { class: 'rp-vs' }, [planCol, youCol]),
    el('p', { class: 'muted small rp-why', id: 'run-check' }, verdict(chk, run, r, ask.kind === 'intervals' && isPacedRun(plan, r))),
    el('button', { type: 'button', class: 'link-btn rp-weeks', id: 'run-weeks', onclick: () => openRunDetail(ctx, run.id) }, ['See all 12 weeks', el('span', { class: 'ex-go', 'aria-hidden': 'true' }, chevron())])
  ]);
}

/** The plan check in words: how much of the ask, the heart rate against the easy range, and that it moves nothing. */
function verdict(chk, run, r, paced) {
  const said = [];
  if (chk.unit === 'fast min') {
    // v1.36.0: intervals by their fast parts: minutes run of the minutes asked, and reps at pace
    const pct = Math.round(chk.ratio * 100);
    const other = chk.reps && chk.reps.hardMin && chk.reps.hardMin !== chk.ask.hardMin ? `: you ran ${chk.n} × ${fmtDuration(chk.each)} and this week asks ${chk.ask.reps} × ${chk.ask.hardMin} min` : '';
    said.push(pct >= 80 && pct <= 120 ? `${Math.round(chk.did)} fast minutes is within 20% of the ${chk.planned} asked${other}.` : `${Math.round(chk.did)} fast minutes is ${pct}% of the ${chk.planned} asked${other}.`);
    if (chk.atPace !== null && chk.range) said.push(chk.reps ? `${chk.atPace} of ${chk.n} reps at or faster than ${fmtSeconds(chk.range.slow)}, the slow end${other ? ` for ${chk.reps.hardMin}-min reps` : ''}.` : `The fast parts averaged ${fmtSeconds(chk.avg)}, ${chk.atPace ? 'at or faster than' : 'slower than'} the slow end, ${fmtSeconds(chk.range.slow)}.`);
    if (chk.flagged && chk.flagged.length) said.push('One rep looks wrong: check it under Each rep.');
  } else if (chk.ratio != null && chk.planned) {
    const pct = Math.round(chk.ratio * 100);
    const amount = chk.unit === 'min' ? `${Math.round(chk.did)} min` : `${chk.did} mi`;
    const of = chk.unit === 'min' ? `${Math.round(chk.planned)} min` : `${chk.planned} mi`;
    said.push(pct >= 80 && pct <= 120 ? `${amount} is within 20% of the plan's ${of}.` : `${amount} is ${pct}% of the plan's ${of}.`);
  } else if (chk.detail) said.push(`${chk.detail}.`);
  const easy = run && run.hr && run.hr.easy;
  if (chk.hr && easy) {
    const hr = Math.round(r.hr);
    said.push(chk.hr.level === 'good' ? `Avg HR ${hr} is in the ${easy[0]}-${easy[1]} easy range.` : `Avg HR ${hr} is ${hr - easy[1]} over the ${easy[0]}-${easy[1]} easy range.`);
  }
  // v1.33.0: on interval runs since paceFromRuns.from the fast parts (and how they felt) do set the next pace
  said.push(paced ? 'The check is only a label. The fast parts and how they felt set the next interval pace (below).'
    : 'The check is only a label: it never changes the plan or a target.');
  return said.join(' ');
}

/**
 * v1.33.0 (Cameron, Dec 13: "the interval run was easy and I could go for 7:30 pace next time. Ensure that logic is in
 * moving forward"): Easy / Solid / Hard for the fast parts, what this run did to the interval range, and the next
 * intervals with their pace. A move over 5% faster waits here for his OK.
 */
function feelCard(r, ctx, save) {
  const { plan, settings, readOnly } = ctx;
  const all = (ctx.runs || []).some(x => x.id === r.id) ? ctx.runs.map(x => (x.id === r.id ? r : x)) : (ctx.runs || []).concat([r]);
  const ev = paceEventFor(plan, all, r);
  const next = nextIntervals(plan, settings, all, new Date());
  const said = [];
  if (!r.fastPace) said.push('No fast-part pace from the watch for this run, so it can\'t move your interval pace. Run the intervals as a workout on the watch, or type the fast parts\' pace under Edit.');
  else if (ev && ev.repsFlag) said.push('Check the rep marked under Each rep first: your interval pace stays where it was until you do.');
  else if (ev && !ev.used) said.push(`Fast parts ${fmtDuration(r.fastPace)}/mi, but ${ev.why}, so the pace stays.`);
  else if (ev && !ev.flagged) said.push(`Fast parts ${fmtSeconds(ev.fast)}/mi against ${fmtSeconds(ev.ask.fast)}-${fmtSeconds(ev.ask.slow)} asked: ${ev.why}.`);
  if (next && next.ask.kind === 'intervals' && next.ask.pace && !(ev && ev.flagged)) said.push(`Next intervals, ${shortDate(next.date)}: ${next.ask.reps} × ${next.ask.hardMin} min at ${next.ask.pace}${next.ask.aim ? `, aim ${fmtSeconds(next.ask.aim)}` : ''}.`);
  else if (next && next.ask.kind === 'test' && !(ev && ev.flagged)) said.push(`Next is the 5K check-in, ${shortDate(next.date)}: its time sets the paces after it.`);
  return el('div', { class: 'lift-card rp-feel', id: 'run-feel' }, [
    el('h3', {}, 'How did the fast parts feel?'),
    readOnly ? el('p', { class: 'muted' }, r.feel ? (FEELS.find(f => f.id === r.feel) || {}).label : 'Not rated') : el('div', { class: 'tag-row', id: 'run-feel-row' }, FEELS.map(f => el('button', { type: 'button', class: 'tag-btn' + (r.feel === f.id ? ' on' : ''), 'data-feel': f.id, 'aria-pressed': String(r.feel === f.id), onclick: () => save({ feel: r.feel === f.id ? null : f.id, feelFrom: 'run' }) }, [el('b', {}, f.label), el('span', { class: 'muted' }, ` ${f.say}`)]))),
    ev && ev.flagged && !ev.repsFlag ? el('div', { class: 'count-it', id: 'run-pace-check' }, [
      el('p', { class: 'count-it-head' }, `Check this: ${ev.why}. The interval pace won't move until you say it's right.`),
      readOnly ? null : el('div', { class: 'btn-row' }, [
        el('button', { class: 'btn small', id: 'run-pace-ok', onclick: () => save({ paceOk: ev.fast }) }, 'The pace is right'),
        el('button', { class: 'btn small ghost', onclick: () => runForm(plan, settings, r, ctx.refresh) }, 'Fix it')
      ])
    ]) : null,
    el('p', { class: 'muted small', id: 'run-pace-say' }, said.join(' ')),
    el('p', { class: 'muted small' }, 'Easy aims the next one at the fast end of its range, Hard at the slow end. The range itself moves to the pace you ran when you beat it, and a 5K check-in resets it.')
  ]);
}

/**
 * v1.36.0 (Cameron, Dec 17: "Yes, lets add that in", about Garmin's rep-by-rep paces): every lap of an interval workout
 * as the watch measured it, the reps beside the range asked for reps that long: time, pace (colored like the run check),
 * where it sits against the range, and heart rate (max over the top of its range in red). A rep that looks wrong asks
 * for his OK or to be left out, and the interval pace waits until he answers. Null without laps.
 */
function repsCard(r, chk, ctx, save) {
  const rc = chk && chk.reps;
  if (!rc) return null;
  const { readOnly } = ctx;
  const run = chk.run, ask = chk.ask, range = rc.range;
  const hrEnd = run.hr && run.hr.fastEnd;
  const VS = { fast: ['good', 'faster than asked'], in: ['good', 'in the range'], near: ['near', 'a hair slow, within GPS error'], slow: ['off', 'slower than asked'] };
  const lo = range ? range.fast - 25 : 0, hi = range ? range.slow + 25 : 1;
  const x = sec => Math.max(0, Math.min(100, (hi - sec) / (hi - lo) * 100));
  const strip = rep => (range && rep.paceSec ? el('span', { class: 'rr-strip', 'aria-hidden': 'true' }, [
    el('span', { class: 'rr-band', style: `left:${x(range.slow)}%;width:${x(range.fast) - x(range.slow)}%` }),
    el('span', { class: `rr-dot ${(VS[rep.vs] || [])[0] || ''}`, style: `left:${x(rep.paceSec)}%` })
  ]) : el('span', { class: 'rr-strip empty' }));
  const hrCell = (hr, mx) => el('span', { class: 'rr-hr' }, [hr ? `${hr}` : '–', mx ? el('b', { class: hrEnd && mx > hrEnd[1] ? 'over' : '' }, ` · ${mx}`) : null]);
  const rows = [];
  let i = 0;
  for (const l of r.laps || []) {
    if (l.kind === 'fast') {
      const rep = rc.reps[i++];
      if (!rep) continue;
      const [lvl, say] = rep.out ? ['', 'left out'] : (rep.flag === 'pace' && !r.repsOk ? ['near', 'looks wrong'] : (VS[rep.vs] || ['', '']));
      rows.push(el('div', { class: `rr-row rep${rep.out ? ' out' : ''}`, 'data-rep': rep.n, 'aria-label': `Rep ${rep.n}: ${fmtDuration(rep.sec / 60)}, ${rep.paceSec ? `${fmtSeconds(rep.paceSec)} a mile, ${say}` : 'no pace'}${rep.maxHr ? `, max heart rate ${rep.maxHr}` : ''}` }, [
        el('span', { class: 'rr-n' }, String(rep.n)),
        el('span', { class: 'rr-t' }, fmtDuration(rep.sec / 60)),
        el('b', { class: `rr-pace ${lvl}` }, [rep.paceSec ? fmtSeconds(rep.paceSec) : '–', rep.flag === 'pace' && !r.repsOk && !rep.out ? el('span', { class: 'rr-q' }, ' ?') : null]),
        strip(rep),
        hrCell(rep.hr, rep.maxHr)
      ]));
    } else {
      const name = { warm: 'Warm-up', cool: 'Cool-down', easy: '', other: 'After' }[l.kind] ?? l.kind;
      rows.push(el('div', { class: `rr-row ${l.kind}` }, [
        el('span', { class: 'rr-t rr-wide' }, `${name ? `${name} ` : ''}${fmtDuration(l.sec / 60)}`),
        el('span', { class: 'rr-pace muted' }, l.kind === 'easy' ? 'easy' : (l.pace ? fmtDuration(l.pace) : '')),
        el('span', { class: 'rr-strip empty' }),
        hrCell(l.hr, l.maxHr)
      ]));
    }
  }
  const atLevel = rc.atPace === null ? null : (rc.atPace / rc.reps.length >= 0.8 ? 'good' : (rc.atPace / rc.reps.length >= 0.5 ? 'near' : 'off'));
  const other = rc.hardMin && ask && rc.hardMin !== ask.hardMin;
  const planSay = range ? `Plan: ${fmtSeconds(range.fast)}-${fmtSeconds(range.slow)} a mile${other ? ` for ${rc.hardMin}-min reps` : ''}${hrEnd ? `, heart rate ${hrEnd[0]}-${hrEnd[1]} by the end of each` : ''}.${other ? ` This week asks ${ask.reps} × ${ask.hardMin} min at ${ask.pace}: set the watch workout to ${ask.hardMin}-min reps.` : ''}` : 'No pace range in the plan for reps this long.';
  const flagged = rc.flagged;
  return el('div', { class: 'lift-card rp-reps', id: 'run-reps' }, [
    el('div', { class: 'row lc-top' }, [el('h3', {}, 'Each rep'), atLevel ? el('span', { class: `run-check ${atLevel}`, id: 'run-reps-chip' }, `${rc.atPace} of ${rc.reps.length} at pace`) : null]),
    el('p', { class: 'muted small rr-plan', id: 'run-reps-plan' }, planSay),
    el('div', { class: 'rr-head', 'aria-hidden': 'true' }, [el('span', {}, ''), el('span', {}, 'Time'), el('span', {}, 'Pace'), el('span', { class: 'rr-scale' }, [el('span', {}, 'slower'), el('span', {}, 'faster')]), el('span', {}, 'HR · max')]),
    el('div', { class: 'rr-list', id: 'run-reps-list' }, rows),
    flagged.length ? el('div', { class: 'count-it', id: 'run-reps-check' }, [
      el('p', { class: 'count-it-head' }, `Check this: ${flagged[0].why}. GPS can jump on a short rep. Your interval pace won't move until you say.`),
      readOnly ? null : el('div', { class: 'btn-row' }, [
        el('button', { class: 'btn small', id: 'run-reps-ok', onclick: () => save({ repsOk: true }) }, 'The numbers are right'),
        el('button', { class: 'btn small ghost', id: 'run-reps-out', onclick: () => save({ repsOut: [...new Set([...(r.repsOut || []), ...flagged.map(f => f.n)])] }) }, flagged.length > 1 ? `Leave reps ${flagged.map(f => f.n).join(' and ')} out` : `Leave rep ${flagged[0].n} out`)
      ])
    ]) : null,
    !readOnly && (r.repsOut || []).length ? el('button', { type: 'button', class: 'link-btn', id: 'run-reps-back', onclick: () => save({ repsOut: [] }) }, `Put rep ${r.repsOut.join(' and ')} back`) : null,
    el('p', { class: 'muted small', id: 'run-reps-say' }, repLine(ctx.plan, ctx.runs || [r], r))
  ]);
}

function runSheet(r, ctx) {
  const { plan, rules, settings, refresh, readOnly } = ctx;
  const save = async patch => {
    const next = { ...r, ...patch };
    await putRun(next);
    if ('type' in patch) await resettle([next.date]);
    toast('Saved'); refresh(); runSheet(next, ctx);
  };
  const stat = (label, value) => (value === null || value === undefined || value === '' ? null : el('div', { class: 'run-stat' }, [el('span', {}, label), el('b', {}, value)]));
  const pace = countsMiles(rules, r.type) ? (r.pace || paceOf(r.distance, r.minutes)) : null;
  // v1.23.0: a 5K check-in shows its 5K time; one that looks wrong waits for his OK before it sets the paces
  const testRun = (plan.runs || []).find(x => x.tests);
  const fk = fiveKSeconds(r);
  const mine = fk ? fiveKTests((ctx.runs || [r]).map(x => (x.id === r.id ? r : x)).concat((ctx.runs || []).some(x => x.id === r.id) ? [] : [r]), testRun && testRun.fiveKCheck).find(t => t.id === r.id) : null;
  const chk = planCheck(plan, rules, settings, ctx.runs || [r], r);
  // v1.30.0: Count it offers only the planned runs still open in that week (a bike ride in a week whose intervals are
  // done has nothing to count for)
  const wk = r.week || weekNumber(parseISODate(r.date), settings.startDate);
  const openIds = wk >= 1 && wk <= 12 ? weekRuns({ plan, settings, runs: (ctx.runs || []).filter(x => x.id !== r.id), week: wk, today: new Date() }).filter(x => x.status !== 'done').map(x => x.id) : (plan.runs || []).map(x => x.id);
  const credits = !readOnly && needsCredit(r) ? creditOptions(plan, r).filter(run => openIds.includes(run.id)) : [];
  const src = r.source === 'garmin' ? [`Garmin${r.startTime ? `, ${startClock(r.startTime)}` : ''}`, r.name || null].filter(Boolean).join(' · ') : 'Logged by hand';
  const paced = isPacedRun(plan, r);
  const page = el('div', { class: 'lift run-one', id: 'run-sheet', 'data-id': r.id }, [
    el('div', { class: 'lift-head' }, [
      el('button', { type: 'button', class: 'lift-back', 'aria-label': 'Back to Runs', onclick: () => closeModal() }, '‹'),
      el('div', { class: 'lift-title' }, [el('h2', {}, `${r.type}, ${fmtDate(r.date)}`), el('div', { class: 'muted small' }, src)])
    ]),
    compareCard(r, chk, ctx, credits),
    repsCard(r, chk, ctx, save),
    mine && mine.flagged ? el('div', { class: 'count-it', id: 'run-5k-check' }, [
      el('p', { class: 'count-it-head' }, `Check this 5K: ${mine.why}. It won't set your interval paces until you say it's right.`),
      readOnly ? null : el('div', { class: 'btn-row' }, [
        el('button', { class: 'btn small', id: 'run-5k-ok', onclick: () => save({ fiveKConfirmed: mine.seconds }) }, 'The time is right'),
        el('button', { class: 'btn small ghost', onclick: () => runForm(plan, settings, r, refresh) }, 'Fix it')
      ])
    ]) : null,
    // v1.18.1: a Garmin run counts toward miles, and for a planned run only once he says which it was
    credits.length ? el('div', { class: 'count-it', id: 'run-count-it' }, [
      el('p', { class: 'count-it-head' }, countsMiles(rules, r.type) ? 'From Garmin it counts toward your miles, not for a planned run. If it was one, count it:' : 'From Garmin it counts for no planned run yet. If it stood in for one, count it:'),
      el('div', { class: 'btn-row' }, credits.map(run => el('button', { class: 'btn small', 'data-count-as': run.id, onclick: async () => {
        const next = countAs(r, run);
        await putRun(next);
        toast(`Counted as ${shortName(run)}`); refresh(); runSheet(next, ctx);
      } }, shortName(run))))
    ]) : null,
    el('div', { class: 'run-stats' }, [
      stat('Distance', r.distance ? `${r.distance} mi` : null), stat('Time', r.minutes ? fmtDuration(r.minutes) : null), stat('Pace', pace ? `${fmtDuration(pace)}/mi` : null),
      stat('5K time', fk ? fmtSeconds(fk) : null),
      stat('Fast parts', r.fastPace ? `${fmtDuration(r.fastPace)}/mi` : null),
      stat('Avg heart rate', r.hr ? Math.round(r.hr) : null), stat('Max heart rate', r.maxHr ? Math.round(r.maxHr) : null), stat('Climb', r.climbFt ? `${r.climbFt} ft` : null), stat('Cadence', r.cadence ? `${r.cadence} spm` : null)
    ]),
    // v1.33.0: an interval run asks how the fast parts felt, as a lift's last set does; the answer moves the pace
    paced ? feelCard(r, ctx, save) : null,
    paced ? null : (readOnly ? (r.rpe ? el('p', {}, `Effort ${r.rpe} of 10`) : null) : el('h3', {}, 'Effort (1 easy, 10 all out)')),
    paced || readOnly ? null : el('div', { class: 'tag-row', id: 'run-effort-row' }, [3, 4, 5, 6, 7, 8, 9, 10].map(n => el('button', { class: 'tag-btn' + (Number(r.rpe) === n ? ' on' : ''), 'data-rpe': n, onclick: () => save({ rpe: n }) }, String(n)))),
    readOnly ? null : el('h3', {}, 'Counts as'),
    readOnly ? null : el('div', { class: 'tag-row', id: 'run-type-row' }, plan.runTypes.map(t => el('button', { class: 'tag-btn' + (t === r.type ? ' on' : ''), onclick: () => { const pr = planRunForType(plan, t); save({ type: t, planId: pr ? pr.id : null, typeLocked: true, autoType: false, autoWhy: null }); } }, t))),
    r.notes ? el('p', { class: 'muted' }, r.notes) : null,
    el('div', { class: 'btn-row' }, [
      el('button', { class: 'btn ghost', onclick: () => closeModal() }, 'Close'),
      readOnly ? null : el('button', { class: 'btn', onclick: () => runForm(plan, settings, r, refresh) }, 'Edit'),
      readOnly ? null : el('button', { class: 'btn danger', onclick: async () => {
        closeModal();
        if (!(await confirmDialog('Delete this run?', r.garminId ? 'It stays in Garmin. It will not be added here again.' : '', 'Delete', true))) return;
        if (r.garminId) await ignoreGarmin(r.garminId);
        await deleteRun(r.id); refresh();
      } }, 'Delete')
    ])
  ]);
  showModal(page, { className: 'sheet-page' });
}

// ---- miles by week: one thin column per week, value on the latest, tooltip on each ----
// ---- Garmin set-up ----
async function garminSheet(ctx, note) {
  const { plan, rules, refresh, onOpenSync } = ctx;
  const cfg = await getSync();
  if (!cfg || !cfg.repo) {
    showModal(el('div', { id: 'garmin-sheet' }, [
      el('h2', {}, 'Connect Garmin'),
      el('p', { class: 'muted' }, 'Garmin runs come in through the private GitHub repo that sync uses. Turn sync on first, then come back here.'),
      el('div', { class: 'btn-row' }, [el('button', { class: 'btn ghost', onclick: () => closeModal() }, 'Close'), el('button', { class: 'btn primary', onclick: () => onOpenSync && onOpenSync() }, 'Set up sync')])
    ]));
    return;
  }
  const phone = cfg.role === 'phone';
  const jobText = await fetch(`data/garmin-job.yml?v=${APP_VERSION}`, { cache: 'no-cache' }).then(r => (r.ok ? r.text() : ''), () => '');
  let links = garminLinks(cfg.repo, 'main', jobText);
  const state = await getGarminState();
  const say = el('p', { class: 'sync-status', id: 'garmin-say' }, note || (state.lastError ? state.lastError : (state.found ? `Connected. Last pulled ${state.fetchedAt ? when(state.fetchedAt) : 'a while ago'}, ${state.activities || 0} activities in the last few weeks.` : '')));
  const open = (key, label, id) => el('a', { class: 'btn', id, href: links[key], target: '_blank', rel: 'noopener', onclick: e => { e.currentTarget.href = links[key]; } }, label);
  const copy = (text, label, id) => el('button', { class: 'btn', id, onclick: async () => { try { await navigator.clipboard.writeText(text); toast('Copied'); } catch (e) { toast('Could not copy. Select the text and copy it by hand.', 3500); } } }, label);
  const jobState = el('span', { class: 'muted', id: 'garmin-job-state' }, '');
  const step = (n, title, body) => el('li', { class: 'setup-step' }, [el('b', {}, `${n}. ${title}`), ...body]);
  showModal(el('div', { id: 'garmin-sheet' }, [
    el('h2', {}, 'Connect Garmin'),
    el('p', { class: 'muted' }, `Garmin gives you a personal key that reads your own activities. A small job in your private repo (${cfg.repo}) asks Garmin every two hours, and when you tap Check now, and saves the answer as ${GARMIN_FILE}. The app adds your runs from that file. The key is kept by GitHub as a secret: it is never on your phone or computer, in the app, or in a backup.`),
    phone && !state.found ? el('p', { class: 'muted' }, 'Steps 1 to 3 mean pasting a key from one site into another, which is easier on the computer. Open the app there, go to Runs, and click Connect Garmin.') : null,
    el('ol', { class: 'setup-steps' }, [
      step(1, 'Make the key', [el('p', { class: 'muted' }, 'In Garmin Connect, create a personal API key and pick one year. Garmin shows the key once, so copy it before you close the page.'), open('key', 'Open Garmin Connect', 'garmin-open-key')]),
      step(2, 'Save it in your repo as a secret', [el('p', { class: 'muted' }, ['Name: ', el('code', {}, GARMIN_SECRET), '. Secret: the key you just copied. Then Add secret.']), el('div', { class: 'btn-row' }, [copy(GARMIN_SECRET, 'Copy name', 'garmin-copy-name'), open('secret', 'Open secrets', 'garmin-open-secret')])]),
      step(3, 'Add the job', [el('p', { class: 'muted', id: 'garmin-job-how' }, [links.jobFilled ? 'GitHub opens a new file with the job already filled in. Press Commit changes, twice. If the file opens empty, name it .github/workflows/garmin.yml and paste the job text. '
        : 'Tap Copy job text, then Open job page: GitHub opens a new file named garmin.yml. Paste the job into it and press Commit changes, twice. ', jobState]), el('div', { class: 'btn-row' }, [copy(jobText, 'Copy job text', 'garmin-copy-job'), open('job', 'Open job page', 'garmin-open-job')])]),
      step(4, 'Check it', [
        el('p', { class: 'muted' }, phone ? 'This asks Garmin now and takes up to two minutes.' : 'The phone adds the runs. Open the app on your phone, go to Runs, and tap Check now. They show up here after that.'),
        phone ? el('button', { class: 'btn primary', id: 'garmin-check-now', onclick: async e => {
          e.currentTarget.disabled = true;
          const r = await checkGarminNow({ plan, rules }, t => { say.textContent = t; });
          refresh();
          garminSheet(ctx, r.ok ? (r.error || `Connected. Garmin sent ${r.activities} ${r.activities === 1 ? 'activity' : 'activities'}; ${r.added} ${r.added === 1 ? 'run was' : 'runs were'} added.`) : r.error);
        } }, 'Check Garmin now') : null
      ])
    ]),
    say,
    el('div', { class: 'btn-row' }, [el('button', { class: 'btn ghost', onclick: () => closeModal() }, 'Close')])
  ]));
  garminJobState().then(s => {
    if (!s.ok) return;
    links = garminLinks(cfg.repo, s.branch, jobText);
    jobState.textContent = s.job ? 'The job is already in the repo.' : '';
    document.querySelectorAll('#garmin-sheet a.btn').forEach(a => { const k = { 'garmin-open-key': 'key', 'garmin-open-secret': 'secret', 'garmin-open-job': 'job' }[a.id]; if (k) a.href = links[k]; });
  });
}

// ---- v1.25.0: the Runs tab cleaned up (Cameron, Nov 26: "lets clean up the run tab. look into running apps that
// travk progress towards a goal and get inspiration. propose then impliment 5 things"). Goals on top (Garmin's race
// widget, Runna's plan overview, Strava's goal graphs), the next run first with finished ones folded to a line (Runna's
// Today card, NN/g progressive disclosure), the intervals drawn as blocks (TrainingPeaks' builder, Runna's stages,
// Garmin's step list), a plan check on every run (TrainingPeaks and Final Surge compliance colors, COROS Effort
// Accuracy), and the runs grouped by week with Garmin's line at the bottom (Strava's training log, TrainingPeaks'
// weekly summary). ----

const round1 = v => Math.round(v * 10) / 10;
// the same chevron the Plan list uses on a row that opens a page
const chevron = () => {
  const NS = 'http://www.w3.org/2000/svg';
  const g = document.createElementNS(NS, 'svg');
  g.setAttribute('viewBox', '0 0 16 16'); g.setAttribute('aria-hidden', 'true');
  const pth = document.createElementNS(NS, 'path');
  pth.setAttribute('d', 'M6 3.5 10.5 8 6 12.5'); pth.setAttribute('fill', 'none'); pth.setAttribute('stroke', 'currentColor');
  pth.setAttribute('stroke-width', '2'); pth.setAttribute('stroke-linecap', 'round'); pth.setAttribute('stroke-linejoin', 'round');
  g.appendChild(pth);
  return g;
};
const shortDate = iso => parseISODate(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

/** The plan check as a small colored chip (green on plan, yellow a bit off, red well off). Null without one. */
export function checkChip(chk) {
  if (!chk) return null;
  return el('span', { class: `run-check ${chk.level}`, 'data-check': chk.level, title: chk.detail }, chk.label);
}

/** The intervals as a row of blocks: width by minutes, height by effort, the fast parts in the accent color. */
export function blocksBar(run, ask) {
  const blocks = workoutBlocks(run, ask);
  if (!blocks) return null;
  const total = Math.round(blocks.reduce((m, b) => m + b.min, 0));
  return el('div', { class: 'wo', 'data-minutes': total }, [
    el('div', { class: 'wo-blocks', role: 'img', 'aria-label': `${run.warmupMin} min warm-up, then ${ask.reps} rounds of ${ask.hardMin} min fast and ${ask.easyMin} min easy, then ${run.cooldownMin} min cool-down. About ${total} min.` },
      blocks.map(b => el('span', { class: `wo-b wo-${b.kind}`, style: `flex-grow:${b.min}` }))),
    el('div', { class: 'wo-legend', 'aria-hidden': 'true' }, [el('span', {}, `${run.warmupMin} min warm-up`), el('span', { class: 'wo-total' }, `about ${total} min`), el('span', {}, `${run.cooldownMin} min cool-down`)])
  ]);
}

// ---- v1.26.0: layout and look (Cameron, Nov 26: "5 more things. Focus on latout and attentive this time"). The goals
// as two tiles with a big number and a bar (the5krunner's review of 51 studies: bars read faster than rings; NN/g on
// visual hierarchy; Garmin Connect's at-a-glance cards), a Monday-to-Sunday strip on This week (Strava's calendar
// widget, Runna's plan week, TrainingPeaks' calendar), the next run as one big card with Log at the bottom where the
// thumb is (Hoober: 49% of 780 people held the phone in one hand; Smashing Magazine's thumb zone; Runna's Today card),
// the runs as activity rows (Material's list tiles, Strava's feed, NN/g on grouping), and one color per run type with
// the miles stacked by type and a legend (Garmin's activity colors, NN/g "do not rely only on color", Strava's weekly
// bars). ----
const TYPE_NAME = { lr: 'Long run', iv: 'Intervals', fk: '5K test', other: 'Other' };
const keyOfRow = row => (row.plan && row.plan.kind === 'test' ? 'fk' : typeKey(row.type));
const dayNum = iso => parseISODate(iso).getDate();
const weekendDays = iso => { const d = parseISODate(iso), s = new Date(d); s.setDate(d.getDate() + 1); return `Sat ${shortDate(iso)} or Sun ${s.getDate()}`; };
const longDay = iso => parseISODate(iso).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });

// ---- 1. the goals as two tiles ----
function goalCard(full, today) {
  const { plan, settings, runs } = full;
  const g = runGoals({ plan, settings, runs, today });
  if (!g.fiveK && !g.long) return null;
  const tile = ({ id, goal, key, name, now, none, goalText, share, sub, onclick }) => el('button', { type: 'button', class: `card goal-tile t-${key}`, id, 'data-goal': goal, onclick }, [
    el('span', { class: 'goal-tile-top' }, [el('span', { class: 'goal-name' }, [el('span', { class: `run-dot t-${key}`, 'aria-hidden': 'true' }), name]), el('span', { class: 'ex-go', 'aria-hidden': 'true' }, chevron())]),
    el('span', { class: 'goal-big' + (none ? ' none' : '') }, now),
    el('span', { class: 'goal-of' }, goalText),
    el('span', { class: 'goal-bar' + (none ? ' empty' : '') }, el('span', { style: `width:${Math.round(share * 100)}%` })),
    el('span', { class: 'goal-sub', id: `${id}-sub` }, sub.filter(Boolean).map(t => el('span', {}, t)))
  ]);
  const tiles = [];
  const extra = [];
  if (g.fiveK) {
    const f = g.fiveK;
    const nextText = n => (n.today ? 'today' : (n.passed ? `${shortDay(n.date)}, still open` : `${longDay(n.date)}`));
    let sub;
    // v1.30.0: a check-in whose week went by without a 5K says so, instead of only "No time yet"
    const gone = (f.missed || [])[f.missed ? f.missed.length - 1 : 0];
    if (!f.latest && gone && !(f.next && f.next.passed)) sub = [`${shortDate(gone.date)} check-in missed`, f.next ? `Next ${shortDate(f.next.date)}, ${f.next.when}` : null];
    else if (!f.latest) sub = f.next ? [`Check-in ${nextText(f.next)}`, f.next.today ? 'in place of the intervals' : (f.next.passed ? 'do it this week' : f.next.when)] : [];
    else sub = [f.latest.seconds <= f.goalSec ? 'Goal reached' : `${fmtSeconds(f.latest.seconds - f.goalSec)} to go`, f.next ? `Next ${nextText(f.next)}` : null];
    tiles.push(tile({ id: 'runs-5k-weeks', goal: '5k', key: 'fk', name: '5K', now: f.latest ? fmtSeconds(f.latest.seconds) : 'No time yet', none: !f.latest, goalText: `goal ${f.goal}`, share: f.share, sub, onclick: () => openRunDetail(full, f.runId) }));
    const good = f.tests.filter(t => !t.flagged);
    if (good.length) extra.push(el('div', { class: 'goal-tests', id: 'runs-5k' }, [el('span', { class: 'muted small' }, '5K check-ins'), ...good.map(t => el('button', { type: 'button', class: 'goal-test', 'data-test': t.id, onclick: () => { const r = runs.find(x => x.id === t.id); if (r) runSheet(r, full); } }, [
      el('span', { class: 'muted' }, shortDate(t.date)), ' ', el('b', {}, fmtSeconds(t.seconds)),
      t.change === null ? null : el('span', { class: 'muted' }, ` ${t.change < 0 ? '−' : '+'}${fmtSeconds(Math.abs(t.change))}`)
    ]))]));
    f.flagged.forEach(t => extra.push(el('button', { type: 'button', class: 'run-moved goal-flag', 'data-test': t.id, onclick: () => { const r = runs.find(x => x.id === t.id); if (r) runSheet(r, full); } },
      `Check your ${shortDate(t.date)} 5K: ${t.why}. Tap to OK it or fix it. Until then your paces stay put.`)));
  }
  if (g.long) {
    const l = g.long;
    const longRun = (plan.runs || []).find(r => r.id === l.runId) || {};
    const reached = l.longest && l.longest.miles >= l.cap;
    const sub = reached ? ['Goal reached'] : [
      l.ask && !l.askDone ? `${/weekend/i.test(longRun.day || '') ? 'This weekend' : 'This week'}: ${l.ask} mi` : null,
      l.reachWeek ? `${l.cap} mi by week ${l.reachWeek}` : null
    ];
    tiles.push(tile({ id: 'runs-goal-long', goal: 'long', key: 'lr', name: 'Long run', now: l.longest ? `${round1(l.longest.miles)} mi` : 'No run yet', none: !l.longest, goalText: `goal ${l.cap} mi`, share: l.share, sub, onclick: () => openRunDetail(full, l.runId) }));
  }
  return el('section', { id: 'runs-goal', class: 'goal-section' }, [
    el('div', { class: 'row goal-head' }, [el('h3', {}, 'Goals'), g.week >= 1 && g.week <= 12 ? el('span', { class: 'muted head-note' }, `Week ${g.week} of 12`) : null]),
    el('div', { class: 'goal-tiles' + (tiles.length === 1 ? ' one' : '') }, tiles),
    ...extra,
  ]);
}

// ---- v1.30.0: the 12 weeks of planned runs, done and missed, in a small card after This week (the Plan tab's 12-week
// strip with what happened in each week; TrainingPeaks' and Final Surge's calendar compliance colors). Replaces the
// goals' "4 planned runs done so far, 3 missed." with which ones, and below the next run, so that stays on the first
// screen. ----
function blockStrip(full, today) {
  const b = blockWeeks({ plan: full.plan, settings: full.settings, runs: full.runs, today });
  const byWeek = [];
  b.missed.forEach(m => { let g = byWeek.find(x => x.week === m.week); if (!g) byWeek.push(g = { week: m.week, names: [] }); g.names.push(m.short); });
  const missedText = byWeek.map(g => `week ${g.week} ${g.names.join(' and ')}`).join(', ');
  const planned = b.done + b.missed.length;
  const STATE = { done: 'done', missed: 'missed', open: 'not logged yet', today: 'today', later: 'to come' };
  return el('div', { class: 'card rk-block', id: 'runs-done' }, [
    el('div', { class: 'row runs-week-head' }, [el('h3', {}, 'Planned runs'), el('span', { class: 'muted head-note', id: 'runs-goal-done' }, `${b.done} of ${planned} done`)]),
    el('div', { class: 'rk-cells', role: 'img', 'aria-label': b.weeks.map(w => `Week ${w.week}: ${w.runs.map(x => `${TYPE_NAME[x.key] === 'Other' ? 'run' : TYPE_NAME[x.key].toLowerCase()} ${STATE[x.state]}`).join(', ')}`).join('. ') },
      b.weeks.map(w => el('span', { class: 'rk-cell' + (w.now ? ' now' : ''), 'data-week': w.week }, [
        ...w.runs.map(x => el('span', { class: `rk-pip t-${x.key} ${x.state}`, 'data-pip': `${x.id}-${x.state}` })),
        el('span', { class: 'rk-num' }, String(w.week))
      ]))),
    el('p', { class: 'muted rk-say', id: 'runs-missed' }, b.missed.length ? `Missed: ${missedText}.` : (planned ? 'None missed so far.' : 'The first runs are this week.'))
  ]);
}

// ---- v1.33.0: the weeks ahead (Cameron, Dec 13: "make the bottom an estimated future pace tracker. What is my expected
// distance and pace targets for intervals and long runs"). One row a week to week 12: the intervals with their pace (from
// the latest 5K or interval run, runs.js paceAnchors) and the long run's distance (the 10% rule run forward). A week after
// a 5K check-in still to come shows an estimate: today's range moved on at the plan's steady rate, until that 5K sets it.
// Long runs carry no pace: they go by heart rate (130-150). ----
function aheadCard(full, today) {
  const { plan, settings, runs } = full;
  const run1 = (plan.runs || []).find(r => r.intervals);
  const run2 = (plan.runs || []).find(r => r.distance);
  if (!run1 && !run2) return null;
  const week = weekNumber(today, settings.startDate);
  const ip = run1 ? intervalPlan(plan, settings, runs, run1, today) : [];
  const lp = run2 ? longRunPlan(plan, settings, runs, run2, today) : [];
  const thisWeekDone = [ip[week - 1], lp[week - 1]].filter(Boolean).every(x => x.done);
  const first = Math.max(1, week + (thisWeekDone ? 1 : 0));
  if (first > 12) return null;
  const est = ip.find(x => x.week >= first && x.est);
  const rows = [];
  for (let w = first; w <= 12; w++) {
    const i = ip[w - 1], l = lp[w - 1];
    const ivCell = !i ? el('span', { class: 'muted' }, '–')
      : (i.kind === 'test' ? el('span', { class: 'wa-iv' }, [el('span', { class: 'run-dot t-fk', 'aria-hidden': 'true' }), el('b', {}, '5K check-in')])
        : el('span', { class: 'wa-iv' }, [
          el('span', { class: 'wa-what' }, i.done ? `${i.text} ✓` : i.text),
          i.pace ? el('b', { class: 'wa-pace' }, i.pace) : (i.est ? el('b', { class: 'wa-pace est', title: `Estimate: your week ${i.waitsFor} 5K sets it` }, `~${i.est.text}`) : el('span', { class: 'muted' }, 'from your 5K'))
        ]));
    const lrCell = !l ? el('span', { class: 'muted' }, '–') : el('span', { class: 'wa-lr' }, [el('b', {}, `${l.miles} mi`), l.done ? el('span', { class: 'muted' }, ' ✓') : null]);
    rows.push(el('div', { class: 'wa-row' + (w === week ? ' now' : '') + (i && i.est ? ' est' : ''), role: 'row', 'data-week': w }, [
      el('span', { class: 'wa-wk', role: 'cell' }, [el('b', {}, String(w)), el('span', { class: 'muted' }, shortDate(i ? i.date : weekRange(settings, w).start))]),
      el('span', { role: 'cell' }, ivCell),
      el('span', { role: 'cell' }, lrCell)
    ]));
  }
  const hr = run2 && run2.hr && run2.hr.easy;
  const next5k = ip.find(x => x.week >= first && x.kind === 'test');
  return el('div', { class: 'card wa-card', id: 'runs-ahead' }, [
    el('div', { class: 'row runs-week-head' }, [el('h3', {}, 'Weeks ahead'), el('span', { class: 'muted head-note' }, 'pace per mile for the fast parts')]),
    el('div', { class: 'wa-table', role: 'table', 'aria-label': 'Weeks ahead: intervals and long run' }, [
      el('div', { class: 'wa-row head', role: 'row' }, [
        el('span', { role: 'columnheader' }, 'Week'),
        el('span', { role: 'columnheader' }, [el('span', { class: 'run-dot t-iv', 'aria-hidden': 'true' }), 'Intervals']),
        el('span', { role: 'columnheader' }, [el('span', { class: 'run-dot t-lr', 'aria-hidden': 'true' }), 'Long run'])
      ]),
      ...rows
    ]),
    el('p', { class: 'muted small wa-say', id: 'runs-ahead-say' }, [
      'Interval paces move after each interval run you rate (and the fast parts your watch measures), and with each 5K check-in.',
      est && next5k ? ` After the ${shortDate(next5k.date)} 5K they are estimates (~): steady progress of ${Math.round(((run1.projection || {}).perWeek || {}).steady * 1000) / 10}% a week, until that 5K sets them.` : '',
      hr ? ` Long runs have no pace target: heart rate ${hr[0]}-${hr[1]} sets it. Distances assume each one is done; a missed one holds the next.` : ''
    ].join(''))
  ]);
}

// ---- 2. the week as a strip of seven days ----
const DOW = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
function weekStrip(full, week, today) {
  const days = weekDays({ plan: full.plan, rules: full.rules, settings: full.settings, runs: full.runs, week, today });
  return el('div', { class: 'rw-strip', id: 'runs-strip', role: 'list', 'aria-label': 'This week, Monday to Sunday' }, days.map((d, i) => {
    const m = d.marks.find(x => x.state === 'done') || d.marks.find(x => x.state === 'missed') || d.marks[0] || null;
    const words = [parseISODate(d.date).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })];
    if (d.today) words.push('today');
    d.marks.forEach(x => words.push(x.state === 'done' ? `${TYPE_NAME[x.key] === 'Other' ? x.type : TYPE_NAME[x.key]} done`
      : (x.state === 'missed' ? `${TYPE_NAME[x.key]} not logged` : (x.fits ? `${TYPE_NAME[x.key]} still fits` : `${TYPE_NAME[x.key]} planned${x.either ? ', Saturday or Sunday' : ''}`))));
    return el('div', { class: 'rw-day' + (d.today ? ' today' : '') + (d.past ? ' past' : ''), role: 'listitem', 'data-date': d.date, 'aria-label': words.join(', ') }, [
      el('span', { class: 'rw-dow', 'aria-hidden': 'true' }, DOW[i]),
      el('span', { class: 'rw-mark' + (m ? ` t-${m.key} ${m.state}${m.either ? ' either' : ''}` : ''), 'data-mark': m ? `${m.key}-${m.state}` : 'none', 'aria-hidden': 'true' }, m && m.state === 'done' ? '✓' : String(dayNum(d.date)))
    ]);
  }));
}

// ---- 3. this week: the next run as one big card with Log at the bottom; the rest below, finished ones folded ----
const ORDER = { today: 0, open: 1, later: 2, done: 3 };
function weekCard(full, week, today) {
  const { plan, rules, settings, runs, refresh, readOnly } = full;
  const phone = !readOnly;
  const rows = weekRuns({ plan, settings, runs, week, today }).sort((a, b) => ORDER[a.status] - ORDER[b.status] || (a.date < b.date ? -1 : 1));
  const inWeek = runs.filter(r => (r.week || weekNumber(parseISODate(r.date), settings.startDate)) === week);
  const miles = Math.round(inWeek.reduce((m, r) => m + (countsMiles(rules, r.type) ? (r.distance || 0) : 0), 0) * 10) / 10;
  const doneN = rows.filter(r => r.status === 'done').length;
  const weekend = row => /weekend/i.test(row.day || '');
  const dayText = row => (weekend(row) ? 'Sat/Sun' : dayLabel(row.date));
  const doneText = row => (row.run && !weekend(row) && row.run.date !== row.date ? `✓ done ${shortDay(row.run.date)}` : STATUS.done);
  const planRun = row => (plan.runs || []).find(r => r.id === row.id);
  const logType = row => (row.plan.kind === 'test' ? '5K test' : row.type);
  const lines = (row, blocks) => {
    if (!row.plan.lines) return el('div', { class: 'muted run-detail' }, row.plan.detail);
    // the warm-up and cool-down line is in the blocks already
    const ls = blocks ? row.plan.lines.filter(t => !/^Warm up \d/.test(t)) : row.plan.lines;
    return el('div', { class: 'muted run-detail run-lines' }, ls.map(t => { const i = t.indexOf(': '); return i > 0 && i < 12 ? el('div', {}, [el('b', {}, t.slice(0, i + 1) + ' '), t.slice(i + 2)]) : el('div', {}, t); }));
  };
  const moved = row => (row.status === 'open' ? el('div', { class: 'run-moved' }, `Not done ${weekend(row) ? 'yet' : shortDay(row.date)}. ${openRunText({ plan, rules, settings }, row.id, week, today)}`) : null);
  const fitsText = row => {
    const days = openRunDays({ plan, rules, settings, runId: row.id, week, today }).map(d => (d.today ? 'today' : d.name));
    return days.length ? `still fits ${days.length > 1 ? `${days.slice(0, -1).join(', ')} or ${days[days.length - 1]}` : days[0]}` : 'no day left this week';
  };
  const credit = row => (phone ? countItBlock(row, { plan, rules, settings, runs, week }, () => refresh()) : null);
  const next = rows.find(r => r.status !== 'done');
  const hero = row => {
    const key = keyOfRow(row);
    const blocks = row.plan.kind === 'intervals' ? blocksBar(planRun(row), row.plan) : null;
    const sat = parseISODate(row.date).getDay() === 6;
    const when = row.status === 'today' ? (weekend(row) && toISODate(today) === row.date && sat ? 'today or tomorrow' : 'today')
      : (weekend(row) ? weekendDays(row.date) : longDay(row.date));
    // v1.30.0: the Plan tab's words for a run whose day went by: it isn't logged, and the days it still fits
    const top = row.status === 'open' ? `Not logged ${shortDay(row.date)}, ${shortDate(row.date)} · ${fitsText(row)}` : `Next run · ${when}`;
    return el('div', { class: `run-next t-${key} ${row.status}`, id: 'runs-next', 'data-run': row.id }, [
      el('div', { class: 'run-next-top' }, [el('span', { class: `run-dot t-${key}`, 'aria-hidden': 'true' }), el('span', {}, top)]),
      row.plan.text === row.short ? null : el('div', { class: 'run-next-name' }, row.short),
      el('div', { class: 'run-next-ask' + (row.plan.text.length > 12 ? ' long' : '') + (row.plan.text === row.short ? ' alone' : '') }, row.plan.text),
      blocks,
      lines(row, blocks),
      credit(row),
      phone ? el('button', { class: 'btn primary run-next-log', id: 'runs-next-log', onclick: () => runForm(plan, settings, null, refresh, { type: logType(row) }) }, 'Log this run') : null
    ]);
  };
  const compact = row => {
    const key = keyOfRow(row);
    const blocks = row.plan.kind === 'intervals' ? blocksBar(planRun(row), row.plan) : null;
    return el('div', { class: `run-plan ${row.status}`, 'data-run': row.id }, [
      el('span', { class: 'day-name' }, dayText(row)),
      el('div', { class: 'run-plan-body' }, [
        el('div', { class: 'row' }, [
          el('span', { class: 'run-name' }, [el('span', { class: `run-dot t-${key}`, 'aria-hidden': 'true' }), el('b', {}, row.short)]),
          !phone ? el('span', { class: 'day-status' }, STATUS[row.status])
            : (row.status === 'later' ? null : el('button', { class: 'btn small', onclick: () => runForm(plan, settings, null, refresh, { type: logType(row) }) }, 'Log'))
        ]),
        el('div', { class: 'run-ask' }, row.plan.text),
        blocks,
        lines(row, blocks),
        moved(row),
        credit(row)
      ])
    ]);
  };
  // v1.30.0: a finished run is one row like the Plan list's: name and plan check on top, its numbers under, a chevron
  // to its page (what the check means is on the page)
  const folded = row => el('div', { class: 'run-plan done folded', 'data-run': row.id }, [
    el('span', { class: 'day-name' }, dayText(row)),
    el('button', { type: 'button', class: 'run-fold', onclick: () => runSheet(row.run, full) }, [
      el('div', { class: 'run-fold-body' }, [
        el('div', { class: 'row' }, [el('span', { class: 'run-name' }, [el('span', { class: `run-dot t-${typeKey(row.run.type)}`, 'aria-hidden': 'true' }), el('b', {}, row.short)]), checkChip(planCheck(plan, rules, settings, runs, row.run))]),
        el('div', { class: 'run-fold-line' }, [el('span', { class: 'day-status done' }, doneText(row)), el('span', { class: 'muted' }, runLine(row.run, rules, true) || 'Logged')])
      ]),
      el('span', { class: 'ex-go', 'aria-hidden': 'true' }, chevron())
    ])
  ]);
  const rest = rows.filter(r => r !== next);
  return el('div', { class: 'card', id: 'runs-week' }, [
    el('div', { class: 'row runs-week-head' }, [el('h3', {}, ['This week', infoBtn('How to run them', plan.runs.map(r => el('p', { class: 'muted' }, [el('b', {}, `${r.name}. `), r.note])), 'How to run them')]), el('span', { class: 'muted head-note', id: 'runs-week-total' }, `${doneN} of ${rows.length} done${miles ? ` · ${miles} mi` : ''}`)]),
    weekStrip(full, week, today),
    next ? hero(next) : el('p', { class: 'run-all-done', id: 'runs-next' }, 'All of this week\'s runs are done.'),
    ...rest.map(row => (row.status === 'done' && row.run ? folded(row) : compact(row)))
  ]);
}

// ---- 4. every run as an activity row, grouped by week with the week's total ----
/** The four stats of a row, always in the same columns so they line up down the list; a missing one is left blank. */
function statCols(r, rules) {
  const pace = countsMiles(rules, r.type) ? (r.pace || paceOf(r.distance, r.minutes)) : null;
  return [
    ['Distance', r.distance ? `${Math.round(r.distance * 100) / 100} mi` : null],
    ['Pace', pace ? `${fmtDuration(pace)}/mi` : null],
    ['Time', r.minutes ? fmtDuration(r.minutes) : null],
    ['Avg HR', r.hr ? `${Math.round(r.hr)}` : null]
  ];
}
function listCard(full, garminFoot) {
  const { plan, rules, settings, runs, readOnly } = full;
  const phone = !readOnly;
  const list = el('div', { class: 'card', id: 'runs-list' }, [el('h3', {}, 'Runs by week')]);
  // v1.30.0: the four column names once, over the list, as Home's Main lifts table does, instead of on every run
  if (runs.length) list.appendChild(el('div', { class: 'ra-headrow', 'aria-hidden': 'true' }, [el('span', {}), el('div', { class: 'ra-stats' }, ['Distance', 'Pace', 'Time', 'Avg HR'].map(k => el('span', { class: 'ra-k' }, k))), el('span', {})]));
  if (!runs.length) list.appendChild(el('p', { class: 'muted', style: 'margin:0' }, phone ? 'No runs yet. Log one, or connect Garmin and they add themselves.' : 'No runs yet. They show up here after your phone logs one.'));
  const weekOf = r => r.week || weekNumber(parseISODate(r.date), settings.startDate);
  const sorted = runs.slice().sort((a, b) => (`${b.date} ${b.startTime || ''}` < `${a.date} ${a.startTime || ''}` ? -1 : 1));
  const groups = [];
  for (const r of sorted) {
    const w = weekOf(r);
    const key = w < 1 ? 'before' : (w > 12 ? 'after' : String(w));
    let g = groups.find(x => x.key === key);
    if (!g) { g = { key, week: w, runs: [] }; groups.push(g); }
    g.runs.push(r);
  }
  for (const g of groups) {
    // v1.41.1: the runs behind the miles; a bike ride or a ski day has its own row under the head and is not counted as a run
    const ran = g.runs.filter(r => countsMiles(rules, r.type));
    const miles = round1(ran.reduce((m, r) => m + (r.distance || 0), 0));
    const range = g.key === 'before' || g.key === 'after' ? null : weekRange(settings, g.week);
    const span = range ? `${shortDate(range.start)} - ${parseISODate(range.end).getMonth() === parseISODate(range.start).getMonth() ? parseISODate(range.end).getDate() : shortDate(range.end)}` : '';
    list.appendChild(el('div', { class: 'rl-week', 'data-week': g.key }, [
      el('div', { class: 'rl-head' }, [
        el('span', {}, [el('b', {}, g.key === 'before' ? 'Before the plan' : (g.key === 'after' ? 'After the plan' : `Week ${g.week}`)), span ? el('span', { class: 'muted' }, ` · ${span}`) : null]),
        el('span', { class: 'rl-tot' }, ran.length ? `${miles ? `${miles} mi · ` : ''}${ran.length} ${ran.length === 1 ? 'run' : 'runs'}` : '')
      ]),
      ...g.runs.map(r => {
        const key = typeKey(r.type);
        const stats = statCols(r, rules);
        const d = parseISODate(r.date);
        return el('div', { class: `list-item run-item t-${key}`, 'data-id': r.id, role: 'button', tabindex: 0, onclick: () => runSheet(r, full), onkeydown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); runSheet(r, full); } } }, [
          el('span', { class: `run-date t-${key}`, 'aria-label': fmtDate(r.date) }, [el('span', { class: 'run-date-dow' }, d.toLocaleDateString('en-US', { weekday: 'short' })), el('span', { class: 'run-date-num' }, String(d.getDate()))]),
          el('div', { class: 'run-item-body' }, [
            el('div', { class: 'row' }, [el('span', { class: 'run-type' }, [el('b', {}, r.type), r.source === 'garmin' ? el('span', { class: 'run-src' }, 'Garmin') : null]), checkChip(planCheck(plan, rules, settings, runs, r))]),
            stats.some(([, v]) => v)
              ? el('div', { class: 'ra-stats' }, stats.map(([k, v]) => el('span', { class: 'ra-stat', 'data-stat': k, 'aria-label': v ? `${k} ${v}` : null }, v ? el('span', { class: 'ra-v' }, v) : [])))
              : el('div', { class: 'muted run-line' }, r.notes || 'No numbers logged')
          ]),
          el('span', { class: 'ex-go', 'aria-hidden': 'true' }, chevron())
        ]);
      })
    ]));
  }
  if (garminFoot) list.appendChild(garminFoot);
  return list;
}

// ---- 5. miles by week, stacked by run type, with a legend ----
function milesStack(rows, current) {
  const W = 320, H = 150, L = 30, R = 8, T = 16, B = 24, GAP = 2;
  const wrap = el('div', { class: 'viz' });
  const present = TYPE_KEYS.filter(k => rows.some(r => r.parts[k] > 0));
  wrap.appendChild(el('div', { class: 'viz-legend', id: 'runs-miles-key' }, present.map(k => el('span', { class: 'viz-key', 'data-key': k }, [el('i', { class: `run-swatch t-${k}`, 'aria-hidden': 'true' }), TYPE_NAME[k]]))));
  const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `Miles per week: ${rows.filter(r => r.miles).map(r => `week ${r.week} ${r.miles} (${present.filter(k => r.parts[k]).map(k => `${TYPE_NAME[k].toLowerCase()} ${round1(r.parts[k])}`).join(', ')})`).join('; ')}` });
  const ticks = yTicks([0, Math.max(8, ...rows.map(r => r.miles))], 4);
  const band = (W - L - R) / rows.length;
  const bw = Math.min(24, band - 6);
  const y = v => H - B - v * (H - T - B) / ticks[2];
  ticks.forEach(t => {
    root.appendChild(svg('line', { x1: L, x2: W - R, y1: y(t), y2: y(t), class: 'viz-grid' }));
    root.appendChild(svg('text', { x: L - 6, y: y(t) + 3.5, 'text-anchor': 'end', class: 'viz-axis' }, `${t}`));
  });
  wrap.appendChild(root);
  const tip = tooltip(wrap);
  const latest = [...rows].reverse().find(r => r.miles);
  rows.forEach((r, i) => {
    const cx = L + band * i + band / 2;
    root.appendChild(svg('text', { x: cx, y: H - 8, 'text-anchor': 'middle', class: 'viz-axis' + (r.week === current ? ' now' : '') }, `${r.week}`));
    if (!r.miles) return;
    const x0 = cx - bw / 2;
    const g = svg('g', { class: 'viz-stack', tabindex: 0, 'data-week': r.week, 'aria-label': `Week ${r.week}: ${r.miles} miles` });
    const parts = TYPE_KEYS.filter(k => r.parts[k] > 0);
    let acc = 0;
    parts.forEach((k, j) => {
      const lo = y(acc), hi = y(acc + r.parts[k]);
      acc += r.parts[k];
      const top = j === parts.length - 1;
      const bottom = lo - (j ? GAP / 2 : 0), upper = hi + (top ? 0 : GAP / 2);
      if (bottom - upper < 0.5) return;
      const rad = top ? Math.min(4, (bottom - upper) / 2) : 0;
      g.appendChild(svg('path', { d: `M${x0} ${bottom}V${upper + rad}Q${x0} ${upper} ${x0 + rad} ${upper}H${x0 + bw - rad}Q${x0 + bw} ${upper} ${x0 + bw} ${upper + rad}V${bottom}Z`, class: `viz-seg t-${k}`, 'data-key': k }));
    });
    const show = () => { g.classList.add('on'); tip.show(cx / W, `${r.miles} mi`, [`week ${r.week} · ${r.runs} ${r.runs === 1 ? 'run' : 'runs'}`, ...parts.map(k => `${TYPE_NAME[k]} ${round1(r.parts[k])} mi`)]); };
    const hide = () => { g.classList.remove('on'); tip.hide(); };
    g.addEventListener('pointerenter', show); g.addEventListener('pointerdown', show); g.addEventListener('pointerleave', hide);
    g.addEventListener('focus', show); g.addEventListener('blur', hide);
    // a hit area as wide as the band, so a thumb finds a short bar
    g.appendChild(svg('rect', { x: cx - band / 2, y: T, width: band, height: H - T - B, class: 'viz-hit' }));
    root.appendChild(g);
    if (latest && r.week === latest.week) root.appendChild(svg('text', { x: cx, y: y(r.miles) - 5, 'text-anchor': 'middle', class: 'viz-value' }, `${r.miles}`));
  });
  return wrap;
}

// ---- the tab ----
let lastAutoCheck = 0;

/** Draw the Runs tab. ctx = { plan, rules, onOpenSync } */
export async function renderRunsTab(view, ctx) {
  const { plan, rules } = ctx;
  const [settings, runs, cfg, garmin] = await Promise.all([getSettings(), getRuns(), getSync(), getGarminState()]);
  const today = new Date();
  const week = weekNumber(today, settings.startDate);
  const phone = !cfg || cfg.role !== 'viewer';
  const refresh = () => renderRunsTab(view, ctx);
  const full = { ...ctx, settings, refresh, readOnly: !phone, runs };
  view.innerHTML = '';

  view.appendChild(el('div', { class: 'row page-head' }, [
    el('h1', {}, 'Runs'),
    // v1.26.0: the main Log button sits at the bottom of the next run's card, in thumb reach; this one logs any run
    phone ? el('button', { class: 'btn small', id: 'log-run', onclick: () => runForm(plan, settings, null, refresh) }, '+ Log a run') : null
  ]));

  // Garmin: one quiet line at the bottom of the runs; at the top only when something is wrong
  const linked = !!(cfg && cfg.repo && garmin.found);
  const gRow = el('div', { class: 'garmin-row' + (linked && garmin.lastError ? ' warn' : ' foot'), id: 'garmin-row' });
  if (linked) {
    gRow.appendChild(el('span', { class: 'garmin-state' + (garmin.lastError ? ' bad' : ''), id: 'garmin-status' }, garmin.lastError ? `Garmin: ${garmin.lastError}` : `Garmin is connected · last pull ${garmin.fetchedAt ? when(garmin.fetchedAt) : 'a while ago'}${phone ? '' : ' · runs show up here after your phone opens the app'}`));
    if (phone) gRow.appendChild(el('button', { class: 'link-btn', id: 'garmin-check', onclick: async e => {
      const b = e.currentTarget; b.disabled = true;
      const r = await checkGarminNow({ plan, rules }, t => { b.textContent = t; });
      toast(r.ok ? (r.error || (r.added ? `${r.added} ${r.added === 1 ? 'run' : 'runs'} added from Garmin` : 'Nothing new from Garmin')) : r.error, 4000);
      refresh();
    } }, 'Check now'));
    gRow.appendChild(el('button', { class: 'link-btn', id: 'garmin-setup', onclick: () => garminSheet(full) }, 'Set-up'));
  } else {
    gRow.appendChild(el('span', { class: 'garmin-state', id: 'garmin-status' }, 'Have a Garmin watch? Runs can show up here on their own.'));
    gRow.appendChild(el('button', { class: 'link-btn', id: 'garmin-setup', onclick: () => garminSheet(full) }, 'Connect Garmin'));
  }
  if (linked && garmin.lastError) view.appendChild(gRow);

  const main = el('div', { class: 'runs-main' });
  const side = el('div', { class: 'runs-side' });
  const foot = el('div', { class: 'runs-foot' });
  view.appendChild(el('div', { class: 'runs-cols' }, [main, side]));
  view.appendChild(foot);

  // 2 and 3. this week with its strip and the next run (v1.33.0: the goals moved to the bottom, Cameron Dec 13: "lets put
  // the goals at the bottom dont need them at the top")
  if (week >= 1 && week <= 12) main.appendChild(weekCard(full, week, today));
  if (week >= 1) main.appendChild(blockStrip(full, today));
  else main.appendChild(el('div', { class: 'card', id: 'runs-week' }, [el('h3', {}, 'The plan\'s runs'), ...plan.runs.map(r => el('p', { class: 'muted' }, [el('b', {}, `${r.name}. `), r.note]))]));

  // 5. miles by week, stacked by run type
  const byWeek = weeklyMilesByType(runs, settings, rules);
  if (byWeek.some(r => r.miles)) {
    const total = Math.round(byWeek.reduce((m, r) => m + r.miles, 0) * 10) / 10;
    const count = byWeek.reduce((n, r) => n + r.runs, 0);
    side.appendChild(el('div', { class: 'card', id: 'runs-miles' }, [el('h3', {}, 'Miles by week'), milesStack(byWeek, week), el('p', { class: 'muted card-foot' }, `${total} mi over ${count} ${count === 1 ? 'run' : 'runs'} in this block`)]));
  }

  // 4. every run by week, Garmin's line under them
  side.appendChild(listCard(full, linked && garmin.lastError ? null : gRow));

  // v1.33.0: at the bottom, the weeks ahead and the goals
  if (week <= 12) { const ahead = aheadCard(full, today); if (ahead) foot.appendChild(ahead); }
  const goals = goalCard(full, today);
  if (goals) foot.appendChild(goals);

  // look for a newer Garmin file when the tab opens (at most once a minute; the file is small). The phone adds
  // what is new; a computer only notes that the file is there.
  if (cfg && cfg.repo && Date.now() - lastAutoCheck > 60000) {
    lastAutoCheck = Date.now();
    importFromGarmin({ plan, rules }).then(r => {
      if (!r || !r.ok) return;
      if (r.added) toast(`${r.added} ${r.added === 1 ? 'run' : 'runs'} added from Garmin`, 3500);
      if (r.changed || !!r.found !== !!garmin.found || r.fetchedAt !== garmin.fetchedAt || (r.error || null) !== (garmin.lastError || null)) { if (document.getElementById('garmin-row')) refresh(); }
    });
  }
}
