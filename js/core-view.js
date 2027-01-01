// core-view.js (v1.31.0; the timer runs by itself since v1.34.0) - the home core session on screen: its card on Home, the start page with a moving figure
// for every move, the timer that walks through the session, and the done page that rates each move and says what the
// next session asks for. The rules are in core.js, the session in data/core.json, the figures in core-anim.js.
// It all runs in one full-screen sheet; a tick notices when the sheet is closed and stops the clock, sound and screen lock.

import { el, showModal, closeModal, onBack, dropBack, toast, effortChips, haptic } from './ui.js';
import { weekNumber, toISODate, fmtClock, fmtDate } from './data.js';
import { getSettings, getCore, setCore, getCoreInProgress, setCoreInProgress, clearCoreInProgress, newId } from './store.js';
import { playTones } from './player.js';
import { keepSound } from './keep-sound.js';
import { moveFigure } from './core-anim.js';
import { withDefaults, migrate, coreActive, versionForWeek, isLightWeek, doneInWeek, testDue, plannedDate, resolve, doseText, buildSession, commitSession, rerate, setByHand, setGear, testLines } from './core.js';

const DAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const mins = s => `${Math.max(1, Math.round(s / 60))} min`;
const fig = (core, id, still) => moveFigure(id, { still, label: (core.moves[id] || {}).name || id });
const figBox = (core, id, cls, still) => el('div', { class: 'core-figbox ' + (cls || '') }, fig(core, id, still) || el('span', { class: 'muted' }, ''));

