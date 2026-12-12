// core-view.js (v1.31.0) - the home core session on screen: its card on Home, the start page with a moving figure
// for every move, the timer that walks through the session, and the done page that rates each move and says what the
// next session asks for. The rules are in core.js, the session in data/core.json, the figures in core-anim.js.
// It all runs in one full-screen sheet; a tick notices when the sheet is closed and stops the clock, sound and screen lock.

import { el, showModal, closeModal, onBack, dropBack, toast, effortChips, haptic } from './ui.js';
import { weekNumber, toISODate, fmtClock, fmtDate } from './data.js';
import { getSettings, getCore, setCore, getCoreInProgress, setCoreInProgress, clearCoreInProgress, newId } from './store.js';
import { playTones } from './player.js';
import { moveFigure } from './core-anim.js';
import { withDefaults, coreActive, versionForWeek, isLightWeek, doneInWeek, testDue, plannedDate, resolve, doseText, buildSession, commitSession, rerate, setByHand, setGear, testLines } from './core.js';

const DAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const mins = s => `${Math.max(1, Math.round(s / 60))} min`;
const fig = (core, id, still) => moveFigure(id, { still, label: (core.moves[id] || {}).name || id });
const figBox = (core, id, cls, still) => el('div', { class: 'core-figbox ' + (cls || '') }, fig(core, id, still) || el('span', { class: 'muted' }, ''));

/** What Home and Plan need to know about this week: { week, version, name, light, done, due, today, plannedIso, minutes }. */
export function coreWeek(core, state, settings, today = new Date()) {
  const week = weekNumber(today, settings.startDate);
  if (!core || !coreActive(core, week)) return null;
  const st = withDefaults(state);
  const version = versionForWeek(core, week);
  const light = isLightWeek(core, week);
  const s = buildSession(core, st, { version, light });
  return { week, version, name: core.versions[version].name, light, done: doneInWeek(st, week), today: today.getDay() === core.plannedDow,
    plannedIso: toISODate(plannedDate(core, settings.startDate, week)), minutes: Math.round(s.seconds / 60), testDue: testDue(core, st, week) };
}

/** The card on Home. Thursday it leads; other days it says the session is still open this week; done, it says so. */
export function coreHomeCard(ctx, state, settings, inProgress, today = new Date()) {
  const core = ctx.core;
  const w = coreWeek(core, state, settings, today);
  if (!w) return null;
  const open = opts => openCore(ctx, opts);
  const card = el('div', { class: 'card core-home' + (w.today && !w.done ? ' accent' : ''), id: 'core-card' });
  card.appendChild(el('h3', {}, w.today ? 'Also today, at home' : 'Home core this week'));
  const first = buildSession(core, withDefaults(state), { version: w.version, light: w.light }).items[0];
  const head = el('div', { class: 'core-home-head' }, [
    el('div', {}, [
      el('h2', {}, `Home core ${w.version}: ${w.name}`),
      el('p', { class: 'muted', style: 'margin:0' }, w.done
        ? null
        : `About ${w.minutes} min${w.light ? ' (light week)' : ''} · ${w.today ? 'planned for today' : `planned for ${DAY[core.plannedDow]}, any day works`}${w.testDue ? '. Plank tests due: 10 min more, optional.' : ''}`)
    ]),
    first && first.move ? figBox(core, first.move, 'thumb', true) : null
  ]);
  card.appendChild(head);
  if (w.done) {
    card.appendChild(el('p', { id: 'core-done', style: 'font-weight:700;color:var(--good);margin:6px 0 10px' }, `✓ Done ${w.done.date === toISODate(today) ? 'today' : fmtDate(w.done.date)}${w.done.status === 'complete' ? '' : ' (ended early)'}`));
    card.appendChild(el('button', { class: 'btn', id: 'core-open', onclick: () => open() }, 'Open home core'));
  } else if (inProgress) {
    card.appendChild(el('button', { class: 'btn primary', id: 'core-resume', onclick: () => open({ resume: inProgress }) }, `Resume (step ${inProgress.idx + 1} of ${inProgress.session.steps.length})`));
    card.appendChild(el('button', { class: 'btn ghost', id: 'core-discard', onclick: async () => { await clearCoreInProgress(); ctx.onChange(); } }, 'Discard it'));
  } else {
    card.appendChild(el('button', { class: 'btn ' + (w.today ? 'primary' : ''), id: 'core-open', onclick: () => open() }, w.today ? 'Open and start' : 'See the session'));
  }
  return card;
}

/**
 * Open the session's page. ctx: { core, rules, canWrite, onChange }. opts.resume: a session left part-way.
 */
