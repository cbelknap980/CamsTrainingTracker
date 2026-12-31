// progress.js - Progress page (v1.6): where the 12 weeks stand, estimated 1RM per benchmark lift over time,
// personal records, work sets per week and how the accessories have moved. Reads what the app already stores.
// The helpers at the top are pure (tested in node); the rendering is below them.

import { epley } from './progression.js';
import { el, infoBtn } from './ui.js';
import { fmtWeight, fmtDate, weekNumber, phaseForWeek, parseISODate, roundEst, loadOf } from './data.js';
import { owedSetsFor, sourceWeek, CATCHUP_ID } from './catchup.js';
import { leftOutCard } from './catchup-view.js';
import { weekRuns, weeklyMiles, countsMiles, fmtDuration, paceOf, fiveKTests, countsFor } from './runs.js';

const WEEKS = 12;
const isWork = st => !st.ramp && st.done && !st.skipped;
const oldestFirst = sessions => [...sessions].sort((a, b) => String(a.startedAt || a.date).localeCompare(String(b.startedAt || b.date)));

/** Best estimated 1RM per session for each benchmark lift, oldest first, with the change from the first session. */
export function strengthSeries(sessions, plan, settings) {
  const asc = oldestFirst(sessions);
  const out = [];
  for (const [id, ex] of Object.entries(plan.exercises)) {
    if (!ex.benchmark) continue;
    const bw = ex.equipment === 'weighted_bw' ? ((settings && settings.bodyweightLb) || 0) : 0;
    const points = [];
    for (const s of asc) {
      let best = null;
      for (const st of s.sets || []) {
        if (st.exerciseId !== id || !isWork(st) || st.weight == null || !st.reps || st.holdSeconds) continue;
        const e = epley(st.weight + bw, st.reps);
        if (!best || e > best.e1rm) best = { e1rm: e, weight: st.weight, reps: st.reps };
      }
      if (best) points.push({ date: s.date, week: s.week, ...best });
    }
    if (!points.length) continue;
    const first = points[0].e1rm;
    const last = points[points.length - 1].e1rm;
    out.push({ id, name: ex.name, addsBodyweight: bw > 0, points, first, last, delta: last - first, pct: first ? Math.round(1000 * (last - first) / first) / 10 : 0 });
  }
  return out;
}

const madeUpOnCatchUp = (sessions, liftId, week) => sessions.some(s => s.sessionId === CATCHUP_ID && sourceWeek(s, liftId) === week &&
  (s.sets || []).some(st => isWork(st) && String(st.blockId || '').startsWith(liftId + ':')));

/**
 * One cell per planned lift per week: 'done', 'partial' (ended early), 'missed' (a past week with nothing logged),
 * 'open' (this week, not done yet) or 'later'.
 */
export function adherence(sessions, plan, settings, today) {
  const current = weekNumber(today, settings.startDate);
  const rows = plan.sessions.map(l => {
    const cells = [];
    for (let w = 1; w <= WEEKS; w++) {
      const recs = sessions.filter(s => s.sessionId === l.id && s.week === w);
      let status;
      if (recs.some(r => r.status === 'complete')) status = 'done';
      // v1.8: made up on a catch-up day. v1.15: only when a catch-up for this week actually made up sets for this lift;
      // nothing owed on its own is not enough (sets skipped in a block the plan has since dropped are never owed).
      else if (recs.length) status = madeUpOnCatchUp(sessions, l.id, w) && owedSetsFor(plan, sessions, l.id, w) === 0 ? 'done' : 'partial';
      else status = w < current ? 'missed' : (w === current ? 'open' : 'later');
      cells.push({ week: w, status, date: recs.length ? recs[0].date : null });
    }
    return { id: l.id, name: l.name, short: l.name.includes(': ') ? l.name.split(': ')[1] : l.name, cells };
  });
  const all = rows.flatMap(r => r.cells);
  return { current, rows, logged: all.filter(c => c.status === 'done' || c.status === 'partial').length, missed: all.filter(c => c.status === 'missed').length };
}

/**
 * v1.18 (Cameron: "add runs to the progress tracker"): the same grid for the plan's runs. One cell per planned run
 * per week: 'done' (a run that counts for it is logged that week), 'missed' (a past week without one), 'open' (this
 * week, not done yet) or 'later'. Which logged run counts for which planned run is decided by runs.js > weekRuns.
 */
export function runAdherence(runs, plan, settings, today) {
  const current = weekNumber(today, settings.startDate);
  const byWeek = [];
  for (let w = 1; w <= WEEKS; w++) byWeek.push(weekRuns({ plan, settings, runs: runs || [], week: w, today }));
  const rows = (plan.runs || []).map(run => {
    const cells = byWeek.map((list, i) => {
      const w = i + 1;
      const hit = list.find(x => x.id === run.id);
      const done = !!(hit && hit.status === 'done');
      return { week: w, status: done ? 'done' : (w < current ? 'missed' : (w === current ? 'open' : 'later')), date: done && hit.run ? hit.run.date : null };
    });
    // the grid's name column is narrow: "Long run" (the run's type) fits where "Long easy run" is cut
    return { id: run.id, name: run.name, short: run.type || (run.name.includes(': ') ? run.name.split(': ')[1] : run.name), cells, isRun: true };
  });
  const all = rows.flatMap(r => r.cells);
  return { rows, logged: all.filter(c => c.status === 'done').length, missed: all.filter(c => c.status === 'missed').length };
}