/** What Home and Plan need to know about this week: { week, version, name, light, done, due, today, plannedIso, minutes }. */
export function coreWeek(core, state, settings, today = new Date()) {
  const week = weekNumber(today, settings.startDate);
  if (!core || !coreActive(core, week)) return null;
  const st = migrate(core, state);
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
  state = migrate(core, state);
  // a session left part-way under an older shape of the session cannot be picked up again
  if (inProgress && (inProgress.session || {}).coreVersion !== core.coreVersion) inProgress = null;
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
  let state = migrate(core, await getCore());
  if (opts.resume && (opts.resume.session || {}).coreVersion !== core.coreVersion) { await clearCoreInProgress(); opts = { ...opts, resume: null }; }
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
    body.appendChild(el('p', { class: 'muted', id: 'core-sub' }, `Week ${week} · about ${mins(s.seconds)}${pick.light ? ' · light week, half the rounds' : ''}. Tap Start once and it runs by itself: ${core.timing.changeSeconds} s to change moves, no long rests. Planned for ${DAY[core.plannedDow]}; any day of the week works.`));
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
      if (stp && stp.section !== lastSection) { lastSection = stp.section; list.appendChild(el('h3', { class: 'core-h' }, stp.section + (it.finisher ? '' : `: ${it.rounds} rounds, back to back`))); }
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
      toggle('core-short', 'Short version', `About ${mins(shortS)}: ${core.short.note.split(',')[0].toLowerCase()}, ${pick.version === 'C' ? '2 rounds' : 'the first block and the finisher'}.`, pick.short, v => { pick.short = v; start(); }),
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
        `It runs by itself: tap Start once. Every move has a clock, with ${core.timing.changeSeconds} s to change over, ${core.timing.switchSeconds} s to switch sides and ${core.timing.blockSeconds} s before a new block.`,
        'Rate each move at the end. Easy moves you up a level to a harder move. Solid adds 2 reps or 5 s, Hard 1 rep or 5 s. Maxed, or a set you stopped early, repeats.',
        'Past the top of a move\'s range, you go up a level and start at the bottom of its range. Tap any move to see its ladder.',
        'Two sessions short of the bottom of the range drops a level.',
        'Holds get harder, not longer; only the two finishers grow in time. Crunch-type reps stay at 60 or fewer a session.',
        `A, B and C take turns, so each move comes round every third week.${(core.lightWeeks || []).length ? ` Week ${core.lightWeeks.join(' and ')} is a light week: half the rounds, same targets.` : ''}`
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
  // It runs by itself (v1.34.0): every step is a short count (the next move's picture, name and dose) and then the
  // move on a clock. Nothing needs a tap except a plank test, which ends when his line breaks.
  function begin(resume) {
    const run = resume || { session: buildSession(core, state, pick), idx: 0, startedAt: Date.now(), tests: {}, left: null, week, date: toISODate(today) };
    stopLive(); root.innerHTML = '';
    const steps = run.session.steps, items = run.session.items;
    const cues = settings.cues || {};
    let phase = null, endAt = 0, startAt = 0, pausedAt = null, lastShown = null, lastPace = 0, asking = false;
    let audio = null, toneUntil = 0, wake = null;
    try { const Ctx = window.AudioContext || window.webkitAudioContext; if (Ctx) audio = new Ctx(); } catch (e) { audio = null; }
    const lock = async () => { if (settings.keepScreenOn === false || !('wakeLock' in navigator)) return; try { wake = await navigator.wakeLock.request('screen'); } catch (e) { /* ignore */ } };
    const onVis = () => { if (document.visibilityState === 'visible') lock(); };
    document.addEventListener('visibilitychange', onVis); lock();
    // v1.42.0: the clock and the beeps go on with the phone locked or another app in front, as in a workout
    const keeper = cues.beep || cues.voice !== false ? keepSound({ ctx: audio, clip: cues.background !== false, title: 'Home core',
      onPause: () => { if (pausedAt == null) togglePause(); }, onPlay: () => { if (pausedAt != null && !asking) togglePause(); } }) : null;
    if (keeper) keeper.play();
    const tone = kind => {
      if (!cues.beep || !audio) return;
      const cfg = rules.cues || {};
      const seq = (cfg.tones && cfg.tones[kind]) || [[1175, 0, 0.2]];
      try {
        if (audio.state !== 'running') audio.resume();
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
    live = { stop() { clearInterval(timer); document.removeEventListener('visibilitychange', onVis); try { if ('speechSynthesis' in window) window.speechSynthesis.cancel(); } catch (e) { /* ignore */ } if (wake) { try { wake.release(); } catch (e) { /* ignore */ } wake = null; } if (keeper) keeper.stop(); if (audio) { try { audio.close(); } catch (e) { /* ignore */ } audio = null; } } };

    const step = () => steps[run.idx];
    const persist = () => setCoreInProgress(JSON.parse(JSON.stringify(run))).catch(() => {});
    const nameOf = s => s.title || (core.moves[s.move] || {}).name || '';
    const unitOf = s => (s.perSide ? '' : s.reps === 1 ? ' rep' : ' reps');
    const doseOf = s => (s.mode === 'reps' ? `${s.big}${unitOf(s)}` : s.mode === 'test' ? 'as long as the line holds' : `${s.seconds} seconds`);
    const sideWord = s => (s.side ? `${s.side} side` : '');

    // a step starts with its count: what is next, and how much of it
    function enter() {
      const s = step();
      if (!s) return finish('complete');
      persist(); pausedAt = null; lastShown = null; lastPace = 0; asking = false;
      if (keeper) keeper.play();   // skipped on while paused
      phase = 'ready'; endAt = Date.now() + s.ready * 1000;
      if (s.second) { say(`Switch to the ${sideWord(s)}`); tone('side'); buzz([120, 80, 120]); }
      else say(`${run.idx === 0 ? '' : 'Next: '}${nameOf(s)}${s.side ? ', ' + sideWord(s) : ''}, ${doseOf(s)}${s.note ? ', ' + s.note.replace(' s ', ' second ') : ''}`);
      draw();
    }
    function go() {
      const s = step(), now = Date.now();
      phase = 'go'; startAt = now; endAt = now + (s.seconds || 0) * 1000; lastShown = null; lastPace = 0;
      tone('go'); buzz(250); draw();
    }
    function record(s, value) {
      if (s.mode === 'test') { run.tests[s.testId] = Math.round(value); return; }
      if (s.item == null) return;
      const it = items[s.item];
      if (s.circuit || !s.perSide || s.mode === 'reps') it.done.push(value);
      else if (s.side === 'left') run.left = value;
      else { it.done.push(Math.min(run.left == null ? value : run.left, value)); run.left = null; }
    }
    function complete(value) { const s = step(); record(s, value); tone('end'); buzz([200, 100, 200]); run.idx += 1; enter(); }
    function skip() { run.idx += 1; enter(); }
    function tick() {
      if (!document.body.contains(root) || live === null) { stopLive(); return; }
      const s = step();
      if (!s || pausedAt != null || asking) return;
      const now = Date.now();
      if (phase === 'go' && s.mode === 'test') { show(Math.floor((now - startAt) / 1000)); return; }
      const left = Math.ceil((endAt - now) / 1000);
      if (left <= 0) {
        if (phase === 'ready') return go();
        return complete(s.mode === 'reps' ? s.reps : s.seconds);   // the clock ran out: the set counts as done
      }
      // reps that are short holds: a beep each time it is time to switch
      if (phase === 'go' && s.pace) { const n = Math.floor((now - startAt) / 1000 / s.pace); if (n > lastPace) { lastPace = n; tone('side'); buzz(80); } }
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
      if (pausedAt == null) { pausedAt = Date.now(); if (keeper) keeper.pause(); } else { const d = Date.now() - pausedAt; endAt += d; startAt += d; pausedAt = null; if (keeper) keeper.play(); }
      draw();
    }
    function stopEarly() {
      const s = step();
      const held = Math.max(0, Math.floor(((pausedAt || Date.now()) - startAt) / 1000));
      complete(s.mode === 'test' ? held : Math.min(held, s.seconds));
    }
    function ask() {
      asking = true; if (pausedAt == null) pausedAt = Date.now(); if (keeper) keeper.pause();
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
      const ready = phase === 'ready';
      setKind(ready ? 'ready' : 'work');
      root.innerHTML = '';
      const where = s.circuit ? `${s.section} · station ${s.station} of ${s.stations}` : s.item != null && !items[s.item].finisher ? `${s.section} · round ${s.round} of ${s.rounds}` : s.section;
      root.appendChild(el('div', { class: 'core-top' }, [
        el('button', { type: 'button', class: 'core-x', id: 'core-stop', 'aria-label': 'Stop', onclick: () => ask() }, '✕'),
        el('b', { id: 'core-where' }, where),
        el('span', { class: 'core-count', id: 'core-count' }, `${run.idx + 1}/${steps.length}`)
      ]));
      root.appendChild(el('div', { class: 'core-bar' }, el('span', { style: `width:${Math.round((run.idx / steps.length) * 100)}%` })));
      const body = el('div', { class: 'core-play', 'data-phase': phase, 'data-mode': s.mode });
      const left = Math.max(0, Math.ceil((endAt - (pausedAt || Date.now())) / 1000));
      const nx = steps[run.idx + 1];
      body.appendChild(el('p', { class: 'core-label', id: 'core-label' }, pausedAt != null ? 'Paused'
        : ready ? (s.second ? 'Switch sides' : s.readyLabel ? `${s.readyLabel} · next up` : run.idx === 0 ? 'Get ready' : 'Next up')
        : s.mode === 'test' ? 'Hold as long as the line holds' : s.total ? 'Pause when the shape goes, then carry on' : s.upTo ? 'Stop when your hips sag' : s.mode === 'reps' ? 'Go' : 'Hold'));
      body.appendChild(figBox(core, s.move, 'big'));
      body.appendChild(el('h1', { id: 'core-move' }, nameOf(s)));
      if (s.side) body.appendChild(el('p', { class: 'core-side', id: 'core-side' }, `${s.side[0].toUpperCase()}${s.side.slice(1)} side`));
      // how much: reps stay on screen the whole set; a hold shows its time while he gets ready, then the clock is the time
      if (s.mode === 'reps') body.appendChild(el('div', { class: 'core-dose', id: 'core-dose' }, [el('b', {}, s.big), el('span', {}, unitOf(s))]));
      else if (ready && s.mode === 'timed') body.appendChild(el('div', { class: 'core-dose', id: 'core-dose' }, [el('b', {}, String(s.seconds)), el('span', {}, s.total ? ' s in all' : s.upTo ? ' s at most' : ' s')]));
      else if (ready) body.appendChild(el('div', { class: 'core-dose small', id: 'core-dose' }, [el('span', {}, 'As long as the line holds')]));
      const notes = [s.note, s.tempo, s.weightLb ? `${s.weightLb} lb${s.side ? ` in the ${s.side} hand` : ''}` : null, s.cue].filter(Boolean);
      if (notes.length) body.appendChild(el('p', { class: 'core-sub', id: 'core-sub' }, notes.join(' · ')));
      body.appendChild(el('div', { class: 'core-clock' + (ready ? ' count' : ''), id: 'core-clock' }, ready ? String(left) : s.mode === 'test' ? fmtClock(Math.floor(((pausedAt || Date.now()) - startAt) / 1000)) : fmtClock(left)));
      body.appendChild(el('p', { class: 'core-how', id: 'core-how-line' }, (core.moves[s.move] || {}).how || ''));
      if (!ready) body.appendChild(el('p', { class: 'core-then', id: 'core-then' }, nx ? `Then: ${nameOf(nx)}${nx.side ? ', ' + nx.side : ''}` : 'Then: done'));
      root.appendChild(body);
      // the buttons: none of them is needed, the clock moves on by itself
      const foot = el('div', { class: 'core-foot' });
      const pauseBtn = el('button', { class: 'btn', id: 'core-pause', onclick: () => togglePause() }, pausedAt != null ? 'Resume' : 'Pause');
      if (ready) {
        foot.appendChild(el('div', { class: 'btn-row' }, [
          pauseBtn,
          s.ready >= 30 ? el('button', { class: 'btn', id: 'core-plus', onclick: () => { endAt += 15000; lastShown = null; tick(); } }, '+15 s') : null,
          el('button', { class: 'btn', id: 'core-skip', onclick: () => skip() }, 'Skip this one')
        ]));
        foot.appendChild(el('button', { class: 'btn primary', id: 'core-main', style: 'width:100%', onclick: () => { if (pausedAt != null) togglePause(); endAt = Date.now(); tick(); } }, 'Start now'));
      } else if (s.mode === 'test') {
        foot.appendChild(el('button', { class: 'btn primary', id: 'core-main', style: 'width:100%', onclick: () => stopEarly() }, 'Stop: my line broke'));
      } else {
        foot.appendChild(el('div', { class: 'btn-row' }, [
          pauseBtn,
          s.mode === 'reps' ? el('button', { class: 'btn', id: 'core-main', onclick: () => complete(s.reps) }, 'Done, next')
            : el('button', { class: 'btn', id: 'core-main', onclick: () => stopEarly() }, 'Stopped early')
        ]));
      }
      foot.appendChild(el('p', { class: 'core-auto', id: 'core-auto' }, s.mode === 'test' && !ready ? 'Tap when your hips sag or lift. This is the only step that waits for you.' : 'Runs by itself. No taps needed.'));
      root.appendChild(foot);
      sheet.scrollTop = 0;
    }

    async function finish(status) {
      stopLive();
      const endedAt = Date.now();
      const anything = items.some(i => i.done.length) || Object.keys(run.tests).length;
      await clearCoreInProgress();
      if (!anything) { start(); return; }
      const rec = { id: newId('core'), date: run.date, week: run.week, coreVersion: core.coreVersion, version: run.session.version, name: run.session.name, short: run.session.short, light: run.session.light, test: run.session.test,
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
          el('div', { class: 'row' }, [el('b', {}, it.circuit ? 'The circuit' : (core.moves[it.move] || {}).name || it.name), el('span', { class: 'muted' }, did)]),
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
