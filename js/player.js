// player.js - Player: walks the timeline, timestamp timers, cues, wake lock, session clock, trim (trim.js),
// rest-end notifications when the app is in the background, live PR check, haptics.
// v1.4: sets end on their own timer (logged at target, fixed on the rest screen), a get-ready countdown before
// every set, voice prompts, a pace bar, effort buttons, work/rest colors.
// v1.5: Pause in the header on every screen, a Set-up done tap before each new block, an Equipment taken swap,
// two-dumbbell weights as totals, and a last-set card with weight and rep steppers and a Saved check.
// v1.18 (Cameron's notes from his third workout): the screen is a fixed shell that fits one phone screen (top,
// middle, buttons; the middle sheds detail before anything scrolls or is cut off), a gym clock that never stops,
// a red paused state, Left and Right on their own clocks, a ready tap before each exercise, each bar change and
// the stretch block, what comes next with reps and weight, the whole plan one tap away, louder beeps, reps in
// every voice line, Equipment taken inside a finisher, and set times that follow his pace (pacing.js).
// v1.28.4 (Cameron, Dec 11, mid-workout): a lift's name on the set and in Up next opens its 12 weeks (the Plan tab's
// lift page, read-only, through onLiftPlan from app.js), so he can see where the weight and reps go between sets.
// v1.42.0 (Cameron, Dec 31: "sound doesnt seem to he working when im on a different tab or locked my screen"): from
// Start to the end keep-sound.js keeps the page audible to Chrome and Android, so the clock and the beeps go on unseen.
// State lives in `this.s` and is saved to IndexedDB on every change so a session can be resumed.

import { remainingSeconds, leadIns, setTiming, blankStep, workLeft, stretchMissed, setupStartsItself, lastWeekLine } from './builder.js';
import { applyCuts, cutChoices, cutsBetween, cutsWork, cutLinesBetween, shortenToFit, shortOptions } from './trim.js';
import { openTrimSheet, timePresets } from './trim-view.js';
import { setInProgress, clearInProgress, setPendingReview, newId } from './store.js';
import { exerciseName, fmtClock, fmtTime, fmtWeight, fmtMinutes, repsText, roundTo, effortPlain, effortLevel, spokenDuration, isPair, isBodyweight, pairText, snapLoad } from './data.js';
import { incrementFor, checkPR, trainingFractionFor, epley } from './progression.js';
import { el, showModal, closeModal, toast, hideToast, dropStepToast, effortChips, onBack, dropBack, haptic } from './ui.js';
import { numberFlag, impossibleNumber } from './sanity.js';
import { icon } from './icons.js';
import { learnPacing } from './pacing.js';
import { engineDraft } from './engine.js';
import { workOf, cutFrom } from './catchup.js';
import { keepSound } from './keep-sound.js';

const RING_R = 92;
const RING_C = 2 * Math.PI * RING_R;
const round1 = v => Math.round(v * 10) / 10;
/**
 * v1.18: which set a step is (block, exercise, set number, round). Equipment taken and Trim move and drop
 * steps, so what Undo puts back on later sets is found by this, never by position (by position it once wrote the
 * curl's weight onto the calf raise after a swap).
 */
const setKey = st => (st && st.kind === 'set' && !st.ramp && st.exerciseId ? `${st.blockId}|${st.exerciseId}|${st.setIndex}|${st.round}` : null);
const TIGHTEST = 4;   // how many steps fit() has to make the middle of the screen fit (css: .tight-1 .. .tight-4)
const HIDE_KEEPS_WAITING = 5;   // seconds: Hide with this little of the set's time left leaves the set waiting for Done

// Used only if rules.json has no cues block (an old copy of the rules with this code).
const FALLBACK_TONES = { warn: [[1175, 0, 0.12]], tick: [[1175, 0, 0.14]], go: [[1568, 0, 0.6]], setEnd: [[1175, 0, 0.2], [784, 0.24, 0.42]], end: [[1175, 0, 0.2], [1568, 0.24, 0.36]], side: [[1047, 0, 0.16], [1047, 0.26, 0.16]], pr: [[784, 0, 0.14], [1047, 0.16, 0.14], [1568, 0.32, 0.42]],
  done: [[784, 0, 0.14], [1047, 0.12, 0.14], [1319, 0.24, 0.14], [1568, 0.36, 0.24], [1319, 0.58, 0.12], [1047, 0.7, 1, 0.4], [1319, 0.7, 1, 0.4], [1568, 0.7, 1, 0.4]] };
// v1.35.0: the finish tune's voice when rules.json has none: a bell-like triangle that rings down
const FALLBACK_CHIME = { wave: 'triangle', gain: 0.8, lowpassHz: 0, sustain: false };
const FALLBACK_VOICE = { loud: { wave: 'square', gain: 0.8, lowpassHz: 5200, sustain: true }, normal: { wave: 'sine', gain: 0.4, lowpassHz: 0, sustain: false } };
const BUZZ = { warn: 60, pr: [40, 60, 40, 60, 120], tap: 15, tick: 40, go: 250, setEnd: [200, 100, 200], end: [200, 100, 200], side: [120, 80, 120], done: [80, 60, 80, 60, 260] };

/**
 * v1.18: play a beep. seq = [[frequency Hz, start s, length s, level?]], voice = { wave, gain, lowpassHz, sustain }.
 * v1.35.0: level (0-1, default 1) scales one note, so the notes of a chord can sound together without clipping.
 * A sustained tone holds its level until just before it ends; the old beeps faded from the first instant, which is
 * why they were hard to hear. Works on an AudioContext or an OfflineAudioContext (the loudness test renders it).
 */
export function playTones(ctx, dest, seq, voice, at) {
  const t0 = at != null ? at : ctx.currentTime;
  const v = voice || FALLBACK_VOICE.normal;
  let out = dest;
  if (v.lowpassHz > 0) {
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass'; f.frequency.value = v.lowpassHz; f.Q.value = 0.7;
    f.connect(dest); out = f;
  }
  const peak = v.gain || 0.4;
  (seq || []).forEach(([freq, dt, dur, level]) => {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = v.wave || 'sine'; o.frequency.value = freq;
    const a = t0 + dt;
    const top = Math.max(0.0002, peak * (level != null ? level : 1));
    g.gain.setValueAtTime(0.0001, a);
    g.gain.exponentialRampToValueAtTime(top, a + 0.012);
    if (v.sustain) g.gain.setValueAtTime(top, a + Math.max(0.02, dur - 0.04));
    g.gain.exponentialRampToValueAtTime(0.0001, a + dur);
    o.connect(g); g.connect(out); o.start(a); o.stop(a + dur + 0.05);
  });
}