/** v1.18: the running numbers for the Progress page: miles per week, totals, the longest run and the latest pace. */
export function runSummary(runs, settings, rules) {
  const list = (runs || []).filter(r => r && r.date);
  const counted = list.filter(r => countsMiles(rules, r.type));
  const miles = Math.round(counted.reduce((m, r) => m + (r.distance || 0), 0) * 10) / 10;
  const minutes = Math.round(list.reduce((m, r) => m + (r.minutes || 0), 0));
  const longest = counted.reduce((best, r) => (r.distance && (!best || r.distance > best.distance) ? r : best), null);
  const paced = counted.filter(r => r.distance && r.minutes).sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const latest = paced.length ? paced[paced.length - 1] : null;
  // v1.41.1: count goes with the miles, so a bike ride or a ski day is not one of the runs (as the Runs tab counts them)
  return { count: counted.length, miles, minutes, longest, latestPace: latest ? { date: latest.date, pace: latest.pace || paceOf(latest.distance, latest.minutes) } : null, weeks: weeklyMiles(list, settings, rules, WEEKS) };
}

/** Work sets completed in each week of the block (ramp-ups and skipped sets do not count). */
export function weeklySets(sessions) {
  const out = [];
  for (let w = 1; w <= WEEKS; w++) out.push({ week: w, sets: 0, sessions: 0 });
  for (const s of sessions) {
    const row = out[s.week - 1];
    if (!row) continue;
    row.sessions += 1;
    row.sets += (s.sets || []).filter(isWork).length;
  }
  return out;
}

/** Every non-benchmark exercise that has been logged: its top set in the first session and in the latest one. */
export function accessoryRows(sessions, plan) {
  const asc = oldestFirst(sessions);
  const rows = [];
  for (const [id, ex] of Object.entries(plan.exercises)) {
    if (ex.benchmark) continue;
    const tops = [];
    for (const s of asc) {
      let top = null;
      for (const st of s.sets || []) {
        if (st.exerciseId !== id || !isWork(st) || st.reps == null) continue;
        const better = !top || loadOf(st) > loadOf(top) || (loadOf(st) === loadOf(top) && st.reps > top.reps);
        if (better) top = { weight: st.weight, reps: st.reps, holdSeconds: st.holdSeconds || null, ...(st.height != null ? { height: st.height } : {}) };
      }
      if (top) tops.push({ date: s.date, ...top });
    }
    if (tops.length) rows.push({ id, name: ex.name, sessions: tops.length, first: tops[0], last: tops[tops.length - 1] });
  }
  return rows;
}

/**
 * v1.9: work sets per muscle group. A main muscle counts a full set, a helper half. `planned` is what one normal week
 * of the plan holds (sets, or rounds for finishers; if-time extras left out), so done can be read against it.
 */
export function muscleSets(sessions, plan, muscles, week) {
  const credit = (id, n, into) => {
    const m = muscles.exercises[id];
    if (!m) return;
    (m.main || []).forEach(g => { into[g] = (into[g] || 0) + n; });
    (m.helper || []).forEach(g => { into[g] = (into[g] || 0) + n / 2; });
  };
  const planned = {};
  for (const sess of plan.sessions) for (const b of sess.blocks) {
    if (b.type === 'iftime') continue;
    for (const it of b.items || []) if (it.exercise) credit(it.exercise, it.sets || b.rounds || 0, planned);
  }
  const done = {}, last = {};
  for (const ss of sessions) {
    const into = ss.week === week ? done : (ss.week === week - 1 ? last : null);
    if (!into) continue;
    for (const st of ss.sets || []) if (isWork(st)) credit(st.exerciseId, 1, into);
  }
  return muscles.groups.map(g => ({ id: g.id, name: g.name, arms: !!g.arms, done: done[g.id] || 0, lastWeek: last[g.id] || 0, planned: planned[g.id] || 0 }));
}

/** Personal records from saved sessions, newest first. */
export function prList(sessions) {
  const out = [];
  for (const s of sessions) for (const p of s.prs || []) out.push({ date: s.date, ...p });
  return out.sort((a, b) => String(b.date).localeCompare(String(a.date)));
}