export async function openCore(ctx, opts = {}) {
  const core = ctx.core, rules = ctx.rules;
  const settings = await getSettings();
  let state = withDefaults(await getCore());
  const today = new Date();
  const week = weekNumber(today, settings.startDate);
  const pick = { version: versionForWeek(core, week), short: false, light: isLightWeek(core, week), test: testDue(core, state, week) };
  const root = el('div', { class: 'core-page', id: 'core-page' });
  showModal(root, { className: 'sheet-page core-sheet' });
  const sheet = root.parentElement;
  let live = null;   // the running session's clock, sound and screen lock, when there is one

  const setKind = k => { if (k) sheet.dataset.kind = k; else delete sheet.dataset.kind; };
  const back = fn => { if (fn) onBack('core', fn); else dropBack('core'); };
  const save = async next => { state = next; await setCore(state); };
  const close = () => { stopLive(); dropBack('core'); closeModal(); ctx.onChange(); };
  const stopLive = () => { if (live) { live.stop(); live = null; } };
  const top = (title, onLeft, leftLabel) => el('div', { class: 'core-top' }, [
    el('button', { type: 'button', class: 'core-x', 'aria-label': leftLabel || 'Close', onclick: onLeft }, leftLabel === 'Back' ? '‹' : '✕'),
    el('b', {}, title), el('span', { class: 'core-x-space' })
  ]);

  // ---- the start page ----
  function start() {
    stopLive(); setKind(null); back(() => close());
    const s = buildSession(core, state, pick);
    const w = doneInWeek(state, week);
    root.innerHTML = '';
    root.appendChild(top('Home core', close));
    const body = el('div', { class: 'core-body' });
    body.appendChild(el('h1', { id: 'core-title' }, `${pick.version}: ${core.versions[pick.version].name}`));
    body.appendChild(el('p', { class: 'muted', id: 'core-sub' }, `Week ${week} · about ${mins(s.seconds)}${pick.light ? ' · light week, half the rounds' : ''}. Planned for ${DAY[core.plannedDow]}; any day of the week works.`));
    if (w) body.appendChild(el('p', { id: 'core-week-done', style: 'color:var(--good);font-weight:700;margin:0 0 10px' }, `✓ Done this week, ${fmtDate(w.date)}`));
    // the three versions take turns; this week's is picked, the others are a tap away
    body.appendChild(el('div', { class: 'segmented core-versions', id: 'core-versions' }, core.rotation.map(v => el('button', {
      type: 'button', class: v === pick.version ? 'on' : '', 'data-version': v, onclick: () => { pick.version = v; start(); }
    }, [el('b', {}, v), el('span', {}, core.versions[v].short || core.versions[v].name), v === versionForWeek(core, week) ? el('small', {}, 'this week') : null]))));
    body.appendChild(el('p', { class: 'muted core-note' }, `They take turns by week. Next week: ${versionForWeek(core, week + 1)}, ${core.versions[versionForWeek(core, week + 1)].name.toLowerCase()}.`));

    const row = (moveId, name, dose, sub, onTap) => el('button', { type: 'button', class: 'core-row', 'data-move': moveId, onclick: onTap }, [
      figBox(core, moveId, 'thumb'),
      el('span', { class: 'core-row-text' }, [el('b', {}, name), el('span', { class: 'muted' }, dose), sub ? el('small', {}, sub) : null]),
      el('span', { class: 'core-chev' }, '›')
    ]);
    const list = el('div', { class: 'core-list', id: 'core-list' });
    list.appendChild(el('h3', { class: 'core-h' }, 'Warm-up'));
    core.warmup.forEach(wu => list.appendChild(row(wu.move, core.moves[wu.move].name, `${wu.reps}${wu.perSide ? ' a side' : ''}`, null, () => movePage(wu.move, null))));
    const v = core.versions[pick.version];
    let lastSection = null;
    s.items.forEach(it => {
      if (it.circuit) {
        const r = resolve(core, state, it.ladderId);
        list.appendChild(el('h3', { class: 'core-h' }, `Circuit: ${it.rounds} rounds, ${r.entry.workSeconds} s on, ${r.entry.switchSeconds} s to change over`));
        v.circuit.stations.forEach(stn => {
          const m = stn.move || resolve(core, state, stn.ladder, { offset: stn.offset, maxLevel: stn.maxLevel }).entry.move;
          list.appendChild(row(m, core.moves[m].name + (stn.side ? `, ${stn.side}` : ''), `${r.entry.workSeconds} s`, stn.cue || null, () => movePage(m, null)));
        });
        return;
      }
      const stp = s.steps.find(x => x.item === s.items.indexOf(it));
      if (stp && stp.section !== lastSection) { lastSection = stp.section; list.appendChild(el('h3', { class: 'core-h' }, stp.section + (it.finisher ? '' : `: ${it.rounds} rounds, back and forth`))); }
      const r = resolve(core, state, it.ladderId);
      list.appendChild(row(it.move, core.moves[it.move].name, doseText(r, it.finisher ? null : it.rounds), `${r.ladder.job} · level ${r.level} of ${r.max}${r.entry.alt ? ` · no ${core.gear[r.entry.needs].short}` : ''}`, () => movePage(it.move, it.ladderId)));
    });
    body.appendChild(list);

    const toggle = (id, label, hint, on, set) => el('label', { class: 'toggle core-toggle' }, [
      el('span', {}, [el('b', {}, label), hint ? el('small', {}, hint) : null]),
      el('input', { type: 'checkbox', id, checked: on, onchange: e => set(e.target.checked) })
    ]);
    const shortS = buildSession(core, state, { ...pick, short: true, test: false }).seconds;
    const testExtra = buildSession(core, state, { ...pick, test: true }).seconds - buildSession(core, state, { ...pick, test: false }).seconds;
    body.appendChild(el('h3', { class: 'core-h' }, 'Today'));
    body.appendChild(el('div', { class: 'core-opts' }, [
      toggle('core-short', 'Short version', `About ${mins(shortS)}: ${core.short.note.split(',')[0].toLowerCase()}, ${pick.version === 'C' ? '2 rounds' : 'the first pair and the finisher'}.`, pick.short, v => { pick.short = v; start(); }),
      testDue(core, state, week) || pick.test ? toggle('core-test', 'Plank tests today', `Adds about ${mins(testExtra)} and takes the finisher's place. Front plank and each side, as long as the line holds. Due at the first session and in week 12.`, pick.test, v => { pick.test = v; start(); }) : null
    ]));

    // gear: two things change which moves he gets. Asked here because nobody knows what is in his house.
    body.appendChild(el('h3', { class: 'core-h' }, 'What you have at home'));
    body.appendChild(el('div', { class: 'core-opts', id: 'core-gear' }, Object.entries(core.gear).map(([k, g]) =>
      toggle('core-gear-' + k, g.name, g.hint || null, !!state.gear[k], async v => { await save(setGear(core, state, k, v)); start(); }))));

    // the progression plan, in his words: "Confrim we have a progression plan for this"
    body.appendChild(el('details', { class: 'core-details', id: 'core-how' }, [
      el('summary', {}, 'How it gets harder'),
      el('ul', { class: 'lines' }, [
        'Rate each move at the end. Easy adds 3 reps or 10 s next time, Solid 2 reps or 5 s, Hard 1 rep or 5 s. Maxed, or a set that fell short, repeats.',
        'Do more reps than asked and the next target starts from what you did.',
        'Past the top of a move\'s range, you go up a level to a harder move and start at the bottom of its range. Tap any move to see its ladder.',
        'Two sessions short of the bottom of the range drops a level.',
        'Holds get harder, not longer; only the two finishers grow in time. Crunch-type reps stay at 60 or fewer a session.',
        'A, B and C take turns, so each move comes round every third week. Week 7 is a light week: half the rounds, same targets.'
      ].map(t => el('li', {}, t)))
    ]));
    const t = (state.tests || [])[0];
    if (t) body.appendChild(el('div', { class: 'core-tests', id: 'core-tests' }, [el('h3', { class: 'core-h' }, `Plank tests, ${fmtDate(t.date)}`), ...testLines(core, t).map(x => el('p', { class: 'muted' }, x))]));
    if ((state.log || []).length) {
      body.appendChild(el('h3', { class: 'core-h' }, 'Done so far'));
      body.appendChild(el('ul', { class: 'lines', id: 'core-log' }, state.log.slice(0, 6).map(r => el('li', {}, `${fmtDate(r.date)} · ${r.version} ${r.name}${r.short ? ', short' : ''}${r.light ? ', light' : ''} · ${mins(r.seconds)}${r.status === 'complete' ? '' : ' · ended early'}`))));
    }
    root.appendChild(body);
    root.appendChild(el('div', { class: 'core-foot' }, [
      ctx.canWrite === false ? el('p', { class: 'muted', style: 'margin:0;text-align:center' }, 'Start it on your phone. This computer only shows the phone\'s copy.')
        : el('button', { class: 'btn primary', id: 'core-start', style: 'width:100%', onclick: () => begin() }, `Start · about ${mins(s.seconds)}`)
    ]));
    sheet.scrollTop = 0;
  }

  // ---- one move: the big figure, how to do it, and its ladder ----
  function movePage(moveId, ladderId) {
    back(() => start());
    const m = core.moves[moveId];
    root.innerHTML = '';
    root.appendChild(top(m.name, () => { dropBack('core'); start(); }, 'Back'));
    const body = el('div', { class: 'core-body' });
    body.appendChild(figBox(core, moveId, 'big'));
    body.appendChild(el('h1', { id: 'core-move-name' }, m.name));
    body.appendChild(el('p', { id: 'core-move-how' }, m.how));
    if (ladderId) {
      const r = resolve(core, state, ladderId);
      if (r.entry.tempo) body.appendChild(el('p', { class: 'muted' }, `Tempo: ${r.entry.tempo}.`));
      if (r.entry.alt) body.appendChild(el('p', { class: 'muted' }, `This stands in for the version that needs ${core.gear[r.entry.needs].name.toLowerCase()}. Switch that on under "What you have at home" if you get one.`));
      if (r.ladder.kneeNote && r.level >= 3) body.appendChild(el('p', { class: 'core-warn' }, r.ladder.kneeNote));
      // today's number, with a way to set it by hand
      if (r.range && r.range[1] > r.range[0]) {
        const stepBy = r.unit === 'reps' ? 1 : 5;
        const set = async tg => { await save(setByHand(core, state, ladderId, { target: tg })); movePage(resolve(core, state, ladderId).entry.move, ladderId); };
        body.appendChild(el('div', { class: 'core-set', id: 'core-target' }, [
          el('span', {}, [el('b', {}, 'Today\'s target'), el('small', {}, `Range ${r.range[0]} to ${r.range[1]} ${r.unit === 'reps' ? 'reps' : 's'}${r.entry.perSide ? ' a side' : ''}`)]),
          el('div', { class: 'stepper' }, [
            el('button', { type: 'button', 'aria-label': 'Less', id: 'core-target-less', disabled: r.target <= r.range[0], onclick: () => set(r.target - stepBy) }, '−'),
            el('b', { class: 'core-num', id: 'core-target-num' }, `${r.target}${r.unit === 'reps' ? '' : ' s'}`),
            el('button', { type: 'button', 'aria-label': 'More', id: 'core-target-more', disabled: r.target >= r.range[1], onclick: () => set(r.target + stepBy) }, '+')
          ])
        ]));
      }
      if (r.entry.loaded) {
        const setLb = async lb => { await save(setByHand(core, state, ladderId, { carryLb: lb })); movePage(moveId, ladderId); };
        body.appendChild(el('div', { class: 'core-set', id: 'core-carry' }, [
          el('span', {}, [el('b', {}, 'Weight'), el('small', {}, 'What you carry in one hand. Goes up 5 lb after an Easy or Solid day.')]),
          el('div', { class: 'stepper' }, [
            el('button', { type: 'button', 'aria-label': 'Lighter', disabled: r.weightLb <= 5, onclick: () => setLb(r.weightLb - 5) }, '−'),
            el('b', { class: 'core-num' }, `${r.weightLb} lb`),
            el('button', { type: 'button', 'aria-label': 'Heavier', onclick: () => setLb(r.weightLb + 5) }, '+')
          ])
        ]));
      }
      // the ladder: every level, where he is, and a tap to move
      body.appendChild(el('h3', { class: 'core-h' }, `${r.ladder.name} ladder · ${r.ladder.job.toLowerCase()}`));
      const ladder = el('div', { class: 'core-ladder', id: 'core-ladder' });
      r.ladder.levels.forEach((_, i) => {
        const lvState = setByHand(core, state, ladderId, { level: i + 1 });
        const x = resolve(core, i + 1 === r.level ? state : lvState, ladderId);
        const here = i + 1 === r.level;
        const rg = x.range;
        const dose = x.entry.holds ? `${x.entry.holds.join(', ')} a side, ${x.entry.holdSeconds} s holds` : x.entry.workSeconds ? `${x.entry.workSeconds} s on, ${x.entry.switchSeconds} s to change` : rg ? `${rg[0]}${rg[1] !== rg[0] ? ' to ' + rg[1] : ''} ${x.unit === 'reps' ? 'reps' : 's'}${x.entry.perSide ? ' a side' : ''}${x.entry.weightLb ? `, ${x.entry.weightLb} lb` : ''}${x.entry.holdSeconds ? `, ${x.entry.holdSeconds} s holds` : ''}` : '';
        ladder.appendChild(el('button', { type: 'button', class: 'core-rung' + (here ? ' here' : ''), 'data-level': i + 1, 'aria-pressed': String(here), onclick: async () => {
          if (here) return;
          await save(lvState); haptic('tap');
          movePage(x.entry.move || moveId, ladderId);
        } }, [
          el('span', { class: 'core-rung-n' }, String(i + 1)),
          x.entry.move ? figBox(core, x.entry.move, 'tiny', true) : null,
          el('span', { class: 'core-row-text' }, [el('b', {}, x.entry.move ? core.moves[x.entry.move].name : `Level ${i + 1}`), el('span', { class: 'muted' }, dose)]),
          here ? el('span', { class: 'core-here' }, 'You are here') : null
        ]));
      });
      body.appendChild(ladder);
      body.appendChild(el('p', { class: 'muted core-note' }, 'Tap a level to move there. The app moves you up when you pass the top of a range.'));
    }
    body.appendChild(el('p', { class: 'muted core-note' }, `${core.brace} ${core.rpe}`));
    root.appendChild(body);
    sheet.scrollTop = 0;
  }

  // ---- the session itself ----
  function begin(resume) {
    const run = resume || { session: buildSession(core, state, pick), idx: 0, startedAt: Date.now(), tests: {}, left: null, week, date: toISODate(today) };
    stopLive(); root.innerHTML = '';
    const steps = run.session.steps, items = run.session.items;
    const cues = settings.cues || {};
    let phase = null, endAt = 0, startAt = 0, pausedAt = null, lastShown = null, reps = 0, asking = false;
    let audio = null, toneUntil = 0, wake = null;
    try { const Ctx = window.AudioContext || window.webkitAudioContext; if (Ctx) audio = new Ctx(); } catch (e) { audio = null; }
    const lock = async () => { if (settings.keepScreenOn === false || !('wakeLock' in navigator)) return; try { wake = await navigator.wakeLock.request('screen'); } catch (e) { /* ignore */ } };
    const onVis = () => { if (document.visibilityState === 'visible') lock(); };
    document.addEventListener('visibilitychange', onVis); lock();
    const tone = kind => {
      if (!cues.beep || !audio) return;
      const cfg = rules.cues || {};
      const seq = (cfg.tones && cfg.tones[kind]) || [[1175, 0, 0.2]];
      try {
        if (audio.state === 'suspended') audio.resume();
        const now = audio.currentTime || 0, at = toneUntil > now ? toneUntil : now;
        playTones(audio, audio.destination, seq, cfg[cues.loud === false ? 'normal' : 'loud'], at);
        toneUntil = at + Math.max(0, ...seq.map(([, dt, dur]) => dt + dur)) + 0.08;
      } catch (e) { /* ignore */ }
    };
    const buzz = p => { if (cues.vibrate && navigator.vibrate) { try { navigator.vibrate(p); } catch (e) { /* ignore */ } } };
    const said = [];
    const say = text => {
      said.push(text); if (said.length > 30) said.shift();
      if (cues.voice === false || !('speechSynthesis' in window)) return;
      try { window.speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(text); u.lang = 'en-US'; u.rate = 1.05; window.speechSynthesis.speak(u); } catch (e) { /* ignore */ }
    };
    root.coreSaid = said;   // the tests read what was spoken
    const timer = setInterval(() => tick(), 200);
    live = { stop() { clearInterval(timer); document.removeEventListener('visibilitychange', onVis); try { if ('speechSynthesis' in window) window.speechSynthesis.cancel(); } catch (e) { /* ignore */ } if (wake) { try { wake.release(); } catch (e) { /* ignore */ } wake = null; } if (audio) { try { audio.close(); } catch (e) { /* ignore */ } audio = null; } } };

    const step = () => steps[run.idx];
    const persist = () => setCoreInProgress(JSON.parse(JSON.stringify(run))).catch(() => {});
    const nameOf = s => (core.moves[s.move] || {}).name || s.title || '';
    const doseOf = s => (s.mode === 'reps' ? `${s.big}${s.reps === 1 && !s.perSide ? ' rep' : s.perSide ? '' : ' reps'}` : s.mode === 'test' ? 'as long as the line holds' : `${s.seconds} seconds`);
    const sideWord = s => (s.side ? `${s.side} side` : '');

    function enter() {
      const s = step();
      if (!s) return finish('complete');
      persist(); pausedAt = null; lastShown = null; asking = false;
      if (s.kind === 'rest') { phase = 'rest'; endAt = Date.now() + s.seconds * 1000; say(`Rest ${s.seconds} seconds`); }
      else if (s.mode === 'reps') { phase = 'go'; startAt = Date.now(); reps = s.reps; say(`${nameOf(s)}, ${doseOf(s)}${s.note ? ', ' + s.note.replace(' s ', ' second ') : ''}`); tone('go'); }
      else { phase = 'ready'; endAt = Date.now() + s.ready * 1000; say(s.second ? `Switch to the ${sideWord(s)}` : `${s.title || nameOf(s)}${s.side ? ', ' + sideWord(s) : ''}, ${doseOf(s)}`); if (s.second) { tone('side'); buzz([120, 80, 120]); } }
      draw();
    }
    function record(s, value) {
      if (s.mode === 'test') { run.tests[s.testId] = Math.round(value); return; }
      if (s.item == null) return;
      const it = items[s.item];
      if (s.circuit || !s.perSide || s.mode === 'reps') it.done.push(value);
      else if (s.side === 'left') run.left = value;
      else { it.done.push(Math.min(run.left == null ? value : run.left, value)); run.left = null; }
    }
    function complete(value) { const s = step(); if (s.kind === 'work') { record(s, value); tone('end'); buzz([200, 100, 200]); } run.idx += 1; enter(); }
    function skip() { run.idx += 1; enter(); }
    function tick() {
      if (!document.body.contains(root) || live === null) { stopLive(); return; }
      const s = step();
      if (!s || pausedAt != null || asking) return;
      const now = Date.now();
      if (phase === 'go' && (s.mode === 'reps' || s.mode === 'test')) { show(Math.floor((now - startAt) / 1000)); return; }
      const left = Math.ceil((endAt - now) / 1000);
      if (left <= 0) {
        if (phase === 'ready') { phase = 'go'; startAt = now; endAt = now + (s.seconds || 0) * 1000; lastShown = null; tone('go'); buzz(250); draw(); return; }
        if (phase === 'rest') return skip();
        return complete(s.seconds);
      }
      if (left !== lastShown && left <= 3) { tone(phase === 'go' ? 'warn' : 'tick'); if (phase !== 'go') buzz(40); }
      show(left);
    }
    function show(n) {
      if (n === lastShown) return;
      lastShown = n;
      const c = root.querySelector('#core-clock');
      if (c) c.textContent = phase === 'ready' ? String(n) : fmtClock(n);
    }
    function togglePause() {
      if (pausedAt == null) { pausedAt = Date.now(); } else { const d = Date.now() - pausedAt; endAt += d; startAt += d; pausedAt = null; }
      draw();
    }
    function stopEarly() {
      const s = step();
      const held = Math.max(0, Math.floor(((pausedAt || Date.now()) - startAt) / 1000));
      complete(s.mode === 'test' ? held : Math.min(held, s.seconds));
    }
    function ask() {
      asking = true; if (pausedAt == null) pausedAt = Date.now();
      const anything = items.some(i => i.done.length) || Object.keys(run.tests).length;
      const box = el('div', { class: 'core-ask', id: 'core-ask' }, [el('div', { class: 'core-ask-box stack' }, [
        el('h2', {}, 'Stop here?'),
        el('button', { class: 'btn primary', id: 'core-keep', onclick: () => { box.remove(); asking = false; if (pausedAt != null) togglePause(); back(() => ask()); } }, 'Keep going'),
        anything ? el('button', { class: 'btn', id: 'core-save-early', onclick: () => finish('ended_early') }, 'Save what I did and stop') : null,
        el('button', { class: 'btn', id: 'core-later', onclick: () => { persist(); close(); toast('Kept. Resume it from Home.'); } }, 'Leave it and resume later'),
        el('button', { class: 'btn danger', id: 'core-drop', onclick: async () => { await clearCoreInProgress(); stopLive(); start(); } }, 'Discard this session')
      ])]);
      root.appendChild(box);
    }

    function draw() {
      const s = step();
      back(() => ask());
      const kind = s.kind === 'rest' ? 'rest' : phase === 'ready' ? 'ready' : 'work';
      setKind(kind);
      root.innerHTML = '';
      const workTotal = steps.filter(x => x.kind === 'work').length, workNow = steps.slice(0, run.idx + 1).filter(x => x.kind === 'work').length;
      const where = s.kind === 'rest' ? s.section : s.circuit ? `${s.section} · station ${s.station} of ${s.stations}` : s.item != null && !items[s.item].finisher ? `${s.section} · round ${s.round} of ${s.rounds}` : s.section;
      root.appendChild(el('div', { class: 'core-top' }, [
        el('button', { type: 'button', class: 'core-x', id: 'core-stop', 'aria-label': 'Stop', onclick: () => ask() }, '✕'),
        el('b', { id: 'core-where' }, where),
        el('span', { class: 'core-count', id: 'core-count' }, `${workNow}/${workTotal}`)
      ]));
      root.appendChild(el('div', { class: 'core-bar' }, el('span', { style: `width:${Math.round((run.idx / steps.length) * 100)}%` })));
      const body = el('div', { class: 'core-play', 'data-phase': phase, 'data-mode': s.mode || 'rest' });
      if (s.kind === 'rest') {
        const nx = steps.slice(run.idx + 1).find(x => x.kind === 'work');
        body.appendChild(el('p', { class: 'core-label', id: 'core-label' }, s.label));
        body.appendChild(el('div', { class: 'core-clock', id: 'core-clock' }, fmtClock(Math.ceil((endAt - (pausedAt || Date.now())) / 1000))));
        if (nx) {
          body.appendChild(el('p', { class: 'core-label' }, 'Up next'));
          body.appendChild(figBox(core, nx.move, 'mid'));
          body.appendChild(el('h2', { id: 'core-next' }, `${nameOf(nx)}${nx.side ? ', ' + nx.side : ''}`));
          body.appendChild(el('p', { class: 'muted' }, nx.mode === 'reps' ? `${nx.big}${nx.perSide ? '' : nx.reps === 1 ? ' rep' : ' reps'}${nx.note ? ' · ' + nx.note : ''}` : nx.mode === 'test' ? 'As long as the line holds' : `${nx.seconds} s`));
        }
      } else {
        body.appendChild(figBox(core, s.move, 'big'));
        body.appendChild(el('h1', { id: 'core-move' }, s.title || nameOf(s)));
        if (s.side) body.appendChild(el('p', { class: 'core-side', id: 'core-side' }, `${s.side[0].toUpperCase()}${s.side.slice(1)} side`));
        if (s.mode === 'reps') {
          body.appendChild(el('div', { class: 'core-dose', id: 'core-dose' }, [el('b', {}, s.big), el('span', {}, s.perSide ? '' : s.reps === 1 ? ' rep' : ' reps')]));
          const notes = [s.note, s.tempo, s.weightLb ? `${s.weightLb} lb` : null].filter(Boolean);
          if (notes.length) body.appendChild(el('p', { class: 'core-sub', id: 'core-sub' }, notes.join(' · ')));
          body.appendChild(el('div', { class: 'core-clock small', id: 'core-clock' }, fmtClock(Math.floor((Date.now() - startAt) / 1000))));
        } else {
          body.appendChild(el('p', { class: 'core-label', id: 'core-label' }, phase === 'ready' ? 'Get ready' : s.mode === 'test' ? 'Hold as long as the line holds' : s.total ? `${s.seconds} s in all. Pause when the shape goes, then carry on.` : s.upTo ? `Up to ${s.seconds} s. Stop when your hips sag.` : s.weightLb ? `${s.weightLb} lb in the ${s.side} hand` : 'Hold'));
          body.appendChild(el('div', { class: 'core-clock', id: 'core-clock' }, phase === 'ready' ? String(Math.ceil((endAt - Date.now()) / 1000)) : s.mode === 'test' ? '0:00' : fmtClock(Math.ceil((endAt - (pausedAt || Date.now())) / 1000))));
          if (phase === 'ready' && s.mode !== 'test') body.appendChild(el('p', { class: 'core-sub' }, `then ${s.seconds} s${s.cue ? ' · ' + s.cue : ''}`));
        }
        body.appendChild(el('p', { class: 'core-how', id: 'core-how-line' }, (core.moves[s.move] || {}).how || ''));
      }
      root.appendChild(body);
      // the buttons
      const foot = el('div', { class: 'core-foot' });
      if (s.kind === 'rest') {
        foot.appendChild(el('button', { class: 'btn primary', id: 'core-main', style: 'width:100%', onclick: () => skip() }, 'Skip rest'));
        foot.appendChild(el('div', { class: 'btn-row' }, [
          el('button', { class: 'btn', id: 'core-plus', onclick: () => { endAt += 15000; lastShown = null; tick(); } }, '+15 s'),
          el('button', { class: 'btn', id: 'core-pause', onclick: () => togglePause() }, pausedAt != null ? 'Resume' : 'Pause')
        ]));
      } else if (s.mode === 'reps') {
        if (s.item != null) {
          const num = el('b', { class: 'core-num', id: 'core-reps' }, String(reps));
          const bump = d => { reps = Math.max(0, reps + d); num.textContent = String(reps); };
          foot.appendChild(el('div', { class: 'core-did' }, [
            el('span', {}, `Reps done${s.perSide ? ' a side' : ''}`),
            el('div', { class: 'stepper' }, [el('button', { type: 'button', id: 'core-reps-less', 'aria-label': 'One fewer', onclick: () => bump(-1) }, '−'), num, el('button', { type: 'button', id: 'core-reps-more', 'aria-label': 'One more', onclick: () => bump(1) }, '+')])
          ]));
        }
        foot.appendChild(el('button', { class: 'btn primary', id: 'core-main', style: 'width:100%', onclick: () => complete(reps) }, 'Done'));
        foot.appendChild(el('button', { class: 'btn ghost', id: 'core-skip', onclick: () => skip() }, 'Skip this one'));
      } else if (phase === 'ready') {
        foot.appendChild(el('button', { class: 'btn primary', id: 'core-main', style: 'width:100%', onclick: () => { endAt = Date.now(); tick(); } }, 'Start now'));
        foot.appendChild(el('div', { class: 'btn-row' }, [
          el('button', { class: 'btn', id: 'core-pause', onclick: () => togglePause() }, pausedAt != null ? 'Resume' : 'Pause'),
          el('button', { class: 'btn', id: 'core-skip', onclick: () => skip() }, 'Skip this one')
        ]));
      } else {
        foot.appendChild(el('button', { class: 'btn primary', id: 'core-main', style: 'width:100%', onclick: () => stopEarly() }, s.mode === 'test' ? 'Stop: my line broke' : 'Stopped early'));
        if (s.mode !== 'test') foot.appendChild(el('button', { class: 'btn', id: 'core-pause', onclick: () => togglePause() }, pausedAt != null ? 'Resume' : 'Pause'));
      }
      root.appendChild(foot);
      sheet.scrollTop = 0;
    }

    async function finish(status) {
      stopLive();
      const endedAt = Date.now();
      const anything = items.some(i => i.done.length) || Object.keys(run.tests).length;
      await clearCoreInProgress();
      if (!anything) { start(); return; }
      const rec = { id: newId('core'), date: run.date, week: run.week, version: run.session.version, name: run.session.name, short: run.session.short, light: run.session.light, test: run.session.test,
        startedAt: run.startedAt, endedAt, seconds: Math.round((endedAt - run.startedAt) / 1000), status, items, tests: run.tests };
      const out = commitSession(core, state, rec);
      await save(out.state);
      tone('end');
      done(out.record);
    }
    if (resume) { run.left = null; }
    enter();
  }

  // ---- the done page: rate each move, see what the next session asks for ----
  function done(rec) {
    setKind(null); back(() => close());
    root.innerHTML = '';
    root.appendChild(top('Home core', close));
    const body = el('div', { class: 'core-body' });
    body.appendChild(el('h1', { id: 'core-done-title' }, `${rec.status === 'complete' ? '✓ ' : ''}Home core ${rec.version} ${rec.status === 'complete' ? 'done' : 'ended early'}`));
    body.appendChild(el('p', { class: 'muted' }, `${fmtClock(rec.seconds)} · ${rec.name}${rec.short ? ' · short version' : ''}${rec.light ? ' · light week' : ''}`));
    const tl = testLines(core, rec.tests);
    if (tl.length) body.appendChild(el('div', { class: 'card', id: 'core-test-result' }, [el('h3', {}, 'Plank tests'), ...tl.map(x => el('p', {}, x))]));
    if (rec.light) body.appendChild(el('p', { id: 'core-light' }, rec.changes[0].text));
    else {
      body.appendChild(el('h3', { class: 'core-h' }, 'How was each one? It sets next time'));
      const ratings = rec.items.map(i => i.rpe);
      rec.items.forEach((it, i) => {
        const ch = (rec.changes || []).find(c => c.ladderId === it.ladderId);
        const did = it.circuit ? `${it.done.length} of ${it.rounds} rounds` : it.done.length ? `${it.done.join(', ')}${it.unit === 's' ? ' s' : ''}${it.perSide ? ' a side' : ''}` : 'not done';
        body.appendChild(el('div', { class: 'core-rate', 'data-ladder': it.ladderId }, [
          el('div', { class: 'row' }, [el('b', {}, it.circuit ? 'The circuit' : core.moves[it.move].name), el('span', { class: 'muted' }, did)]),
          effortChips(rules, it.rpe, async l => {
            ratings[i] = it.rpe === l.rpe ? null : l.rpe;
            const out = rerate(core, state, rec.id, ratings);
            await save(out.state); haptic('tap');
            done(out.record);
          }),
          ch ? el('p', { class: 'core-next ' + ch.kind, 'data-next': it.ladderId }, ch.text) : null
        ]));
      });
      body.appendChild(el('p', { class: 'muted core-note' }, 'A move you don\'t rate counts as Solid.'));
    }
    root.appendChild(body);
    root.appendChild(el('div', { class: 'core-foot' }, [el('button', { class: 'btn primary', id: 'core-finish', style: 'width:100%', onclick: close }, 'Done')]));
    sheet.scrollTop = 0;
  }

  if (opts.resume) begin(opts.resume); else if (opts.record) done(opts.record); else start();
}