/** "47:12", then "1:02:45" past the hour. */
export function fmtGym(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${r}` : `${m}:${r}`;
}

/** Names written for the eye ("Kettlebell swings x 12", "Bike or ski erg, 12-15 cal") made speakable. */
export function speakable(name) {
  return String(name || '')
    .replace(/^Min (\d+) of (\d+):\s*/, 'Minute $1 of $2. ')
    .replace(/(\d+)\s+x\s+(\d+)\s*-\s*(\d+)/g, '$1 sets of $2 to $3')
    .replace(/\s+x\s?(\d+)\s*-\s*(\d+)/g, ', $1 to $2 reps')
    .replace(/\s+x(\d+)\b/g, ', $1 times')
    .replace(/\s+x\s(\d+)\b/g, ', $1 reps')
    .replace(/\s*×\s*(\d+)\b/g, ', $1 reps')        // v1.29.0: "Kettlebell swings, 35 lb × 12"
    .replace(/(\d) in(?=,|$)/g, '$1 inches')          // v1.41.0: "Box step-overs, 20 in × 13"
    .replace(/\blb\b/g, 'pounds')
    .replace(/(\d+)\s*-\s*(\d+)/g, '$1 to $2')
    .replace(/\bcal\b/g, 'calories')
    .replace(/(\d+)\/(\d+)/g, '$1 $2')            // "90/90 hip hold" is said "90 90", not "90 slash 90"
    .replace(/\s*\+\s*/g, ' and ')
    .replace(/\s*\(([^)]*)\)/g, ', $1')
    .replace(/\s+,/g, ',')
    .trim();
}

/** Shrink one line of text until it fits its box (never below `min` px), so nothing is cut off with dots. */
export function fitText(node, min) {
  if (!node) return;
  node.style.fontSize = '';
  node.classList.remove('wrap');
  let size = parseFloat(getComputedStyle(node).fontSize) || 16;
  let guard = 0;
  while (node.scrollWidth > node.clientWidth + 1 && size > min && guard++ < 30) {
    size = Math.max(min, size * 0.94);
    node.style.fontSize = `${size.toFixed(2)}px`;
  }
  if (node.scrollWidth > node.clientWidth + 1) node.classList.add('wrap');
}

export class Player {
  constructor({ timeline, plan, rules, settings, targets, container, onFinish, sessions, pacing, onLiftPlan }) {
    this.plan = plan; this.rules = rules; this.settings = settings; this.targets = targets || {};
    this.container = container; this.onFinish = onFinish; this.onLiftPlan = onLiftPlan || null;
    // v1.18: saved sessions and what pacing.js learned from them (set times that follow Cameron's pace)
    this.history = sessions || []; this.pacing = pacing || null;
    this.s = {
      timeline, idx: 0, stepStart: null,
      sessionStart: null, pausedAt: null, pausedTotal: 0,
      // v1.28.0: a short version picked on the start page arrives with its cuts already listed
      trims: timeline && timeline.short ? [...(timeline.short.notes || [])] : [],
      // v1.39.0: with only rests shorter it is still the whole workout
      short: timeline && timeline.short && cutsWork(timeline.short.cuts) ? { minutes: timeline.short.minutes, fullSeconds: timeline.short.fullSeconds, when: 'start' } : null,
      // v1.35.0: the steps before the first trim (or the full version of a short one picked on the start page), so
      // Undo trim can put back what was cut
      untrim: timeline && timeline.short && Array.isArray(timeline.fullSteps)
        ? { steps: timeline.fullSteps.map(st => ({ ...st })), plannedSeconds: timeline.short.fullSeconds, trims: 0, short: null } : null,
      // v1.37.0: what the whole workout holds, so the record can say what a trim or a skip left out (catchup.js cutFrom)
      full: timeline ? workOf(timeline.fullSteps || timeline.steps) : [],
      warned: false, fired: false, status: 'running', startedISO: null, prs: [],
      sideAt: null, sidePhase: null, stepT0: null, stepPausedMs: 0, stepExt: 0, stepPlan: 0
    };
    // kept once, in untrim, not twice in the saved state
    if (timeline && timeline.fullSteps) delete timeline.fullSteps;
    this.audio = null; this.wakeLock = null; this.timer = null; this.editOpen = false; this.swReg = null;
    this.pendingRpe = null; this.said = []; this.savedAt = 0; this.confirmedMs = 0; this.mainTapMs = 0; this.toneUntil = 0; this.typed = null;
    this._onVis = () => this.onVisibility();
    this._onResize = () => this.fit();
  }

  // ---- lifecycle ----
  start() {
    const now = Date.now();
    this.s.sessionStart = now; this.s.startedISO = new Date(now).toISOString();
    this.beginStep();
    this.boot();
    this.announce();
  }

  resume(saved) {
    this.s = saved;
    if (!this.s.prs) this.s.prs = [];
    // v1.18: the bests raised by PRs earlier in this session (targets come fresh from storage, without them, and the
    // next set with the same numbers was announced as a PR again)
    for (const pr of this.s.prs) if (pr && pr.exerciseId && pr.weight != null && pr.reps) this.raiseBest(pr.exerciseId, pr.weight, pr.reps, pr.kinds || []);
    // a set that was waiting on its open number boxes opens them again (closed, it would sit at 0:00 waiting for Done)
    this.editOpen = !!(this.s.manual && this.step && this.step.kind === 'set');
    const st = this.step;
    // a session saved by an older version of the app
    if (this.s.stepT0 == null) { this.s.stepT0 = this.s.stepStart; this.s.stepPausedMs = 0; this.s.stepExt = 0; this.s.stepPlan = st ? (st.seconds || 0) : 0; }
    if (st && this.sided(st) && !this.s.sideAt) {
      this.s.sideAt = this.sidePlan(st); this.s.sidePhase = null;
      if (this.s.side === 1) this.s.stepStart -= this.s.sideAt.rightStart * 1000;
    }
    const away = Date.now() - (this.s.lastTick || Date.now());
    if (this.s.pausedAt == null && this.s.status === 'running') {
      if (away > 2000) { this.s.pausedTotal += away; this.s.stepStart += away; this.s.stepPausedMs = (this.s.stepPausedMs || 0) + away; }
    }
    // v1.18: the gym clock runs through pauses, but not through hours with the app closed (he had left the gym)
    if (away > ((this.rules.timing && this.rules.timing.gymAwayMinutes) || 30) * 60000) this.s.goneMs = (this.s.goneMs || 0) + away;
    this.boot();
  }
  /** v1.18: milliseconds in the gym: start to now, pauses included (Cameron: "I want to see total time in gym"). */
  gymMs(at = Date.now()) { return Math.max(0, at - this.s.sessionStart - (this.s.goneMs || 0)); }

  boot() {
    document.body.classList.add('in-session');
    document.addEventListener('visibilitychange', this._onVis);
    window.addEventListener('resize', this._onResize);
    this.requestWakeLock();
    this.ensureAudio();
    this.startKeeper();
    if ('serviceWorker' in navigator) navigator.serviceWorker.ready.then(r => { this.swReg = r; }).catch(() => {});
    this.renderStep();
    this.timer = setInterval(() => this.tick(), 250);
    this.persist();
    // the typeface can arrive after the first screen is drawn: fit again with the real widths
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (this.timer) this.fit(); }).catch(() => {});
    // v1.14: Android Back during a workout opens the menu (Pause, End early) instead of leaving the app
    const onBackPress = () => { onBack('workout', onBackPress); if (!modalOpen()) this.openMenu(); };
    onBack('workout', onBackPress);
  }

  teardown() {
    clearInterval(this.timer); this.timer = null;
    document.removeEventListener('visibilitychange', this._onVis);
    window.removeEventListener('resize', this._onResize);
    document.body.classList.remove('in-session');
    document.body.removeAttribute('data-kind');
    document.body.style.removeProperty('--actions-h');
    document.body.style.removeProperty('--strip-top');
    this.cancelScheduledNotification(true);
    // the finish tune rings out before the sound is let go
    if (this.keeper) { this.keeper.stop(this.audio ? Math.max(0, (this.toneUntil - this.audio.currentTime) * 1000) : 0); this.keeper = null; }
    dropBack('workout');
    try { if ('speechSynthesis' in window) window.speechSynthesis.cancel(); } catch (e) { /* ignore */ }
    if (this.wakeLock) { try { this.wakeLock.release(); } catch (e) { /* ignore */ } this.wakeLock = null; }
  }

  async requestWakeLock() {
    if (!(this.settings.keepScreenOn !== false) || !('wakeLock' in navigator)) return;
    try { this.wakeLock = await navigator.wakeLock.request('screen'); } catch (e) { /* ignore */ }
  }

  onVisibility() {
    if (document.visibilityState === 'visible') {
      this.requestWakeLock();
      this.cancelScheduledNotification(true);
      if (this.keeper && this.s.pausedAt == null) this.keeper.play();   // after a long wait for a tap (restKeeper)
      this.tick(true);
    } else {
      this.scheduleNotification();
      // v1.18: stored now, so a reload or a closed app counts its time away from here (it lost up to 5 s before it)
      this.persist();
    }
  }

  ensureAudio() {
    if (this.audio) return;
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) this.audio = new Ctx();
    } catch (e) { this.audio = null; }
  }

  /** v1.42.0: keep the page heard while the phone is locked or something else is in front (keep-sound.js). */
  startKeeper() {
    const c = this.settings.cues || {};
    if (this.keeper || (!c.beep && c.voice === false)) return;
    this.keeper = keepSound({ ctx: this.audio, clip: c.background !== false, title: this.s.timeline.sessionName || 'Workout',
      onPause: () => this.pause(), onPlay: () => this.unpause() });
    if (this.s.pausedAt == null) this.keeper.play();
  }
  /** Left waiting for a tap, unseen, for as long as it takes to have left the gym: let the phone sleep. */
  restKeeper() {
    const mins = (this.rules.timing && this.rules.timing.gymAwayMinutes) || 30;
    if (this.keeper && document.hidden && this.stepActive() > mins * 60) this.keeper.pause();
  }

  persist() {
    this.s.lastTick = Date.now();
    setInProgress(JSON.parse(JSON.stringify(this.s))).catch(() => {});
  }

  // ---- cues ----
  /** v1.18: the beeps are data (rules.json > cues). Loud by default; Settings > Loud beeps goes back to the soft ones. */
  tone(kind) {
    const c = this.settings.cues;
    if (!c || !c.beep || !this.audio) return;
    const cfg = this.rules.cues || {};
    const seq = (cfg.tones && cfg.tones[kind]) || FALLBACK_TONES[kind] || FALLBACK_TONES.end;
    const which = c.loud === false ? 'normal' : 'loud';
    try {
      if (this.audio.state !== 'running') this.audio.resume();
      // v1.18: a beep asked for while another still plays starts when that one ends (a set that ends on its timer and
      // is a PR started both at once, and the loud voice clipped)
      const now = this.audio.currentTime || 0;
      const at = this.toneUntil > now ? this.toneUntil : now;
      // v1.35.0: the finish tune has a voice of its own (rules.json cues.chime), whatever Loud beeps says
      const voice = kind === 'done' ? (cfg.chime || FALLBACK_CHIME) : (cfg[which] || FALLBACK_VOICE[which]);
      playTones(this.audio, this.audio.destination, seq, voice, at);
      this.toneUntil = at + Math.max(0, ...seq.map(([, dt, dur]) => dt + dur)) + 0.08;
    } catch (e) { /* ignore */ }
  }
  buzz(pattern) {
    if (!this.settings.cues || !this.settings.cues.vibrate || !navigator.vibrate) return;
    try { navigator.vibrate(pattern); } catch (e) { /* ignore */ }
  }
  cue(kind) {
    if (kind !== 'tap') this.tone(kind);
    this.buzz(BUZZ[kind] || BUZZ.end);
  }

  // ---- voice (v1.4) ----
  say(text) {
    if (!text) return;
    this.said.push(text); if (this.said.length > 40) this.said.shift();
    if (!this.settings.cues || this.settings.cues.voice === false || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'en-US'; u.rate = 1.05;
      window.speechSynthesis.speak(u);
    } catch (e) { /* ignore */ }
  }
  /**
   * v1.18 (Cameron: "say reps when saying workout types"): the reps and the weight in words, said with every
   * exercise name. "5 reps at 130 pounds", "12 reps with two 15 pound dumbbells", "25 seconds each side".
   */
  spokenTarget(x) {
    if (x.holdSeconds) return `${x.holdSeconds} seconds${x.perSide ? ' each side' : ''}`;
    const ex = this.plan.exercises[x.exerciseId];
    const reps = x.target && x.target.reps != null ? x.target.reps : null;
    const w = x.target && x.target.weight != null ? x.target.weight : null;
    const r = reps != null ? `${reps} rep${reps === 1 ? '' : 's'}${x.perSide ? ' each side' : ''}` : 'as many reps as you can';
    if (x.target && x.target.height != null) return `${r} at ${x.target.height} inches`;   // v1.38.0
    if (w == null || (ex && ex.equipment === 'bodyweight')) return r;
    if (ex && ex.equipment === 'weighted_bw') return w > 0 ? `${r} with ${fmtWeight(w)} pounds added` : `${r}, bodyweight`;
    if (isPair(ex)) return `${r} with two ${fmtWeight(w / 2)} pound dumbbells`;
    return `${r} at ${fmtWeight(w)} pounds`;
  }
  setSpeech(x) {
    if (x.baseline || x.retest) return `${x.name}. ${x.effortText}.`;
    const parts = [x.name];
    if (x.ramp) parts.push('ramp-up');
    else if (x.round) parts.push(`round ${x.round} of ${x.roundCount}`);
    else if (x.setIndex && x.setCount) parts.push(`set ${x.setIndex} of ${x.setCount}`);
    parts.push(this.spokenTarget(x));
    return parts.join(', ') + '.';
  }
  /** The short line in the get-ready count: the name and the reps again, nothing else. */
  readySpeech(x) {
    if (x.baseline || x.retest) return `${x.name}.`;
    if (x.holdSeconds) return `${x.name}, ${x.holdSeconds} seconds${x.perSide ? ' each side' : ''}.`;
    const reps = x.target && x.target.reps;
    return reps != null ? `${x.name}, ${reps} rep${reps === 1 ? '' : 's'}${x.perSide ? ' each side' : ''}.` : `${x.name}.`;
  }
  /** A warm-up drill, a stretch or an Engine minute in words. */
  timedSpeech(x, brief) {
    const name = speakable(x.name);
    if (x.blockType === 'emom') return `${name}.`;
    if (x.perSide && x.sideSeconds) return `${name}. ${spokenDuration(x.sideSeconds)} each side.${brief ? '' : ' Left side first.'}`;
    return `${name}${x.where ? ', ' + x.where.toLowerCase() : ''}. ${spokenDuration(x.seconds)}.`;
  }
  /** What is said when a rest or a set-up countdown starts: how long, then what comes next with its reps and weight. */
  leadSpeech(s) {
    const next = this.steps[this.s.idx + 1];
    const dur = spokenDuration(s.seconds);
    if (!next || !this.leadsIn()) return s.kind === 'rest' ? `Rest. ${dur}.` : `${speakable(s.name)}. ${dur}.`;
    if (next.kind === 'set') {
      const what = this.setSpeech(next);
      if (s.kind === 'rest') return `Rest, ${dur}. Then ${what}`;
      if (!s.setupFor && s.lead) return `Switch to ${what}`;
      // a new block: the other lift of a superset is named too, so both can be set up
      let partner = '';
      if (!s.lead && next.blockType === 'superset') {
        const other = this.steps.slice(this.s.idx + 2).find(o => o.kind === 'set' && o.blockId === next.blockId && o.exerciseId !== next.exerciseId && !o.ramp);
        if (other) partner = ` Then ${other.name}, ${this.spokenTarget(other)}.`;
      }
      return `Set up for ${what}${partner} ${dur}.`;
    }
    const what = this.timedSpeech(next, true);
    if (s.kind === 'rest') return `Rest, ${dur}. Then ${what}`;
    if (s.change) return `Next: ${what}`;
    return `${speakable(s.name)}. First: ${what} ${this.needsConfirm() ? 'Tap ready when you are set.' : dur + '.'}`;
  }
  announce() {
    const s = this.step; if (!s) return;
    const led = this.leadsIn(this.s.idx - 1);
    const left = this.sided(s) ? ' Left side.' : '';
    if (s.kind === 'rest' || s.kind === 'transition') this.say(this.leadSpeech(s));
    else if (s.kind === 'set') this.say(led && !s.baseline && !s.retest ? `Go.${left}` : this.setSpeech(s) + (left ? ' Left side first.' : ''));
    else if (s.kind === 'timed' || s.kind === 'stretch') this.say(led ? `Go.${left}` : this.timedSpeech(s));
    else if (s.kind === 'decision') this.say(speakable(s.name));
  }

  // ---- background notifications (F1) ----
  notificationsOn() {
    return !!(this.settings.cues && this.settings.cues.notify !== false && 'Notification' in window && Notification.permission === 'granted' && this.swReg);
  }
  notificationText() {
    const n = this.steps[this.s.idx + 1];
    const body = n ? `Next: ${this.describe(n)}` : 'Last step';
    if (this.waiting()) return { title: 'Set-up time is up', body: n ? `Tap ${n.kind === 'set' ? 'Set-up done' : 'Ready'} for ${n.name}` : body };
    return { title: 'Rest done', body };
  }
  scheduleNotification() {
    if (!this.notificationsOn() || !this.step || !this.isCountdown(this.step) || this.s.pausedAt != null) return;
    const endAt = this.s.stepStart + (this.stepSeconds(this.step) - (this.waiting() ? this.holdAt() : 0)) * 1000;
    if (endAt <= Date.now()) return;
    const { title, body } = this.notificationText();
    if (this.swReg.active) this.swReg.active.postMessage({ type: 'schedule-rest-end', endAt, title, body });
  }
  /** seen: the app is in front again, so the notice that a set ended goes too. */
  cancelScheduledNotification(seen) {
    if (this.swReg && this.swReg.active) this.swReg.active.postMessage({ type: 'cancel-rest-end', seen: !!seen });
  }
  /** v1.42.0: a set ended unseen and the beep may not be heard (music from another app has the sound): say it with a notification. */
  notifySetEnd(step) {
    if (!document.hidden || !this.notificationsOn() || (this.keeper && this.keeper.heard())) return;
    const next = this.step;
    const body = next && next.kind === 'rest' ? `Rest ${fmtClock(next.seconds)}` : next ? `Next: ${this.describe(next)}` : 'Last set';
    this.swReg.showNotification(`${step.name}: set done`, { body, tag: 'set-end', renotify: true, vibrate: [200, 100, 200], icon: 'icons/icon-192.png', badge: 'icons/icon-192.png' }).catch(() => {});
  }
  showNotificationNow() {
    if (!this.notificationsOn()) return;
    const { title, body } = this.notificationText();
    this.swReg.showNotification(title, { body, tag: 'rest-end', renotify: true, vibrate: [200, 100, 200], icon: 'icons/icon-192.png', badge: 'icons/icon-192.png' }).catch(() => {});
  }

  // ---- timing ----
  get steps() { return this.s.timeline.steps; }
  get step() { return this.steps[this.s.idx]; }
  now() { return this.s.pausedAt != null ? this.s.pausedAt : Date.now(); }
  elapsedInStep() { return (this.now() - this.s.stepStart) / 1000; }
  /** v1.18: seconds really spent in this step, pauses left out. Unlike elapsedInStep it never jumps (a tap can move the countdown). */
  stepActive() { return Math.max(0, (this.now() - (this.s.stepT0 != null ? this.s.stepT0 : this.s.stepStart) - (this.s.stepPausedMs || 0)) / 1000); }
  /** v1.18: milliseconds paused in this step, a pause still under way included. */
  pausedInStepMs() { return (this.s.stepPausedMs || 0) + (this.s.pausedAt != null ? Math.max(0, Date.now() - this.s.pausedAt) : 0); }
  /**
   * v1.18 (Cameron: "distinguish which side I should work and make that obvious with the timer"): holds, stretches
   * and timed sets done one side at a time run left, a change-over, then right, each with its own clock.
   */
  sided(step = this.step) { return !!(step && step.perSide && (step.holdSeconds || step.sideSeconds || (step.kind === 'set' && step.auto))); }
  /** Seconds from the start of the step where the left side ends, the right side starts and the step ends. */
  sidePlan(step) {
    const t = this.rules.timing;
    if (step.holdSeconds || step.sideSeconds) {
      const side = step.holdSeconds || step.sideSeconds;
      const sw = t.holdSwitchSeconds != null ? t.holdSwitchSeconds : 6;
      return { start: 0, leftEnd: side, rightStart: side + sw, end: side * 2 + sw };
    }
    const start = step.startSeconds || 0;
    const body = Math.max(0, (step.seconds || 0) - start);
    const sw = Math.min(t.sideSwitchSeconds || 0, body / 3);
    const side = (body - sw) / 2;
    return { start, leftEnd: start + side, rightStart: start + side + sw, end: start + body };
  }
  /** Where the clock is inside a step done one side at a time: { phase: 'set' | 'left' | 'switch' | 'right' | 'over', rem }. */
  sideInfo() {
    const a = this.s.sideAt;
    if (!a) return null;
    const e = this.elapsedInStep();
    if (e < a.start) return { phase: 'set', rem: a.start - e };
    if (e < a.leftEnd) return { phase: 'left', rem: a.leftEnd - e };
    if (e < a.rightStart) return { phase: 'switch', rem: a.rightStart - e };
    if (e < a.end) return { phase: 'right', rem: a.end - e };
    return { phase: 'over', rem: 0 };
  }
  /** He finished the left side early: the right side starts now and keeps its full time. */
  switchSideNow() {
    const a = this.s.sideAt; const step = this.step;
    if (!a || !step || this.s.pausedAt != null) return;
    const e = this.elapsedInStep();
    // only while the left side runs or during the change-over (a tap in the get-set seconds once broke the clocks)
    if (e < a.start || e >= a.rightStart) return;
    const rightLen = a.end - a.rightStart;
    // v1.18: only this pass's side clock moves; the set keeps its planned time, so Undo or Back runs it in full
    a.leftEnd = Math.min(a.leftEnd, e); a.rightStart = e; a.end = e + rightLen;
    this.s.fired = false; this.s.warned = false;
    this.tick(true);
  }
  /**
   * How long a step runs. The step under way runs on this pass's clock: its side plan (moved by Right or +15 s) and,
   * on a timed set, the +15 s taps. v1.18: those live in this.s only, so a set run again after Undo or Back gets its
   * planned time back (an early Right tap used to shorten the set for good).
   */
  stepSeconds(step) {
    if (!step) return 0;
    if (step === this.step && this.s.sideAt && this.sided(step)) return this.s.sideAt.end;
    if (step.perSide && (step.holdSeconds || step.sideSeconds)) return this.sidePlan(step).end;
    return step.holdSeconds ? step.holdSeconds : (step.seconds || 0) + this.setExtra(step);
  }
  /** The +15 s taps on the timed set under way (a set done one side at a time keeps them in its side plan instead). */
  setExtra(step) {
    return step && step === this.step && step.kind === 'set' && step.auto && !step.holdSeconds && !(this.s.sideAt && this.sided(step)) ? (this.s.stepExt || 0) : 0;
  }
  remainingInStep(step = this.step) {
    if (!step) return 0;
    return Math.max(0, this.stepSeconds(step) - this.elapsedInStep());
  }
  isCountdown(step = this.step) { return !!(step && (step.countdown || step.holdSeconds)); }
  autoOn() { return this.settings.autoAdvance !== false; }
  /** A set that ends on its own timer: a normal work or ramp-up set, with auto-advance on. */
  isAutoSet(step = this.step) { return !!(step && step.kind === 'set' && step.auto && !step.holdSeconds && this.autoOn()); }
  /** A rest or set-up countdown whose next step is something to do (a set, a stretch, a drill): it ends with the get-ready count. */
  leadsIn(idx = this.s.idx) {
    const a = this.steps[idx]; const b = this.steps[idx + 1];
    return !!(a && b && (a.kind === 'rest' || a.kind === 'transition') && (b.kind === 'set' || b.kind === 'timed' || b.kind === 'stretch'));
  }
  leadsIntoSet(idx = this.s.idx) { return this.leadsIn(idx) && this.steps[idx + 1].kind === 'set'; }
  /**
   * Does this countdown wait for a tap instead of starting what comes next by itself? (rules.timing.confirmSetup)
   * v1.5: before the first set of a new block. v1.18 (Cameron: "for things setting up bar, ensure I'm good to go",
   * "for the stretch section, do a check also"): before the first set of every exercise, before a set whose bar
   * weight differs from the set before it, and before the stretch block and the Engine.
   */
  needsConfirm(idx = this.s.idx) {
    const t = this.rules.timing;
    const mode = t.confirmSetup;
    if (this.settings.confirmSetup === false || !mode || mode === 'off' || !this.leadsIn(idx)) return false;
    const cur = this.steps[idx];
    const next = this.steps[idx + 1];
    // v1.27.0: a set-up step marked confirm (the Extra: the walk to the functional room) waits for Ready too
    if (next.kind !== 'set') return !cur.change && (!!cur.confirm || ((t.confirmBeforeBlocks || []).includes(next.blockType) && cur.blockId !== next.blockId));
    let prevSet = null;        // the set before this one, whatever it was
    let sameDone = null;       // the last set of this exercise that was really done
    for (let i = idx - 1; i >= 0; i--) {
      const x = this.steps[i];
      if (x.kind !== 'set') continue;
      if (!prevSet) prevSet = x;
      if (x.exerciseId === next.exerciseId && x.record && x.record.done) { sameDone = x; break; }
    }
    const ex = this.plan.exercises[next.exerciseId];
    // v1.21.0 (Cameron, Nov 25: "dont need to confirm set-up for weight pullups", "dumbells and machines that dont take
    // much setup... just move into workout"): a lift on rules.timing.noConfirmEquipment starts when its set-up time
    // runs out; plan.json confirmSetup true or false on the exercise overrides that
    const quick = !!ex && setupStartsItself(this.rules, ex, null);
    if (mode === 'exercise' ? !sameDone : (!prevSet || prevSet.blockId !== next.blockId)) return !quick;
    // v1.21.0: one ramp-up to the next goes on its own clock (rules.rampUp.confirmBetween false); the first ramp-up and
    // the first work set after them still wait for the tap
    if (next.ramp && this.rules.rampUp && this.rules.rampUp.confirmBetween === false) return false;
    // the bar has to be reloaded
    if (sameDone && ex && (t.confirmWeightChange || []).includes(ex.equipment)) {
      const was = sameDone.record.weight != null ? sameDone.record.weight : (sameDone.target ? sameDone.target.weight : null);
      const will = next.target ? next.target.weight : null;
      if (was != null && will != null && was !== will) return true;
    }
    return false;
  }
  waiting() { return !this.s.confirmed && this.needsConfirm(); }
  /** A countdown before something he has to set up (it waits, or waited, for his tap): fit() keeps its up-next details longest. */
  setupScreen() { return this.leadsIn() && this.needsConfirm(); }
  /** The set-up clock has run out and the step is holding for the tap. */
  held() { return this.waiting() && this.remainingInStep() <= this.holdAt() + 0.3; }
  phaseKind(group) { return this.s.pausedAt != null ? 'paused' : (this.isReady() || this.held() ? 'ready' : group); }
  /** Seconds left on the clock where a waiting set-up step holds: the start of the get-ready count. */
  holdAt(step = this.step) { return Math.min(this.rules.timing.getReadySeconds, this.stepSeconds(step)); }
  confirmSetup() {
    if (!this.waiting()) return;
    const step = this.step;
    this.s.confirmed = true; this.confirmedMs = Date.now();
    // tapAt: wall seconds from the start of the step to the tap; tapPaused: the paused seconds inside them, a pause
    // still under way included (a tap made while paused used to leave that pause out and read as a 5 s set-up)
    this.s.tapAt = round1((Date.now() - (this.s.stepT0 != null ? this.s.stepT0 : this.s.stepStart)) / 1000);
    this.s.tapPaused = Math.round(this.pausedInStepMs() / 1000);
    this.cue('tap');
    const total = this.stepSeconds(step); const g = this.holdAt(step);
    // v1.18: a tap during a rest keeps the rest; only the set-up time added to it is dropped. With no rest left
    // (or on a set-up step) it goes straight to the get-ready count.
    const restPart = step.kind === 'rest' ? Math.max(0, total - (step.setupSeconds || 0)) : 0;
    const want = Math.max(g, restPart - this.elapsedInStep());
    if (this.remainingInStep(step) > want) this.s.stepStart = this.now() - (total - want) * 1000;
    this.s.fired = false; this.s.readySaid = false; this.s.lastTickSec = null;
    this.renderStep(); this.persist();
    // a rest with time left runs on: say so once, at the tap (the chip beside the clock stays)
    if (step.kind === 'rest' && !this.isReady()) toast('It starts when the rest ends.', 2600, { step: true });
    if (document.hidden) this.scheduleNotification();
  }
  isReady() {
    if (!this.leadsIn() || this.s.pausedAt != null || this.waiting()) return false;
    const rem = this.remainingInStep();
    return rem > 0 && rem <= this.rules.timing.getReadySeconds && this.stepSeconds(this.step) > this.rules.timing.getReadySeconds;
  }

  projection() {
    const tl = this.s.timeline;
    const now = this.now();
    // v1.27.0 (Cameron, Dec 2: "dont add extra workout to time"): the If time part is in neither the plan nor the time
    // left until he taps Do it; from then on it is in both, so doing it never reads as falling behind
    const extra = !!this.s.extraOn;
    let remaining = remainingSeconds(this.steps, this.s.idx + 1, extra);
    const cur = this.step;
    if (cur && (extra || !cur.iftime)) {
      const total = this.s.sideAt && this.sided(cur) ? this.s.sideAt.end : (cur.seconds || 0) + this.setExtra(cur);
      remaining += Math.max(0, total - this.elapsedInStep());
    }
    const extraPlanned = extra ? this.steps.reduce((a, x) => a + (x.iftime ? (x.seconds || 0) : 0), 0) : 0;
    const plannedFinish = this.s.sessionStart + (tl.plannedSeconds + extraPlanned) * 1000 + this.s.pausedTotal;
    // the cap moves out by the Extra too, so choosing it never brings up Trim (there is nothing left to cut by then)
    const capFinish = this.s.sessionStart + ((this.plan.sessionCapMinutes || 60) * 60 + extraPlanned) * 1000 + this.s.pausedTotal;
    const projected = now + remaining * 1000;
    // finishAt is the time on the wall: while paused it moves later, the plan numbers hold still
    return { remaining, plannedFinish, capFinish, projected, finishAt: Date.now() + remaining * 1000, deltaSeconds: Math.round((projected - plannedFinish) / 1000), overCapSeconds: Math.round((projected - capFinish) / 1000) };
  }

  /** Left / right: the beeps and words at each change, and a redraw so the lit half moves. */
  sideTick(step) {
    const info = this.sideInfo();
    if (!info) return;
    const warnAt = this.rules.timing.restWarningSeconds;
    const ticks = this.settings.cues && this.settings.cues.warningTick;
    if (info.phase !== this.s.sidePhase) {
      const from = this.s.sidePhase;
      this.s.sidePhase = info.phase; this.s.sideWarned = false; this.s.lastTickSec = null;
      if (from != null && info.phase === 'switch') { this.cue('side'); this.say('Switch sides.'); }
      else if (from != null && info.phase === 'right') { this.cue('go'); this.say('Right side.'); }
      if (from != null) { this.renderStep(); this.persist(); }
    }
    if (info.phase === 'switch' && ticks) {
      const sec = Math.ceil(info.rem);
      if (sec <= warnAt && sec !== this.s.lastTickSec) { this.s.lastTickSec = sec; this.cue('tick'); }
    }
    if (info.phase === 'left' && (step.holdSeconds || step.sideSeconds) && ticks && !this.s.sideWarned && info.rem <= warnAt && (step.holdSeconds || step.sideSeconds) > warnAt + 2) {
      this.s.sideWarned = true; this.cue('warn');
    }
  }

  tick(force) {
    if (!this.step || this.s.status !== 'running') return;
    if (this.s.pausedAt != null && !force) {
      this.updateTimerDom();
      // v1.18: saved now and then while paused too, so a reload after a long pause with the app open is not taken
      // for hours away (the gym clock would lose the pause)
      if (Date.now() - (this.s.lastTick || 0) > 5000) this.persist();
      return;
    }
    const step = this.step;
    if (this.s.pausedAt == null && this.sided(step)) this.sideTick(step);
    if (this.isAutoSet(step)) {
      // once the edit panel has been opened the set waits for a Done tap, so typed numbers are not lost
      if (this.stepSeconds(step) - this.elapsedInStep() <= 0 && !this.s.fired && !this.s.manual && !modalOpen() && this.s.pausedAt == null) {
        this.s.fired = true;
        this.cue('setEnd');
        this.logSet({ auto: true });
        this.notifySetEnd(step);
        return;
      }
    }
    if (this.isCountdown(step) && this.waiting()) {
      // v1.5: the set-up clock runs down, then holds until Set-up done is tapped
      const g = this.holdAt(step);
      if (this.remainingInStep(step) <= g) {
        this.s.stepStart = this.now() - (this.stepSeconds(step) - g) * 1000;
        if (!this.s.waitSaid && this.s.pausedAt == null) {
          this.s.waitSaid = true; this.cue('end');
          this.say(this.steps[this.s.idx + 1].kind === 'set' ? 'Tap set-up done when you are ready.' : 'Tap ready when you are set.');
          if (document.hidden) this.showNotificationNow();
          this.renderStep();
        }
      }
      this.restKeeper();
      this.updateTimerDom();
      if (Date.now() - (this.s.lastTick || 0) > 5000) this.persist();
      return;
    }
    if (this.isCountdown(step) && this.s.pausedAt == null) {
      const rem = this.remainingInStep(step);
      const warnAt = this.rules.timing.restWarningSeconds;
      const lead = this.leadsIn();
      const ticks = this.settings.cues && this.settings.cues.warningTick;
      if (lead && this.isReady()) {
        // get-ready count: a tick on each of the last 3 seconds. v1.18: the full line (name, reps, weight) was said
        // when this countdown began, so here it is only the name and the reps again, and only if that was a while ago.
        if (!this.s.readySaid) {
          this.s.readySaid = true;
          const next = this.steps[this.s.idx + 1];
          if (next.kind === 'set' && (this.stepActive() >= 20 || this.s.confirmed)) this.say(this.readySpeech(next));
          this.renderStep();
        }
        const sec = Math.ceil(rem);
        if (ticks && sec <= warnAt && sec !== this.s.lastTickSec) { this.s.lastTickSec = sec; this.cue('tick'); }
      } else if (!lead && !this.s.warned && rem <= warnAt && rem > 0 && ticks && this.stepSeconds(step) > warnAt + 2) {
        this.s.warned = true; this.cue('warn');
      }
      if (rem <= 0 && !this.s.fired) {
        this.s.fired = true;
        this.cue(lead ? 'go' : 'end');
        if (document.hidden) this.showNotificationNow(); else this.cancelScheduledNotification();
        if (step.kind === 'set') this.logSet({ auto: true });
        else this.advance(this.s.toReady ? 'skip' : 'timer');   // v1.27.0: a rest cut short by Skip rest is still a skip
        return;
      }
    }
    this.updateTimerDom();
    if (Date.now() - (this.s.lastTick || 0) > 5000) this.persist();
  }

  // ---- navigation ----
  /** Everything that starts fresh with a step. v1.18: uses now() so a step entered while paused keeps its full time. */
  beginStep() {
    const t = this.now();
    const st = this.step;
    Object.assign(this.s, {
      stepStart: t, stepT0: t, stepPausedMs: 0, stepExt: 0, stepPlan: st ? (st.seconds || 0) : 0,
      warned: false, fired: false, readySaid: false, lastTickSec: null, manual: false, confirmed: false, waitSaid: false, tapAt: null, tapPaused: 0, toReady: false,
      sideAt: st && this.sided(st) ? this.sidePlan(st) : null, sidePhase: null, sideWarned: false
    });
  }
  goTo(idx) {
    this.s.idx = idx; this.editOpen = false; this.pendingRpe = null; this.typed = null;
    this.cancelScheduledNotification();
    dropStepToast();
    if (idx >= this.steps.length) { this.finish('complete'); return; }
    this.beginStep();
    this.renderStep();
    this.announce();
    this.persist();
    if (document.hidden) this.scheduleNotification();
  }
  /** v1.18: how the countdown before a set went, kept for that set's record (pacing.js reads set-up time from it). */
  noteLead(by) {
    const s = this.step;
    if (!s || !this.leadsIntoSet()) { this.s.leadObs = null; return; }
    this.s.leadObs = {
      idx: this.s.idx + 1, plan: this.s.stepPlan, setup: s.setupSeconds || 0, took: round1(this.stepActive()),
      paused: Math.round(this.pausedInStepMs() / 1000), by: this.s.confirmed && this.s.tapAt != null ? 'tap' : by,
      // tapPaused: the paused seconds inside tap (pacing.js counts only part of a long pause as set-up time)
      ...(this.s.tapAt != null ? { tap: this.s.tapAt, ...(this.s.tapPaused ? { tapPaused: this.s.tapPaused } : {}) } : {}), ...(this.s.stepExt ? { ext: this.s.stepExt } : {})
    };
  }
  advance(by) {
    const s = this.step;
    // a double tap on Set-up done must not also skip the rest it just kept
    if (!by && Date.now() - this.confirmedMs < 600) return;
    if (s && s.kind !== 'set') { s.done = true; s.actualSeconds = Math.round(this.stepActive()); }
    this.noteLead(by || 'skip');
    this.goTo(this.s.idx + 1);
  }
  /**
   * v1.27.0 (Cameron, Dec 2: "for skip rest functionality, make sure to start the 5sec pre set timer vs going straight
   * into workout"): Skip rest, or Start now on a set-up countdown, jumps to the get-ready count (rules.timing
   * getReadySeconds) instead of starting what comes next. In the get-ready count itself it starts at once.
   */
  canSkipToReady() {
    const t = this.rules.timing;
    return t.skipToReady !== false && this.leadsIn() && this.s.pausedAt == null && !this.isReady()
      && this.remainingInStep() > t.getReadySeconds + 0.5;
  }
  skipRest() {
    if (!this.canSkipToReady()) { this.advance(); return; }
    const g = this.rules.timing.getReadySeconds;
    const step = this.step;
    this.s.stepStart = this.now() - (this.stepSeconds(step) - g) * 1000;
    this.s.toReady = true; this.s.fired = false; this.s.warned = true; this.s.readySaid = false; this.s.lastTickSec = null;
    // the rest is over, so a note about it (It starts when the rest ends) goes too
    if (typeof document !== 'undefined') dropStepToast();
    this.cue('tap');
    this.renderStep(); this.persist();
    if (typeof document !== 'undefined' && document.hidden) this.scheduleNotification();
  }
  skip() {
    const s = this.step;
    const idx = this.s.idx;
    const before = { done: s.done, skipped: s.skipped, record: s.record };
    if (s.kind === 'set') { s.skipped = true; s.done = false; s.record = { ...this.baseRecord(s), done: false, skipped: true }; }
    else { s.skipped = true; s.done = true; }
    this.goTo(this.s.idx + 1);
    // v1.14: a skip by mistake comes back with one tap
    if (s.kind === 'set') toast(`Skipped ${s.name}`, 5000, { action: 'Undo', onAction: () => { if (this.s.idx !== idx + 1) return; Object.assign(s, before); if (before.record === undefined) delete s.record; this.goTo(idx); } });
  }
  /** v1.14: take back the set just logged (from the rest screen): back to that set, as it was before Done. */
  undoLast() {
    const idx = this.s.idx - 1;
    const p = this.steps[idx];
    if (!p || p.kind !== 'set' || !p.record || !p.record.done || !p.undo) return;
    const u = p.undo;
    if (u.prs != null) this.s.prs.length = u.prs;
    if (u.target !== undefined) { if (u.target) this.targets[p.exerciseId] = u.target; else delete this.targets[p.exerciseId]; }
    // v1.18: each later set is found by which set it is (Equipment taken and Trim move steps); one already done stays
    const find = key => {
      if (typeof key === 'number') { const o = this.steps[key]; return o && setKey(o) && o.exerciseId === p.exerciseId ? o : null; }   // kept by an older version
      return this.steps.find((o, i) => i > idx && setKey(o) === key) || null;
    };
    if (u.carried) u.carried.forEach(([k, t]) => { const o = find(k); if (o && !o.done) o.target = t; });
    // v1.18: and the set times, if this set had changed them
    if (u.paced) u.paced.forEach(([k, seconds, repSeconds, learned]) => { const o = find(k); if (!o || o.done) return; o.seconds = seconds; o.repSeconds = repSeconds; if (learned) o.learned = true; else delete o.learned; });
    if (u.nudged !== undefined && this.s.nudged) this.s.nudged[p.exerciseId] = u.nudged;
    p.done = false; p.skipped = false; delete p.record; delete p.pr; delete p.undo;
    hideToast();
    this.goTo(idx);
  }
  back() {
    if (this.s.idx === 0) return;
    const prev = this.steps[this.s.idx - 1];
    prev.done = false; prev.skipped = false;
    this.goTo(this.s.idx - 1);
  }
  pause() {
    if (this.s.pausedAt != null) return;
    this.s.pausedAt = Date.now(); this.cancelScheduledNotification(); if (this.keeper) this.keeper.pause(); this.renderStep(); this.persist();
  }
  unpause() {
    if (this.s.pausedAt == null) return;
    const away = Date.now() - this.s.pausedAt;
    this.s.pausedTotal += away; this.s.stepStart += away; this.s.stepPausedMs = (this.s.stepPausedMs || 0) + away; this.s.pausedAt = null;
    if (this.keeper) this.keeper.play();
    this.renderStep(); this.persist();
    if (document.hidden) this.scheduleNotification();   // Play on the lock screen
  }
  addSeconds(n) {
    const s = this.step; if (!s) return;
    // v1.18: on a step done one side at a time the extra seconds go to the side under way
    const a = this.s.sideAt;
    if (a && this.sided(s)) {
      const e = this.elapsedInStep();
      if (e < a.leftEnd) { a.leftEnd += n; a.rightStart += n; } else if (e < a.rightStart) a.rightStart += n;
      a.end += n;
    }
    // v1.18: on a timed set the extra seconds are for this pass only (setExtra); a rest or set-up simply runs longer
    if (!(s.kind === 'set' && s.auto && !s.holdSeconds)) s.seconds = (s.seconds || 0) + n;
    this.s.stepExt = (this.s.stepExt || 0) + n;
    this.s.fired = false; this.s.warned = false; this.s.waitSaid = false;
    if (this.s.readySaid && !this.isReady()) { this.s.readySaid = false; this.s.lastTickSec = null; this.renderStep(); }
    if (this.needsConfirm()) this.renderStep();
    this.updateTimerDom(); this.persist();
    if (document.hidden) this.scheduleNotification();
  }
  decide(doIt) {
    const s = this.step;
    s.done = true;
    // v1.27.0: from Do it on, the Extra is in the plan's time and the time left (projection)
    this.s.extraOn = !!doIt;
    if (doIt) { this.goTo(this.s.idx + 1); return; }
    let i = this.s.idx + 1;
    while (i < this.steps.length && this.steps[i].iftime) { this.steps[i].skipped = true; this.steps[i].done = this.steps[i].kind !== 'set'; i++; }
    this.goTo(i);
  }

  // ---- logging ----
  baseRecord(s) {
    return { exerciseId: s.exerciseId, name: s.name, setIndex: s.setIndex, round: s.round, ramp: s.ramp, baseline: s.baseline, retest: s.retest,
      holdSeconds: s.holdSeconds, perSide: s.perSide, repRange: s.repRange, target: { ...(s.target || {}) }, blockId: s.blockId, ...(s.amrap ? { amrap: true } : {}) };
  }
  readInputs() {
    const w = this.container.querySelector('#in-weight');
    const r = this.container.querySelector('#in-reps');
    const num = x => (x && x.value !== '' ? Number(x.value) : null);
    const prior = this.priorRecord(this.step);
    const h = this.container.querySelector('#in-height');   // v1.38.0: box jumps
    return { weight: num(w), reps: num(r), ...(h ? { height: num(h) } : {}), rpe: this.pendingRpe != null ? this.pendingRpe : (prior && prior.rpe != null ? prior.rpe : this.defaultRpe(this.step)) };
  }
  /** A live PR raises the lift's best for the rest of the session; returns the set's e1RM. */
  raiseBest(exerciseId, weight, reps, kinds) {
    const ex = this.plan.exercises[exerciseId];
    const bwAdd = ex && ex.equipment === 'weighted_bw' ? (this.settings.bodyweightLb || 0) : 0;
    const e = epley(weight + bwAdd, reps);   // v1.18.10: rounded to 5 lb, as everywhere
    if (!this.targets) return e;
    const t = this.targets[exerciseId] = { ...(this.targets[exerciseId] || {}) };
    if (kinds.includes('e1rm') && !(t.bestE1rm >= e)) t.bestE1rm = e;
    if (kinds.includes('weight') && !(t.bestWeight >= weight)) t.bestWeight = weight;
    return e;
  }
  /** What this set was logged as before he went Back onto it (null for a set not yet done, or skipped). */
  priorRecord(s) { return s && s.record && s.record.done && !s.record.skipped ? s.record : null; }
  /**
   * v1.18: the weight and reps a set screen shows, the numbers Done or its timer would log: typed in Edit and hidden,
   * else what it was logged with when he went Back onto it, else the target (the screen showed the target either way).
   */
  shownNumbers(s) {
    const prior = this.priorRecord(s);
    const ex = s ? this.plan.exercises[s.exerciseId] : null;
    const typed = s && s === this.step && this.typed && !impossibleNumber(this.typed, ex, { hold: !!s.holdSeconds }) ? this.typed : null;
    const pick = k => (typed && typed[k] != null ? typed[k] : (prior && prior[k] != null ? prior[k] : (s && s.target && s.target[k] != null ? s.target[k] : null)));
    return { weight: pick('weight'), reps: s && s.holdSeconds ? null : pick('reps'), ...(s && s.target && s.target.height != null ? { height: pick('height') } : {}) };
  }
  /** v1.18.1: what a set after the week-1 top set is worked out from ("90% of the top set"; the clean: its weight). */
  fromTopSet(exerciseId) {
    const share = trainingFractionFor(this.rules, exerciseId, this.plan.exercises[exerciseId]);
    return share === 1 ? 'the top set\'s weight' : `${Math.round(share * 100)}% of the top set`;
  }
  /** The effort button that is pre-selected for a set: the level its target falls in. */
  defaultRpe(s) {
    if (!s || s.rpeDefault == null) return null;
    const l = effortLevel(this.rules, s.rpeDefault);
    return l ? l.rpe : s.rpeDefault;
  }
  /** After a set's weight is known or corrected: carry it to the sets of that exercise still to come. */
  carryWeight(idx, s, weight, oldWeight) {
    if (weight == null) return;
    const ex = this.plan.exercises[s.exerciseId];
    if (s.baseline) {
      const inc = incrementFor(this.rules, s.exerciseId, ex);
      // v1.18.1 (rules R4 rule 9): the power clean trains at the top double's weight, not 90% of it
      const tw = snapLoad(this.rules, ex, roundTo(weight * trainingFractionFor(this.rules, s.exerciseId, ex), inc));
      this.steps.forEach((o, i) => { if (i > idx && o.exerciseId === s.exerciseId && o.fillFromBaseline && !o.done) { o.target = { ...(o.target || {}), weight: tw }; } });
      toast(`Training weight for today: ${fmtWeight(tw)} lb`);
    } else if (!s.ramp && weight !== oldWeight) {
      this.steps.forEach((o, i) => { if (i > idx && o.exerciseId === s.exerciseId && o.kind === 'set' && !o.ramp && !o.done && o.target && (o.target.weight === oldWeight || o.target.weight == null)) o.target = { ...o.target, weight }; });
    }
  }
  /** Correct a set that is already logged (from the rest screen). */
  /** v1.38.0: a box set higher or lower stays there for the sets still to come. */
  carryHeight(idx, height) {
    const id = this.steps[idx].exerciseId;
    this.steps.forEach((o, i) => { if (i > idx && o.kind === 'set' && o.exerciseId === id && !o.done && o.target && o.target.height != null) o.target = { ...o.target, height }; });
  }
  fixRecord(idx, patch) {
    const s = this.steps[idx]; if (!s || !s.record) return;
    const old = s.record.weight;
    Object.assign(s.record, patch);
    // v1.18: a set the timer logged counts once he picks its effort (rules R4, rule 1); new numbers alone leave the
    // effort a guess, so it stays marked
    s.record.edited = true; if ('rpe' in patch) delete s.record.unconfirmed; this.savedAt = Date.now();
    if (patch.height != null) this.carryHeight(idx, patch.height);
    if ('weight' in patch && patch.weight !== old) this.carryWeight(idx, s, patch.weight, old != null ? old : (s.target ? s.target.weight : null));
    this.persist();
  }
  logSet({ auto } = {}) {
    const s = this.step;
    // v1.15.1: when the edit panel is on screen (it opens by itself on a set with no weight), a set that ends on its
    // timer keeps what was typed there instead of logging the target (the typed weight used to be lost)
    const panel = this.container.querySelector('#edit-panel');
    const panelOpen = !!(panel && !panel.hidden);
    const ex = this.plan.exercises[s.exerciseId];
    // v1.18: so does a set whose numbers were typed and then hidden (the boxes stay in the page behind Hide)
    let typed = auto && (panelOpen || (this.typed && panel)) ? this.readInputs() : null;
    // v1.18: a number that cannot be right (reps below 0, part of a rep) typed there is not logged by the timer
    if (typed && impossibleNumber(typed, ex, { hold: !!s.holdSeconds })) typed = { ...typed, weight: null, reps: null };
    // v1.18: a set already logged once (he went Back onto it) keeps what was logged or corrected on its card when its
    // timer runs out again; it used to be logged a second time with the target numbers
    const prior = this.priorRecord(s);
    const planned = k => (prior && prior[k] != null ? prior[k] : (s.target ? s.target[k] : null));
    const v = auto ? { weight: typed && typed.weight != null ? typed.weight : planned('weight'), reps: s.holdSeconds || (typed && typed.reps != null ? typed.reps : planned('reps')), rpe: typed ? typed.rpe : (prior && prior.rpe != null ? prior.rpe : this.defaultRpe(s)) } : this.readInputs();
    if (s.holdSeconds && v.reps == null) v.reps = s.holdSeconds;
    // v1.18: refused on Done, with the sheet left open to fix it
    const bad = auto ? '' : impossibleNumber(v, ex, { hold: !!s.holdSeconds });
    if (bad) { toast(bad); haptic('warn'); this.openEdit(); return; }
    const needsWeight = ex && ex.equipment !== 'bodyweight' && !s.holdSeconds;
    if (needsWeight && v.weight == null && !auto && !this.isAutoSet(s)) { toast('Enter the weight you used'); this.openEdit(); return; }
    if (v.reps == null && !auto && !s.holdSeconds) { toast('Enter reps'); this.openEdit(); return; }
    // v1.16: a number that looks wrong waits for a second Done (Cameron: flag it, don't let a typo move the plan).
    // Sets that log themselves are checked on the review screen instead.
    let numberOk = false;
    if (!auto) {
      const f = numberFlag({ ramp: s.ramp, holdSeconds: s.holdSeconds, target: s.target, repRange: s.repRange, weight: v.weight, reps: v.reps, done: true }, ex, this.rules);
      const key = `${this.s.idx}:${v.weight}:${v.reps}`;
      if (f && this.flag && this.flag.key === key) numberOk = true;
      else if (f) {
        this.flag = { key, idx: this.s.idx, text: f.text, weight: v.weight, reps: v.reps };
        haptic('warn');
        this.editOpen = true; this.s.manual = true; this.renderStep();
        return;
      }
    }
    this.flag = null;
    // v1.14: what Undo needs to put back (PR list, the in-session best, weights carried to later sets)
    s.undo = { prs: this.s.prs.length, target: this.targets[s.exerciseId] ? { ...this.targets[s.exerciseId] } : null, carried: this.steps.filter((o, i) => i > this.s.idx && o.exerciseId === s.exerciseId && setKey(o)).map(o => [setKey(o), o.target ? { ...o.target } : o.target]) };
    s.done = true; s.skipped = false; s.actualSeconds = Math.round(this.stepActive());
    s.record = { ...this.baseRecord(s), weight: v.weight, reps: v.reps, rpe: v.rpe, done: true, skipped: false, at: new Date().toISOString() };
    // v1.38.0: the box he jumped: typed on the set, or logged before (he went Back), or the target
    if (s.target && s.target.height != null) {
      const typedH = auto ? typed && typed.height : (panelOpen || this.typed ? v.height : null);
      s.record.height = typedH > 0 ? typedH : (prior && prior.height != null ? prior.height : s.target.height);
      this.carryHeight(this.s.idx, s.record.height);
    }
    if (numberOk) s.record.numberOk = true;
    if (prior && prior.weight === v.weight && prior.reps === v.reps) {
      if (prior.numberOk) s.record.numberOk = true;
      if (prior.edited) s.record.edited = true;
    }
    // v1.18: a set that ended on its own timer with no effort picked is logged as planned (target weight, target
    // reps, the usual effort). Nobody confirmed that, so it is marked: the last-set card and Review show it. What he
    // had already confirmed for this set (before going Back onto it) stays confirmed.
    if (auto && !s.holdSeconds && !s.ramp && this.pendingRpe == null && !(prior && !prior.unconfirmed)) s.record.unconfirmed = true;
    // v1.18: how long the set took against its timer, and how the countdown before it went (pacing.js). A set whose
    // numbers were typed while its clock ran says nothing about pace.
    if (s.auto && !s.ramp && !s.baseline && !s.retest && !s.holdSeconds && !s.amrap) {
      // a pause still under way when Done is tapped counts like one he resumed from (the same set read two ways)
      const pausedMs = this.pausedInStepMs();
      s.record.secs = {
        plan: this.s.stepPlan, took: round1(this.stepActive()), by: auto ? 'timer' : (panelOpen || this.s.manual ? 'manual' : 'done'),
        ...(this.s.stepExt ? { ext: this.s.stepExt } : {}), ...(pausedMs >= 1000 ? { paused: Math.round(pausedMs / 1000) } : {})
      };
    }
    if (this.s.leadObs && this.s.leadObs.idx === this.s.idx) { const { idx: _i, ...lead } = this.s.leadObs; s.record.lead = lead; }
    this.s.leadObs = null;

    // live PR check (work sets only; baseline/retest top sets count too, ramp-ups do not)
    let gotPr = false;
    if (!s.ramp && !s.holdSeconds && ex && v.weight != null && v.reps) {
      const bwAdd = ex.equipment === 'weighted_bw' ? (this.settings.bodyweightLb || 0) : 0;
      const kinds = checkPR(this.targets[s.exerciseId], v.weight, v.reps, bwAdd);
      if (kinds.length) {
        gotPr = true;
        s.record.pr = kinds; s.pr = kinds;
        this.s.prs.push({ exerciseId: s.exerciseId, name: s.name, kinds, weight: v.weight, reps: v.reps });
        // keep the in-session best so a second PR in the same session is measured against it
        const e = this.raiseBest(s.exerciseId, v.weight, v.reps, kinds);
        this.cue('pr');
        toast(kinds.includes('e1rm') ? `PR: ${s.name} e1RM ${e} lb` : `PR: heaviest ${s.name} ${fmtWeight(v.weight)} lb`, 3000);
      }
    }

    const carried = s.baseline || (s.target && v.weight !== s.target.weight);
    if (carried) this.carryWeight(this.s.idx, s, v.weight, s.target ? s.target.weight : null);
    const note = this.adaptPace(s) || this.slowNudge(s, ex, auto);
    this.goTo(this.s.idx + 1);
    if (note && !gotPr && !(s.baseline && carried)) toast(note, 5000);
  }

  /**
   * v1.21.0 (Cameron, Nov 25: "for workout where slowing down or focusing on eccentric is important specifically note
   * this. Highlight i should take full time to complete set"): Done tapped well before the timer on a lift marked slow
   * in plan.json says so, once per lift per session ('' otherwise). Early is pacing's test: at least
   * max(earlySeconds, earlyFraction x the set's time) left.
   */
  slowNudge(s, ex, auto) {
    if (auto || !ex || !ex.slow || s.ramp || s.holdSeconds || !s.record || !s.record.secs) return '';
    const p = this.rules.pacing || {};
    const plan = s.record.secs.plan || 0;
    const left = plan - (s.record.secs.took || 0);
    if (!(plan > 0) || left < Math.max(p.earlySeconds || 5, (p.earlyFraction || 0.15) * plan)) return '';
    const told = this.s.slowTold = this.s.slowTold || {};
    if (told[s.exerciseId]) return '';
    told[s.exerciseId] = true;
    return `${s.name} is a slow lift: ${ex.slow}. Use the whole timer on the next set.`;
  }

  /**
   * v1.18 (Cameron: "confirm you are dynamically updating time if I consistently end early or pause"): after each
   * logged set, ask pacing.js what the saved sessions plus this one say about the exercise. When a streak completes,
   * the sets of it still to come in this session get the new time. Returns a line to show, or ''.
   */
  adaptPace(s) {
    if (this.settings.adaptTiming === false || !s.record || !s.record.secs) return '';
    const id = s.exerciseId;
    const ex = this.plan.exercises[id];
    if (!ex) return '';
    const mine = this.steps.filter(x => x.kind === 'set' && x.record && x.record.done).map(x => x.record);
    const e = learnPacing({ sessions: this.history, plan: this.plan, rules: this.rules, settings: this.settings, extra: mine })[id] || {};
    const paced = [];
    let change = null;
    this.steps.forEach((o, i) => {
      if (i <= this.s.idx || o.kind !== 'set' || o.exerciseId !== id || !o.auto || o.ramp || o.holdSeconds || o.done || o.skipped) return;
      const tm = setTiming(this.rules, ex, o.target && o.target.reps, o.perSide, e);
      if (tm.seconds === o.seconds) return;
      paced.push([setKey(o), o.seconds, o.repSeconds, !!o.learned]);
      change = change || { from: o.seconds, to: tm.seconds };
      o.seconds = tm.seconds; o.repSeconds = tm.repSeconds;
      if (tm.learned) o.learned = true; else delete o.learned;
    });
    const nudged = this.s.nudged = this.s.nudged || {};
    if (nudged[id] == null) {
      if (!this.basePacing) this.basePacing = learnPacing({ sessions: this.history, plan: this.plan, rules: this.rules, settings: this.settings });
      nudged[id] = (this.basePacing[id] && this.basePacing[id].nudge) || 0;
    }
    if (s.undo) { s.undo.paced = paced; s.undo.nudged = nudged[id]; }
    const more = (e.nudge || 0) > nudged[id];
    nudged[id] = e.nudge || 0;
    if (change) return `${s.name}: sets now get ${change.to} s (was ${change.from} s), to match your pace`;
    if (more && (ex.keepTempo || ex.slow)) return `${s.name}: you keep finishing early. ${ex.keepTempo || `It is a slow lift: ${ex.slow}.`}`;
    return '';
  }

  // ---- trim ----
  /** v1.28.0: is there anything left that can be cut (2 min or more)? Worked out once a step. */
  canShorten() {
    const key = `${this.s.idx}|${this.steps.length}`;
    if (this._shortKey !== key) {
      this._shortKey = key;
      try {
        const env = { steps: this.steps, fromIdx: this.s.idx, rules: this.rules, plan: this.plan };
        const all = Object.fromEntries(cutChoices(env).map(c => [c.id, c.kind === 'rounds' ? c.levels[c.levels.length - 1].value : c.levels[0].value]));
        this._shortOk = applyCuts({ ...env, cuts: all }).savedSeconds >= 120;
      } catch (e) { this._shortOk = false; }
    }
    return this._shortOk;
  }
  /**
   * Seconds past the plan or, for a workout planned inside the session cap, past the cap. v1.18: a workout planned
   * longer than the cap is not over it from the first minute.
   */
  overBy(p = this.projection()) {
    return Math.max(p.deltaSeconds, this.s.timeline.plannedSeconds <= (this.plan.sessionCapMinutes || 60) * 60 ? p.overCapSeconds : 0);
  }
  /**
   * v1.39.0: what the trim sheet works from: the workout from here with nothing cut (after a trim, as Undo trim would
   * make it), what can be cut from it (choices), what is cut already (cuts) and the time left with any set of cuts.
   */
  trimBase() {
    const back = this.s.untrim ? this.untrimPlan() : null;
    const steps = back ? back.steps : this.steps;
    const env = { steps, fromIdx: this.s.idx, rules: this.rules, plan: this.plan };
    const choices = cutChoices(env);
    const extraOn = !!this.s.extraOn;
    // the step under way can't be cut; a rest that a trim made shorter gets its time back with the other rests
    const nowSeconds = Math.max(0, this.projection().remaining - remainingSeconds(this.steps, this.s.idx + 1, extraOn));
    const current = back && back.current != null && choices.some(c => c.id === 'rests') ? back.current : null;
    const gain = current != null ? current - this.step.seconds : 0;
    const extraLeft = extraOn ? steps.reduce((a, s, i) => a + (i > this.s.idx && s.iftime && !s.done && !s.skipped ? s.seconds || 0 : 0), 0) : 0;
    const has = back ? cutsBetween({ full: steps, now: this.steps, fromIdx: this.s.idx, rules: this.rules, plan: this.plan }) : {};
    const cuts = Object.fromEntries(Object.entries(has).filter(([id]) => choices.some(c => c.id === id)));
    return { env, choices, cuts, current, nowSeconds, secondsWith: c => nowSeconds + (c.rests ? 0 : gain) + extraLeft + applyCuts({ ...env, cuts: c }).remainingSeconds };
  }
  /**
   * v1.39.0 (Cameron, Dec 23: "today i want to cut engine, i should have that option and then it shows how much that
   * saves"): Trim, from the menu or the scissors by the clock. He ticks what to cut from here, each part with the
   * minutes it saves; what is cut already is ticked, so unticking it puts it back. Under the list, the times he could
   * finish in tick the cuts for him (Back on plan first when he is behind).
   */
  openTrim() {
    const b = this.trimBase();
    if (!b.choices.length) {
      showModal(el('div', { id: 'trim-sheet' }, [el('h2', {}, 'What do you want to cut?'),
        el('p', {}, 'Nothing left to cut from here.'),
        el('div', { class: 'btn-row' }, [el('button', { class: 'btn ghost', onclick: () => closeModal() }, 'Close')])]));
      return;
    }
    const p = this.projection();
    const over = this.overBy(p);
    const presets = timePresets(shortOptions({ ...b.env, nowSeconds: b.nowSeconds }), b.secondsWith({}));
    if (over >= 60) {
      const fit = shortenToFit({ ...b.env, budgetSeconds: p.remaining - over - b.nowSeconds });
      if (fit.fits) presets.unshift({ key: 'plan', label: `Back on plan · ${fmtMinutes(b.secondsWith(fit.cuts))}`, cuts: fit.cuts });
    }
    openTrimSheet({ choices: b.choices, cuts: b.cuts, presets, secondsWith: b.secondsWith, left: true,
      finishAt: seconds => Date.now() + Math.max(0, seconds) * 1000, onApply: cuts => this.trimTo(cuts) });
  }
  /**
   * v1.39.0: make these cuts, and only these, the workout from here on ({} = put everything back). Undo on the toast
   * goes back to the cuts before.
   */
  trimTo(cuts) {
    if (!Object.keys(cuts).length) { if (this.s.untrim) this.untrim(); return; }
    this.keepUntrim();
    const u = this.s.untrim;
    const b = this.trimBase();
    const was = this.projection();
    const leadsTo = this.steps[this.s.idx + 1];
    const res = applyCuts({ ...b.env, cuts });
    if (!cuts.rests && b.current != null) { const st = res.steps[this.s.idx]; st.seconds = b.current; delete st.trimmed; this.s.stepPlan = b.current; }
    this.s.timeline.steps = res.steps;
    const left = this.projection().remaining;
    const saved = Math.round(was.remaining - left);
    // the plan gets shorter by what the cuts saved past the minutes he was behind (behind by less than that is on time
    // again); what he puts back is added to it
    this.s.timeline.plannedSeconds = Math.max(0, this.s.timeline.plannedSeconds - (saved < 0 ? saved : Math.max(0, saved - Math.max(0, was.deltaSeconds))));
    this.noteTrims();
    this._shortKey = null; this._untrimKey = null;
    // the set-up under way led into a part that is gone now: on to what comes next
    const here = this.step;
    if (here.kind === 'transition' && leadsTo && !res.steps.some(s => s.uid === leadsTo.uid)) { here.done = true; here.skipped = true; this.goTo(this.s.idx + 1); } else { this.renderStep(); this.persist(); }
    // v1.35.0 (Cameron, Dec 14: "I accidentally pressed trim and couldnt undo"): Undo on the toast, and the scissors,
    // the trim sheet and the menu offer it for as long as anything cut is still ahead
    if (typeof document === 'undefined' || this.s.status !== 'running') return;
    const minutes = Math.round(was.remaining / 60) - Math.round(left / 60);   // the change he sees by the clock
    toast(!minutes ? 'Workout updated' : minutes > 0 ? `Trimmed ${minutes} min` : `Put back ${-minutes} min`, 6000, { action: 'Undo', onAction: () => (Object.keys(b.cuts).length ? this.trimTo(b.cuts) : this.untrim()) });
  }
  /** The record's trim lines and short version, from what the workout has now against what it had before the first trim. */
  noteTrims() {
    const u = this.s.untrim;
    const lines = cutLinesBetween(u.steps, this.steps);
    const minutes = Math.round(this.s.timeline.plannedSeconds / 60);
    this.s.trims = [...this.s.trims.slice(0, u.trims || 0), ...lines];
    if (lines.some(n => !/^(Shorter rests|Extra left out)/.test(n))) this.s.short = { minutes, fullSeconds: (this.s.short && this.s.short.fullSeconds) || u.plannedSeconds, when: 'during' };
    else this.s.short = u.short ? { ...u.short } : null;
  }

  // ---- v1.35.0: Undo trim ----
  /**
   * Before the first trim, keep the steps as they are (once: Undo goes back to the workout before any trim). Every
   * step carries a uid from buildTimeline; trims copy steps, so the uid is how Undo finds them again.
   */
  keepUntrim() {
    if (this.s.untrim) return;
    let next = Math.max(-1, ...this.steps.map(st => (st.uid != null ? st.uid : -1))) + 1;
    this.steps.forEach(st => { if (st.uid == null) st.uid = next++; });
    this.s.untrim = { steps: this.steps.map(st => { const c = { ...st }; delete c.record; return c; }),
      plannedSeconds: this.s.timeline.plannedSeconds, trims: this.s.trims.length, short: this.s.short ? { ...this.s.short } : null };
  }
  /**
   * What Undo trim would make of the workout from here, without changing it: the steps still ahead get back the time,
   * names and counts they had, and each step the trim cut goes back in front of the step that followed it, while that
   * one is still ahead (a cut finisher round he has already gone past stays out). Returns null when nothing would
   * change, else { steps, addSeconds, current (the rest under way's full time, or null), all (everything cut is back),
   * put (sets and other steps put back) }.
   */
  untrimPlan() {
    const u = this.s.untrim;
    if (!u || !Array.isArray(u.steps)) return null;
    const i = this.s.idx;
    const cur = this.steps;
    const head = cur.slice(0, i + 1);
    const tail = cur.slice(i + 1).map(st => ({ ...st }));
    const was = new Map(u.steps.filter(w => w.uid != null).map(w => [w.uid, w]));
    const pos = new Map();
    cur.forEach((st, k) => { if (st.uid != null) pos.set(st.uid, k); });
    let addSeconds = 0, changed = false, current = null;
    // the rest under way gets its time back too (not in its get-ready count: Skip rest has already ended it)
    const now = cur[i];
    const nowWas = now && now.uid != null ? was.get(now.uid) : null;
    if (now && nowWas && now.trimmed && now.kind === 'rest' && !now.done && !this.s.toReady && (nowWas.seconds || 0) > (now.seconds || 0)) {
      current = nowWas.seconds; addSeconds += nowWas.seconds - now.seconds; changed = true;
    }
    for (const st of tail) {
      const w = st.uid != null ? was.get(st.uid) : null;
      if (!w) continue;
      if (st.trimmed && (w.seconds || 0) > (st.seconds || 0)) { addSeconds += st.iftime ? 0 : w.seconds - st.seconds; st.seconds = w.seconds; changed = true; }
      if (st.trimmed) delete st.trimmed;
      if (st.kind !== 'transition' && w.name && st.name !== w.name) { st.name = w.name; changed = true; }
      // v1.39.0: a set-up out of a part that was cut went to the block before it
      if (st.kind === 'transition' && w.blockId !== st.blockId) { Object.assign(st, { blockId: w.blockId, blockName: w.blockName, blockType: w.blockType }); changed = true; }
      if (w.setCount !== st.setCount || w.roundCount !== st.roundCount) { st.setCount = w.setCount; st.roundCount = w.roundCount; changed = true; }
    }
    // the cut steps, grouped by the step that followed them when they were cut
    const before = new Map();
    let group = [], end = [], dropped = 0;
    for (const w of u.steps) {
      if (w.uid != null && pos.has(w.uid)) {
        if (group.length) { if (pos.get(w.uid) > i) before.set(w.uid, group); else dropped += group.filter(x => !x.lead).length; }
        group = [];
      } else if (!w.done && !w.skipped) group.push({ ...w });
    }
    end = group;
    const out = [];
    for (const st of tail) {
      const g = st.uid != null ? before.get(st.uid) : null;
      if (g) {
        // in front of that step's own set-up count, which leads into it
        let k = out.length;
        while (k > 0 && out[k - 1].lead && !out[k - 1].done) k--;
        out.splice(k, 0, ...g);
      }
      out.push(st);
    }
    out.push(...end);
    const added = [...before.values(), end].flat();
    added.forEach(st => { addSeconds += st.iftime ? 0 : (st.seconds || 0); });
    if (!added.length && !changed) return null;
    // v1.39.0: the set, rest or minute under way (and those done) of a part that comes back get their counts back too:
    // "set 1 of 3", "Min 4 of 12"
    head.forEach((st, k) => {
      const w = st.uid != null ? was.get(st.uid) : null;
      if (w && (w.setCount !== st.setCount || w.roundCount !== st.roundCount) && added.some(x => x.blockId === st.blockId && (st.kind !== 'set' || st.blockType === 'finisher' || x.exerciseId === st.exerciseId))) head[k] = { ...st, name: w.name || st.name, setCount: w.setCount, roundCount: w.roundCount };
    });
    const steps = [...head, ...out];
    return { steps, addSeconds, current, all: dropped === 0, put: added.filter(x => !x.lead).length };
  }
  /** Is there a trim to undo from here? Worked out once a step, as canShorten. */
  canUntrim() {
    if (!this.s.untrim) return false;
    const key = `${this.s.idx}|${this.steps.length}`;
    if (this._untrimKey !== key) {
      this._untrimKey = key;
      try { this._untrimOk = !!this.untrimPlan(); } catch (e) { this._untrimOk = false; }
    }
    return this._untrimOk;
  }
  /** Undo trim: back to the workout as it was before the trim, for everything still ahead. */
  untrim() {
    const plan = this.untrimPlan();
    const u = this.s.untrim;
    if (!plan || !u) {
      if (typeof document !== 'undefined') toast('Nothing left to undo: what the trim cut is behind you.', 3500);
      return false;
    }
    plan.steps.forEach((st, k) => { st.idx = k; });
    if (plan.current != null) { const st = plan.steps[this.s.idx]; st.seconds = plan.current; delete st.trimmed; this.s.stepPlan = plan.current; }
    this.s.timeline.steps = plan.steps;
    this.s.timeline.plannedSeconds = u.plannedSeconds;
    if (plan.all) {
      // all of it is back: the workout is the full one again, and the record says nothing was cut
      this.s.trims = this.s.trims.slice(0, u.trims || 0);
      this.s.short = u.short ? { ...u.short } : null;
    } else {
      // part of it was already behind him: that part stays cut, and the record says which (v1.39.0)
      this.noteTrims();
    }
    this.s.untrim = null;
    this._shortKey = null; this._untrimKey = null;
    this.renderStep(); this.persist();
    if (typeof document !== 'undefined') toast(`Back to the full workout (${fmtMinutes(this.projection().remaining)} left)`, 4000);
    return true;
  }

  // ---- equipment taken: do something else now (v1.5 a later block; v1.18 also inside a finisher; v1.28.1 everywhere) ----
  blockSetNames(blockId) {
    return [...new Set(this.steps.filter(st => st.blockId === blockId && st.kind === 'set').map(st => st.name))];
  }
  /** The Equipment taken sheet's name for a block: "Block C", "the finisher", "Engine (functional room)". */
  swapBlockName(blockId) {
    const first = this.steps.find(st => st.blockId === blockId);
    if (!first) return blockId;
    if (/^[A-Z]$/.test(first.blockName)) return 'Block ' + first.blockName;
    return first.blockType === 'finisher' ? 'the finisher' : (first.blockName || blockId);
  }
  blockTitle(blockId) {
    const names = this.blockSetNames(blockId);
    const name = this.swapBlockName(blockId).replace(/^the f/, 'F');
    return names.length ? `${name}: ${names.join(', ')}` : name;
  }
  /**
   * What can be done now instead of the set coming up, from any countdown into a set.
   * v1.5: a later block that has not been started. v1.18 (Cameron: "I don't see equipment taken on the standing calf
   * raise finisher"): inside a finisher, another exercise of this round first, or this exercise after the last round.
   * v1.28.1 (Cameron, Dec 7: "I dont always see option for (excersise taken) move to next and come back"; that night
   * the leg curl came 6 min after his first split squat set and that rest had no Equipment taken): it was offered only
   * in front of a block or inside a finisher. Now also inside a superset (the other lift first, or this lift after
   * the other lift's sets) and in a block that is under way (a later block now, the rest of this block right after
   * it), and the Engine when it is the next block.
   */
  /** The swaps open from the countdown at `at` (this one by default) into the set after it. */
  swapChoices(at = this.s.idx) {
    if (!this.leadsIntoSet(at)) return [];
    const n = at + 1;
    const cur = this.steps[n];
    const out = [];
    const open = st => st.kind === 'set' && st.blockId === cur.blockId && !st.done && !st.skipped;
    if (cur.blockType === 'finisher' && cur.exerciseId) {
      const seen = new Set([cur.exerciseId]);
      for (let i = n + 1; i < this.steps.length; i++) {
        const st = this.steps[i];
        if (st.blockId !== cur.blockId || st.kind === 'rest' || (st.kind === 'transition' && !st.lead)) break;   // the round ends here
        if (!open(st) || seen.has(st.exerciseId)) continue;
        seen.add(st.exerciseId);
        out.push({ kind: 'first', idx: i, title: `Do ${st.name} first`, sub: `${cur.name} comes right after it` });
      }
      const mine = this.steps.filter((st, i) => i >= n && open(st) && st.exerciseId === cur.exerciseId);
      const others = this.steps.some((st, i) => i > n && open(st) && st.exerciseId !== cur.exerciseId);
      if (others) out.push({ kind: 'later', exerciseId: cur.exerciseId, title: `Do ${cur.name} after the last round`, sub: mine.length === 1 ? 'This set moves to the end of the finisher' : `Its ${mine.length} sets move to the end of the finisher` });
    } else if (cur.blockType === 'superset' && cur.exerciseId && !this.steps.some((st, i) => i >= n && st.blockId === cur.blockId && st.kind === 'set' && st.ramp)) {
      // v1.28.1: the other lift's next set first (it is in this round, or the next round when this is the second lift)
      for (let i = n + 1; i < this.steps.length; i++) {
        const st = this.steps[i];
        if (st.blockId !== cur.blockId || (st.kind === 'set' && st.exerciseId === cur.exerciseId)) break;
        if (!open(st)) continue;
        out.push({ kind: 'first', idx: i, title: `Do ${st.name} first`, sub: `${cur.name} comes right after it` });
        break;
      }
      const mine = this.steps.filter((st, i) => i >= n && open(st) && st.exerciseId === cur.exerciseId);
      const others = this.steps.filter((st, i) => i > n && open(st) && st.exerciseId !== cur.exerciseId);
      if (others.length) {
        const after = [...new Set(others.map(st => st.name))].join(' and ');
        const where = this.swapBlockName(cur.blockId);
        out.push({ kind: 'later', exerciseId: cur.exerciseId, title: `Do ${cur.name} after the ${after} sets`, sub: mine.length === 1 ? `This set moves to the end of ${where}` : `Its ${mine.length} sets move to the end of ${where}` });
      }
    }
    let curEnd = n; while (curEnd < this.steps.length && this.steps[curEnd].blockId === cur.blockId) curEnd++;
    // v1.28.1: from inside a block that is under way too; what is left of it comes right after the one picked
    const underWay = this.steps[at].blockId === cur.blockId;
    const names = this.blockSetNames(cur.blockId);
    const where = this.swapBlockName(cur.blockId);
    const sub = underWay ? `The rest of ${where} comes right after it`
      : (names.length > 2 ? `${where.replace(/^the f/, 'The f')} moves to right after it` : `${names.join(' and ')} ${names.length > 1 ? 'move' : 'moves'} to right after it`);
    const seenBlocks = new Set([cur.blockId]);
    for (let i = n; i < this.steps.length; i++) {
      const st = this.steps[i];
      if (seenBlocks.has(st.blockId)) continue;
      seenBlocks.add(st.blockId);
      // the Engine only when it is next: going to it and back is "move to the next thing and come back"
      const engine = st.blockType === 'emom' && i === curEnd;
      if (!(['straight', 'superset', 'finisher'].includes(st.blockType) || engine) || st.iftime) continue;
      let to = i; while (to < this.steps.length && this.steps[to].blockId === st.blockId) to++;
      const part = this.steps.slice(i, to);
      if (!(part[0].kind === 'set' || (engine && part[0].kind === 'timed')) || part.some(x => x.done || x.skipped)) continue;
      out.push({ kind: 'block', blockId: st.blockId, from: i, to, title: this.blockTitle(st.blockId), sub });
    }
    return out;
  }
  /**
   * v1.28.1: the sheet opens from the countdown into the set, or from the set itself before it is logged (sets on
   * dumbbells, machines and cables start on their own since v1.21.0, so he is often already in the set when he gets
   * to the station). From the set, a pick steps back to its countdown first; Cancel leaves the set running.
   */
  swapAt() {
    const s = this.step;
    if (s && s.kind === 'set' && !s.done && this.s.idx > 0 && this.leadsIntoSet(this.s.idx - 1)) return this.s.idx - 1;
    return this.s.idx;
  }
  openSwap(at = this.swapAt()) {
    const choices = this.swapChoices(at);
    if (!choices.length) { toast('Nothing later in this session to swap with'); return; }
    const pick = c => {
      closeModal();
      if (at !== this.s.idx) { if (at !== this.s.idx - 1) return; this.back(); }
      this.doSwap(c);
    };
    showModal(el('div', {}, [
      el('h2', {}, 'Equipment taken?'),
      el('p', { class: 'muted' }, 'Pick what to do now.'),
      el('div', { class: 'menu' }, choices.map(c => el('button', { class: 'menu-item swap-choice', 'data-kind': c.kind, onclick: () => pick(c) }, [icon('skip'), el('span', { class: 'swap-text' }, [el('b', {}, c.title), c.sub ? el('small', {}, c.sub) : null])]))),
      el('button', { class: 'btn ghost', onclick: () => closeModal() }, 'Cancel')
    ]));
  }
  /**
   * v1.28.1: a superset's sets from `n` on, in the order `arrange` gives, with the rests made again from the plan's:
   * the other lift comes after the rest its lift has in the plan, the same lift again after a round's rest (both
   * rests: 30 + 75 s on the RDL and calf raise). A set keeps the timed step that follows it (the dead hang after the
   * last pull-up set).
   */
  supersetOrder(steps, n, bid, arrange) {
    let last = -1;
    steps.forEach((x, i) => { if (i >= n && x.blockId === bid && (x.kind === 'set' || x.kind === 'timed')) last = i; });
    if (last < n) return null;
    const units = [];
    for (let i = n; i <= last; i++) {
      const x = steps[i];
      if (x.kind === 'set') units.push([x]);
      else if (x.kind === 'timed' && units.length) units[units.length - 1].push(x);
    }
    const base = x => Math.max(0, (x.seconds || 0) - (x.setupSeconds || 0));
    const restAfter = {};
    steps.forEach((x, i) => {
      if (x.blockId !== bid || x.kind !== 'set' || x.ramp || !x.exerciseId || restAfter[x.exerciseId] != null) return;
      let j = i + 1; while (steps[j] && steps[j].blockId === bid && steps[j].kind === 'timed') j++;
      const r = steps[j];
      if (r && r.blockId === bid && r.kind === 'rest' && !r.lead) restAfter[x.exerciseId] = base(r);
    });
    const rests = Object.values(restAfter);
    const round = rests.reduce((a, b) => a + b, 0) || 120;
    const gap = (a, b) => (a === b ? round : (restAfter[a] != null ? restAfter[a] : Math.round(round / 2)));
    const tpl = steps.find(x => x.blockId === bid) || {};
    const ordered = arrange(units);
    if (!ordered) return null;
    // the rest under way, when it is this block's, becomes the rest from the last set done to the new first one
    const now = steps[n - 1];
    let prev = null;
    for (let i = n - 2; i >= 0 && !prev; i--) if (steps[i].blockId === bid && steps[i].kind === 'set' && !steps[i].ramp) prev = steps[i];
    if (now && now.kind === 'rest' && !now.lead && now.blockId === bid && prev) {
      now.seconds = gap(prev.exerciseId, ordered[0][0].exerciseId);
      now.setupSeconds = 0; now.setupFor = null; now.setupExercise = null;
    }
    const seg = [];
    ordered.forEach((u, k) => {
      if (k) seg.push({ ...blankStep(), kind: 'rest', blockId: bid, blockName: tpl.blockName, blockType: tpl.blockType, name: 'Rest', seconds: gap(ordered[k - 1][0].exerciseId, u[0].exerciseId), countdown: true, trimKind: 'rest', protectedBlock: !!tpl.protectedBlock });
      seg.push(...u);
    });
    return [...steps.slice(0, n), ...seg, ...steps.slice(last + 1)];
  }
  doSwap(c) {
    const steps = this.steps;
    const at = this.s.idx;
    const n = at + 1;
    const cur = steps[n];
    if (!cur || cur.kind !== 'set') return;
    const before = JSON.parse(JSON.stringify(steps));     // Undo puts the session back exactly as it was
    let order;
    let label;
    if (c.kind === 'first' && cur.blockType === 'superset') {
      const pick = steps[c.idx];
      if (!pick || pick.kind !== 'set' || pick.done) return;
      order = this.supersetOrder(steps, n, cur.blockId, units => {
        const k = units.findIndex(u => u[0] === pick);
        return k > 0 ? [units[k], ...units.filter((u, i) => i !== k)] : null;
      });
      if (!order) return;
      label = `${pick.name} first`;
    } else if (c.kind === 'later' && cur.blockType === 'superset') {
      const moves = u => u[0].exerciseId === c.exerciseId && !u[0].done && !u[0].skipped && !u[0].ramp;
      order = this.supersetOrder(steps, n, cur.blockId, units => (units.some(moves) && units.some(u => !moves(u)) ? [...units.filter(u => !moves(u)), ...units.filter(moves)] : null));
      if (!order) return;
      label = `${cur.name} after the other sets`;
    } else if (c.kind === 'first') {
      const pick = steps[c.idx];
      if (!pick || pick.kind !== 'set' || pick.done) return;
      order = steps.filter(x => x !== pick);
      order.splice(order.indexOf(cur), 0, pick);
      label = `${pick.name} first`;
    } else if (c.kind === 'later') {
      const moved = steps.filter((x, i) => i >= n && x.kind === 'set' && x.blockId === cur.blockId && x.exerciseId === c.exerciseId && !x.done && !x.skipped);
      order = steps.filter(x => !moved.includes(x));
      let end = -1;
      order.forEach((x, i) => { if (i >= at && x.blockId === cur.blockId && x.kind === 'set') end = i; });
      if (!moved.length || end < 0) return;
      // between its sets it gets the finisher's round rest
      const rr = steps.find(x => x.blockId === cur.blockId && x.kind === 'rest' && x.trimKind === 'finisherRound');
      const restSeconds = rr ? Math.max(15, rr.seconds - (rr.setupSeconds || 0)) : 45;
      const add = [];
      moved.forEach((m, k) => {
        if (k > 0) add.push({ ...blankStep(), kind: 'rest', blockId: m.blockId, blockName: m.blockName, blockType: m.blockType, name: 'Rest', seconds: restSeconds, countdown: true, trimKind: 'rest', round: m.round, roundCount: m.roundCount, protectedBlock: m.protectedBlock });
        add.push(m);
      });
      order.splice(end + 1, 0, ...add);
      label = `${cur.name} after the last round`;
    } else {
      let xEnd = n; while (xEnd < steps.length && steps[xEnd].blockId === cur.blockId) xEnd++;
      if (c.from < xEnd) return;
      order = [...steps.slice(0, n), ...steps.slice(c.from, c.to), ...steps.slice(n, xEnd), ...steps.slice(xEnd, c.from), ...steps.slice(c.to)];
      label = `${c.title.split(':')[0]} now`;
      // v1.28.1: from a rest inside a block, that rest becomes the set-up for the block picked, as between two blocks
      // (165 s of squat rest plus 60 s of set-up was too long a wait)
      const now = steps[at];
      if (now.kind === 'rest' && !now.lead && now.blockId === cur.blockId) {
        const t = (this.settings && this.settings.transitionSeconds) || this.rules.timing.transitionSeconds || 30;
        Object.assign(now, { kind: 'transition', name: 'Set up for the next block', seconds: t, baseSeconds: t, setupFor: null, setupSeconds: 0, setupExercise: null, trimKind: null });
      }
    }
    // every set gets its countdown again: set-up time goes to whichever exercise now comes first
    const ledTo = new Map(steps.map((st, i) => [st, steps[i + 1]]));
    // v1.28.1: the name each block's set-up countdown had ("Set up for engine (functional room)")
    const setupName = {};
    const setupCue = {};   // v1.29.0: and its line (the Engine's: the bell and the sled load to have ready)
    steps.forEach((st, i) => { const nx = steps[i + 1]; if (nx && st.kind === 'transition' && !st.lead && !st.change && /^Set up for /.test(st.name) && st.blockId !== nx.blockId) { setupName[nx.blockId] = st.name; setupCue[nx.blockId] = st.cue || ''; } });
    const head = order.slice(0, at);
    const seen = head.filter(x => x.kind === 'set' && x.exerciseId).map(x => x.exerciseId);
    const next = [...head, ...leadIns({ plan: this.plan, rules: this.rules, pacing: this.pacing }, order.slice(at), seen)];
    // the countdown before each block names what it now leads into
    next.forEach((st, i) => {
      st.idx = i;
      const nx = next[i + 1];
      // v1.28.1: one that still leads into the same step keeps its name ("Set up for finisher: ...")
      if (!nx || st.kind !== 'transition' || st.lead || st.change || !/^Set up for /.test(st.name) || ledTo.get(st) === nx) return;
      st.cue = '';
      if (setupName[nx.blockId] && st.blockId !== nx.blockId) { st.name = setupName[nx.blockId]; st.cue = setupCue[nx.blockId] || ''; }
      else if (nx.kind === 'set') st.name = `Set up for ${[...new Set(next.filter(o => o.blockId === nx.blockId && o.kind === 'set').map(o => o.name))].join(' + ')}`;
      else if (nx.kind === 'stretch') st.name = 'Set up for the stretch block';
      else if (nx.blockType === 'emom') st.name = `Set up for ${(nx.blockName || 'the Engine').toLowerCase()}`;
      else st.name = `Set up for ${nx.name}`;
    });
    this.s.timeline.steps = next;
    this.goTo(at);
    toast(`Doing ${label}`, 5000, { action: 'Undo', onAction: () => {
      if (this.s.idx !== at) return;
      this.s.timeline.steps = before;
      this.goTo(at);
    } });
  }

  // ---- menu (L5) ----
  // ---- v1.28.4: the lift's 12 weeks, from the workout ----
  /** The lift a set step belongs to, when it has a target to run forward (warm-up drills, stretches and the Engine have none). */
  liftPlanId(st) {
    if (!this.onLiftPlan || !st || st.kind !== 'set' || !st.exerciseId) return null;
    const ex = this.plan.exercises[st.exerciseId], t = this.targets[st.exerciseId];
    return ex && t && (t.weight != null || t.reps != null) ? st.exerciseId : null;
  }
  /**
   * The lifts the screen is about, one set step each: the set under way or the next one, then the set just done (on
   * a rest in a superset that is the other lift: push press just done, the row up next).
   */
  liftPlanSteps() {
    const out = [];
    for (const st of [this.step, this.steps[this.s.idx + 1], this.steps[this.lastSetIdx()]]) {
      if (this.liftPlanId(st) && !out.some(o => o.exerciseId === st.exerciseId)) out.push(st);
    }
    return out.slice(0, 2);
  }
  openLiftPlan(st) {
    const id = this.liftPlanId(st);
    if (!id) return;
    haptic('tap');
    // Today: what this workout asks of the lift (its work sets, not the ramp-ups), as it stands after any trim
    const work = this.steps.filter(x => x.kind === 'set' && x.exerciseId === id && !x.ramp);
    const first = (st.ramp ? work[0] : st) || st;
    const tg = first.target || {};
    const tl = this.s.timeline;
    this.onLiftPlan(id, { sessionId: tl.sessionId, week: tl.week, now: { weight: tg.weight != null ? tg.weight : null, reps: tg.reps != null ? tg.reps : null, sets: work.length || null } });
  }
  /** The lift's name as a button that opens its 12 weeks, with a small chart mark so it reads as tappable. */
  liftName(st, text) {
    const label = el('span', { class: 'sn-text' }, text);
    if (!this.liftPlanId(st)) return label;
    return el('button', { type: 'button', class: 'sn-plan', 'aria-label': `${text}: the next 12 weeks`, onclick: () => this.openLiftPlan(st) }, [label, el('span', { class: 'sn-chart', 'aria-hidden': 'true' }, icon('progress'))]);
  }

  openMenu() {
    const paused = this.s.pausedAt != null;
    const p = this.projection();
    const over = this.overBy(p);
    const behind = p.deltaSeconds >= 60 || over > 0;
    const s = this.step;
    const item = (ic, label, fn, cls) => el('button', { class: 'menu-item ' + (cls || ''), onclick: () => { closeModal(); fn(); } }, [icon(ic), el('span', {}, label)]);
    // v1.18: the set has started and the equipment turns out to be taken: the choices of its countdown (swapAt).
    // Offered only when there is a swap (it stepped back first and then found none, dropping the set)
    const canSwap = this.swapChoices(this.swapAt()).length > 0;
    const cue = this.cueStep();
    const lifts = this.liftPlanSteps();
    showModal(el('div', {}, [
      el('div', { class: 'menu' }, [
        item(paused ? 'play' : 'pause', paused ? 'Resume' : 'Pause', () => (paused ? this.unpause() : this.pause())),
        item('list', 'Whole workout: sets and weights', () => this.openPlan()),
        cue ? item('plan', `Cues: ${cue.name}`, () => this.openCues(cue), 'cues-item') : null,
        ...lifts.map(st => item('progress', `Next 12 weeks: ${this.plan.exercises[st.exerciseId].name}`, () => this.openLiftPlan(st), 'lift-plan-item')),
        this.s.idx > 0 ? item('back', 'Back one step', () => this.back()) : null,
        canSwap ? item('skip', 'Equipment taken: do something else now', () => this.openSwap(), 'swap-item') : null,
        // v1.35.0: a trim can be undone for as long as anything it cut is still ahead
        this.canUntrim() ? item('back', 'Undo trim: back to the full workout', () => this.untrim(), 'untrim-item') : null,
        // v1.28.0: always on offer while there is something to cut, not only when behind
        behind || this.canShorten() ? item('scissors', behind ? `Trim: you are ${Math.max(1, Math.round(over / 60))} min over` : 'Trim: pick what to cut', () => this.openTrim(), 'trim-item') : null,
        workLeft(this.steps, this.s.idx) ? item('stop', 'End session early', () => this.confirmEnd(), 'danger') : item('check', 'Finish workout (skip the stretch)', () => this.confirmEnd(), 'finish-item')
      ]),
      el('button', { class: 'btn ghost', onclick: () => closeModal() }, 'Close')
    ]));
  }

  // ---- finishing ----
  confirmEnd() {
    // v1.18.13: with only the stretch (or If time) left, ending now is a finished workout, not an early end
    const done = !workLeft(this.steps, this.s.idx);
    showModal(el('div', {}, [
      el('h2', {}, done ? 'Finish without stretching?' : 'End session early?'),
      el('p', { class: 'muted', id: 'end-note' }, done ? 'All your training is done, so this counts as a full workout. Only the stretch is left out.' : 'What you logged is saved; the remaining steps are marked skipped.'),
      el('div', { class: 'btn-row' }, [
        el('button', { class: 'btn ghost', onclick: () => closeModal() }, 'Keep going'),
        el('button', { class: done ? 'btn primary' : 'btn danger', id: 'end-confirm', onclick: () => { closeModal(); this.finish('ended_early'); } }, done ? 'Finish workout' : 'End session')
      ])
    ]));
  }
  /** endAtMs: v1.15.1, when the session really stopped (Save what I did and stop, after the app was closed). */
  finish(status, endAtMs) {
    // v1.18.13 (Cameron: "if I skip stretching it still count as a workout"): an end with no training left is complete
    if (status === 'ended_early' && !workLeft(this.steps, this.s.idx)) status = 'complete';
    this.s.status = status;
    // v1.35.0 (Cameron, Dec 14: "play a fun little ding or song at workout completion"): a short tune and a buzz when
    // a workout under way is finished (not for an early end, nor for one saved later from the resume card). It goes
    // through the Beeps and Vibrate switches like every other cue.
    if (status === 'complete' && this.timer) this.cue('done');
    this.steps.forEach((s, i) => { if (i >= this.s.idx && !s.done && !s.skipped) { s.skipped = true; if (s.kind === 'set') s.record = { ...this.baseRecord(s), done: false, skipped: true }; } });
    const endedAt = endAtMs && endAtMs > this.s.sessionStart ? Math.min(endAtMs, Date.now()) : Date.now();
    // v1.18: a pause still under way when the session ends is paused time, not working time
    const pausedMs = this.s.pausedTotal + (this.s.pausedAt != null ? Math.max(0, endedAt - this.s.pausedAt) : 0);
    const draft = {
      timeline: this.s.timeline, status, startedAt: this.s.startedISO, endedAt: new Date(endedAt).toISOString(),
      actualSeconds: Math.max(0, Math.round((endedAt - this.s.sessionStart - pausedMs) / 1000)), pausedSeconds: Math.round(pausedMs / 1000),
      // v1.18: time in the gym, start to finish, pauses included (Cameron: "I want to see total time in gym")
      gymSeconds: Math.round(this.gymMs(endedAt) / 1000),
      plannedSeconds: this.s.timeline.plannedSeconds, trims: this.s.trims, livePrs: this.s.prs,
      // v1.14: minutes of the Engine finisher actually done, for the Hard efforts ring on Home
      engineMinutes: Math.round(this.steps.filter(x => x.blockType === 'emom' && x.done && !x.skipped).reduce((m, x) => m + (x.actualSeconds || x.seconds || 0), 0) / 60),
      sets: this.steps.filter(s => s.kind === 'set' && s.record).map(s => s.record),
      // v1.18: the id the record gets on Save, fixed now so a review restored after a reload saves the same session
      recordId: newId('ses')
    };
    if (stretchMissed(this.steps)) draft.stretchSkipped = true;
    // v1.29.0: each Engine station's target and rounds done; what he did goes in on the Review screen
    const engine = engineDraft(this.steps, this.s.timeline.week);
    if (engine) draft.engine = engine;
    // v1.37.0 (Cameron, Dec 21: "for trimmed sets and workouts keep a log of that"): what was left out, for the log and
    // the catch-up list. A session started on an older version has no full list; its steps before the trim say the same.
    const cut = cutFrom(this.s.full || workOf(this.s.untrim ? this.s.untrim.steps : this.steps), this.steps);
    if (cut.length) draft.cut = cut;
    // an Engine from another day, done in this one
    const caught = this.steps.filter(x => x.makesUp && x.blockType === 'emom' && x.done && !x.skipped);
    if (caught.length) draft.madeUpEngine = { ...caught[0].makesUp, minutes: Math.round(caught.reduce((m, x) => m + (x.seconds || 0), 0) / 60) };
    // v1.28.0: a short version (picked before the start or during), for History and the coach
    if (this.s.short) draft.short = { ...this.s.short };
    // v1.27.0: the Extra done (its minutes), kept on the session for History and the coach
    const extraDone = this.steps.filter(x => x.iftime && x.kind === 'timed' && x.done && !x.skipped);
    if (extraDone.length) draft.extra = { id: extraDone[0].extraId || null, name: extraDone[0].extraName || 'Extra', minutes: Math.round(extraDone.reduce((m, x) => m + (x.actualSeconds || x.seconds || 0), 0) / 60) };
    this.teardown();
    // v1.18: the review is kept until it is saved, so a reload or a closed app on the Review page does not lose the
    // workout. The in-progress copy goes once the review is stored (if storing fails, Resume still has the session).
    setPendingReview(draft).then(() => clearInProgress()).catch(() => {});
    this.onFinish(draft);
  }
  abandon() { this.teardown(); clearInProgress().catch(() => {}); }

  // ---- session progress (v1.2) ----
  /** The step the top of the screen talks about: on a countdown, what it leads into. */
  headStep() { return this.leadsIn() ? this.steps[this.s.idx + 1] : this.step; }
  blockSummary() {
    const blocks = [];
    const byId = {};
    const nextSet = this.leadsIntoSet() ? this.s.idx + 1 : -1;
    const headId = this.headStep() ? this.headStep().blockId : null;
    this.steps.forEach((st, i) => {
      let b = byId[st.blockId];
      if (!b) {
        b = { id: st.blockId, name: st.blockName, type: st.blockType, label: this.blockLabel(st.blockId), mark: this.blockMark(st), planned: 0, done: 0, steps: 0, doneSteps: 0, firstIdx: i, exercises: [], items: [], current: st.blockId === headId };
        byId[st.blockId] = b; blocks.push(b);
      }
      const secs = st.seconds || 0;
      b.planned += secs; b.steps += 1;
      if (st.done || st.skipped) { b.doneSteps += 1; b.done += secs; }
      if (i === this.s.idx) b.done += Math.min(secs, Math.max(0, this.elapsedInStep()));
      const current = i === this.s.idx || i === nextSet;
      if (st.kind === 'set') {
        let e = b.exercises.find(x => x.exerciseId === st.exerciseId);
        if (!e) { e = { exerciseId: st.exerciseId, name: st.name, sets: [], ramps: [] }; b.exercises.push(e); }
        (st.ramp ? e.ramps : e.sets).push({ idx: i, done: !!st.done, skipped: !!st.skipped, current, hold: st.holdSeconds, perSide: st.perSide,
          weight: st.record && st.record.done ? st.record.weight : (st.target ? st.target.weight : null), reps: st.record && st.record.done ? st.record.reps : (st.target ? st.target.reps : null),
          baseline: st.baseline, retest: st.retest, fill: st.fillFromBaseline, pr: st.pr });
      } else if (st.kind === 'timed' || st.kind === 'stretch') {
        b.items.push({ idx: i, name: st.name, seconds: st.seconds, side: st.perSide ? st.sideSeconds : null, done: !!st.done, skipped: !!st.skipped, current: i === this.s.idx });
      }
    });
    return blocks;
  }
  blockLabel(blockId) {
    const first = this.steps.find(st => st.blockId === blockId);
    if (!first) return blockId;
    if (first.blockType === 'warmup') return 'Warm-up';
    if (first.blockType === 'stretch') return 'Stretch';
    if (first.blockType === 'finisher') return first.blockName === 'Last' ? 'Last' : 'Finisher';
    if (first.blockType === 'iftime') return first.extraName ? 'Extra' : 'If time';
    if (first.blockType === 'emom') return first.blockName || 'Engine';
    return this.blockNames(blockId, true).slice(0, 2).join(' / ');
  }
  blockNames(blockId, short) {
    const ids = [...new Set(this.steps.filter(st => st.blockId === blockId && st.kind === 'set' && st.exerciseId).map(st => st.exerciseId))];
    return ids.map(id => { const e = this.plan.exercises[id]; return (short && e && e.short) || exerciseName(this.plan, id); });
  }
  /** v1.18: one letter per block for the strip (W warm-up, A B C, F finisher, E Engine, S stretch, + if time). */
  blockMark(st) {
    const t = st.blockType;
    if (t === 'warmup') return 'W';
    if (t === 'stretch') return 'S';
    if (t === 'iftime') return '+';
    if (t === 'emom') return 'E';
    if (t === 'finisher') return 'F';
    const m = /\b([A-Z])$/.exec(st.blockName || '');
    return m ? m[1] : (st.blockName || '?').charAt(0).toUpperCase();
  }
  /**
   * v1.18 (Cameron: "on the top row most of the detail is cut off"): the line under the header that says where he
   * is, full names first, short names if those do not fit (fit() picks).
   */
  whereTexts(hb) {
    const t = hb.blockType;
    if (t === 'warmup') return { full: 'Warm-up', short: 'Warm-up' };
    if (t === 'stretch') return { full: 'Stretch block', short: 'Stretch' };
    if (t === 'emom') { const n = hb.blockName || 'Engine'; return { full: n, short: n }; }
    if (t === 'finisher') { const x = `Finisher${hb.round ? ` · Round ${hb.round} of ${hb.roundCount}` : ''}`; return { full: x, short: x }; }
    if (t === 'iftime' && hb.extraName) return { full: `Extra · ${hb.extraName}`, short: 'Extra' };
    if (hb.blockId === 'retest') return { full: `Retest · ${this.blockNames('retest', false).join(' + ')}`, short: 'Retest' };   // v1.39.5: week 12's max tests, named in full on their own screens
    const letter = /^[A-Z]$/.test(hb.blockName || '');
    const pre = t === 'iftime' ? 'If time · ' : (letter ? `Block ${hb.blockName} · ` : (hb.blockName ? `${hb.blockName} · ` : ''));
    return { full: pre + this.blockNames(hb.blockId, false).join(' + '), short: pre + this.blockNames(hb.blockId, true).join(' + ') };
  }
  renderStrip() {
    const blocks = this.blockSummary();
    const bar = el('div', { class: 'strip-bar' }, blocks.map(b => {
      const fill = b.planned ? Math.min(100, Math.round(100 * b.done / b.planned)) : (b.doneSteps === b.steps ? 100 : 0);
      return el('div', { class: 'seg' + (b.current ? ' current' : '') + (b.doneSteps === b.steps && !b.current ? ' finished' : ''), style: `flex: ${Math.max(b.planned, 75)} 0 0` }, [
        el('div', { class: 'seg-track' }, [el('div', { class: 'seg-fill', style: `width:${fill}%` })]),
        el('div', { class: 'seg-label' }, b.mark)
      ]);
    }));
    const status = el('div', { class: 'strip-status', id: 'clock' });
    return el('button', { class: 'strip', onclick: () => this.openPlan(), 'aria-label': 'Whole workout: every block with its sets and weights' }, [bar, status]);
  }
  /** "170 lb × 4", "60 lb (2 × 30) × 12", "25 s / side", "× 10" for a set, wherever a short form is needed. */
  shortTarget(st) {
    if (st.holdSeconds) return `${st.holdSeconds} s${st.perSide ? ' / side' : ''}`;
    const ex = this.plan.exercises[st.exerciseId];
    const w = st.target && st.target.weight != null ? st.target.weight : null;
    const reps = st.target && st.target.reps != null ? `${st.target.reps}` : (st.repRange ? repsText(st.repRange) : 'max');
    const r = `× ${reps}${st.perSide ? ' / side' : ''}`;
    if (st.target && st.target.height != null) return `${st.target.height} in ${r}`;   // v1.38.0
    if (w == null) return st.fillFromBaseline ? `${this.fromTopSet(st.exerciseId)} ${r}` : r;
    const pair = pairText(ex, w);
    return `${ex && ex.equipment === 'weighted_bw' ? '+' : ''}${fmtWeight(w)} lb${pair ? ` (${pair})` : ''} ${r}`;
  }
  /**
   * v1.18 (Cameron: "allow the screen to show the overall workout planned with details and weights while the
   * workout is going"): every block, each lift's sets × reps and weight, what is done (with what was logged), what
   * is next. Opened from Plan in the header, from the strip, or from the menu.
   */
  openPlan() {
    const blocks = this.blockSummary();
    const p = this.projection();
    const d = p.deltaSeconds;
    const pace = Math.abs(d) < 60 ? 'on time' : `${Math.round(Math.abs(d) / 60)} min ${d > 0 ? 'behind' : 'ahead'}`;
    const clock = sec => fmtClock(sec);
    const chip = x => {
      const cls = x.done ? ' done' : (x.skipped ? ' skipped' : (x.current ? ' current' : ''));
      const nums = x.hold ? `${x.reps != null ? x.reps : x.hold} s` : (x.weight != null ? `${fmtWeight(x.weight)}×${x.reps == null ? '?' : x.reps}` : (x.reps != null ? `×${x.reps}` : '?'));
      return el('span', { class: 'tick' + cls }, [x.done ? '✓ ' : (x.skipped ? '– ' : (x.current ? '● ' : '')), x.skipped ? 'skipped' : ((x.baseline ? 'top ' : '') + (x.fill && x.weight == null && !x.done ? `×${x.reps}` : nums)), x.pr ? ' PR' : '']);
    };
    const exRow = (b, e) => {
      const stepOf = x => this.steps[x.idx];
      const open = e.sets.find(x => !x.done && !x.skipped && !x.baseline && !x.retest) || e.sets.find(x => !x.baseline && !x.retest) || e.sets[0];
      const n = e.sets.filter(x => !x.baseline && !x.retest).length;
      const top = e.sets.some(x => x.baseline || x.retest);
      const count = n ? `${n} ${b.type === 'finisher' ? (n === 1 ? 'round' : 'rounds') : (n === 1 ? 'set' : 'sets')}` : '';
      const os = open ? stepOf(open) : null;
      const ex = this.plan.exercises[e.exerciseId];
      let what = '';
      if (os && top && os.fillFromBaseline && !(os.target && os.target.weight != null)) {
        // week 1 and week 12: the weight comes from the top set, so say that in one short line
        const share = trainingFractionFor(this.rules, os.exerciseId, this.plan.exercises[os.exerciseId]);
        what = `top set, then ${count} of ${os.target && os.target.reps != null ? os.target.reps : '?'} ${share === 1 ? 'at that weight' : `at ${Math.round(share * 100)}%`}`;
      } else if (os) {
        const noWeight = !os.holdSeconds && !(os.target && os.target.weight != null) && ex && ex.equipment !== 'bodyweight';
        what = `${top ? 'top set, then ' : ''}${count ? count + ' · ' : ''}${noWeight ? 'pick a weight ' : ''}${this.shortTarget(os)}`;
      }
      return el('div', { class: 'ov-ex-row' }, [
        el('div', { class: 'ov-row' }, [el('span', { class: 'ov-name' }, [e.name, ex && ex.slow ? el('span', { class: 'slow-tag', title: ex.slow }, 'Slow') : null]), el('span', { class: 'ov-target' }, what)]),
        e.ramps.length ? el('div', { class: 'ov-sets ramps' }, [el('span', { class: 'ov-lab' }, 'Ramp-up'), ...e.ramps.map(chip)]) : null,
        el('div', { class: 'ov-sets' }, e.sets.map(chip))
      ]);
    };
    const itemRows = b => {
      if (b.type === 'emom') {
        const stations = [...new Set(b.items.map(x => x.name.replace(/^Min \d+ of \d+:\s*/, '')))];
        const done = b.items.filter(x => x.done).length;
        // v1.21.0: a test week is one long step (the 2,000 m row), not a minute (it read "1 min, one station a minute")
        if (b.items.length === 1 && !b.items[0].setIndex) return [el('div', { class: 'ov-line' }, `Benchmark, up to ${Math.round((b.items[0].seconds || 0) / 60)} min${done ? ' · done' : ''}`), el('div', { class: 'ov-line sub' }, b.items[0].name)];
        return [el('div', { class: 'ov-line' }, `${b.items.length} min, one station a minute${done ? ` · ${done} done` : ''}`), ...stations.map(n => el('div', { class: 'ov-line sub' }, n))];
      }
      const groups = [];
      b.items.forEach(x => { const g = groups.find(y => y.name === x.name && y.seconds === x.seconds); if (g) g.items.push(x); else groups.push({ name: x.name, seconds: x.seconds, side: x.side, items: [x] }); });
      return groups.map(g => el('div', { class: 'ov-row item' + (g.items.every(x => x.done || x.skipped) ? ' done' : (g.items.some(x => x.current) ? ' current' : '')) }, [
        el('span', { class: 'ov-name' }, g.name),
        el('span', { class: 'ov-target' }, `${g.items.length > 1 ? g.items.length + ' × ' : ''}${g.side ? clock(g.side) + ' / side' : clock(g.seconds)}`)
      ]));
    };
    const title = b => {
      if (b.type === 'warmup') return 'Warm-up';
      if (b.type === 'stretch') return 'Stretch block';
      if (b.type === 'finisher') return 'Finisher';
      if (b.type === 'iftime') return b.label === 'Extra' ? 'Extra · not in your time' : 'If time';
      if (b.type === 'emom') return b.name || 'Engine';
      return /^[A-Z]$/.test(b.name || '') ? `Block ${b.name}` : (b.name || b.label);
    };
    const body = el('div', { class: 'overview plan-sheet', id: 'plan-sheet' }, [
      el('h2', {}, this.s.timeline.sessionName),
      el('p', { class: 'muted ov-sub' }, `${fmtMinutes(p.remaining)} left · ends ${fmtTime(p.finishAt)} · ${pace} · ${fmtGym(this.gymMs() / 1000)} in the gym`),
      ...blocks.map(b => {
        const finished = b.doneSteps === b.steps && !b.current;
        return el('div', { class: 'ov-block' + (b.current ? ' current' : '') + (finished ? ' finished' : '') }, [
          el('div', { class: 'ov-head' }, [
            el('span', { class: 'ov-mark' }, b.mark), el('b', {}, title(b)),
            el('span', { class: 'muted ov-state' }, `${finished ? 'done' : (b.current ? 'now' : 'to come')} · ${Math.max(1, Math.round(b.planned / 60))} min`)
          ]),
          b.exercises.length ? el('div', { class: 'ov-ex' }, b.exercises.map(e => exRow(b, e))) : el('div', { class: 'ov-ex' }, itemRows(b))
        ]);
      }),
      el('button', { class: 'btn ghost', id: 'plan-close', onclick: () => closeModal() }, 'Close')
    ]);
    showModal(body);
    // a target too long to sit beside its lift's name goes under it, left-aligned (it used to wrap to the right edge)
    body.querySelectorAll('.ov-row').forEach(r => {
      const a = r.firstElementChild, t = r.lastElementChild;
      if (a && t && a !== t && t.getBoundingClientRect().top > a.getBoundingClientRect().top + 4) r.classList.add('stack');
    });
  }
  openOverview() { this.openPlan(); }

  /** Scroll the middle just far enough to show the cues he opened (their title stays in view). */
  revealCues(det) {
    const main = det.closest('.step-main');
    if (!main) return;
    const m = main.getBoundingClientRect(), d = det.getBoundingClientRect();
    const below = d.bottom - m.bottom;
    if (below > 0) main.scrollTop += Math.min(below + 24, Math.max(0, d.top - m.top));
  }
  /** The step whose cues the ⋯ menu offers: the set on screen, or the one this countdown leads into. */
  cueStep() {
    const s = this.step;
    const x = s && s.kind !== 'set' && this.leadsIn() ? this.steps[this.s.idx + 1] : s;
    return x && ((x.tips && x.tips.length) || x.cue) ? x : null;
  }
  /** v1.18: a lift's cues on a sheet. On a full screen the Cues row is the first thing to go, so they are always here. */
  openCues(x) {
    showModal(el('div', { class: 'cues-sheet', id: 'cues-sheet' }, [
      el('h2', {}, x.name),
      el('div', { class: 'tips' }, [...(x.tips || []).map(t => el('div', { class: 'tip' }, t)), x.cue ? el('div', { class: 'tip note' }, x.cue) : null]),
      el('button', { class: 'btn ghost', id: 'cues-close', onclick: () => closeModal() }, 'Close')
    ]));
  }
  cuesOpen(s) {
    const mem = this.s.cuesOpen && this.s.cuesOpen[s.exerciseId];
    if (mem != null) return mem;
    return !!(s.baseline || s.retest || s.setIndex === 1 || s.round === 1 || s.holdSeconds);
  }
  /** Effort target in plain words for a set ("Leave 2-3 in the tank"). */
  effortWords(x) {
    if (x.ramp) return 'Easy';
    if (x.baseline || x.retest) return x.effort ? effortPlain(x.effort) : '';
    return x.effort ? effortPlain(x.effort) : (x.effortText || '');
  }
  whereText(x) {
    const parts = [];
    if (x.ramp) parts.push('Ramp-up');
    else if (x.baseline) parts.push('Baseline set');
    else if (x.retest) parts.push('Retest set');
    else if (x.round && x.blockType !== 'finisher') parts.push(`Round ${x.round} of ${x.roundCount}`);
    else if (!x.round && x.setIndex && x.setCount) parts.push(`Set ${x.setIndex} of ${x.setCount}`);
    if (x.equipment) parts.push(x.equipment);
    return parts.join(' · ');
  }
  /** The set whose card shows on this countdown: the one just before it (a timed hang after the set may sit between). */
  lastSetIdx() {
    let i = this.s.idx - 1;
    // v1.27.0: past the Extra question too, and the Extra when it was skipped, so the finisher's last set keeps its card
    const passed = x => (x.kind === 'timed' && x.blockType !== 'warmup' && x.blockType !== 'emom' && !(x.iftime && !x.skipped))
      || x.kind === 'decision' || (x.iftime && x.skipped);
    while (i >= 0 && passed(this.steps[i])) i--;
    return i >= 0 && this.steps[i].kind === 'set' ? i : -1;
  }
  /**
   * Rest screen: the set that just ended, as its own card. v1.5: weight and reps change with - and + right here
   * (tap a number to type it), and a check shows that the set is logged or that a change was saved.
   * v1.18: three compact rows (logged + name + Undo, the two steppers, effort) so it fits above Up next, and it
   * shows after every set, also the last set of a block (the calf raise in the finisher had no effort check).
   */
  justDone(idx) {
    const p = this.steps[idx];
    if (!p || p.kind !== 'set' || !p.record || !p.record.done) return null;
    const ex = this.plan.exercises[p.exerciseId];
    const rec = p.record;
    const isBw = isBodyweight(ex, p);
    const hasWeight = !isBw && !p.holdSeconds;
    const needs = hasWeight && rec.weight == null;
    const wStep = (ex ? incrementFor(this.rules, p.exerciseId, ex) : 5) || 5;
    const change = patch => { this.fixRecord(idx, patch); this.renderStep(); };
    const stepper = (key, label, value, unit, minus, plus) => el('div', { class: 'jd-step jd-step-' + key }, [
      el('button', { type: 'button', class: 'jd-pm', id: `jd-${key}-minus`, 'aria-label': `less ${label}`, onclick: minus }, '−'),
      el('button', { type: 'button', class: 'jd-val' + (needs && key === 'w' ? ' needs' : ''), 'aria-label': `type ${label}`, onclick: () => this.openFix(idx) }, [el('span', { class: 'jd-num', id: `jd-${key}` }, value), el('small', {}, unit)]),
      el('button', { type: 'button', class: 'jd-pm', id: `jd-${key}-plus`, 'aria-label': `more ${label}`, onclick: plus }, '+')
    ]);
    const w = rec.weight != null ? rec.weight : (p.target && p.target.weight != null ? p.target.weight : null);
    const fresh = Date.now() - this.savedAt < 1600;
    const where = p.round ? `round ${p.round}` : (p.ramp ? 'ramp-up' : (p.baseline ? 'top set' : (p.setIndex ? `set ${p.setIndex}` : '')));
    const canUndo = p.undo && idx === this.s.idx - 1;
    const pair = hasWeight ? pairText(ex, rec.weight) : '';
    // "as planned" only when the timer logged the target numbers (typed ones before Hide are his own)
    const planT = p.target || {};
    const asPlanned = rec.unconfirmed && rec.reps === planT.reps && (rec.weight == null ? planT.weight == null : rec.weight === planT.weight);
    // v1.18: a ramp-up set feeds nothing (no effort, no progression), so its card is one line: on the rest where the
    // bar changes, the room goes to the plates to add and the sets to come. The title still opens the type-in sheet.
    const slim = !!p.ramp;
    // on a screen that waits for his tap there is something to set up, so the steppers fold before the up-next
    // details go; on a plain rest it is the other way round (see fit())
    const fold = this.setupScreen() ? 3 : 4;
    // a set the timer logged lights no effort until he taps one, the same as Review (the app's guess, lit as an
    // outline, read as rated)
    return el('div', { class: 'just-done' + (rec.unconfirmed ? ' unconfirmed' : '') + (slim ? ' slim' : ''), id: 'just-done' }, [
      el('div', { class: 'jd-head' }, [
        el('div', { class: 'jd-check' + (fresh ? ' flash' : ''), 'aria-hidden': 'true' }, icon('check')),
        // the title opens the type-in sheet; when the screen is short the steppers fold away and the numbers show here
        el('button', { type: 'button', class: 'jd-title', 'aria-label': 'Fix the numbers of this set', onclick: () => this.openFix(idx) }, [
          el('div', { class: 'jd-name' }, p.name),
          el('div', { class: 'jd-sub' }, [
            el('span', slim ? {} : { class: `fit-${fold}` }, [el('span', { class: 'jd-saved' + (fresh ? ' flash' : ''), id: 'jd-saved' }, rec.edited ? 'Saved' : (asPlanned ? 'Logged as planned' : 'Logged')), where ? ' · ' : '']),
            where || null,
            el('span', slim ? { id: 'jd-nums' } : { class: `only-${fold}`, id: 'jd-nums' }, `${where ? ' · ' : ''}${rec.height != null ? `${rec.height} in × ` : ''}${hasWeight ? `${rec.weight != null ? fmtWeight(rec.weight) : '?'} lb × ` : ''}${rec.reps != null ? rec.reps : '?'}${p.holdSeconds ? ' s' : ''} ›`)
          ])
        ]),
        // v1.14: Done by mistake: back to that set as it was
        slim ? null : this.missedRating(idx),
        canUndo ? el('button', { type: 'button', class: 'jd-undo', id: 'jd-undo', onclick: () => this.undoLast() }, 'Undo') : null
      ]),
      slim ? null : el('div', { class: `jd-steps fit-${fold}` + (hasWeight || rec.height != null ? '' : ' one') }, [
        // v1.38.0: the box, 2 in a tap
        rec.height != null ? stepper('h', 'height', `${rec.height}`, 'in', () => change({ height: Math.max(12, rec.height - ex.height.step) }), () => change({ height: rec.height + ex.height.step })) : null,
        hasWeight ? stepper('w', isPair(ex) ? 'total weight' : (ex && ex.equipment === 'weighted_bw' ? 'added weight' : 'weight'), rec.weight != null ? fmtWeight(rec.weight) : '?',
          pair ? `lb (${pair.replace(/\s+/g, '')})` : (ex && ex.equipment === 'weighted_bw' ? 'lb added' : 'lb'),
          // v1.15.1: with no weight yet, - and + open the type-in sheet (one tap on + used to log 5 lb)
          () => (w == null ? this.openFix(idx) : change({ weight: Math.max(0, w - wStep) })), () => (w == null ? this.openFix(idx) : change({ weight: w + wStep }))) : null,
        stepper('r', p.holdSeconds ? 'seconds' : 'reps', rec.reps != null ? `${rec.reps}` : '?', p.holdSeconds ? (p.perSide ? 's / side' : 'seconds') : (p.perSide ? '/ side' : 'reps'),
          () => change({ reps: Math.max(0, (rec.reps || 0) - 1) }), () => change({ reps: (rec.reps || 0) + 1 }))
      ]),
      slim ? null : effortChips(this.rules, rec.unconfirmed ? null : rec.rpe, lvl => change({ rpe: lvl.rpe }))   // v1.28.5: holds too (Maxed keeps the time)
    ]);
  }
  /**
   * v1.18.5 (Cameron, Nov 24: "make sure you're accounting for my immediate post set assessment"): in a superset or a
   * finisher the next exercise's card replaced a set before he could rate it, and an unrated set holds its lift for a
   * session (rules R4 rule 1). On Nov 24 that held 6 of 8 lifts. The last set's card now also asks for the newest set
   * of this block still not rated, one at a time, until none is left.
   */
  missedRating(idx) {
    const j = this.missedIdx(idx);
    if (j < 0) return null;
    const o = this.steps[j];
    const ex = this.plan.exercises[o.exerciseId];
    const name = (ex && (ex.short || ex.name)) || o.name;
    return el('button', { type: 'button', class: 'jd-missed', id: 'jd-missed', 'data-idx': String(j), 'aria-label': `Rate ${o.name}, an earlier set`, onclick: () => this.openRateMissed(j) },
      [el('b', {}, 'Rate'), el('span', {}, name)]);
  }
  /** The newest set of this block before idx that the timer logged with no effort picked, or -1. */
  missedIdx(idx) {
    const p = this.steps[idx];
    for (let i = idx - 1; i >= 0; i--) {
      const o = this.steps[i];
      if (o.blockId !== p.blockId) break;
      if (o.kind === 'set' && o.done && !o.ramp && !o.holdSeconds && o.record && o.record.unconfirmed && !o.record.skipped) return i;
    }
    return -1;
  }
  openRateMissed(j) {
    const o = this.steps[j]; if (!o || !o.record) return;
    const ex = this.plan.exercises[o.exerciseId];
    const where = o.round ? `round ${o.round}` : (o.setIndex ? `set ${o.setIndex}` : '');
    const r = o.record;
    const nums = `${r.height != null ? `${r.height} in × ` : ''}${r.weight != null ? `${fmtWeight(r.weight)} lb${isPair(ex) ? ` (${pairText(ex, r.weight)})` : ''} × ` : ''}${r.reps != null ? r.reps : '?'}${o.perSide ? ' / side' : ' reps'}`;
    showModal(el('div', { class: 'rate-missed', id: 'rate-missed' }, [
      el('h2', {}, `${o.name}${where ? ', ' + where : ''}`),
      el('p', { class: 'muted', style: 'margin:2px 0 10px' }, `${nums}. The timer logged it before you picked how hard it was; the rating on this lift's last set decides its next target.`),
      effortChips(this.rules, null, lvl => { this.fixRecord(j, { rpe: lvl.rpe }); closeModal(); this.renderStep(); }),
      el('div', { class: 'btn-row', style: 'margin-top:12px' }, [
        el('button', { class: 'btn', onclick: () => { closeModal(); this.openFix(j); } }, 'Fix weight or reps'),
        el('button', { class: 'btn', onclick: () => closeModal() }, 'Later')
      ])
    ]));
  }

  openFix(idx) {
    const p = this.steps[idx]; if (!p || !p.record) return;
    const ex = this.plan.exercises[p.exerciseId];
    const isBw = isBodyweight(ex, p);
    const wStep = ex ? incrementFor(this.rules, p.exerciseId, ex) : 5;
    const wVal = p.record.weight != null ? p.record.weight : (p.target && p.target.weight != null ? p.target.weight : '');
    const num = id => { const x = document.getElementById(id); return x && x.value !== '' ? Number(x.value) : null; };
    // v1.18: a number that cannot be right is refused here, said inside the sheet (a toast sits behind it)
    const refused = el('div', { class: 'num-flag', id: 'fix-refused', role: 'alert', hidden: true });
    showModal(el('div', { class: 'fix-set' }, [
      el('h2', {}, `${p.name}${p.setIndex ? ', ' + (p.round ? 'round ' : 'set ') + p.setIndex : ''}`),
      el('div', { class: 'num-fields' + ((isBw && p.record.height == null) || p.holdSeconds ? ' one' : '') }, [
        p.record.height != null ? field('Box (in)', 'fix-height', p.record.height, ex.height.step) : null,
        isBw || p.holdSeconds ? null : field(ex && ex.equipment === 'weighted_bw' ? 'Added lb' : (isPair(ex) ? 'Total of both (lb)' : 'Weight (lb)'), 'fix-weight', wVal, wStep || 2.5),
        field(p.holdSeconds ? 'Seconds' : 'Reps', 'fix-reps', p.record.reps != null ? p.record.reps : '', 1)
      ]),
      refused,
      el('div', { class: 'btn-row' }, [
        el('button', { class: 'btn ghost', onclick: () => closeModal() }, 'Cancel'),
        el('button', { class: 'btn primary', id: 'jd-fix-save', onclick: () => {
          const patch = { reps: num('fix-reps') };
          if (!isBw && !p.holdSeconds) patch.weight = num('fix-weight');
          if (p.record.height != null && num('fix-height') > 0) patch.height = num('fix-height');
          // v1.18: reps below 0 or part of a rep are refused here; the sheet stays open
          const bad = impossibleNumber(patch, ex, { hold: !!p.holdSeconds });
          if (bad) { refused.textContent = `${bad}.`; refused.hidden = false; haptic('warn'); return; }
          this.fixRecord(idx, patch); closeModal(); this.renderStep();
        } }, 'Save')
      ])
    ]));
  }

  // ---- rendering ----
  describe(x) {
    if (!x) return '';
    if (x.kind === 'rest') return `Rest ${fmtClock(x.seconds)}`;
    if (x.kind === 'set') {
      const w = x.target && x.target.height != null ? `${x.target.height} in` : (x.target && x.target.weight != null ? `${fmtWeight(x.target.weight)} lb` : '');
      const r = x.holdSeconds ? `${x.holdSeconds} s${x.perSide ? ' / side' : ''}` : (x.target && x.target.reps != null ? `× ${x.target.reps}` : '');
      // v1.21.0: a slow lift says so on the rest screen, before the set starts
      const slow = !x.ramp && this.plan.exercises[x.exerciseId] && this.plan.exercises[x.exerciseId].slow ? ' · slow' : '';
      return `${x.name} ${w} ${r}${slow}`.replace(/\s+/g, ' ').trim();
    }
    if (x.kind === 'decision') return x.name;
    if (x.perSide && x.sideSeconds) return `${x.name} ${fmtClock(x.sideSeconds)} / side`;
    return `${x.name}${x.seconds ? ' ' + fmtClock(x.seconds) : ''}`;
  }

  kindGroup(s) {
    if (s.kind === 'rest') return 'rest';
    if (s.kind === 'transition') return this.leadsIn() ? 'rest' : 'calm';
    if (s.kind === 'stretch' || s.blockType === 'warmup' || s.kind === 'decision') return 'calm';
    return 'work';
  }

  pill(text, cls, hidden) { return el('div', { class: 'phase-pill step-kind ' + cls, id: 'phase-pill', hidden: !!hidden }, text); }
  /** v1.18 (Cameron: "make it obvious I'm paused"): red, counting how long, one tap to go on. */
  pausedBanner() {
    return el('button', { class: 'paused-banner', id: 'paused-banner', onclick: () => this.unpause() }, [
      icon('play'),
      el('span', { class: 'pb-text' }, [el('b', {}, ['Paused ', el('span', { id: 'paused-for' }, '0:00')]), el('small', {}, 'Tap to resume')])
    ]);
  }

  /**
   * v1.18: the screen is three parts in a shell exactly as tall as the phone: the top (header, where he is, the
   * strip), the middle (what to do), the buttons. Nothing scrolls. fit() then tightens the middle until it fits.
   */
  renderStep() {
    const s = this.step; if (!s) return;
    const c = this.container; c.innerHTML = '';
    const paused = this.s.pausedAt != null;
    const group = this.kindGroup(s);
    const lead = this.leadsIn();
    const next = this.steps[this.s.idx + 1];
    const hb = this.headStep();

    const top = el('div', { class: 'player-top' }, [this.renderHead(hb, paused), this.renderFinRow(hb), this.renderStrip()]);
    const main = el('div', { class: 'step-main ' + (lead ? 'lead' : (s.kind === 'set' ? 'work' : 'calm')) });
    if (lead) this.renderLead(main, s, next, paused);
    else if (s.kind === 'set') this.renderSet(main, s, paused);
    else this.renderOther(main, s, next, paused);
    const actions = this.renderActions(s);

    document.body.setAttribute('data-kind', this.phaseKind(group));
    c.appendChild(el('div', { class: 'player' + (paused ? ' is-paused' : ''), 'data-kind': group, 'data-step': String(this.s.idx) }, [top, main, actions]));
    this.updateTimerDom();
    this.fit();
  }

  renderHead(hb, paused) {
    const where = this.whereTexts(hb);
    return el('div', { class: 'player-head' }, [
      el('div', { class: 'head-row' }, [
        el('button', { class: 'plan-pill', id: 'plan-btn', 'aria-label': 'Whole workout: every block with its sets and weights', onclick: () => this.openPlan() }, [icon('list'), el('span', {}, 'Plan')]),
        el('div', { class: 'gym-clock' }, [el('b', { id: 'gym-clock' }, '0:00'), el('small', {}, 'in the gym')]),
        // v1.5: Pause sits in the header on every screen, warm-up and stretch included. v1.18: red while paused.
        el('button', { class: 'pause-pill' + (paused ? ' on' : ''), id: 'pause-btn', onclick: () => (paused ? this.unpause() : this.pause()) }, [icon(paused ? 'play' : 'pause'), el('span', {}, paused ? 'Resume' : 'Pause')]),
        el('button', { class: 'icon-btn', id: 'more-btn', 'aria-label': 'More', onclick: () => this.openMenu() }, icon('more'))
      ]),
      el('div', { class: 'where-line', id: 'where' }, [el('span', { class: 'block', 'data-full': where.full, 'data-short': where.short }, where.full)])
    ]);
  }
  /** v1.5: in a finisher the top lists its exercises, with the one he is on (or about to do) picked out. */
  renderFinRow(hb) {
    if (!hb || hb.blockType !== 'finisher') return null;
    const ids = [...new Set(this.steps.filter(st => st.blockId === hb.blockId && st.kind === 'set' && st.exerciseId).map(st => st.exerciseId))];
    const nowId = hb.kind === 'set' ? hb.exerciseId : null;
    const short = id => (this.plan.exercises[id] && (this.plan.exercises[id].short || this.plan.exercises[id].name)) || id;
    return el('div', { class: 'fin-row', id: 'fin-row' }, ids.map(id => el('span', { class: 'fin-ex' + (id === nowId ? ' now' : '') }, short(id))));
  }

  /** A rest, a set-up or a change-over before something to do: the clock, the set just done (to fix), what is next. */
  renderLead(main, s, next, paused) {
    const ready = this.isReady();
    const held = this.held();
    // the tap is in and the rest is not over: it runs to its end. The set-up part is done, so what is left is a rest.
    const early = this.s.confirmed && this.needsConfirm() && !ready && s.kind === 'rest';
    const base = s.change ? 'Change over' : (s.kind === 'rest' ? (s.setupFor && !early ? 'Rest + set up' : 'Rest') : (s.lead && !s.setupFor ? 'Switch' : 'Set up'));
    const text = ready ? 'Get ready' : (held ? (next.kind === 'set' ? 'Confirm set-up' : 'Ready?') : base);
    const jd = this.justDone(this.lastSetIdx());
    main.appendChild(el('div', { class: 'lead-top' + (jd ? '' : ' big') }, [
      paused ? this.pausedBanner() : null, this.pill(text, ready || held ? 'ready' : 'rest', paused),
      el('div', { class: 'timer', id: 'timer' }, '0:00'),
      // beside the clock, so it costs no height and nothing else on the screen moves when he taps
      early && !paused ? el('div', { class: 'ready-note', id: 'ready-note' }, [icon('check'), el('span', { class: 'rn-text' }, next.kind === 'set' ? 'Set-up done' : 'Ready')]) : null
    ]));
    main.appendChild(el('div', { class: 'rest-track' }, [el('div', { class: 'rest-fill', id: 'rest-fill' })]));
    if (jd) main.appendChild(jd);
    main.appendChild(this.upNext(next, s));
  }

  /** "130 lb × 5 reps": the one line that says what to load and how many (used on the countdown before a set). */
  targetLine(x, ex) {
    if (x.holdSeconds) return el('div', { class: 'un-target step-target' }, [el('span', { class: 'un-reps' }, [el('b', {}, `${x.holdSeconds}`), x.perSide ? ' s each side' : ' s'])]);
    const w = x.target && x.target.weight != null ? x.target.weight : null;
    const reps = x.target && x.target.reps != null ? `${x.target.reps}` : (x.repRange ? repsText(x.repRange) : 'max');
    const pair = w != null ? pairText(ex, w) : '';
    const isBw = isBodyweight(ex, x);
    let weight;
    if (x.target && x.target.height != null) weight = el('span', { class: 'tile-weight' }, [el('b', {}, `${x.target.height}`), ' in']);
    else if (w != null) weight = el('span', { class: 'tile-weight' }, [el('b', {}, `${ex && ex.equipment === 'weighted_bw' ? '+' : ''}${fmtWeight(w)}`), ' lb', pair ? el('small', {}, ` (${pair})`) : null]);
    else weight = el('span', { class: 'tile-weight word' }, isBw ? 'Bodyweight' : (x.baseline ? 'Work up' : (x.fillFromBaseline ? this.fromTopSet(x.exerciseId) : 'Pick a weight')));
    return el('div', { class: 'un-target step-target' }, [
      weight, el('span', { class: 'un-x', 'aria-hidden': 'true' }, '×'),
      el('span', { class: 'un-reps' }, [el('b', {}, reps), x.perSide ? ' / side' : (reps === '1' ? ' rep' : ' reps')])
    ]);
  }
  /** The weight of the last set of this exercise before step idx, ramp-ups included (what is on the bar now). */
  weightBefore(idx, exerciseId) {
    for (let i = idx - 1; i >= 0; i--) {
      const x = this.steps[i];
      if (x.kind !== 'set' || x.exerciseId !== exerciseId || x.skipped) continue;
      return x.record && x.record.weight != null ? x.record.weight : (x.target ? x.target.weight : null);
    }
    return null;
  }
  /**
   * v1.18 (Cameron: "for upcoming sets, show reps and weight, to help with set-up"): what follows the next set in
   * this block. Before a ramp-up or a top set: the weights still to come on that bar. In a superset or a finisher:
   * the other lifts with their reps and weight, so everything can be set up at once.
   */
  thenRows(x) {
    const n = this.s.idx + 1;
    const rows = [];
    const later = this.steps.slice(n + 1).filter(st => st.kind === 'set' && st.blockId === x.blockId && !st.done && !st.skipped);
    const same = later.filter(st => st.exerciseId === x.exerciseId);
    if (x.ramp || x.baseline || x.retest) {
      const ramps = same.filter(st => st.ramp);
      const work = same.filter(st => !st.ramp);
      if (ramps.length) rows.push({ name: 'Then ramp-up', text: ramps.map(st => `${fmtWeight(st.target.weight)} × ${st.target.reps}`).join(', ') });
      if (work.length) rows.push({ name: `Then ${work.length} work set${work.length === 1 ? '' : 's'}`, text: this.shortTarget(work[0]) });
    }
    const seen = new Set([x.exerciseId]);
    for (const st of later) {
      if (seen.has(st.exerciseId)) continue;
      // a finisher: only the rest of this round (later rounds are the same lifts again)
      if (x.blockType === 'finisher' && st.round !== x.round) continue;
      seen.add(st.exerciseId);
      rows.push({ name: st.name, text: this.shortTarget(st) });
    }
    return rows.slice(0, 4);
  }
  upNext(x, lead) {
    const up = el('div', { class: 'up-next', id: 'up-next' });
    const head = where => el('div', { class: 'un-head' }, [el('span', { class: 'label' }, 'Up next'), where ? el('span', { class: 'step-where small' }, where) : null]);
    // what follows the next set, and the plates per side: the last things to go on a screen that waits for his tap
    const keep = this.setupScreen() ? 4 : 3;
    const rowsEl = rows => (rows.length ? el('div', { class: `un-then fit-${keep}`, id: 'un-then' }, rows.map((r, i) => el('div', { class: 'un-row' + (i > 0 ? ' fit-2' : '') }, [el('span', { class: 'un-row-name' }, r.name), el('span', { class: 'un-row-text' }, r.text)]))) : null);
    if (x.kind !== 'set') {
      // a stretch, a warm-up drill or the Engine
      const emom = x.blockType === 'emom';
      const where = emom && x.setCount ? `Minute ${x.setIndex} of ${x.setCount}` : (x.where || (x.setCount ? `${x.setIndex} of ${x.setCount}` : ''));
      up.appendChild(head(where));
      up.appendChild(el('div', { class: 'step-name' }, emom ? x.name.replace(/^Min \d+ of \d+:\s*/, '') : x.name));
      up.appendChild(el('div', { class: 'un-target step-target' }, [el('span', { class: 'un-reps' }, [el('b', {}, fmtClock(x.perSide && x.sideSeconds ? x.sideSeconds : x.seconds)), x.perSide && x.sideSeconds ? ' each side' : ''])]));
      // entering a block: the rest of it, so he knows what he is setting up for
      if (lead && lead.blockId !== x.blockId) {
        const rest = this.steps.slice(this.s.idx + 2).filter(st => st.blockId === x.blockId && (st.kind === 'timed' || st.kind === 'stretch'));
        const rows = [];
        if (emom) [...new Set(rest.map(st => st.name.replace(/^Min \d+ of \d+:\s*/, '')))].filter(nm => nm !== x.name.replace(/^Min \d+ of \d+:\s*/, '')).forEach(nm => rows.push({ name: nm, text: '' }));
        else rest.forEach(st => rows.push({ name: st.name, text: st.perSide && st.sideSeconds ? `${fmtClock(st.sideSeconds)} / side` : fmtClock(st.seconds) }));
        const r = rowsEl(rows.slice(0, 4));
        if (r) up.appendChild(r);
      }
      // v1.29.0: into the Engine, the set-up says which bell to grab and what goes on the sled (the station's own cue
      // shows in its minute)
      if (emom && lead && lead.blockId !== x.blockId && lead.cue) up.appendChild(el('div', { class: 'step-cue un-gear fit-1', id: 'engine-gear' }, lead.cue));
      else if (x.cue) up.appendChild(el('div', { class: 'step-cue fit-1' }, x.cue));
      return up;
    }
    const ex = this.plan.exercises[x.exerciseId];
    up.appendChild(head(this.whereText(x)));
    up.appendChild(el('div', { class: 'step-name' }, this.liftName(x, x.name)));
    up.appendChild(this.targetLine(x, ex));
    const words = this.effortWords(x);
    const lvl = effortLevel(this.rules, x.rpeDefault);
    if (words) up.appendChild(el('div', { class: 'un-sub fit-3' }, [lvl ? el('span', { class: 'dot effort-' + lvl.key }) : null, x.baseline || x.retest ? (x.effortText || words) : words]));
    // the bar (or the pin, or the dumbbells) has to change
    const was = this.weightBefore(this.s.idx + 1, x.exerciseId);
    const will = x.target ? x.target.weight : null;
    const first = was == null && !this.steps.slice(0, this.s.idx + 1).some(st => st.kind === 'set' && st.exerciseId === x.exerciseId && st.done);
    if (was != null && will != null && was !== will) {
      // on a barbell: what that is per side
      const side = ex && ex.equipment === 'barbell' ? ` (${will > was ? 'add' : 'take off'} ${fmtWeight(Math.abs(will - was) / 2)} a side)` : '';
      up.appendChild(el('div', { class: 'step-cue change', id: 'change-weight' }, [`Change the weight: ${fmtWeight(was)} → ${fmtWeight(will)} lb`, side ? el('span', { class: `fit-${keep}`, id: 'change-side' }, side) : null]));
    }
    const rows = rowsEl(this.thenRows(x));
    if (rows) up.appendChild(rows);
    if (first && x.tips && x.tips.length) up.appendChild(el('div', { class: 'tips fit-1' }, x.tips.slice(0, 2).map(t => el('div', { class: 'tip' }, t))));
    return up;
  }

  /**
   * v1.14: the work-set readout. The weight is the one big number (readable from the floor mid-set); reps and
   * effort follow on one line. v1.18: a bodyweight lift shows its reps big; a hold leaves the room to its clock.
   */
  heroReadout(s, ex) {
    const lvl = effortLevel(this.rules, s.rpeDefault);
    const effort = this.effortWords(s);
    const isBw = isBodyweight(ex, s);
    const added = ex && ex.equipment === 'weighted_bw';
    // on a set he went Back onto, the numbers it was logged or corrected with: what Done or the timer logs again
    // (the screen showed the target while the timer logged the correction)
    const shown = this.shownNumbers(s);
    const w = shown.weight;
    const reps = shown.reps != null ? `${shown.reps}` : (s.repRange ? repsText(s.repRange) : 'max');
    const repsLabel = s.perSide ? 'reps / side' : (reps === '1' ? 'rep' : 'reps');
    const pair = w != null ? pairText(ex, w) : '';
    let big = null;
    let repsInLine = true;
    if (s.holdSeconds) big = null;
    else if (s.target && s.target.height != null) big = el('div', { class: 'hero-weight tile-weight' }, [el('span', { class: 'hw-num' }, `${shown.height}`), el('span', { class: 'hw-unit' }, 'in box')]);
    else if (w != null) big = el('div', { class: 'hero-weight tile-weight' }, [el('span', { class: 'hw-num' }, fmtWeight(w)), el('span', { class: 'hw-unit' }, pair ? 'lb total' : (added ? 'lb added' : 'lb')), pair ? el('div', { class: 'tile-sub' }, pair + ' lb') : null]);
    else if (isBw) { big = el('div', { class: 'hero-weight tile-weight' }, [el('span', { class: 'hw-num' }, reps), el('span', { class: 'hw-unit' }, repsLabel)]); repsInLine = false; }
    else big = el('div', { class: 'hero-weight tile-weight word' }, [el('span', { class: 'hw-num' }, added ? '+0' : (s.baseline || s.retest ? 'Work up' : '?')), added ? el('span', { class: 'hw-unit' }, 'lb added') : null]);
    const bits = [];
    if (s.holdSeconds) bits.push(el('span', { class: 'hl-reps' }, [el('b', {}, `${s.holdSeconds}`), s.perSide ? ' s each side' : ' seconds']));
    else if (repsInLine) bits.push(el('span', { class: 'hl-reps' }, [el('b', {}, reps), ' ', repsLabel]));
    if (effort) {
      if (bits.length) bits.push(el('span', { class: 'hl-sep', 'aria-hidden': 'true' }, '·'));
      bits.push(el('span', { class: 'hl-effort' }, [lvl ? el('span', { class: 'dot effort-' + lvl.key }) : null, effort]));
    }
    return el('div', { class: 'readout step-target hero' + (big ? '' : ' no-weight'), id: 'hero-readout' }, [big, el('div', { class: 'hero-line' }, bits)]);
  }

  /**
   * v1.18: Left and Right side by side, each with its own clock and color. The side to work is lit, the other is
   * dim; a done side shows a check. Tapping Right while Left is still running starts it now (he finished early).
   * Right cannot be tapped in the get-set seconds before the left side starts: there is no left side to cut short.
   */
  sidesPanel(s) {
    const info = this.sideInfo() || { phase: 'left' };
    const ph = info.phase;
    const hold = !!(s.holdSeconds || s.sideSeconds);
    const leftState = ph === 'set' ? 'next' : (ph === 'left' ? 'active' : 'done');
    const rightState = ph === 'right' ? 'active' : (ph === 'over' ? 'done' : (ph === 'switch' ? 'next' : 'later'));
    const half = (side, state, tap) => el(tap ? 'button' : 'div', { class: `side ${side} ${state}`, id: `side-${side}`, type: tap ? 'button' : null, 'aria-label': tap ? 'Start the right side now' : null, onclick: tap ? () => this.switchSideNow() : null }, [
      el('span', { class: 'side-name' }, side === 'left' ? 'Left' : 'Right'),
      el('span', { class: 'side-time', id: `side-${side}-time` }, state === 'done' ? '✓' : '0:00'),
      el('small', { class: 'side-note', id: `side-${side}-note` }, state === 'active' ? (hold ? 'hold' : 'now') : (state === 'done' ? 'done' : (side === 'left' ? 'get set' : (ph === 'switch' ? 'switch sides' : (ph === 'set' ? 'next' : 'tap to start now')))))
    ]);
    return el('div', { class: `sides phase-${ph}${hold ? ' is-hold' : ''}`, id: 'sides' }, [
      half('left', leftState, false),
      half('right', rightState, ph === 'left' || ph === 'switch')
    ]);
  }

  /** v1.35.0: "Last week 95 lb × 5, 6, 6, 5 · Hard ↑ 5 lb", small, under the set (builder.js lastWeekLine). */
  lastLine(s) {
    const l = lastWeekLine(s && s.last, s, this.s.timeline && this.s.timeline.week);
    if (!l) return null;
    const sets = s.last.sets && s.last.sets.length ? s.last.sets : [s.last.topSet];
    const rpes = sets.map(x => x && x.rpe).filter(x => x != null);
    const lvl = rpes.length ? effortLevel(this.rules, Math.max(...rpes)) : null;
    const arrow = l.dir === 'up' ? `↑ ${l.change}` : (l.dir === 'down' ? `↓ ${l.change}` : (l.dir === 'same' ? 'Same' : ''));
    return el('div', { class: 'last-time fit-2', id: 'last-time', 'data-dir': l.dir || '' }, [
      el('span', { class: 'label-inline' }, l.label), ' ', `${l.text}${lvl ? ` · ${lvl.label}` : ''}`,
      arrow ? el('span', { class: 'lt-dir ' + (l.dir || ''), 'aria-label': l.dir === 'same' ? 'same as then' : `${l.dir === 'up' ? 'up' : 'down'} ${l.change} today` }, arrow) : null
    ]);
  }

  renderSet(main, s, paused) {
    const ex = this.plan.exercises[s.exerciseId];
    const kind = s.ramp ? 'Ramp-up' : (s.baseline ? 'Baseline' : (s.retest ? 'Retest' : (s.holdSeconds ? 'Hold' : 'Work')));
    // the pill already says Ramp-up, Baseline or Retest: the line beside it does not say it twice
    const where = this.whereText(s).replace(/^(Ramp-up|Baseline set|Retest set)(?: · |$)/, '');
    const sided = this.sided(s);
    main.appendChild(el('div', { class: 'work-top' }, [
      paused ? this.pausedBanner() : null, this.pill(kind, 'work', paused),
      where && !paused ? el('div', { class: 'step-where' }, where) : null
    ]));
    main.appendChild(el('div', { class: 'step-name big' }, [this.liftName(s, s.name), s.pr ? el('span', { class: 'pr-badge' }, 'PR') : null]));
    main.appendChild(this.heroReadout(s, ex));
    if (sided) main.appendChild(this.sidesPanel(s));
    // v1.21.0: a lift marked slow in plan.json says how, and to use the whole timer
    const slow = ex && ex.slow && !s.ramp && !s.holdSeconds ? el('div', { class: 'pace-slow fit-4', id: 'slow-note' }, [el('b', {}, 'Slow lift. '), el('span', { class: 'fit-3' }, `${ex.slow}. `), 'Use the whole timer.']) : null;
    if (s.auto && !s.holdSeconds) {
      main.appendChild(el('div', { class: 'pace' + (slow ? ' is-slow' : ''), id: 'pace' }, [
        el('div', { class: 'pace-row' }, [el('span', { class: 'pace-text', id: 'pace-text' }, ''), el('span', { class: 'pace-clock', id: 'timer' }, '0:00')]),
        el('div', { class: 'pace-track' }, [el('div', { class: 'pace-fill', id: 'pace-fill' })]),
        slow
      ]));
    } else if (!sided) main.appendChild(this.timerBlock(this.isCountdown(s)));
    // L2: last time. v1.35.0 (Cameron, Dec 14: "I want to see last week lift on the screen (make it small somewhere)
    // to show when I am increasing"): on every work set and hold, finisher too, with how today's ask compares
    const lw = this.lastLine(s);
    if (lw) main.appendChild(lw);
    // v1.14: cues fold behind a tap. They start open on an exercise's first work set (and on baseline and
    // retest sets, whose instructions matter); after that they stay how Cameron last left them for that lift.
    // v1.18: when the screen is short they start closed instead of pushing anything off it (fit()).
    const tipList = (s.tips && s.tips.length) || s.cue ? el('div', { class: 'tips' }, [
      ...(s.tips || []).map(t => el('div', { class: 'tip' }, t)),
      s.cue ? el('div', { class: 'tip note' }, s.cue) : null
    ]) : null;
    const cueBits = [
      s.repRange && !s.holdSeconds && s.repRange[0] !== s.repRange[1] ? el('div', { class: 'step-effort' }, `Range ${repsText(s.repRange)} reps`) : null,
      (s.baseline || s.retest) && s.effortText ? el('div', { class: 'step-effort' }, s.effortText) : null,
      tipList
    ].filter(Boolean);
    if (cueBits.length) {
      const mem = this.s.cuesOpen && this.s.cuesOpen[s.exerciseId];
      const open = this.cuesOpen(s);
      const n = ((s.tips && s.tips.length) || 0) + (s.cue ? 1 : 0);
      // cues he opened with a tap are his to close: fit() never sheds them (no fit-2), the middle scrolls to them instead
      const det = el('details', { class: 'cues' + (mem === true ? '' : ' fit-2'), id: 'cues', open: open || null, 'data-auto': mem == null ? '1' : null }, [
        el('summary', {}, [el('span', {}, n ? `Cues (${n})` : 'Cues'), el('span', { class: 'cues-hint' }, open ? 'Hide' : 'Show')]),
        ...cueBits
      ]);
      // only a tap is remembered (a <details> built open also fires 'toggle')
      det.querySelector('summary').addEventListener('click', () => {
        const opening = !det.open;
        (this.s.cuesOpen = this.s.cuesOpen || {})[s.exerciseId] = opening; det.removeAttribute('data-auto'); det.classList.toggle('fit-2', !opening);
        this.persist(); setTimeout(() => { this.fit(); if (det.open) this.revealCues(det); }, 0);
      });
      det.addEventListener('toggle', () => { const h = det.querySelector('.cues-hint'); if (h) h.textContent = det.open ? 'Hide' : 'Show'; });
      main.appendChild(det);
    }
  }

  /** A warm-up drill, a stretch, an Engine minute, the if-time question. */
  renderOther(main, s, next, paused) {
    const label = { rest: 'Rest', timed: 'Timed', transition: 'Set up', stretch: 'Stretch', decision: 'Your call' }[s.kind] || s.kind;
    const emom = s.blockType === 'emom' || !!s.emom;   // v1.27.0: the Extra's minutes look like the Engine's
    // v1.39.3: the 2,000 m row test is one long step, with no minutes to count (it read "Minute null of null")
    const sided = this.sided(s);
    const where = emom && s.setCount ? `Minute ${s.setIndex} of ${s.setCount}` : (s.where || (s.setCount ? `${s.setIndex} of ${s.setCount}` : ''));
    const calm = this.kindGroup(s) === 'work' ? 'work' : (s.kind === 'rest' ? 'rest' : 'calm');
    main.appendChild(el('div', { class: 'work-top' }, [
      paused ? this.pausedBanner() : null, this.pill(label, calm, paused),
      where && !paused ? el('div', { class: 'step-where' }, where) : null
    ]));
    main.appendChild(el('div', { class: 'step-name' + (s.kind === 'decision' ? '' : ' big') }, [el('span', { class: 'sn-text' }, emom ? s.name.replace(/^Min \d+ of \d+:\s*/, '') : s.name)]));
    if (s.kind !== 'decision') main.appendChild(sided ? this.sidesPanel(s) : this.timerBlock(this.isCountdown(s)));
    if (s.cue) main.appendChild(el('div', { class: 'step-cue fit-2' }, s.cue));
    // v1.27.0: the Extra question comes straight after the finisher's last set, so that set's card (to rate it) shows here
    if (s.kind === 'decision') { const jd = this.justDone(this.lastSetIdx()); if (jd) main.appendChild(jd); }
    if (next) {
      const after = this.steps[this.s.idx + 2];
      const through = (next.kind === 'rest' || next.kind === 'transition') && after;
      // a change-over between two stretches is not news: name what follows it
      main.appendChild(el('div', { class: 'next fit-3' }, next.change && after ? [el('b', {}, 'Next: '), this.describe(after)] : [el('b', {}, 'Next: '), this.describe(next), through ? el('span', { class: 'muted' }, ` → ${this.describe(after)}`) : null]));
    }
  }

  /**
   * v1.18: the big button changes under his thumb (Done becomes Skip rest or Set-up done). A second tap on it within
   * 0.6 s is taken as the same tap, so a double tap cannot skip the rest or confirm a bar change he has not made.
   */
  mainTap(fn) {
    return () => {
      const now = Date.now();
      if (now - this.mainTapMs < 600) return;
      this.mainTapMs = now; fn();
    };
  }
  renderActions(s) {
    const actions = el('div', { class: 'player-actions' });
    const swap = () => (this.swapChoices().length ? el('button', { class: 'btn', id: 'swap-btn', onclick: () => this.openSwap() }, 'Equipment taken') : null);
    if (s.kind === 'set') {
      const ex = this.plan.exercises[s.exerciseId];
      const showEdit = this.editOpen || (s.target && s.target.weight == null && ex && ex.equipment !== 'bodyweight' && !s.holdSeconds) || s.baseline || s.retest || (s.repRange == null && !s.holdSeconds);
      actions.appendChild(this.editPanel(s, ex, showEdit));
      actions.appendChild(el('button', { class: 'btn primary', onclick: this.mainTap(() => this.logSet()) }, [icon('check'), s.holdSeconds ? 'Done early' : 'Done']));
      actions.appendChild(el('div', { class: 'secondary' }, [
        this.isAutoSet(s) ? el('button', { class: 'btn', id: 'extend-btn', onclick: () => this.addSeconds(this.rules.timing.extendSeconds) }, [icon('plus'), `${this.rules.timing.extendSeconds} s`]) : null,
        el('button', { class: 'btn', onclick: () => this.toggleEdit() }, [icon('edit'), this.editOpen ? 'Hide' : 'Edit']),
        el('button', { class: 'btn', onclick: () => this.skip() }, [icon('skip'), 'Skip']),
        // v1.28.1: on the set too, until it is logged (quick set-ups start the set on their own)
        !s.done && this.swapChoices(this.swapAt()).length ? el('button', { class: 'btn', id: 'swap-btn', onclick: () => this.openSwap() }, 'Taken') : null
      ]));
    } else if (s.kind === 'decision') {
      actions.appendChild(el('button', { class: 'btn primary', onclick: this.mainTap(() => this.decide(true)) }, 'Do it'));
      actions.appendChild(el('div', { class: 'secondary' }, [el('button', { class: 'btn', onclick: () => this.decide(false) }, 'Skip it')]));
    } else if (this.waiting()) {
      // v1.5: what comes next starts only after this tap; then the get-ready count runs
      const next = this.steps[this.s.idx + 1];
      actions.appendChild(el('button', { class: 'btn primary', id: 'confirm-btn', onclick: this.mainTap(() => this.confirmSetup()) }, [icon('check'), next && next.kind === 'set' ? 'Set-up done' : 'Ready']));
      actions.appendChild(el('div', { class: 'secondary' }, [el('button', { class: 'btn', onclick: () => this.addSeconds(30) }, [icon('plus'), '30 s']), swap()]));
    } else {
      // v1.27.0: Skip rest goes to the get-ready count; in the count the button starts the set at once
      const toReady = this.canSkipToReady();
      actions.appendChild(el('button', { class: 'btn primary', id: 'next-btn', onclick: this.mainTap(() => this.skipRest()) }, [icon('skip'), s.kind === 'rest' && toReady ? 'Skip rest' : (this.leadsIn() ? 'Start now' : (s.kind === 'rest' ? 'Skip rest' : 'Next'))]));
      actions.appendChild(el('div', { class: 'secondary' }, [el('button', { class: 'btn', onclick: () => this.addSeconds(30) }, [icon('plus'), '30 s']), swap()]));
    }
    return actions;
  }

  lastSetOf(exerciseId) {
    for (let i = this.s.idx - 1; i >= 0; i--) { const x = this.steps[i]; if (x.kind === 'set' && x.exerciseId === exerciseId && !x.ramp) return x; }
    return null;
  }

  timerBlock(countdown) {
    if (!countdown) return el('div', { class: 'timer small', id: 'timer' }, '0:00');
    const ring = el('div', { class: 'ring-wrap' });
    ring.innerHTML = `<svg class="ring" viewBox="0 0 220 220" aria-hidden="true"><circle class="ring-bg" cx="110" cy="110" r="${RING_R}"/><circle class="ring-fg" id="ring-fg" cx="110" cy="110" r="${RING_R}" stroke-dasharray="${RING_C.toFixed(1)}" stroke-dashoffset="0"/></svg>`;
    ring.appendChild(el('div', { class: 'timer ring-timer', id: 'timer' }, '0:00'));
    return ring;
  }

  editPanel(s, ex, open) {
    const rec = s.record || {};
    // v1.16: a flagged number stays in the boxes while it waits for a fix or a second Done
    // v1.18: so do numbers typed before Hide
    const held = this.flag && this.flag.idx === this.s.idx ? this.flag : (this.typed || null);
    const wVal = held ? (held.weight == null ? '' : held.weight) : (rec.weight != null ? rec.weight : (s.target && s.target.weight != null ? s.target.weight : ''));
    const rVal = held ? (held.reps == null ? '' : held.reps) : (rec.reps != null ? rec.reps : (s.holdSeconds ? s.holdSeconds : (s.target && s.target.reps != null ? s.target.reps : '')));
    const pVal = this.pendingRpe != null ? this.pendingRpe : (rec.rpe != null ? rec.rpe : this.defaultRpe(s));
    const wStep = ex ? incrementFor(this.rules, s.exerciseId, ex) : 5;
    const isBw = isBodyweight(ex, s);
    const box = s.target && s.target.height != null ? this.shownNumbers(s).height : null;   // v1.38.0
    const panel = el('div', { class: 'edit-panel' + (isBw && box == null ? ' one' : ''), id: 'edit-panel', hidden: !open });
    if (held && held.text) panel.appendChild(el('div', { class: 'num-flag', id: 'num-flag', role: 'alert' }, [el('b', {}, 'Check this number. '), `${held.text}. Fix it, or tap Done again to keep it.`]));
    // v1.15: on a barbell lift, + on an empty box starts at the empty bar (one tap used to log 5 lb)
    const bar = ex && ex.equipment === 'barbell' && this.rules.rampUp ? this.rules.rampUp.barWeightLb : null;
    if (!isBw) panel.appendChild(field(ex && ex.equipment === 'weighted_bw' ? 'Added lb' : (isPair(ex) ? 'Total of both (lb)' : 'Weight (lb)'), 'in-weight', wVal, wStep || 2.5, bar));
    if (box != null) panel.appendChild(field('Box (in)', 'in-height', box, ex.height.step));
    panel.appendChild(field(s.holdSeconds ? 'Seconds' : 'Reps', 'in-reps', rVal, 1));
    if (!s.ramp) {
      const chips = effortChips(this.rules, pVal, lvl => {
        this.pendingRpe = lvl.rpe;
        chips.querySelectorAll('.effort-chip').forEach(b => b.classList.toggle('on', b.dataset.key === lvl.key));
      });
      chips.classList.add('span-all');
      panel.appendChild(chips);
    }
    return panel;
  }
  /**
   * Edit opens the boxes and the set waits for Done. v1.18: Hide keeps what was typed (the boxes stay behind it) and
   * lets the timer end the set again, logging those numbers; it used to drop them and leave the set at 0:00. A number
   * held for a second look keeps waiting for Done.
   */
  toggleEdit() {
    if (this.editOpen) {
      const v = this.readInputs();
      this.typed = { weight: v.weight, reps: v.reps, ...(v.height > 0 ? { height: v.height } : {}) };
      // the timer ends the set again, unless a flagged number waits for a look, or the set's time is (nearly) up:
      // then Hide only closes the boxes and the set waits for Done (it was logged the moment Hide was tapped)
      const left = this.step && this.step.kind === 'set' ? this.stepSeconds(this.step) - this.elapsedInStep() : 0;
      if (!(this.flag && this.flag.idx === this.s.idx) && left > HIDE_KEEPS_WAITING) this.s.manual = false;
    }
    this.editOpen = !this.editOpen;
    if (this.editOpen) this.s.manual = true;
    this.renderStep();
  }
  openEdit() { this.editOpen = true; this.s.manual = true; this.renderStep(); }

  /**
   * v1.18 (Cameron: "have to scroll down to see everything", "3 digits in weight cut off", "too busy"): make the
   * middle of the screen fit. Text on one line is shrunk until it fits its box, never cut. If the middle is still
   * taller than its space it sheds detail in steps (the cues of a first set close; tight-1: smaller numbers, and if
   * that alone is enough the closed Cues row goes; tight-2: last time, cues and the second "then" rows go; tight-3: effort words and notes go; then two things in an order that depends on
   * the screen: the last-set steppers fold into its title, and the first "then" row and the plates per side go. On a
   * screen that waits for his tap, what to set up outlasts the steppers (they fold at 3, the rest goes at 4); on a
   * plain rest the steppers outlast the list of what follows). Only if all of that is not enough does the middle
   * scroll inside itself; the header and the buttons never move.
   */
  fit() {
    const c = this.container;
    const p = c && c.querySelector('.player');
    const main = p && p.querySelector('.step-main');
    if (!main) return;
    const act = p.querySelector('.player-actions');
    if (act) document.body.style.setProperty('--actions-h', `${Math.round(act.getBoundingClientRect().height)}px`);
    // a toast sits over the strip: the one part of the screen that is not needed for the next few seconds
    const strip = p.querySelector('.strip');
    if (strip) document.body.style.setProperty('--strip-top', `${Math.round(strip.getBoundingClientRect().top)}px`);
    // where he is: full names, then short names, then a smaller size
    const blk = p.querySelector('#where .block');
    if (blk) {
      blk.textContent = blk.dataset.full; fitText(blk, 13.5);
      if (blk.style.fontSize || blk.classList.contains('wrap')) { blk.textContent = blk.dataset.short; fitText(blk, 12); }
    }
    fitText(p.querySelector('#fin-row'), 12);
    const texts = () => {
      p.querySelectorAll('.step-name, .un-target, .hero-weight, .hero-line, .step-where, .jd-name, .jd-sub, .jd-num, .un-row, .last-time, .side-time').forEach(n => fitText(n, n.classList.contains('step-name') ? 18 : (n.classList.contains('hero-weight') ? 30 : 12)));
    };
    const cues = p.querySelector('details.cues');
    const cuesAuto = cues && cues.getAttribute('data-auto') === '1' && this.cuesOpen(this.step);
    // cues he opened with a tap stay open whatever the room: the rest is fitted as if they were closed
    const cuesByHand = !!cues && !cues.hasAttribute('data-auto') && cues.open;
    if (cuesAuto) cues.open = true;
    if (cuesByHand) cues.open = false;
    p.classList.remove('overflowing', 'no-cues');
    const fits = () => main.scrollHeight <= main.clientHeight + 1;
    let level = 0;
    for (; level <= TIGHTEST; level++) {
      for (let k = 1; k <= TIGHTEST; k++) p.classList.toggle(`tight-${k}`, k <= level);
      if (cuesAuto) cues.open = level === 0;
      texts();
      if (fits()) break;
      // the cues of a first set do not fit open: closed at full size comes before smaller numbers
      if (level === 0 && cuesAuto) { cues.open = false; texts(); if (fits()) break; }
      // half a step between 1 and 2: the closed Cues row goes first (the cues are also in the ⋯ menu); "last time"
      // and the size of the numbers stay
      if (level === 1 && cues && !cuesByHand) {
        p.classList.add('no-cues'); texts();
        if (fits()) break;
        p.classList.remove('no-cues');
      }
    }
    if (cuesByHand) cues.open = true;
    p.setAttribute('data-fit', String(Math.min(level, TIGHTEST)));
    p.classList.toggle('overflowing', main.scrollHeight > main.clientHeight + 1);
  }

  updateTimerDom() {
    const c = this.container;
    const s = this.step; if (!s) return;
    const paused = this.s.pausedAt != null;
    const want = this.phaseKind(this.kindGroup(s));
    if (document.body.getAttribute('data-kind') !== want) document.body.setAttribute('data-kind', want);
    const set = (id, text) => { const n = c.querySelector(id); if (n && n.textContent !== text) n.textContent = text; return n; };
    // v1.18: time in the gym keeps running whatever the session clock does
    set('#gym-clock', fmtGym(this.gymMs() / 1000));
    if (paused) set('#paused-for', fmtGym((Date.now() - this.s.pausedAt) / 1000));
    const t = c.querySelector('#timer');
    const info = this.sided(s) ? this.sideInfo() : null;
    if (info) {
      // left and right, each with its own clock
      const a = this.s.sideAt;
      const lt = info.phase === 'set' ? a.leftEnd - a.start : (info.phase === 'left' ? info.rem : null);
      const rt = info.phase === 'right' ? info.rem : (info.phase === 'over' ? null : a.end - a.rightStart);
      if (lt != null) set('#side-left-time', fmtClock(Math.ceil(lt)));
      if (rt != null) set('#side-right-time', fmtClock(Math.ceil(rt)));
      if (info.phase === 'switch') set('#side-right-note', `switch sides · ${Math.ceil(info.rem)}`);
    }
    if (t && s.kind === 'set' && s.auto && !s.holdSeconds) {
      // pace bar: which rep the tempo says you should be on
      const e = this.elapsedInStep();
      const auto = this.autoOn();
      const tt = auto ? fmtClock(Math.ceil(Math.max(0, this.stepSeconds(s) - e))) : fmtClock(e);
      if (t.textContent !== tt) t.textContent = tt;
      const reps = this.shownNumbers(s).reps || null;
      const pt = c.querySelector('#pace-text');
      const pf = c.querySelector('#pace-fill');
      if (pt && reps) {
        let txt;
        if (info) {
          const a = this.s.sideAt;
          // each side paced on its own clock: Right started early or given more time keeps its own rep count
          const repAt = (from, to) => { const per = Math.max(0.5, (to - from) / reps); return `rep ${Math.min(reps, Math.floor(Math.max(0, e - from) / per) + 1)} of ${reps}`; };
          if (info.phase === 'set') txt = 'Get set';
          else if (info.phase === 'left') txt = `Left · ${repAt(a.start, a.leftEnd)}`;
          else if (info.phase === 'switch') txt = 'Switch sides';
          else if (info.phase === 'right') txt = `Right · ${repAt(a.rightStart, a.end)}`;
          else txt = 'Finish the set';
        } else {
          const w = e - (s.startSeconds || 0);
          txt = w < 0 ? 'Get set' : (w < reps * s.repSeconds ? `Rep ${Math.min(reps, Math.floor(w / s.repSeconds) + 1)} of ${reps}` : 'Finish the set');
        }
        if (pt.textContent !== txt) pt.textContent = txt;
      }
      if (pf) pf.style.width = `${Math.min(100, 100 * e / (this.stepSeconds(s) || 1)).toFixed(1)}%`;
    } else if (t && this.isCountdown(s)) {
      // v1.5: a set-up step that waits for the tap counts down to zero and holds there. v1.18: after a tap during
      // a rest the clock runs on to that same zero (the get-ready count follows it), so it does not jump at the tap
      const tapped = this.s.confirmed && s.kind === 'rest' && this.needsConfirm() && !this.isReady();
      const hold = this.waiting() || tapped ? this.holdAt(s) : 0;
      const rem = Math.max(0, this.remainingInStep(s) - hold);
      const tt = fmtClock(Math.ceil(rem));
      if (t.textContent !== tt) t.textContent = tt;
      t.classList.toggle('warn', !this.leadsIn() && rem <= this.rules.timing.restWarningSeconds && rem > 0);
      const fg = c.querySelector('#ring-fg');
      const total = (this.stepSeconds(s) - hold) || 1;
      if (fg) fg.setAttribute('stroke-dashoffset', (RING_C * (1 - rem / total)).toFixed(1));
      const bar = c.querySelector('#rest-fill');
      if (bar) bar.style.width = `${Math.max(0, Math.min(100, 100 * rem / total)).toFixed(1)}%`;
    } else if (t) {
      const tt = fmtClock(this.elapsedInStep());
      if (t.textContent !== tt) t.textContent = tt;
    }
    const clock = c.querySelector('#clock');
    if (clock) {
      const p = this.projection();
      const d = p.deltaSeconds;
      const abs = Math.abs(d);
      const label = abs < 60 ? 'on time' : `${Math.round(abs / 60)} min ${d > 0 ? 'behind' : 'ahead'}`;
      // v1.18: a session that is planned longer than the cap no longer shows Trim from the first minute (the menu
      // still offers it); the chip is for falling behind
      const trim = d >= 60 || (p.overCapSeconds > 0 && this.s.timeline.plannedSeconds <= (this.plan.sessionCapMinutes || 60) * 60);
      // v1.28.0: with nothing behind, a small scissors stays by the clock while there is something to cut (v1.39.0:
      // with its name on it)
      // v1.35.0: and after a trim, while it can be undone (what is cut shows ticked)
      const offer = !trim && (this.canShorten() || this.canUntrim());
      const key = `${fmtMinutes(p.remaining)}|${fmtTime(p.finishAt)}|${label}|${trim}|${offer}`;
      if (clock.dataset.key !== key) {
        clock.dataset.key = key;
        clock.innerHTML = '';
        clock.classList.toggle('has-trim', trim);
        clock.appendChild(el('span', { class: 'st-left' }, [`${fmtMinutes(p.remaining)} left`, el('span', { class: 'st-ends' }, ` · ends ${fmtTime(p.finishAt)}`)]));
        clock.appendChild(el('span', { class: 'delta ' + (d >= 60 ? 'behind' : (d <= -60 ? 'ahead' : '')) }, label));
        // a 40 px tap area around a small pill, so the strip keeps its height
        if (trim || offer) clock.appendChild(el('span', { class: 'chip-btn trim-hit' + (trim ? '' : ' quiet'), id: 'trim-btn', role: 'button', 'aria-label': 'Trim: pick what to cut', title: 'Trim',
          onclick: e => { e.stopPropagation(); this.openTrim(); } }, [el('span', { class: 'trim-pill' }, [icon('scissors'), 'Trim'])]));
      }
      // keep segment fills moving with the clock
      const blocks = this.blockSummary();
      const segs = c.querySelectorAll('.strip-bar .seg');
      blocks.forEach((b, i) => { const f = segs[i] && segs[i].querySelector('.seg-fill'); if (f) f.style.width = `${b.planned ? Math.min(100, Math.round(100 * b.done / b.planned)) : (b.doneSteps === b.steps ? 100 : 0)}%`; });
    }
  }
}

function modalOpen() {
  const m = document.getElementById('modal');
  return !!(m && !m.hidden);
}

function field(label, id, value, step, start) {
  const input = el('input', { type: 'number', id, value: value === '' ? '' : String(value), step: String(step), inputmode: 'decimal' });
  const minus = el('button', { type: 'button', 'aria-label': 'less', onclick: () => { input.value = String(Math.max(0, (Number(input.value) || 0) - step)); } }, '−');
  const plus = el('button', { type: 'button', 'aria-label': 'more', onclick: () => { input.value = String(input.value === '' && start ? start : (Number(input.value) || 0) + step); } }, '+');
  return el('div', { class: 'field' }, [el('label', { for: id }, label), el('div', { class: 'stepper' }, [minus, input, plus])]);
}