// ---- charts (inline SVG; marks in --viz, text in the text colors) ----
const NS = 'http://www.w3.org/2000/svg';
export function svg(tag, attrs = {}, text) {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== null && v !== undefined) n.setAttribute(k, v);
  if (text != null) n.textContent = text;
  return n;
}
const shortDate = iso => parseISODate(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

/** Three clean y ticks that contain every value. */
export function yTicks(values, step = 5) {
  let lo = Math.floor(Math.min(...values) / step) * step;
  let hi = Math.ceil(Math.max(...values) / step) * step;
  if (hi === lo) { lo -= step; hi += step; }
  if (((hi - lo) / step) % 2) hi += step; // keep the middle tick on a clean number
  return [lo, (lo + hi) / 2, hi];
}

export function tooltip(wrap) {
  const tip = el('div', { class: 'viz-tip', hidden: true });
  wrap.appendChild(tip);
  return {
    show(xFrac, strong, lines) {
      tip.innerHTML = '';
      tip.appendChild(el('b', {}, strong));
      lines.forEach(l => tip.appendChild(el('span', {}, l)));
      tip.hidden = false;
      tip.style.left = `${Math.min(78, Math.max(22, xFrac * 100))}%`;
    },
    hide() { tip.hidden = true; }
  };
}

/** One series over time: 2px line, ringed dots, value at the end, crosshair and tooltip on hover or focus. */
function lineChart(points, label) {
  return seriesChart(points, {
    label, value: p => p.e1rm, fmt: v => `${v}`, unit: ' lb',
    tip: p => [`${fmtDate(p.date)} · week ${p.week}`, `best set ${fmtWeight(p.weight)} lb × ${p.reps}`]
  });
}

/**
 * v1.33.0: the same chart for any series: o.value(p) the number, o.fmt(v) how it reads, o.invert draws lower values
 * higher (a pace: faster is up), o.step the tick step, o.tip(p) the tooltip's lines, o.unit after the value in the tip.
 */
function seriesChart(points, o) {
  const val = o.value, fmt = o.fmt || (v => `${v}`);
  const W = 320, H = 132, L = 36, R = 44, T = 12, B = 22;
  const wrap = el('div', { class: 'viz' });
  const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `${o.label}: ${points.map(p => `${shortDate(p.date)} ${fmt(val(p))}${o.unit || ''}`).join(', ')}` });
  const ticks = yTicks(points.map(val), o.step || 5);
  const t0 = parseISODate(points[0].date).getTime();
  const t1 = parseISODate(points[points.length - 1].date).getTime();
  const x = p => (t1 === t0 ? (L + W - R) / 2 : L + (parseISODate(p.date).getTime() - t0) * (W - L - R) / (t1 - t0));
  const y = v => (o.invert ? T + (v - ticks[0]) * (H - T - B) / (ticks[2] - ticks[0]) : H - B - (v - ticks[0]) * (H - T - B) / (ticks[2] - ticks[0]));
  ticks.forEach(t => {
    root.appendChild(svg('line', { x1: L, x2: W - R, y1: y(t), y2: y(t), class: 'viz-grid' }));
    root.appendChild(svg('text', { x: L - 6, y: y(t) + 3.5, 'text-anchor': 'end', class: 'viz-axis' }, fmt(t)));
  });
  root.appendChild(svg('text', { x: x(points[0]), y: H - 6, 'text-anchor': points.length > 1 ? 'start' : 'middle', class: 'viz-axis' }, shortDate(points[0].date)));
  if (points.length > 1) root.appendChild(svg('text', { x: x(points[points.length - 1]), y: H - 6, 'text-anchor': 'end', class: 'viz-axis' }, shortDate(points[points.length - 1].date)));
  const cross = svg('line', { y1: T, y2: H - B, class: 'viz-cross', visibility: 'hidden' });
  root.appendChild(cross);
  if (points.length > 1) root.appendChild(svg('path', { d: points.map((p, i) => `${i ? 'L' : 'M'}${x(p).toFixed(1)} ${y(val(p)).toFixed(1)}`).join(' '), class: 'viz-line' }));
  const dots = points.map(p => { const c = svg('circle', { cx: x(p), cy: y(val(p)), r: 4, class: 'viz-dot' }); root.appendChild(c); return c; });
  const lastP = points[points.length - 1];
  root.appendChild(svg('text', { x: x(lastP) + 9, y: y(val(lastP)) + 4, class: 'viz-value' }, fmt(val(lastP))));
  wrap.appendChild(root);
  const tip = tooltip(wrap);
  const pick = i => {
    const p = points[i];
    cross.setAttribute('x1', x(p)); cross.setAttribute('x2', x(p)); cross.setAttribute('visibility', 'visible');
    dots.forEach((d, j) => d.setAttribute('r', j === i ? 5.5 : 4));
    tip.show(x(p) / W, `${fmt(val(p))}${o.unit || ''}`, o.tip ? o.tip(p) : [fmtDate(p.date)]);
  };
  const clear = () => { cross.setAttribute('visibility', 'hidden'); dots.forEach(d => d.setAttribute('r', 4)); tip.hide(); };
  const nearest = ev => {
    const r = root.getBoundingClientRect();
    const px = (ev.clientX - r.left) / r.width * W;
    let best = 0;
    points.forEach((p, i) => { if (Math.abs(x(p) - px) < Math.abs(x(points[best]) - px)) best = i; });
    pick(best);
  };
  root.addEventListener('pointermove', nearest);
  root.addEventListener('pointerdown', nearest);
  root.addEventListener('pointerleave', clear);
  // keyboard: each point takes focus and shows the same readout
  points.forEach((p, i) => {
    const hit = svg('circle', { cx: x(p), cy: y(val(p)), r: 13, class: 'viz-hit', tabindex: 0, 'aria-label': `${shortDate(p.date)}: ${fmt(val(p))}${o.unit || ''}` });
    hit.addEventListener('focus', () => pick(i));
    hit.addEventListener('blur', clear);
    root.appendChild(hit);
  });
  return wrap;
}

/** v1.33.0: a small trend line for a folded row: the points scaled into 64 x 22 (lower is better when invert). */
function sparkline(values, invert = false) {
  const v = values.filter(n => n != null);
  if (v.length < 2) return null;
  const W = 64, H = 22, P = 3;
  const lo = Math.min(...v), hi = Math.max(...v);
  const y = n => (hi === lo ? H / 2 : (invert ? P + (n - lo) * (H - 2 * P) / (hi - lo) : H - P - (n - lo) * (H - 2 * P) / (hi - lo)));
  const x = i => P + i * (W - 2 * P) / (v.length - 1);
  const g = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'spark', 'aria-hidden': 'true' });
  g.appendChild(svg('path', { d: v.map((n, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(n).toFixed(1)}`).join(' '), class: 'spark-line' }));
  g.appendChild(svg('circle', { cx: x(v.length - 1), cy: y(v[v.length - 1]), r: 2.4, class: 'spark-dot' }));
  return g;
}

// v1.33.0 (Cameron, Dec 13: "make the strength sections for weight collapsible"): which folded rows are open, kept
// while the app is open; all start closed so the page is a list of lifts and runs first
const openFolds = new Set();

/**
 * v1.33.0: one folded row: name, a small trend line, the number now and its change; a tap opens the chart under it.
 * o = { key, name, now, unit, change, dir: 'up' | 'down' | null, spark, body: () => node, more: { label, onClick } }
 */
function foldCard(o) {
  const open = openFolds.has(o.key);
  const body = el('div', { class: 'fold-body', id: `fold-${o.key}`, hidden: !open });
  if (open) body.appendChild(o.body());
  const head = el('button', { type: 'button', class: 'fold-head', 'aria-expanded': String(open), 'aria-controls': `fold-${o.key}`, onclick: () => {
    const now = !openFolds.has(o.key);
    if (now) { openFolds.add(o.key); if (!body.firstChild) body.appendChild(o.body()); } else openFolds.delete(o.key);
    body.hidden = !now;
    head.setAttribute('aria-expanded', String(now));
    card.classList.toggle('open', now);
  } }, [
    el('span', { class: 'fold-name' }, [el('b', {}, o.name), el('span', { class: 'fold-change' + (o.dir ? ` ${o.dir}` : '') }, o.change || '')]),
    el('span', { class: 'fold-spark' }, o.spark || ''),
    el('span', { class: 'fold-now' }, [o.now, o.unit ? el('small', {}, o.unit) : null]),
    el('span', { class: 'fold-chev', 'aria-hidden': 'true' }, '›')
  ]);
  const card = el('div', { class: 'fold-card' + (open ? ' open' : '') + (o.cls ? ` ${o.cls}` : ''), 'data-fold': o.key, ...(o.data || {}) }, [head, body]);
  return card;
}

/**
 * One thin column per week, rounded at the top, value on the latest column, tooltip on each.
 * By default it counts work sets; v1.18 passes `o` to draw miles per week with the same marks.
 */
function weekBars(rows, current, o = {}) {
  const val = o.value || (r => r.sets);
  const what = o.what || 'work sets';
  const title = o.title || 'Work sets per week';
  const sub = o.sub || (r => `week ${r.week} · ${r.sessions} ${r.sessions === 1 ? 'session' : 'sessions'}`);
  const step = o.step || 10;
  rows = rows.map(r => ({ ...r, sets: val(r) }));
  const W = 320, H = 150, L = 30, R = 8, T = 16, B = 24;
  const wrap = el('div', { class: 'viz' });
  const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `${title}: ${rows.filter(r => r.sets).map(r => `week ${r.week} ${r.sets}`).join(', ')}` });
  const ticks = yTicks([0, Math.max(step, ...rows.map(r => r.sets))], step);
  const band = (W - L - R) / rows.length;
  const bw = Math.min(24, band - 6);
  const y = v => H - B - v * (H - T - B) / ticks[2];
  ticks.forEach(t => {
    root.appendChild(svg('line', { x1: L, x2: W - R, y1: y(t), y2: y(t), class: 'viz-grid' }));
    root.appendChild(svg('text', { x: L - 6, y: y(t) + 3.5, 'text-anchor': 'end', class: 'viz-axis' }, `${t}`));
  });
  wrap.appendChild(root);
  const tip = tooltip(wrap);
  const latest = [...rows].reverse().find(r => r.sets);
  rows.forEach((r, i) => {
    const cx = L + band * i + band / 2;
    root.appendChild(svg('text', { x: cx, y: H - 8, 'text-anchor': 'middle', class: 'viz-axis' + (r.week === current ? ' now' : '') }, `${r.week}`));
    if (!r.sets) return;
    const x0 = cx - bw / 2, top = y(r.sets), base = y(0), rad = Math.min(4, (base - top) / 2);
    const bar = svg('path', { d: `M${x0} ${base}V${top + rad}Q${x0} ${top} ${x0 + rad} ${top}H${x0 + bw - rad}Q${x0 + bw} ${top} ${x0 + bw} ${top + rad}V${base}Z`, class: 'viz-bar', tabindex: 0, 'aria-label': `Week ${r.week}: ${r.sets} ${what}` });
    const show = () => { bar.classList.add('on'); tip.show(cx / W, `${r.sets} ${what}`, [sub(r)]); };
    const hide = () => { bar.classList.remove('on'); tip.hide(); };
    bar.addEventListener('pointerenter', show); bar.addEventListener('pointerdown', show); bar.addEventListener('pointerleave', hide);
    bar.addEventListener('focus', show); bar.addEventListener('blur', hide);
    root.appendChild(bar);
    if (latest && r.week === latest.week) root.appendChild(svg('text', { x: cx, y: top - 5, 'text-anchor': 'middle', class: 'viz-value' }, `${r.sets}`));
  });
  return wrap;
}

const CELL = { done: '✓', partial: '~', missed: '×', open: '', later: '' };
const CELL_WORD = { done: 'done', partial: 'ended early', missed: 'missed', open: 'this week', later: 'to come' };

function statusCard(a, plan, runs, ra, rs) {
  const phase = phaseForWeek(plan, a.current);
  const inBlock = a.current >= 1 && a.current <= WEEKS;
  const miles = rs ? rs.miles : 0;
  const row = r => el('div', { class: 'adh-row' + (r.isRun ? ' run' : ''), role: 'row', 'data-row': r.id }, [
    el('span', { class: 'adh-name' }, r.short),
    ...r.cells.map(c => el('span', { class: `adh-cell ${c.status}` + (c.week === a.current ? ' now' : ''), title: `${r.name}, week ${c.week}: ${CELL_WORD[c.status]}${c.date ? ' (' + fmtDate(c.date) + ')' : ''}`, 'aria-label': `${r.short} week ${c.week} ${CELL_WORD[c.status]}` }, CELL[c.status]))
  ]);
  // v1.18: the plan's runs sit under the lifts, in the same grid
  const runRows = ra && ra.rows.length ? ra.rows : [];
  const grid = el('div', { class: 'adh', role: 'table', 'aria-label': runRows.length ? 'Planned lifts and runs by week' : 'Planned lifts by week' }, [
    el('div', { class: 'adh-row head', role: 'row' }, [el('span', { class: 'adh-name' }, 'Week'), ...a.rows[0].cells.map(c => el('span', { class: 'adh-wk' + (c.week === a.current ? ' now' : '') }, `${c.week}`))]),
    ...a.rows.map(row),
    runRows.length ? el('div', { class: 'adh-sep', role: 'presentation' }, 'Runs') : null,
    ...runRows.map(row)
  ]);
  const missedRuns = runRows.length && ra.missed ? `${ra.missed} planned ${ra.missed === 1 ? 'run' : 'runs'} missed` : '';
  const count = rs ? rs.count : 0;
  const runText = count
    ? ` · ${count} ${count === 1 ? 'run' : 'runs'}${miles ? ', ' + miles + ' mi' : ''}${missedRuns ? ', ' + missedRuns : ''}`
    : (missedRuns ? ` · ${missedRuns}` : '');
  return el('div', { class: 'card', id: 'progress-status' }, [
    el('h3', {}, 'Where you are'),
    el('h1', {}, inBlock ? `Week ${a.current} of ${WEEKS} · ${phase.name}` : phase.name),
    el('p', { class: 'muted' }, `${a.logged} ${a.logged === 1 ? 'lift' : 'lifts'} logged${a.missed ? `, ${a.missed} missed` : ', none missed'}${runText}.`),
    grid,
    el('div', { class: 'adh-key' }, [
      el('span', {}, [el('span', { class: 'adh-cell done' }, '✓'), 'done']),
      el('span', {}, [el('span', { class: 'adh-cell partial' }, '~'), 'ended early']),
      el('span', {}, [el('span', { class: 'adh-cell missed' }, '×'), 'missed']),
      el('span', {}, [el('span', { class: 'adh-cell open' }, ''), 'this week']),
      el('span', {}, [el('span', { class: 'adh-cell later' }, ''), 'to come'])
    ])
  ]);
}

function strengthCard(s, target, onOpen) {
  const up = s.delta > 0, flat = s.delta === 0;
  const one = s.points.length < 2;
  const change = one ? `from ${shortDate(s.points[0].date)}` : (flat ? 'no change yet' : `${up ? '↑' : '↓'} ${Math.abs(s.delta)} lb since ${shortDate(s.points[0].date)}`);
  // v1.9: with one session a chart is a lone dot, so show the set it came from and what is next instead
  const p = s.points[0];
  const body = () => el('div', {}, [
    one ? el('div', { class: 'baseline-box' }, [
      el('div', {}, [el('div', { class: 'label' }, 'Best set'), el('div', { class: 'baseline-num' }, `${fmtWeight(p.weight)} × ${p.reps}`)]),
      el('div', {}, [el('div', { class: 'label' }, 'Next time'), el('div', { class: 'baseline-num' }, target && target.weight != null ? `${fmtWeight(target.weight)} × ${target.reps != null ? target.reps : '–'}` : '–')])
    ]) : lineChart(s.points, `${s.name} estimated 1RM`),
    one ? el('div', { class: 'muted card-foot' }, 'The trend line starts with the second session.') : null,
    onOpen ? el('button', { type: 'button', class: 'link-btn fold-more', 'data-sets': s.id, onclick: () => onOpen(s.id) }, 'Every set') : null
  ]);
  // the old card's attributes stay, so a tap on the row is still "this lift"
  return foldCard({ key: `lift:${s.id}`, cls: 'strength-card', data: { 'data-ex': s.id }, name: s.name, now: `${s.last}`, unit: ' lb', change, dir: !one && !flat ? (up ? 'up' : 'down') : null, spark: sparkline(s.points.map(x => x.e1rm)), body });
}

/**
 * v1.33.0 (Cameron, Dec 13: "add a run section and also put progress"): the runs as folded rows like the lifts: the
 * 5K check-ins against the goal, the intervals' fast parts (the pace the watch measured), the long run's distance and
 * the miles per week. Pure: the numbers come from runs.js.
 */
export function runProgress(runs, plan, settings, rules) {
  const run1 = (plan.runs || []).find(r => r.intervals);
  const run2 = (plan.runs || []).find(r => r.distance);
  const byDate = (a, b) => (`${a.date} ${a.startTime || ''}` < `${b.date} ${b.startTime || ''}` ? -1 : 1);
  const list = (runs || []).filter(r => r && r.date && r.date >= settings.startDate).sort(byDate);
  const tests = run1 ? fiveKTests(list, run1.fiveKCheck).filter(t => !t.flagged) : [];
  const intervals = run1 ? list.filter(r => countsFor(plan, r, run1) && r.type === run1.type && r.fastPace).map(r => ({ date: r.date, week: r.week, pace: Math.round(r.fastPace * 60), reps: r.fastReps, each: r.fastSeconds && r.fastReps ? r.fastSeconds / r.fastReps / 60 : null, maxHr: r.maxHr, feel: r.feel || null })) : [];
  const longs = run2 ? list.filter(r => countsFor(plan, r, run2) && r.distance && countsMiles(rules, r.type)).map(r => ({ date: r.date, week: r.week, miles: r.distance, hr: r.hr, pace: r.pace })) : [];
  return { tests, goal: run1 && run1.goal ? run1.goal.fiveK : null, intervals, longs, cap: run2 && run2.distance ? run2.distance.capMiles : null };
}

function runSection(rp, rs, current, onRuns) {
  const pace = sec => fmtDuration(sec / 60);
  const cards = [];
  // 5K
  const t = rp.tests;
  const last5 = t[t.length - 1];
  cards.push(foldCard({ key: 'run:5k', name: '5K', now: last5 ? pace(last5.seconds) : 'No time yet', change: last5 && t.length > 1 ? `${last5.seconds <= t[0].seconds ? '↑ ' : '↓ '}${pace(Math.abs(t[0].seconds - last5.seconds))} ${last5.seconds <= t[0].seconds ? 'faster' : 'slower'} since ${shortDate(t[0].date)}` : (rp.goal ? `goal ${rp.goal}` : ''), dir: last5 && t.length > 1 ? (last5.seconds <= t[0].seconds ? 'up' : 'down') : null, spark: sparkline(t.map(x => x.seconds), true), body: () => (t.length > 1
    ? seriesChart(t.map(x => ({ ...x })), { label: '5K check-ins', value: p => Math.round(p.seconds / 60 * 10) / 10, fmt: v => pace(v * 60), invert: true, step: 1, tip: p => [fmtDate(p.date)] })
    : el('p', { class: 'muted', style: 'margin:0' }, last5 ? `One check-in so far: ${pace(last5.seconds)} on ${fmtDate(last5.date)}. The line starts with the second.${rp.goal ? ` Goal ${rp.goal}.` : ''}` : `No 5K check-in logged yet. Each one sets your interval paces${rp.goal ? `; the goal is ${rp.goal}` : ''}. The dates are on the Runs tab.`)) }));
  // intervals: the fast parts
  const iv = rp.intervals;
  const lastIv = iv[iv.length - 1];
  // a pace within 1% of the first is the same run to run (watch and conditions), so it reads as level, not up or down
  const ivSame = iv.length > 1 && Math.abs(iv[0].pace - lastIv.pace) <= iv[0].pace * 0.01;
  cards.push(foldCard({ key: 'run:iv', name: 'Interval pace', now: lastIv ? pace(lastIv.pace) : '–', unit: lastIv ? ' /mi' : '', change: lastIv ? (iv.length > 1 ? (ivSame ? `about the same as ${shortDate(iv[0].date)}` : `${lastIv.pace <= iv[0].pace ? '↑' : '↓'} ${Math.abs(iv[0].pace - lastIv.pace)} s ${lastIv.pace <= iv[0].pace ? 'faster' : 'slower'} since ${shortDate(iv[0].date)}`) : `fast parts, ${shortDate(lastIv.date)}`) : 'fast parts, from the watch', dir: iv.length > 1 && !ivSame ? (lastIv.pace <= iv[0].pace ? 'up' : 'down') : null, spark: sparkline(iv.map(x => x.pace), true), body: () => (iv.length
    ? el('div', {}, [
      iv.length > 1 ? seriesChart(iv, { label: 'Interval fast parts, pace per mile', value: p => p.pace, fmt: v => pace(v), invert: true, step: 10, unit: ' /mi', tip: p => [`${fmtDate(p.date)}${p.reps ? ` · ${p.reps} × ${fmtDuration(p.each || 0)}` : ''}`, `${p.maxHr ? `max HR ${Math.round(p.maxHr)}` : ''}${p.feel ? ` · ${p.feel}` : ''}`] }) : null,
      el('p', { class: 'muted small', style: 'margin:6px 0 0' }, `Average pace of the fast parts, as your watch measured them when the run was an interval workout on it.${iv.length === 1 ? ` One so far: ${pace(lastIv.pace)} on ${fmtDate(lastIv.date)}.` : ''}`)
    ])
    : el('p', { class: 'muted', style: 'margin:0' }, 'No interval run with fast parts from the watch yet. Run the intervals as a workout on the watch and their pace shows here.')) }));
  // long run
  const lr = rp.longs;
  const lastLr = lr[lr.length - 1];
  cards.push(foldCard({ key: 'run:lr', name: 'Long run', now: lastLr ? `${Math.round(lastLr.miles * 100) / 100}` : '–', unit: lastLr ? ' mi' : '', change: lastLr ? (lr.length > 1 ? `${lastLr.miles >= lr[0].miles ? '↑' : '↓'} ${Math.round(Math.abs(lastLr.miles - lr[0].miles) * 100) / 100} mi since ${shortDate(lr[0].date)}` : `goal ${rp.cap} mi`) : (rp.cap ? `goal ${rp.cap} mi` : ''), dir: lr.length > 1 ? (lastLr.miles >= lr[0].miles ? 'up' : 'down') : null, spark: sparkline(lr.map(x => x.miles)), body: () => (lr.length > 1
    ? el('div', {}, [seriesChart(lr, { label: 'Long run miles', value: p => Math.round(p.miles * 10) / 10, step: 1, unit: ' mi', tip: p => [fmtDate(p.date), [p.pace ? `${fmtDuration(p.pace)}/mi` : null, p.hr ? `avg HR ${Math.round(p.hr)}` : null].filter(Boolean).join(' · ')] }),
      rp.cap ? el('p', { class: 'muted small', style: 'margin:6px 0 0' }, `Goal ${rp.cap} mi by week 12. Each long run is at most 10% past your longest run in the 30 days before it.`) : null])
    : el('p', { class: 'muted', style: 'margin:0' }, lastLr ? `One so far: ${lastLr.miles} mi on ${fmtDate(lastLr.date)}${lastLr.pace ? `, ${fmtDuration(lastLr.pace)}/mi` : ''}.` : 'No long run logged yet.')) }));
  // miles per week
  // the number is this week's miles; the block's total sits under the name, the weeks in the sparkline
  const wkNow = rs ? rs.weeks[Math.max(0, Math.min(rs.weeks.length, current) - 1)] : null;
  if (rs) cards.push(foldCard({ key: 'run:miles', name: 'Miles this week', now: `${wkNow ? Math.round(wkNow.miles * 10) / 10 : 0}`, unit: ' mi', change: `${rs.miles} mi in ${rs.count} ${rs.count === 1 ? 'run' : 'runs'} so far`, spark: sparkline(rs.weeks.slice(0, Math.max(2, Math.min(12, current))).map(w => w.miles)), body: () => el('div', {}, [
    weekBars(rs.weeks, current, { value: r => r.miles, what: 'mi', title: 'Miles per week', step: 5, sub: r => `week ${r.week} · ${r.runs} ${r.runs === 1 ? 'run' : 'runs'}` }),
    el('p', { class: 'muted small', style: 'margin:6px 0 0' }, 'Miles you logged or imported from Garmin, by plan week. Bike and ski days count as a run done but not as miles.')
  ]) }));
  return el('section', { id: 'run-progress' }, [
    el('h2', { class: 'section-title' }, ['Runs', infoBtn('Runs', 'Your 5K check-ins, the pace of your intervals\' fast parts, your long runs and the miles each week. Tap a row for its chart. Every run is on the Runs tab.')]),
    el('div', { class: 'card fold-list', id: 'run-folds' }, cards),
    onRuns ? el('button', { type: 'button', class: 'link-btn', id: 'run-progress-open', onclick: onRuns }, 'Open the Runs tab') : null
  ]);
}

/** v1.9: sets per muscle group this week against what the plan holds, with the 10-set mark. */
function muscleCard(rows, week, muscles) {
  const mark = muscles.weeklyTarget.sets;
  const max = Math.max(mark + 2, ...rows.map(r => Math.max(r.planned, r.done)));
  const pct = v => `${(100 * v / max).toFixed(1)}%`;
  const fmt = v => (Math.round(v * 2) / 2).toString();
  return el('div', { class: 'card', id: 'muscle-sets' }, [
    el('h3', {}, [`Sets per muscle group, week ${week}`, infoBtn('Sets per muscle group', [`Main muscle counts a set, a helper half (rows help biceps, presses help triceps). The line is ${mark} sets a week, a common mark for size (Schoenfeld 2017).`])]),
    el('div', { class: 'muscle-list' }, rows.map(r => el('div', { class: 'muscle-row' + (r.arms ? ' arms' : ''), 'data-group': r.id, title: `${r.name}: ${fmt(r.done)} done this week, ${fmt(r.planned)} in the plan, ${fmt(r.lastWeek)} last week` }, [
      el('span', { class: 'muscle-name' }, r.name),
      el('span', { class: 'muscle-track' }, [
        el('span', { class: 'muscle-plan', style: `width:${pct(r.planned)}` }),
        el('span', { class: 'muscle-done', style: `width:${pct(r.done)}` }),
        el('span', { class: 'muscle-mark', style: `left:${pct(mark)}` })
      ]),
      el('span', { class: 'muscle-num' }, [el('b', {}, fmt(r.done)), el('span', { class: 'muted' }, ` of ${fmt(r.planned)}`)])
    ]))),
    el('div', { class: 'muscle-key muted' }, [
      el('span', {}, [el('span', { class: 'sw done' }), 'done this week']),
      el('span', {}, [el('span', { class: 'sw plan' }), 'in the plan each week']),
      el('span', {}, [el('span', { class: 'sw mark' }), `${mark} sets`])
    ])
  ]);
}

/**
 * Draw the Progress page. `data` = { plan, rules, settings, sessions, runs, today }; `opts.onLoadBackup(file)` is
 * offered when the app is not installed (a computer browser), so the phone's backup can be opened there.
 */
export function renderProgress(view, data, opts = {}) {
  const { plan, settings, sessions, runs } = data;
  const today = data.today || new Date();
  view.innerHTML = '';
  view.appendChild(opts.header || el('div', { class: 'row' }, [el('h1', {}, 'Progress')]));

  const fileInput = el('input', { type: 'file', accept: 'application/json,.json', style: 'display:none', onchange: e => { const f = e.target.files[0]; if (f && opts.onLoadBackup) opts.onLoadBackup(f); } });
  // v1.9: sync status moved to the header; the load-backup card shows only when sync is off
  const syncCard = opts.syncOn ? true : null;
  const loadCard = syncCard || !opts.onLoadBackup ? null : el('div', { class: 'card', id: 'load-backup' }, [
    el('h3', {}, 'On a computer'),
    el('p', { class: 'muted' }, sessions.length ? 'Workouts are logged on the phone. To refresh what you see here, load the newest backup file from the phone. It replaces the copy in this browser.' : 'Workouts are logged on the phone. To see them here, back up on the phone (Settings, Back up), then load that file.'),
    el('button', { class: 'btn', style: 'max-width:320px', onclick: () => fileInput.click() }, 'Load backup file'),
    fileInput
  ]);

  const rs = runs && runs.length ? runSummary(runs, settings, data.rules) : null;
  const week = weekNumber(today, settings.startDate);
  if (!sessions.length) {
    view.appendChild(el('div', { class: 'card' }, [el('h2', {}, 'No workouts logged yet'), el('p', { class: 'muted', style: 'margin:0' }, 'After the first saved session this page shows your 12-week status, strength trend per lift and personal records.')]));
    if (rs) view.appendChild(runSection(runProgress(runs, plan, settings, data.rules), rs, week, opts.onRuns));
    if (loadCard) view.appendChild(loadCard);
    return;
  }

  const a = adherence(sessions, plan, settings, today);
  view.appendChild(statusCard(a, plan, runs || [], runAdherence(runs || [], plan, settings, today), rs));

  const series = strengthSeries(sessions, plan, settings);
  if (series.length) {
    // v1.14: the how-it's-worked-out note sits behind an (i), so the numbers lead
    view.appendChild(el('h2', { class: 'section-title' }, ['Strength: estimated 1RM', infoBtn('Estimated 1RM', [`Your likely one-rep max, worked out from each session's best set (weight × (1 + reps ÷ 30)).${series.some(s => s.addsBodyweight) ? ' Weighted pull-up counts bodyweight plus the added weight.' : ''}`, 'Tap a lift for its chart, then Every set for the sets behind it.'])]));
    view.appendChild(el('div', { class: 'card fold-list', id: 'strength-grid' }, series.map(x => strengthCard(x, (data.targets || {})[x.id], opts.onExercise))));
  }
  // v1.33.0: the runs as rows like the lifts, right under them
  if (rs) view.appendChild(runSection(runProgress(runs || [], plan, settings, data.rules), rs, a.current, opts.onRuns));

  const prs = prList(sessions);
  const acc = accessoryRows(sessions, plan);
  const lower = el('div', { class: 'progress-lower' });
  // v1.37.0 (Cameron, Dec 21: "for trimmed sets and workouts keep a log of that")
  const left = leftOutCard({ plan, rules: data.rules, sessions, week, today, clearedAt: settings.catchUpClearedAt }, opts.onSession);
  if (left) lower.appendChild(left);
  if (data.muscles) lower.appendChild(muscleCard(muscleSets(sessions, plan, data.muscles, Math.max(1, Math.min(WEEKS, a.current))), Math.max(1, Math.min(WEEKS, a.current)), data.muscles));
  lower.appendChild(el('div', { class: 'card', id: 'weekly-sets' }, [
    el('h3', {}, ['Work sets per week', infoBtn('Work sets per week', 'Sets you finished, not counting ramp-ups. Week number along the bottom.')]),
    weekBars(weeklySets(sessions), a.current)
  ]));
  lower.appendChild(el('div', { class: 'card', id: 'pr-list' }, [
    el('h3', {}, 'Personal records'),
    prs.length ? el('table', {}, prs.slice(0, 12).map(p => el('tr', {}, [
      el('td', {}, [el('div', {}, p.name), el('div', { class: 'muted', style: 'font-size:var(--t-small)' }, fmtDate(p.date))]),
      el('td', { class: 'num' }, p.kind === 'e1rm' ? `est. 1RM ${roundEst(p.value)} lb` : `heaviest ${fmtWeight(p.value)} lb`),
      el('td', { class: 'num muted' }, `was ${fmtWeight(p.prev)}`)
    ]))) : el('p', { class: 'muted', style: 'margin:0' }, 'None yet. A record shows up when you beat a number from an earlier session.')
  ]));
  if (acc.length) {
    const cell = t => (t.holdSeconds ? `${t.reps} s` : `${t.height != null ? `${t.height} in × ` : (t.weight != null ? fmtWeight(t.weight) + ' × ' : '')}${t.reps}`);
    lower.appendChild(el('div', { class: 'card', id: 'accessories' }, [
      el('h3', {}, ['Accessories: first session to latest', infoBtn('Accessories', 'Top set each time, as lb × reps. Two-dumbbell lifts show the total, box jumps the height of the box.')]),
      el('table', { class: 'acc-table' }, [
        el('tr', {}, [el('th', {}, 'Exercise'), el('th', { class: 'num' }, 'First'), el('th', { class: 'num' }, 'Latest')]),
        ...acc.map(r => el('tr', {}, [el('td', {}, r.name), el('td', { class: 'num muted' }, cell(r.first)), el('td', { class: 'num' }, r.sessions > 1 ? cell(r.last) : '–')]))
      ])
    ]));
  }
  view.appendChild(lower);
  view.appendChild(el('p', { class: 'muted', style: 'font-size:var(--t-small)' }, 'Every set behind these numbers is under Exercises at the top of this page.'));
  if (loadCard) view.appendChild(loadCard);
}
