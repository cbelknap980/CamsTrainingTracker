// app.js - app shell: boot, tabs, Home, Progress (with the log since v1.9), Plan, Runs, Settings, and the start/resume/summary flow.

import { loadData, APP_VERSION, weekNumber, phaseForWeek, todaysSessionId, sessionById, exerciseName, fmtWeight, fmtDate, fmtMinutes, fmtTime, toISODate, repsText, effortPlain, effortLabel, equipmentFor, isPair, isBodyweight, pairText, weightWithPair, roundEst, snapLoad, setText, loadOf } from './data.js';
import { buildTimeline, lastResults, workLeft, weightRunsText } from './builder.js';
import { applyCuts, cutChoices, cutsWork, shortOptions } from './trim.js';
import { openTrimSheet, timePresets } from './trim-view.js';
import { icon } from './icons.js';
import { Player, playTones } from './player.js';
import { learnPacing, pacingLines, pacingConfig } from './pacing.js';
import { saveSession, renderSummary, renderReview, setsTable, rateUnratedButton, gymSecondsOf, pausedInGym, isUnchecked, fmtLong } from './logger.js';
import { epley, targetFromBenchmark, estimateStart, incrementFor, heavyStartDue, heavyStartTarget, flatWords, stalledLifts, progressBias } from './progression.js';
import { poundsLifted, lastSame, volumeLine } from './share-card.js';
import { getTargets, setTarget, setTargets, replaceTarget, getSessions, getRuns, putRun, deleteSession, putSession, getInProgress, clearInProgress, getPendingReview, setPendingReview, clearPendingReview, getSettings, saveSettings, setSettingsDefaults, wipeAll, getPairTotals, setPairTotals, pairWeightsOnFile, doublePairWeights, kvGet, getCheckins, addCheckin, getCoachApplied, setCoachApplied, newId } from './store.js';
import { backupNow, downloadBackup, restoreFromFile, exportExcel } from './export.js';
import { renderArchitecture } from './architecture.js';
import { renderProgress } from './progress.js';
import { owedNow, owedSize, buildCatchUpSession, slackDays, engineAddOn, ranIntervals, withOwedEngine, workOf, liftForDay, liftDoneOn, nextLift, shortName } from './catchup.js';
import { owedList, openLeftOutSheet } from './catchup-view.js';
import { renderRunsTab, runForm, openRunText, countItBlock } from './runs-view.js';
import { weekRuns, runLine, openRunDays, runCheckinSay } from './runs.js';
import { importFromGarmin } from './garmin.js';
import { getSync, saveSync, clearSync, parseRepo, checkAccess, pushNow, pullNow, pullCoach, startAutoSync, setupLink, readSetupLink, SYNC_FILE, queueFoodOp, foodOutboxState, pullFoodInbox, sendFoodOps } from './sync.js';
import { renderPlan } from './plan-view.js';
import { openLiftDetail } from './lift-detail.js';
import { runUpgrades } from './upgrade.js';
import { changesFor, replyFor, pendingAdjustments, withRest, keepsOwnTarget, staleAdjustment } from './coach.js';
import { ownTargetFlagged } from './lift-goal.js';
import { el, toast, showModal, closeModal, confirmDialog, installHaptics, setHaptics, haptic, onBack, dropBack, infoBtn, transition, swipeToDelete, syncStatusBar, countUp, effortChips } from './ui.js';
import { weekRings, ringsCard, proteinRing, coreRing, openVo2Sheet } from './rings.js';
import { renderNutritionTab, proteinHomeCard, proteinToday, refreshRemoteNote } from './nutrition-view.js';
import { flaggedGroups, applyNumberFix, rateSavedSet, impossibleNumber } from './sanity.js';
import { engineTargets } from './engine.js';
import { engineCard } from './engine-view.js';
import { nextPart } from './next-view.js';
import { coreHomeCard, coreWeek, openCore } from './core-view.js';
import { getCore, getCoreInProgress } from './store.js';

const view = document.getElementById('view');
let D = null; // { plan, rules, settingsDefaults, architecture }
let player = null;
let currentTab = 'home';
let installPrompt = null; // Chrome's deferred install prompt, when the app is not installed yet
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installPrompt = e; if (currentTab === 'home' && !player && D) renderHome(); });
window.addEventListener('appinstalled', () => { installPrompt = null; if (currentTab === 'home' && !player && D) renderHome(); });
const isInstalled = () => window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
// a computer browser: not the installed app, and a wide window or a mouse
// (a phone in Chrome's Desktop site mode has a wide window but still a touch pointer, so width alone is not enough)
const onComputer = () => !isInstalled() && window.matchMedia('(hover: hover) and (pointer: fine)').matches;

async function boot() {
  // v1.32.1: the modules all loaded; index.html's check stops waiting for the app
  window.__appStarted = true;
  try {
    D = await loadData();
  } catch (e) {
    view.innerHTML = '';
    view.appendChild(el('div', { class: 'card' }, [el('h2', {}, 'Could not load the plan data'), el('p', { class: 'muted' }, String(e.message || e))]));
    return;
  }
  setSettingsDefaults(D.settingsDefaults);
  // v1.14: tap buzz (follows the vibrate setting) and the status bar color per workout phase
  installHaptics();
  getSettings().then(st => setHaptics(!st.cues || st.cues.vibrate !== false)).catch(() => {});
  syncStatusBar();
  // v1.9: a computer gets the sidebar layout and full-width pages
  document.body.classList.toggle('computer', onComputer());
  document.getElementById('sync-chip').addEventListener('click', onSyncChip);
  document.querySelectorAll('#tabs .tab').forEach(b => {
    b.prepend(icon(b.dataset.view));
    b.addEventListener('click', () => {
      // v1.14: tapping the tab you are on scrolls it to the top; another tab comes back where you left it
      if (b.dataset.view === currentTab && !player) { window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
      if (b.dataset.view === 'progress' && currentTab !== 'progress') progressMode = 'overview';
      showTab(b.dataset.view, { restore: true });
    });
  });
  const sb = document.getElementById('settings-btn'); sb.innerHTML = ''; sb.appendChild(icon('settings'));
  sb.addEventListener('click', () => renderSettings());
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  await startSync();
  await updateWeekChip();
  updateSyncChip();
  syncCoach();
  // v1.20.2: food tapped on the computer reaches the phone when the app opens or comes back to the front; the
  // computer sends any taps still waiting when it comes back online
  checkFoodInbox();
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkFoodInbox(); });
  window.addEventListener('online', () => sendFoodOps().catch(() => null).then(refreshRemoteNote));
  if (await pairPrompt(() => openApp())) return;
  openApp();
}

/**
 * v1.7 sync. A set-up link (#sync=...) turns this device into one that only views. A viewing device downloads
 * the phone's copy before the first screen (8 s limit, so a bad connection never blocks the app). The phone
 * uploads on its own after each saved change.
 */
async function startSync() {
  try {
    const link = readSetupLink(location.hash);
    if (link) {
      history.replaceState(null, '', location.pathname + location.search);
      await saveSync({ repo: link.repo, token: link.token, role: 'viewer', lastPulledExport: null, lastError: null });
      toast('Sync set up on this device');
    }
    const cfg = await getSync();
    if (cfg && cfg.role === 'viewer') await Promise.race([pullNow(), new Promise(r => setTimeout(r, 8000))]);
  } catch (e) { /* sync never stops the app from opening */ }
  startAutoSync(() => ({ appVersion: APP_VERSION, planVersion: D.plan.planVersion }), r => { if (!r.ok) toast('Upload to the computer copy failed. It will retry.', 3500); updateSyncChip(); });
  // v1.18.1: one-time changes to data an older version saved (after the computer's pull, before the Garmin import,
  // and with the upload listening, so the phone's copy goes up changed)
  try {
    const up = await runUpgrades();
    if (up && up.runs) toast('Garmin runs now count for a planned run only after you tap Count it on the Runs tab.', 6000);
  } catch (e) { /* an upgrade never stops the app from opening */ }
  // v1.10: the phone picks up new Garmin runs in the background when the app opens
  getSync().then(cfg => {
    if (!cfg || cfg.role !== 'phone') return;
    importFromGarmin({ plan: D.plan, rules: D.rules }).then(r => {
      if (!r || !r.ok || !r.added) return;
      toast(`${r.added} ${r.added === 1 ? 'run' : 'runs'} added from Garmin`, 3500);
      // redraw only a screen that shows runs: the Runs tab, or Home while it is asking for today's run
      if (document.getElementById('garmin-row') || (document.getElementById('run-ask') && !document.getElementById('run-done'))) showTab(currentTab);
    }).catch(() => { /* Garmin never stops the app */ });
  });
}

// ---- v1.9: sync status in the header ----
const clock = iso => new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
const dayClock = iso => (toISODate(new Date(iso)) === toISODate(new Date()) ? clock(iso) : `${fmtDate(iso)} ${clock(iso)}`);
async function updateSyncChip() {
  const chip = document.getElementById('sync-chip');
  const cfg = await getSync();
  if (!cfg || !cfg.repo) { chip.hidden = true; return; }
  chip.hidden = false;
  // v1.15: the word and the time are separate, so a narrow phone can show just the time (the chip used to squeeze
  // the week pill onto three lines)
  let word, when = null, bad = !!cfg.lastError;
  if (cfg.role === 'viewer') { word = bad ? 'Could not reach the phone copy' : (cfg.lastPulledExport ? 'From phone' : 'Nothing from the phone yet'); if (!bad && cfg.lastPulledExport) when = dayClock(cfg.lastPulledExport); }
  else { word = bad || cfg.dirty ? 'Upload waiting' : (cfg.lastPushedAt ? 'Synced' : 'Sync on'); if (!bad && !cfg.dirty && cfg.lastPushedAt) when = dayClock(cfg.lastPushedAt); }
  chip.className = 'sync-chip' + (bad ? ' bad' : '') + (when ? ' has-time' : '');
  chip.title = (cfg.lastError || '') + (cfg.role === 'viewer' ? ' Click to load the newest copy from the phone.' : ' Tap to upload now.');
  chip.setAttribute('aria-label', when ? `${word} at ${when}` : word);
  chip.innerHTML = '';
  chip.append(el('span', { id: 'sync-chip-text' }, [el('span', { class: 'sc-word' }, word), when ? el('span', { class: 'sc-time' }, [el('span', { class: 'sc-dot' }, ' · '), when]) : null]), icon('refresh'));
}
async function onSyncChip() {
  const chip = document.getElementById('sync-chip');
  const cfg = await getSync();
  if (!cfg || !cfg.repo) return;
  chip.classList.add('busy');
  if (cfg.role === 'viewer') {
    const r = await pullNow();
    toast(r.ok ? (r.empty ? 'Nothing uploaded yet' : (r.changed ? `Loaded ${r.sessions} sessions, ${r.runs} runs` : 'Already up to date')) : r.error, 3500);
    await updateWeekChip();
    await syncCoach(true);
    if (r.ok && r.changed && !(await pairPrompt(() => showTab(currentTab)))) showTab(currentTab);
  } else {
    await checkFoodInbox(true);
    const r = await pushNow(APP_VERSION, D.plan.planVersion);
    toast(r.ok ? 'Uploaded' : r.error, 3500);
    await syncCoach(true);
  }
  updateSyncChip();
}

/**
 * v1.20.2: on the phone, apply food logged on the computer (at most every 20 s unless forced). Says what came in and
 * redraws Home or Nutrition, where it shows.
 */
let foodInboxAt = 0;
async function checkFoodInbox(force) {
  if (!force && Date.now() - foodInboxAt < 20000) return;
  foodInboxAt = Date.now();
  try {
    const r = await pullFoodInbox();
    if (!r.ok || r.skipped) return;
    const n = (r.added || 0) + (r.removed || 0) + (r.changed || 0);
    if (!n) return;
    const parts = [r.added ? `${r.added} added` : null, r.changed ? `${r.changed} changed` : null, r.removed ? `${r.removed} deleted` : null].filter(Boolean);
    toast(`Food from your computer: ${parts.join(', ')}`, 3500);
    if ((currentTab === 'home' || currentTab === 'nutrition') && !player && document.getElementById('modal').hidden) showTab(currentTab, { restore: true });
  } catch (e) { /* the computer's food never stops the phone */ }
}

/**
 * v1.9: read the coach's file. On the phone, apply adjustments it has not applied yet (a target, or a rest offset
 * from the plan, kept inside the check-in limits). The computer only shows the replies.
 */
async function syncCoach(rerender) {
  try {
    const cfg = await getSync();
    const r = await pullCoach();
    let applied = 0;
    if (r.file && (!cfg || cfg.role !== 'viewer')) {
      const done = await getCoachApplied();
      const todo = pendingAdjustments(r.file, done, D.plan);
      const sessions = todo.length ? await getSessions() : [];
      const kept = [], stale = [];
      for (const a of todo) {
        // v1.18.12: a target he set himself since his last session of the lift stays (unless he saved it past a warning)
        const mine = a.exerciseId && (a.weight != null || a.reps != null) && keepsOwnTarget((await getTargets())[a.exerciseId], sessions, a.exerciseId);
        // v1.18.15: a coach change worked out before a later session of that lift is left out too
        const old = !mine && a.exerciseId && (a.weight != null || a.reps != null) && staleAdjustment(a, sessions);
        const own = mine || old;
        if (mine) kept.push(a.exerciseId);
        if (old) stale.push(a.exerciseId);
        if (a.exerciseId && (a.weight != null || a.reps != null) && !own) {
          const patch = { source: 'coach', updated: new Date().toISOString() };
          // v1.18.10: a coach weight lands on a weight he can load too (92.5 -> 90)
          if (a.weight != null) patch.weight = snapLoad(D.rules, D.plan.exercises[a.exerciseId], Number(a.weight));
          if (a.reps != null) patch.reps = Number(a.reps);
          await setTarget(a.exerciseId, patch);
        }
        if (a.restDelta != null) {
          const key = a.exerciseId || `session:${a.sessionId}`;
          const cur = (await getSettings()).restAdjust || {};
          await saveSettings({ restAdjust: { [key]: withRest(cur, key, Number(a.restDelta))[key] || 0 } });
        }
        done.push(a.id); applied++;
      }
      if (applied) {
        await setCoachApplied(done);
        const n = applied - kept.length - stale.length;
        const names = [...new Set(kept)].map(id => (D.plan.exercises[id] || { name: id }).name);
        toast([n > 0 ? `Coach updated ${n} ${n === 1 ? 'thing' : 'things'}.` : '', names.length ? `Kept the target you set on ${names.join(', ')}.` : '', stale.length ? `Skipped an older coach change for ${[...new Set(stale)].map(id => (D.plan.exercises[id] || { name: id }).name).join(', ')}; you trained it since.` : '', 'See Plan.'].filter(Boolean).join(' '), names.length || stale.length ? 5000 : 3500);
      }
    }
    if ((rerender || applied) && (currentTab === 'plan' || currentTab === 'home')) showTab(currentTab);
  } catch (e) { /* the coach file never stops the app */ }
}

async function openApp() {
  const inProgress = await getInProgress();
  // v1.18: a finished session that was never saved comes back first (the app closed or reloaded on Review)
  const pending = await pendingReview();
  if (pending) {
    // its own in-progress copy, if the app closed before that was cleared, is not offered as a Resume
    if (inProgress && inProgress.startedISO === pending.startedAt) clearInProgress().catch(() => {});
    onSessionFinished(pending, { restored: true });
    toast('This session is not saved yet. Check it and tap Save.', 4500);
    return;
  }
  if (inProgress && inProgress.status === 'running') {
    const fresh = Date.now() - (inProgress.lastTick || 0) < D.rules.timing.resumeWindowHours * 3600000;
    // v1.18: past the resume window a session with sets logged is offered to save or discard (it was deleted
    // without a word after 3 hours away, logged sets and all)
    const logged = ((inProgress.timeline && inProgress.timeline.steps) || []).some(st => st.kind === 'set' && st.record && st.record.done && !st.record.skipped);
    if (fresh || logged) { offerResume(inProgress, { stale: !fresh }); return; }
  }
  if (inProgress) clearInProgress().catch(() => {});
  if (!(await openShortcut())) showTab('home');
}

/**
 * v1.18: the finished session waiting on Review, or null. One that was saved after all (the app closed between Save
 * and the summary) or that cannot be read is dropped.
 */
async function pendingReview() {
  const p = await getPendingReview().catch(() => null);
  if (!p) return null;
  const sessions = p.timeline && Array.isArray(p.sets) ? await getSessions() : null;
  if (!sessions || (p.recordId && sessions.some(x => x.id === p.recordId))) { await clearPendingReview().catch(() => {}); return null; }
  return p;
}

/**
 * v1.14: long-press the app icon on Android for shortcuts (manifest.webmanifest): ?go=today opens today's
 * session preview (Home on a day without a lift, or once it is done), ?go=runs and ?go=progress open those tabs.
 */
async function openShortcut() {
  const go = new URLSearchParams(location.search).get('go');
  if (!go) return false;
  try { history.replaceState(history.state, '', location.pathname + location.hash); } catch (e) { /* ignore */ }
  if (go === 'runs' || go === 'progress' || go === 'plan' || go === 'nutrition') { showTab(go); return true; }
  if (go === 'today') {
    const settings = await getSettings();
    const today = new Date();
    const id = todaysSessionId(D.plan, today);
    if (id && sessionById(D.plan, id)) {
      // v1.39.4: the lift Home offers, also on swapped days; Home itself once he has lifted today or the week's lifts are done
      const sessions = await getSessions();
      const week = weekNumber(today, settings.startDate);
      const lift = liftDoneOn(D.plan, sessions, today) ? null : liftForDay(D.plan, sessions, today, week);
      if (!lift) return false;
      currentTab = 'home'; previewSession(lift.id, week); return true;
    }
    if (id && D.plan.runs.some(r => r.id === id)) { showTab('runs'); return true; }
  }
  return false;
}

/**
 * v1.5: two-dumbbell lifts changed from per-dumbbell numbers to totals. If older numbers are on the phone,
 * ask once whether to double them. Returns true when the question is on screen (then() runs after the answer).
 */
async function pairPrompt(then) {
  if (await getPairTotals()) return false;
  const ids = Object.entries(D.plan.exercises).filter(([, ex]) => isPair(ex)).map(([id]) => id);
  const found = await pairWeightsOnFile(ids);
  if (!found.length) { await setPairTotals('none'); return false; }
  view.innerHTML = '';
  window.scrollTo(0, 0);
  // v1.7.1: one answer per lift, because the saved numbers can be a mix of one-dumbbell weights and totals.
  // v1.15: the choices name the dumbbells (Two 35s / Two 70s), the tab bar hides until it is answered (leaving by a
  // tab brought it back on every open), Save stays in view, and "Leave them as they are" answers it in one tap.
  document.body.classList.add('asking');
  const picks = {};
  const finish = async toDouble => {
    if (toDouble.length) await doublePairWeights(toDouble);
    await setPairTotals(toDouble.length === found.length ? 'doubled' : (toDouble.length ? 'mixed' : 'kept'));
    document.body.classList.remove('asking');
    toast(toDouble.length ? `Doubled ${toDouble.length} of ${found.length}. Dumbbell weights are totals now.` : 'Left as they were.');
    then();
  };
  const save = () => finish(found.filter(f => picks[f.id] === 'one').map(f => f.id));
  const saveBtn = el('button', { class: 'btn primary', id: 'pair-save', disabled: true, onclick: save }, 'Save');
  const left = el('span', { class: 'pair-left' }, `${found.length} to answer`);
  const rows = found.map(f => {
    const w = f.weight;
    const result = el('div', { class: 'pair-result muted' }, 'Pick the pair you held');
    const seg = el('div', { class: 'segmented' });
    const draw = () => {
      seg.innerHTML = '';
      [['total', `Two ${fmtWeight(w / 2)}s`], ['one', `Two ${fmtWeight(w)}s`]].forEach(([k, label]) => seg.appendChild(el('button', { type: 'button', class: picks[f.id] === k ? 'on' : '', 'data-pick': k, onclick: () => {
        picks[f.id] = k; draw();
        result.textContent = k === 'one' ? `Becomes ${fmtWeight(w * 2)} lb total (2 × ${fmtWeight(w)})` : `Stays ${fmtWeight(w)} lb total (2 × ${fmtWeight(w / 2)})`;
        result.classList.remove('muted');
        const n = found.filter(x => !picks[x.id]).length;
        saveBtn.disabled = n > 0;
        left.textContent = n ? `${n} to answer` : 'All answered';
      } }, label)));
    };
    draw();
    return el('div', { class: 'pair-row', 'data-ex': f.id }, [
      el('div', { class: 'row' }, [el('b', {}, D.plan.exercises[f.id].name), el('span', { class: 'pair-saved muted' }, `saved as ${fmtWeight(w)} lb`)]),
      seg, result
    ]);
  });
  view.appendChild(el('div', { class: 'card accent', id: 'pair-prompt' }, [
    el('h1', {}, 'Which dumbbells did you use?'),
    el('p', {}, 'Lifts with two dumbbells now save the total of both. Pick the pair you held for each one so your targets come out right. You only answer this once.'),
    ...rows,
    el('div', { class: 'pair-bar' }, [left, saveBtn]),
    el('button', { class: 'btn ghost', id: 'pair-keep', onclick: () => finish([]) }, 'Not sure, leave them as they are')
  ]));
  return true;
}

async function updateWeekChip() {
  const settings = await getSettings();
  const week = weekNumber(new Date(), settings.startDate);
  const phase = phaseForWeek(D.plan, week);
  document.getElementById('week-chip').textContent = week >= 1 && week <= 12 ? `Week ${week} · ${phase.name}` : phase.name;
}

const TAB_ORDER = ['home', 'progress', 'plan', 'runs', 'nutrition', 'architecture'];
const scrollByTab = {};
function showTab(name, { restore = false } = {}) {
  if (name === 'history') { progressMode = 'sessions'; name = 'progress'; } // v1.9: the log lives in Progress
  const from = currentTab;
  if (from && from !== name) scrollByTab[from] = window.scrollY;
  currentTab = name;
  document.querySelectorAll('#tabs .tab').forEach(b => b.classList.toggle('active', b.dataset.view === name));
  // v1.14: Back on any page but Home goes Home, instead of closing the app
  if (name === 'home') dropBack('page'); else onBack('page', () => showTab('home'));
  const render = () => {
    view.classList.toggle('wide', name === 'progress' || name === 'plan' || document.body.classList.contains('computer'));
    view.classList.toggle('home-cols', name === 'home' && document.body.classList.contains('computer'));
    if (name === 'home') return renderHome();
    if (name === 'progress') return renderProgressTab();
    if (name === 'plan') return renderPlanTab();
    if (name === 'runs') return renderRunsTab(view, { plan: D.plan, rules: D.rules, onOpenSync: () => renderSyncSheet() });
    // v1.20: protein. v1.20.2: a computer set to Only views logs food too and sends it to the phone; Edit buttons
    // and the goal stay on the phone
    if (name === 'nutrition') {
      checkFoodInbox();
      return getSync().then(cfg => {
        const computer = !!(cfg && cfg.role === 'viewer');
        return renderNutritionTab(view, { foodsData: D.foods, canWrite: true, canEdit: !computer, sendOp: computer ? queueFoodOp : null, outbox: computer ? foodOutboxState : null });
      });
    }
    if (name === 'architecture') return renderArchitecture(view, D.architecture, D.plan);
  };
  const y = restore ? (scrollByTab[name] || 0) : 0;
  // v1.14: the page slides toward the tab you picked (a view transition); where those are not supported the
  // v1.13 rise-in stays
  const dir = TAB_ORDER.indexOf(name) >= TAB_ORDER.indexOf(from) ? 'fwd' : 'back';
  const useVT = !!document.startViewTransition && from !== name;
  if (!useVT) {
    view.classList.remove('enter'); void view.offsetWidth; view.classList.add('enter');
    clearTimeout(showTab.t); showTab.t = setTimeout(() => view.classList.remove('enter'), 700);
  }
  const done = (useVT ? transition(async () => { await render(); window.scrollTo(0, y); }, dir) : Promise.resolve(render()));
  if (!useVT) { window.scrollTo(0, 0); Promise.resolve(done).then(() => { if (y) window.scrollTo(0, y); }).catch(() => {}); }
  return done;
}

/**
 * v1.18.1 (rules R4 rule 7): in the heavy weeks, a main lift whose target has not had its heavy start gets it now
 * (5% over the target going in, 3 reps), stored with heavyStart, so Home, the start page and the Plan tab show what
 * the session will ask for and a weight typed on the start page is not raised a second time. The engine applies the
 * same rule to a session that reaches it first (builder.js shows it the same way).
 */
async function applyHeavyStarts(settings, week) {
  const phase = phaseForWeek(D.plan, week);
  if (!phase || phase.id !== 'heavy') return false;
  const targets = await getTargets();
  let changed = false;
  for (const [id, t] of Object.entries(targets)) {
    const ex = D.plan.exercises[id];
    if (!heavyStartDue(D.rules, id, ex, t, 'heavy')) continue;
    const from = { weight: t.weight, reps: t.reps };
    Object.assign(t, heavyStartTarget(D.rules, id, ex, t, settings), { heavyStart: { week, from }, source: 'engine', updated: new Date().toISOString() });
    changed = true;
  }
  if (changed) await setTargets(targets);
  return changed;
}

/** v1.37.0: "Monday's Engine", "today's 2,000 m row test": the part added from an earlier lift. */
const addOnName = a => `${a.from}'s ${a.lift.engine.name}`;

// ---- Home ----
async function renderHome() {
  await updateWeekChip();
  const settings = await getSettings();
  const today = new Date();
  const week = weekNumber(today, settings.startDate);
  await applyHeavyStarts(settings, week);
  const targets = await getTargets();
  const phase = phaseForWeek(D.plan, week);
  const todayId = todaysSessionId(D.plan, today);
  const run = todayId ? D.plan.runs.find(r => r.id === todayId) : null;
  // v1.39.4 (Cameron, Dec 23: he did Upper on Monday and Legs on Wednesday, and Home still said "Today: Lift 2: Upper"):
  // the lift he did today, whichever day it was planned for; else the day's lift, or the next one open if that is done
  const allSessions = await getSessions();
  const doneToday = liftDoneOn(D.plan, allSessions, today);
  const lift = doneToday ? null : liftForDay(D.plan, allSessions, today, week);
  const session = run ? null : (doneToday ? sessionById(D.plan, doneToday.sessionId) : (lift ? sessionById(D.plan, lift.id) : null));
  view.innerHTML = '';

  // v1.8 catch-up: sets skipped or not reached, and lifts whose day passed with nothing logged. v1.37.0 (Cameron, Dec 21):
  // what a trim cut and Engine minutes too, for a week from the workout (catchup.js owedNow)
  const allRuns = await getRuns();
  // v1.18.1: Count it writes a run, so the computer (which only views the phone's copy) does not offer it
  const homeSync = await getSync();
  const canCount = !(homeSync && homeSync.role === 'viewer');
  // v1.18: the minutes shown here use the set and set-up times learned from his pace, like the workout itself
  const pacing = learnPacing({ sessions: allSessions, plan: D.plan, rules: D.rules, settings });
  const owed = week >= 1 && week <= 12 ? owedNow({ plan: D.plan, rules: D.rules, sessions: allSessions, week, today, clearedAt: settings.catchUpClearedAt }) : { lifts: [], totalSets: 0, engineMinutes: 0, missed: [] };
  // v1.39.4: a lift moved to today is on the today card, not on the catch-up list as well
  if (lift && lift.from) { owed.lifts = owed.lifts.filter(l => !(l.missed && l.id === lift.id)); owed.missed = owed.missed.filter(id => id !== lift.id); }
  const catchUp = buildCatchUpSession(D.plan, D.rules, owed);
  const engine = engineTargets({ plan: D.plan, rules: D.rules, sessions: allSessions, week });
  const hasOwed = !!(catchUp || owed.missed.length);
  let engineToday = false;   // v1.37.0: today's lift has the owed Engine on its end
  const catchUpBody = (card, primary) => {
    if (catchUp) {
      const tl = buildTimeline({ plan: D.plan, rules: D.rules, settings, session: catchUp, week, targets, pacing, engine });
      card.appendChild(el('p', { class: primary ? '' : 'muted' }, `${owedSize(owed)} left over, about ${fmtMinutes(tl.plannedSeconds)} with warm-up and stretch.`));
      card.appendChild(owedList(owed));
      card.appendChild(el('button', { class: 'btn ' + (primary ? 'primary' : ''), id: 'catchup-start', onclick: () => previewSession(catchUp, week) }, primary ? 'Start catch-up' : 'Do the catch-up now'));
      card.appendChild(el('div', { class: 'owed-links' }, [
        el('button', { type: 'button', class: 'link-btn', id: 'left-open', onclick: () => openLeftOutSheet({ plan: D.plan, rules: D.rules, sessions: allSessions, week, today, clearedAt: settings.catchUpClearedAt }, openSession) }, 'Everything left out'),
        canCount ? el('button', { type: 'button', class: 'link-btn quiet', id: 'catchup-drop', onclick: dropOwed }, 'Drop these') : null
      ]));
    }
    owed.lifts.filter(l => l.missed).forEach(l => {
      card.appendChild(el('p', { class: 'muted', style: 'margin:12px 0 8px' }, `${l.name} was planned for ${l.day} and is not logged.`));
      card.appendChild(el('button', { class: 'btn ' + (primary && !catchUp ? 'primary' : ''), 'data-missed': l.id, onclick: () => previewSession(l.id, week) }, `Start ${l.name}`));
    });
    const slack = slackDays(D.plan);
    // v1.14: the how-it-works note sits behind an (i) next to the card title
    // (the day to do it stays in view on other days)
    const small = t => el('p', { class: 'muted', style: 'margin:12px 0 0;font-size:var(--t-small)' }, t);
    if (owed.engineMinutes && ranIntervals({ plan: D.plan, runs: allRuns, today })) card.appendChild(small('You ran intervals today, so the Engine is better on another day.'));
    if (!primary) card.appendChild(small(`For your next Slack day, ${slack.join(' or ')}.${engineToday ? ' The Engine is also on the end of today\'s lift.' : owed.engineMinutes ? ' Your next lift adds the Engine at the end if you have not made it up by then.' : ''}`));
    else if (owed.engineMinutes) card.appendChild(small('If you leave it, your next lift adds the Engine at the end.'));
    const h = card.querySelector('h3');
    if (h) h.appendChild(infoBtn('Catch-up', ['What you trim, skip or do not reach lands here, the Engine included, and so does a lift whose day passed. A catch-up session runs just that work.', `It stays for ${(D.rules.catchUp || {}).keepDays || 7} days, or until you do the lift again, so it never piles up. ${D.plan.phases.some(p => p.id === 'light') ? 'The lighter week and the retest start' : 'The retest week starts'} clean.`, 'An Engine is also added to the end of your next lift that has none. Trim on the start page leaves it out.', 'The stretch is not owed; a catch-up ends with one.']));
  };

  // v1.37.0: his way off the list; the log keeps what was dropped
  async function dropOwed() {
    const before = settings.catchUpClearedAt || null;
    await saveSettings({ catchUpClearedAt: new Date().toISOString() });
    toast('Off the catch-up list', 6000, { action: 'Undo', onAction: async () => { await saveSettings({ catchUpClearedAt: before }); renderHome(); } });
    renderHome();
  }
  const openSession = id => { const s = allSessions.find(x => x.id === id); if (s) showSession(s); };

  // v1.12: runs follow Cameron off schedule. A planned run whose day passed is offered on a free day that still
  // works (rules.runSchedule); on other days a card says what is still to run this week.
  const runRows = week >= 1 && week <= 12 ? weekRuns({ plan: D.plan, settings, runs: allRuns, week, today }) : [];
  const runCtx = { plan: D.plan, rules: D.rules, settings };
  const movedRun = !session && !run ? runRows.find(r => (r.status === 'open' || r.status === 'today') && openRunDays({ ...runCtx, runId: r.id, week, today }).some(d => d.today)) : null;
  // v1.18.4: "Fast: 7:45-8:15 per mile ..." with the label in bold
  const runLinePart = t => { const i = t.indexOf(': '); return i > 0 && i < 12 ? el('p', {}, [el('b', {}, t.slice(0, i + 1) + ' '), t.slice(i + 2)]) : el('p', {}, t); };
  const runBody = (card, row, primary) => {
    card.appendChild(el('p', { id: primary ? 'run-ask' : null, style: 'font-weight:600;margin:0 0 4px' }, row.plan.text));
    if (row.plan.lines) card.appendChild(el('div', { class: 'run-lines' }, row.plan.lines.map(runLinePart)));
    else card.appendChild(el('p', { class: 'muted' }, row.plan.detail));
    if (row.run) {
      card.appendChild(el('p', { id: primary ? 'run-done' : null, style: 'color:var(--good);font-weight:700' }, `✓ Done${row.run.date !== toISODate(today) ? ' ' + fmtDate(row.run.date) : ''} · ${runLine(row.run, D.rules) || 'logged'}`));
      card.appendChild(el('button', { class: 'btn', onclick: () => showTab('runs') }, 'Open Runs'));
    } else {
      // v1.18.1: a Garmin run this week that could be this one waits for his Count it
      const counted = canCount ? countItBlock(row, { ...runCtx, runs: allRuns, week }, () => renderHome()) : null;
      if (counted) card.appendChild(counted);
      card.appendChild(el('button', { class: 'btn ' + (primary && !counted ? 'primary' : ''), onclick: () => runForm(D.plan, settings, null, () => renderHome(), { type: row.type }) }, 'Log this run'));
    }
  };
  // v1.18.1: a watch run comes in from Garmin and counts once he taps Count it
  const movedNote = row => (row.status === 'open' ? `Moved here from ${new Date(row.date + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'long' })}. If you run with your watch, the run comes in from Garmin and waits here for Count it.` : 'If you run with your watch, the run comes in from Garmin and waits here for Count it.');

  // v1.18: a finished session that was never saved (a tab tapped on Review) waits at the top until it is
  const pending = await pendingReview();
  if (pending) {
    view.appendChild(el('div', { class: 'card accent', id: 'pending-review' }, [
      el('h3', {}, 'Not saved yet'),
      el('p', {}, `${pending.timeline.sessionName || 'Your last session'}, ${fmtDate(toISODate(pending.startedAt))}. Its sets are kept here until you save it.`),
      el('button', { class: 'btn primary', id: 'pending-open', onclick: () => onSessionFinished(pending, { restored: true }) }, 'Review and save')
    ]));
  }

  // v1.16: numbers that look wrong come first, until Cameron fixes or confirms them
  const flags = flaggedGroups(allSessions, D.plan, D.rules);
  if (flags.length) view.appendChild(checkNumbersCard(flags, allSessions));
  // v1.18.15 (audit Nov 25): a main lift that has asked for the same numbers three sessions running says so
  const stalled = stalledLifts({ sessions: allSessions, targets, plan: D.plan, rules: D.rules, settings });
  if (stalled.length && canCount) view.appendChild(stallCard(stalled));

  // v1.14: the week at a glance, above today's card. Each ring opens the page behind it.
  // v1.20.1: a fourth ring for today's protein, opening the Nutrition tab
  // v1.32.0: the VO2 max ring (was Hard efforts) opens a sheet saying what counts; an Abs ring for the home core
  // session sits before protein from week 4 and opens the session
  const protein = await proteinToday();
  if (week >= 1 && week <= 12) {
    const abs = coreRing(coreWeek(D.core, await getCore(), settings, today));
    view.appendChild(ringsCard([...weekRings({ plan: D.plan, rules: D.rules, settings, sessions: allSessions, runs: allRuns, week, today }), abs, proteinRing(protein.total, protein.goal)], {
      week, onOpen: (k, r) => (k === 'runs' ? showTab('runs') : k === 'hard' ? openVo2Sheet(r) : k === 'core' ? getCoreInProgress().then(p => openCore(coreCtx(canCount), p ? { resume: p } : {})) : k === 'protein' ? showTab('nutrition') : showTab('progress'))
    }));
  }
  const nextLiftLine = () => { const n = nextLift(D.plan, settings, allSessions, today); return n ? el('p', { class: 'muted', id: 'today-next' }, `Next: ${shortName(sessionById(D.plan, n.id))}, ${fmtDate(n.iso)}`) : ''; };
  const todayCard = el('div', { class: 'card accent', id: 'today-card' });
  todayCard.appendChild(el('h3', {}, `Today, ${fmtDate(toISODate(today))}${week >= 1 && week <= 12 ? ` · week ${week}` : ''}${phase.note ? ' · ' + phase.name : ''}`));
  if (session) {
    // v1.15.1: once today's lift is saved the card says so (it kept offering Start as if nothing was done). v1.39.4: any
    // lift he did today, with the next one; the minutes and the finish time are only for a lift still to do
    // v1.37.0: an owed Engine goes on the end of this lift, so the time here is the time the start page shows
    const addOn = doneToday ? null : engineAddOn({ plan: D.plan, session, owed, runs: allRuns, today });
    engineToday = !!(addOn && addOn.on);
    const tl = buildTimeline({ plan: D.plan, rules: D.rules, settings, session: engineToday ? withOwedEngine(D.plan, session, addOn.lift) : session, week, targets, pacing, engine });
    todayCard.appendChild(el('h1', {}, session.name));
    // polish: the facts as chips, a strip with one bar per block (sized by its minutes), the phase note small
    const blocks = session.blocks.filter(b => b.type !== 'iftime');
    if (!doneToday) {
      todayCard.appendChild(el('ul', { class: 'hero-facts' }, [
        el('li', {}, [el('b', {}, fmtMinutes(tl.plannedSeconds))]),
        el('li', {}, ['done by', el('b', {}, fmtTime(Date.now() + tl.plannedSeconds * 1000))])
      ]));
      todayCard.appendChild(el('div', { class: 'hero-blocks', 'aria-hidden': 'true' }, blocks.map(b => el('span', { class: b.type === 'warmup' || b.type === 'stretch' ? 'soft' : '', style: `flex:${b.minutes || 1}` }))));
      if (lift.from) todayCard.appendChild(el('p', { class: 'hero-note', id: 'today-moved' }, lift.early ? `Planned for ${lift.from}.` : `Moved here from ${lift.from}.`));
    }
    if (phase.note && !doneToday) todayCard.appendChild(el('p', { class: 'hero-note' }, phase.note));
    if (engineToday) todayCard.appendChild(el('p', { class: 'hero-note', id: 'today-addon' }, `With ${addOnName(addOn)} at the end, ${addOn.minutes} min.`));
    if (doneToday) todayCard.appendChild(el('p', { id: 'today-done', style: `font-weight:700;color:${doneToday.status === 'complete' ? 'var(--good)' : 'inherit'}` }, doneToday.status === 'complete' ? `✓ Done at ${fmtTime(doneToday.endedAt || doneToday.startedAt)}` : `Ended early at ${fmtTime(doneToday.endedAt || doneToday.startedAt)}. Anything left is on the catch-up list.`));
    if (doneToday) todayCard.append(nextLiftLine());
    todayCard.appendChild(el('button', { class: 'btn ' + (doneToday ? '' : 'primary'), onclick: () => previewSession(session.id, week) }, doneToday ? 'Start it again' : 'Start'));
  } else if (run) {
    // v1.10: what the run asks for this week, and its numbers once it is logged (by hand or from Garmin;
    // v1.12: also when it was done on another day)
    const row = runRows.find(r => r.id === run.id);
    todayCard.appendChild(el('h1', {}, run.name));
    if (row) runBody(todayCard, row, true);
    else {
      todayCard.appendChild(el('p', { class: 'muted' }, run.note));
      todayCard.appendChild(el('button', { class: 'btn primary', onclick: () => runForm(D.plan, settings, null, () => renderHome(), { type: run.type }) }, 'Log this run'));
    }
    if (doneToday) todayCard.appendChild(el('p', { id: 'today-lifted', style: 'margin:12px 0 0;color:var(--good);font-weight:700' }, `✓ ${sessionById(D.plan, doneToday.sessionId).name} done at ${fmtTime(doneToday.endedAt || doneToday.startedAt)}`));
  } else if (movedRun && !hasOwed) {
    // v1.12: a free day that suits a run still open this week
    todayCard.id = 'moved-run-card';
    todayCard.appendChild(el('h1', {}, movedRun.name));
    todayCard.appendChild(el('p', { class: 'muted', style: 'font-size:var(--t-small);margin:0 0 8px' }, movedNote(movedRun)));
    runBody(todayCard, movedRun, true);
  } else if (hasOwed) {
    // v1.8: on a Slack day the catch-up takes the today card
    todayCard.id = 'catchup-card';
    todayCard.appendChild(el('h1', {}, 'Catch-up day'));
    catchUpBody(todayCard, true);
  } else {
    todayCard.appendChild(el('h1', {}, 'Slack day'));
    // v1.39.4: a lift day with nothing left to lift, because he did its lift and the others earlier in the week
    const freed = todayId && !run;
    todayCard.appendChild(el('p', { class: 'muted' }, freed ? 'This week\'s lifts are done. Rest, or pick a session below.' : 'Nothing to catch up on. Rest, or pick a session below.'));
    if (freed) todayCard.append(nextLiftLine());
  }
  view.appendChild(todayCard);
  // v1.31.0: the home core session. Planned for Thursday and free to float, so it has its own card on every day of
  // the week until it is done (Cameron, Dec 12: "notionally plan for abs to be done on thursday but this one can float")
  const coreCard = coreHomeCard(coreCtx(canCount), await getCore(), settings, await getCoreInProgress(), today);
  if (coreCard) view.appendChild(coreCard);
  // v1.20: today's protein in one line; a tap opens the Nutrition tab. v1.20.1: only when there are no week rings
  // (before week 1 or after week 12); in the 12 weeks it is the fourth ring.
  if (!(week >= 1 && week <= 12)) view.appendChild(await proteinHomeCard(() => showTab('nutrition')));
  if (hasOwed && (session || run)) {
    const c = el('div', { class: 'card', id: 'catchup-card' }, [el('h3', {}, 'Catch-up')]);
    catchUpBody(c, false);
    view.appendChild(c);
  }
  if (movedRun && hasOwed) {
    // the catch-up kept the today card; the run that also fits today goes right under it
    const c = el('div', { class: 'card', id: 'moved-run-card' }, [el('h3', {}, 'Also today'), el('h2', {}, movedRun.name), el('p', { class: 'muted', style: 'font-size:var(--t-small)' }, movedNote(movedRun))]);
    runBody(c, movedRun, false);
    view.appendChild(c);
  }
  // v1.40.0: on Sunday the long run is still today's (Saturday or Sunday) and has no card of its own once the intervals,
  // the catch-up or a lift took the others, so it is listed here as well
  const stillOpen = runRows.filter(r => r !== movedRun && (r.status === 'open' || (r.status === 'today' && r.id !== todayId)));
  if (stillOpen.length) {
    view.appendChild(el('div', { class: 'card', id: 'runs-open-card' }, [
      el('h3', {}, ['Still to run this week', infoBtn('Runs off schedule', 'Run whenever it suits you. A run from Garmin counts toward your miles, and for a planned run once you tap Count it, here or on the Runs tab.')]),
      ...stillOpen.flatMap(r => [el('p', { style: 'margin:0 0 6px' }, [el('b', {}, `${r.name}. `), el('span', { class: 'muted' }, `${r.plan.text}. ${openRunText(runCtx, r.id, week, today)}`)]), canCount ? countItBlock(r, { ...runCtx, runs: allRuns, week }, () => renderHome()) : null])
    ]));
  }
  // v1.4: install card, only while the app is running in a browser tab. v1.6: on a phone it sits right under
  // the today card so it is not missed; on a computer it stays at the bottom.
  const installCard = isInstalled() ? null : el('div', { class: 'card', id: 'install-card' }, [
    el('h3', {}, 'Install the app'),
    el('p', { class: 'muted' }, 'Installed, it opens full screen from its own icon, with no address bar, and works without signal.'),
    installPrompt
      ? el('button', { class: 'btn', onclick: async () => { const p = installPrompt; installPrompt = null; try { p.prompt(); await p.userChoice; } catch (e) { /* ignore */ } renderHome(); } }, 'Install')
      : el('p', { class: 'muted', style: 'margin:0' }, 'In Chrome, open the three-dot menu and tap "Add to Home screen", then "Install".')
  ]);
  if (installCard && !onComputer()) view.appendChild(installCard);


  const other = el('div', { class: 'card' }, [
    el('h3', {}, 'Start a different session'),
    el('div', { class: 'grid3' }, D.plan.sessions.map(s => { const [k, n] = s.name.includes(': ') ? s.name.split(': ') : ['', s.name]; return el('button', { class: 'btn small sess-btn', style: 'width:100%', onclick: () => previewSession(s.id, week) }, [k ? el('small', {}, k) : null, el('b', {}, n)]); }))
  ]);
  view.appendChild(other);

  // v1.15: one Main lifts card in place of Next targets (every exercise) and Benchmarks. Home shows only the lifts the
  // 12 weeks are measured by: the barbell lifts and the weighted pull-up (Cameron, Nov 20: machine weights differ from
  // machine to machine). Every lift's target shows on the start page of its workout instead.
  view.appendChild(mainLiftsCard(targets, settings, flags, allSessions));

  // v1.41.0: the last workout's question, until the lifts come round again (a pick shows on the Main lifts card at once)
  const last = allSessions[0];
  if (last && last.whatChanged && last.whatChanged.length) {
    view.appendChild(nextPart(last, { plan: D.plan, rules: D.rules, canPick: canCount, from: `After ${last.sessionName}, ${fmtDate(last.date)}.`, onPick: async () => {
      const card = document.getElementById('next-targets');
      if (card) card.replaceWith(mainLiftsCard(await getTargets(), settings, flags, await getSessions()));
    } }));
  }

  if (installCard && onComputer()) view.appendChild(installCard);
  // v1.9: on a computer, the today card across the top, then two columns: next targets on the right
  if (document.body.classList.contains('computer')) {
    const kids = [...view.children];
    const ti = kids.findIndex(c => c.classList.contains('accent'));
    const top = kids.slice(0, ti + 1), rest = kids.slice(ti + 1);
    const right = rest.filter(c => c.id === 'next-targets');
    const left = rest.filter(c => c.id !== 'next-targets');
    view.innerHTML = '';
    view.append(...top, el('div', { class: 'home-col' }, left), el('div', { class: 'home-col' }, right));
  }
}

/** v1.31.0: what the home core pages need from the app; onChange redraws the tab under the sheet when it closes. */
function coreCtx(canWrite) {
  return { core: D.core, rules: D.rules, canWrite, onChange: () => { if (player) return; if (currentTab === 'home') renderHome(); else if (currentTab === 'plan') renderPlanTab(); } };
}

// ---- Benchmarks (v1.3) ----
function repRangeFor(exerciseId) {
  for (const sess of D.plan.sessions) for (const b of sess.blocks) for (const it of b.items || []) if (it.exercise === exerciseId && it.reps) return it.reps;
  return null;
}

function mainLiftsCard(targets, settings, flags = [], sessions = []) {
  const rows = Object.entries(D.plan.exercises).filter(([, ex]) => ex.benchmark).map(([id, ex]) => {
    const t = targets[id] || {};
    const e1 = roundEst(t.e1rm != null ? t.e1rm : t.bestE1rm, D.rules);   // v1.18.10: shown to the nearest 5 lb
    const badge = t.source === 'you' ? el('span', { class: 'badge you' }, 'set by you') : (t.source === 'coach' ? el('span', { class: 'badge coach' }, 'coach') : (t.source === 'benchmark' ? el('span', { class: 'badge you' }, 'bench') : null));
    const has = t.weight != null;
    // v1.16: a lift whose numbers are waiting for a look shows that instead of a target built on them
    const flag = flags.find(g => g.exerciseId === id);
    if (flag) {
      return el('tr', { class: 'tappable flagged', 'data-ex': id, onclick: () => fixNumbers(flag, sessions) }, [
        el('td', {}, [el('div', { class: 'tgt-name' }, ex.name), el('div', { class: 'tgt-sub' }, `numbers from ${fmtDate(flag.date)} look wrong`)]),
        el('td', { class: 'num tgt-val tgt-check' }, 'Check ›')
      ]);
    }
    return el('tr', { class: 'tappable', 'data-ex': id, onclick: () => (has ? editTarget(id, ex, t, settings) : editBenchmark(id, ex, t, settings)) }, [
      el('td', {}, [el('div', { class: 'tgt-name' }, ex.name), (e1 != null || badge) ? el('div', { class: 'tgt-sub' }, [e1 != null ? `e1RM ${e1}` : null, badge]) : null]),
      el('td', { class: 'num tgt-val' + (has ? '' : ' tgt-none') }, has ? `${weightWithPair(ex, t.weight)} × ${t.reps != null ? t.reps : '-'}` : 'Not set yet')
    ]);
  });
  return el('div', { class: 'card', id: 'next-targets' }, [
    el('h3', {}, ['Main lifts', infoBtn('Main lifts', `Next time is the weight and reps the app will ask for the next time you do the lift. It comes from your last session: every set made at Solid or easier adds weight (5 lb) and the reps stay at 5, or 3 in the heavier weeks. A Hard day that made every rep takes the smaller step: one more rep when 5 lb is 3% or more of the weight (at today's weights: press, push press, front squat), else 5 lb (squat, and the pull-up with your bodyweight in); at 6 reps (4 in the heavier weeks, 5 on the push press) it waits for a Solid day. A Hard set that went past the reps asked (6 when 5 were asked) counts as Solid, and a last set you did not rate counts as Hard. A Maxed set or a missed rep holds the weight. ${flatWords(D.rules)} The power clean follows the weight you use, and 5 lb more when every double was Easy. e1RM is your estimated one-rep max from your best set. Tap a lift to change its target by hand, or to enter a benchmark (the weight you can do for 5 with 2 left). Pull-up weights are the weight you add.`)]),
    el('table', { class: 'tgt-table' }, [el('tr', {}, [el('th', {}, 'Lift'), el('th', { class: 'num' }, 'Next time')]), ...rows]),
    el('p', { class: 'muted', style: 'margin-top:8px' }, 'Other lifts show their targets on the start page of that day\'s workout.')
  ]);
}

// ---- v1.18.15: a main lift holding at the same numbers (audit Nov 25, approved by Cameron) ----
function stallCard(list) {
  const answer = async (s, take) => {
    const seenNow = (await getSettings()).stallNoteSeen || {};
    if (take) await setTarget(s.exerciseId, { weight: s.offer.weight, reps: s.offer.reps, source: 'you', flagged: false, stall: 0, updated: new Date().toISOString() });
    const w = take ? s.offer : s;
    await saveSettings({ stallNoteSeen: { ...seenNow, [s.exerciseId]: `${w.weight}x${w.reps}` } });
    toast(take ? `${s.name}: next time ${fmtWeight(s.offer.weight)} lb x ${s.offer.reps}` : `${s.name}: keeping ${fmtWeight(s.weight)} lb x ${s.reps}`, 3500);
    renderHome();
  };
  return el('div', { class: 'card check-card', id: 'stall-note' }, [
    el('h3', {}, ['Holding steady', infoBtn('Holding steady', ['A main lift moves after every day that makes its reps: Solid or easier (2 or more left) adds 5 lb, and a Hard day (1 left) adds a rep or 5 lb, whichever is the smaller step for that weight. It holds after a Maxed set, a missed rep, or a Hard day already at the top reps. A last set you did not rate counts as Hard. Hard and Maxed days do not count toward a reset, so a lift can sit at the same numbers for a while.', 'After three sessions in a row the app asks. Keep going keeps the target; it is the right pick when your reps are climbing or the sets feel close. Try 4 reps drops one rep: the next Solid session adds the rep back, then the weight.'])]),
    ...list.map(s => el('div', { class: 'stall-row', 'data-ex': s.exerciseId }, [
      el('p', { style: 'margin:0 0 8px' }, [el('b', {}, s.name), ` has asked for ${fmtWeight(s.weight)} lb x ${s.reps} for ${s.sessions} sessions running.`]),
      el('div', { class: 'btn-row', style: 'display:flex;gap:8px;flex-wrap:wrap' }, [
        el('button', { class: 'btn primary', 'data-act': 'take', onclick: () => answer(s, true) }, s.offer.reps < s.reps ? `Try ${s.offer.reps} reps` : `Try ${fmtWeight(s.offer.weight)} lb`),
        el('button', { class: 'btn', 'data-act': 'keep', onclick: () => answer(s, false) }, 'Keep going')
      ])
    ]))
  ]);
}

// ---- v1.16: numbers that look wrong ----
// Cameron, Nov 19: "For any number you think doesn't make sense, flag it for me to review. Don't want bad number
// impacting plan." One row per session and lift; a tap opens every set of that lift in that session to correct.
function checkNumbersCard(flags, sessions) {
  return el('div', { class: 'card check-card', id: 'check-numbers' }, [
    el('h3', {}, ['Check these numbers', infoBtn('Check these numbers', 'A number gets flagged when it looks like a typo: a barbell weight under the empty bar, a weight half or less of its target or half again over it, or far more reps than planned. Fix it and that lift\'s target is worked out again from the right numbers. If it really was right, tap It\'s right and it is never flagged again.')]),
    ...flags.map(g => {
      const rec = sessions.find(s => s.id === g.recordId);
      const ws = g.sets.map(i => rec.sets[i].weight).filter(w => w != null);
      // v1.18: a flag about reps shows the reps
      const f0 = g.flagged[0].flag;
      const sub = f0.code === 'reps' ? `${g.sets.map(i => rec.sets[i].reps).filter(r => r != null).join(', ')} reps · ${f0.short}` : `${ws.map(fmtWeight).join(', ')} lb · ${f0.short}`;
      return el('button', { type: 'button', class: 'check-row', 'data-ex': g.exerciseId, onclick: () => fixNumbers(g, sessions) }, [
        el('span', { class: 'cr-main' }, [el('b', {}, g.name), el('span', { class: 'muted' }, ` · ${fmtDate(g.date)}`)]),
        el('span', { class: 'cr-sub' }, sub),
        el('span', { class: 'cr-go' }, 'Fix ›')
      ]);
    })
  ]);
}

function fixNumbers(g, sessions) {
  const rec = sessions.find(s => s.id === g.recordId);
  const ex = D.plan.exercises[g.exerciseId] || {};
  const flaggedAt = new Map(g.flagged.map(f => [f.index, f.flag]));
  const inputs = {};
  const all = el('input', { type: 'number', inputmode: 'decimal', step: '2.5', placeholder: 'lb', id: 'fix-all', 'aria-label': 'Weight for every set' });
  const rows = g.sets.map((i, n) => {
    const st = rec.sets[i];
    const input = inputs[i] = el('input', { type: 'number', inputmode: 'decimal', step: '2.5', value: st.weight == null ? '' : st.weight, 'data-i': i, 'aria-label': `Set ${n + 1} weight` });
    const f = flaggedAt.get(i);
    return el('div', { class: 'fix-row' + (f ? ' flagged' : '') }, [
      el('div', {}, [el('b', {}, st.baseline ? 'Baseline set' : `Set ${st.setIndex || n + 1}`), el('div', { class: 'muted fix-why' }, `${st.reps != null ? st.reps : '?'} reps${f ? ' · ' + f.text : ''}`)]),
      input
    ]);
  });
  all.addEventListener('input', () => { if (all.value !== '') Object.values(inputs).forEach(x => { x.value = all.value; }); });
  const save = async keep => {
    const weights = {};
    if (!keep) for (const [i, x] of Object.entries(inputs)) if (x.value !== '') weights[i] = Number(x.value);
    // v1.18: a weight below 0 is refused (the sheet stays open)
    const bad = Object.values(weights).map(w => impossibleNumber({ weight: w }, ex)).find(Boolean);
    if (bad) { refused.textContent = `${bad}.`; refused.hidden = false; return; }
    const [allSessions, targets, settings] = await Promise.all([getSessions(), getTargets(), getSettings()]);
    const r = applyNumberFix({ sessions: allSessions, targets, recordId: g.recordId, exerciseId: g.exerciseId, weights, checked: g.sets, plan: D.plan, rules: D.rules, settings });
    await putSession(r.record);
    // v1.18.1: swapped whole, so a heavy-start mark the re-run took off is gone from storage too
    await replaceTarget(g.exerciseId, r.target);
    closeModal();
    toast(keep ? `${ex.name}: kept as logged` : (r.retargeted && r.target.weight != null ? `${ex.name} fixed. Next time ${weightWithPair(ex, r.target.weight)} × ${r.target.reps}` : `${ex.name} fixed`), 4000);
    renderHome();
  };
  // v1.18: a weight below 0 is refused, said inside the sheet (a toast sits behind it)
  const refused = el('div', { class: 'num-flag', id: 'fix-refused', role: 'alert', hidden: true });
  showModal(el('div', { class: 'fix-sheet' }, [
    el('h2', {}, ex.name || g.name),
    el('p', { class: 'muted' }, `${rec.sessionName}, ${fmtDate(rec.date)}. Put in what you actually lifted${isPair(ex) ? ' (the total of both dumbbells)' : ''}.`),
    el('div', { class: 'field' }, [el('label', { for: 'fix-all' }, 'Same weight for every set'), all]),
    ...rows,
    refused,
    el('div', { class: 'btn-row' }, [
      el('button', { class: 'btn ghost', id: 'fix-keep', onclick: () => save(true) }, 'It\'s right'),
      el('button', { class: 'btn primary', id: 'fix-save', onclick: () => save(false) }, 'Save')
    ])
  ]));
}

// ---- v1.18.1: rate a set after Save ----
// A set the timer logged before an effort was picked holds its lift's target for a session (rules R4, rule 1). On the
// summary or a session in Progress it can be rated afterwards; when that is the lift's latest session, its next target
// is worked out again from the target it had going in (rule 12, sanity.js rateSavedSet).
function rateSetSheet(record, index, { onSaved, onCancel } = {}) {
  const st = record.sets[index];
  if (!st) return;
  const ex = D.plan.exercises[st.exerciseId] || {};
  let rpe = null;
  const save = el('button', { class: 'btn primary', id: 'rate-save', disabled: true, onclick: async () => {
    if (rpe == null) return;
    save.disabled = true;
    const [sessions, targets, settings] = await Promise.all([getSessions(), getTargets(), getSettings()]);
    const r = rateSavedSet({ sessions, targets, recordId: record.id, index, rpe, plan: D.plan, rules: D.rules, settings });
    await putSession(r.record);
    if (r.retargeted) await replaceTarget(st.exerciseId, r.target);
    Object.assign(record, r.record);   // v1.41.0: the list behind the sheet opened the session from before the rating
    closeModal();
    const name = ex.name || st.name;
    const t = r.target || {};
    const nextText = t.weight != null || t.height != null || st.holdSeconds ? setText(ex, { ...t, holdSeconds: st.holdSeconds }) : `${t.reps} reps`;
    toast(r.why === 'latest'
      ? (r.stillUnrated ? (progressBias(D.rules) ? `Rated. Next time ${nextText}; the last ${name} set is still not rated, so it counts as Hard` : `Rated. ${r.stillUnrated} more ${name} ${r.stillUnrated === 1 ? 'set' : 'sets'} to rate before its target moves`) : `${name} rated. Next time ${nextText}`)
      : (r.why === 'hand' ? `Rated. You set ${name}'s next target yourself, so it stays`
        : (r.why === 'coach' ? `Rated. The coach has set ${name}'s next target since, so it stays` : `Rated. A later session has set ${name}'s target since`)), 4500);
    if (onSaved) onSaved(r.record);
  } }, 'Save');
  const chips = effortChips(D.rules, null, lvl => {
    rpe = lvl.rpe;
    chips.querySelectorAll('.effort-chip').forEach(b => b.classList.toggle('on', b.dataset.key === lvl.key));
    save.disabled = false;
  });
  const what = st.weight != null || st.height != null || st.holdSeconds ? setText(ex, st) : `${st.reps != null ? st.reps : '?'} reps`;
  showModal(el('div', { class: 'rate-sheet', id: 'rate-sheet' }, [
    el('h2', {}, `${ex.name || st.name}${st.round ? ', round ' + st.round : (st.setIndex ? ', set ' + st.setIndex : '')}`),
    el('p', { class: 'muted' }, `${record.sessionName}, ${fmtDate(record.date)}: ${what}. The timer logged it before an effort was picked. How did it feel?`),
    chips,
    el('div', { class: 'btn-row', style: 'margin-top:12px' }, [
      el('button', { class: 'btn ghost', id: 'rate-cancel', onclick: () => { closeModal(); if (onCancel) onCancel(); } }, 'Cancel'),
      save
    ])
  ]));
}

function editBenchmark(id, ex, t, settings) {
  const w = el('input', { type: 'number', step: '2.5', value: t.benchmarkWeight != null ? t.benchmarkWeight : (t.weight != null ? t.weight : ''), inputmode: 'decimal', placeholder: 'lb' });
  const range = repRangeFor(id);
  const bwAdd = ex.equipment === 'weighted_bw' ? (settings.bodyweightLb || 0) : 0;
  const preview = el('p', { class: 'muted' });
  const upd = () => {
    const v = w.value === '' ? null : Number(w.value);
    if (v == null) { preview.textContent = ''; return; }
    const tgt = targetFromBenchmark({ rules: D.rules, exerciseId: id, ex, benchmark: v, repRange: range, bodyweightAdd: bwAdd, existing: t });
    preview.textContent = `Training target ${fmtWeight(tgt.weight)} lb × ${tgt.reps} · estimated 1RM ${epley(v + bwAdd, D.rules.baseline.topSetReps)} lb${bwAdd ? ' (incl. bodyweight)' : ''}`;
  };
  w.addEventListener('input', upd); upd();
  showModal(el('div', {}, [
    el('h2', {}, ex.name),
    el('p', { class: 'muted' }, ex.equipment === 'weighted_bw' ? 'Added weight for a set of 5 with 2 reps left.' : (id === 'power_clean' ? 'A crisp, fast double. That weight is your target.' : 'Weight for a set of 5 with 2 reps left.')),
    el('div', { class: 'field' }, [el('label', {}, 'Benchmark (lb)'), w]),
    preview,
    el('div', { class: 'btn-row' }, [
      el('button', { class: 'btn ghost', onclick: () => closeModal() }, 'Cancel'),
      el('button', { class: 'btn primary', onclick: async () => {
        const v = w.value === '' ? null : Number(w.value);
        if (v == null) { toast('Enter a weight'); return; }
        const tgt = targetFromBenchmark({ rules: D.rules, exerciseId: id, ex, benchmark: v, repRange: range, bodyweightAdd: bwAdd, existing: t });
        await setTarget(id, tgt);
        closeModal(); toast(`${ex.name}: next ${fmtWeight(tgt.weight)} lb × ${tgt.reps}`); renderHome();
      } }, 'Save benchmark')
    ])
  ]));
}

function editTarget(id, ex, t, settings) {
  const w = el('input', { type: 'number', step: '2.5', value: t.weight, inputmode: 'decimal' });
  const r = el('input', { type: 'number', step: '1', value: t.reps == null ? '' : t.reps, inputmode: 'numeric' });
  showModal(el('div', {}, [
    el('h2', {}, ex.name),
    el('div', { class: 'grid2' }, [el('div', { class: 'field' }, [el('label', {}, 'Target weight (lb)'), w]), el('div', { class: 'field' }, [el('label', {}, 'Target reps'), r])]),
    ex.benchmark && settings ? el('button', { class: 'link-btn', id: 'use-benchmark', onclick: () => { closeModal(); editBenchmark(id, ex, t, settings); } }, 'Enter a benchmark instead') : null,
    el('div', { class: 'btn-row' }, [
      el('button', { class: 'btn ghost', onclick: () => closeModal() }, 'Cancel'),
      el('button', { class: 'btn primary', onclick: async () => {
        const nw = w.value === '' ? null : Number(w.value), nr = r.value === '' ? null : Number(r.value);
        await setTarget(id, { weight: nw, reps: nr, source: 'you', flagged: ownTargetFlagged({ rules: D.rules, plan: D.plan, settings, exerciseId: id, before: t, weight: nw, reps: nr }), updated: new Date().toISOString() });
        closeModal(); toast('Target updated'); renderHome();
      } }, 'Save')
    ])
  ]));
}

// ---- Pre-session overview (v1.4) ----
// What the session is for, every exercise with sets x reps and a weight you can change, and the time it should take.
async function previewSession(sessionRef, week) {
  // v1.18: one session at a time: the last one is saved (or discarded) before the next starts
  const pending = await pendingReview();
  if (pending) { onSessionFinished(pending, { restored: true }); toast('Save your last session first (or discard it at the bottom).', 4500); return; }
  const settings = await getSettings();
  await applyHeavyStarts(settings, week);
  const targets = await getTargets();
  const sessions = await getSessions();
  const lastTime = lastResults(sessions);
  // v1.18: set and set-up times that follow his pace (pacing.js)
  const pacing = learnPacing({ sessions, plan: D.plan, rules: D.rules, settings });
  // v1.29.0: each Engine station's target this week, from his last Engine (engine.js)
  const engine = engineTargets({ plan: D.plan, rules: D.rules, sessions, week });
  // v1.8: a session id from the plan, or a session object (the catch-up session is built on the fly)
  const own = typeof sessionRef === 'string' ? sessionById(D.plan, sessionRef) : sessionRef;
  // v1.37.0 (Cameron, Dec 21: "i skipped engine last workout, this should be added next time"): an Engine still owed goes
  // on the end of this lift when it has none of its own. v1.39.0: leaving it out is a cut like any other, in the Trim sheet
  const today = new Date();
  const addOn = !own.catchUp && week === weekNumber(today, settings.startDate)
    ? engineAddOn({ plan: D.plan, session: own, owed: owedNow({ plan: D.plan, rules: D.rules, sessions, week, today, clearedAt: settings.catchUpClearedAt }), runs: await getRuns(), today }) : null;
  const session = addOn ? withOwedEngine(D.plan, own, addOn.lift) : own;
  // v1.39.0: what he cuts today (trim.js). An owed Engine on the day of the interval run starts out cut
  const owedId = addOn ? `engine:${addOn.lift.id}:${addOn.lift.engine.blockId}` : null;
  let cuts = addOn && !addOn.on ? { [owedId]: 'all' } : {};
  const phase = phaseForWeek(D.plan, week);
  const weights = {};   // exerciseId -> weight for today (typed, saved target, or estimate)
  const estimated = {}; // exerciseId -> true while the number is still the app's estimate
  const withWeights = () => {
    const t = { ...targets };
    for (const [id, w] of Object.entries(weights)) if (w != null) t[id] = { ...(t[id] || {}), weight: w };
    return t;
  };
  let tl = buildTimeline({ plan: D.plan, rules: D.rules, settings, session, week, targets, pacing, engine });
  for (const st of tl.steps) {
    if (st.kind !== 'set' || st.ramp || !st.exerciseId || st.exerciseId in weights) continue;
    const ex = D.plan.exercises[st.exerciseId];
    if (!ex || ex.equipment === 'bodyweight' || st.holdSeconds) continue;
    if (st.target && st.target.weight != null) weights[st.exerciseId] = st.target.weight;
    else if (st.baseline || st.fillFromBaseline) weights[st.exerciseId] = null;
    else { const est = estimateStart(D.rules, st.exerciseId, targets, settings, ex); weights[st.exerciseId] = est; if (est != null) estimated[st.exerciseId] = true; }
  }

  const paint = () => {
    const env = { targets: withWeights(), pacing, engine };
    const fullTl = buildTimeline({ plan: D.plan, rules: D.rules, settings, session, week, ...env });
    // the workout he starts: without the owed Engine when that is cut, then the other cuts
    tl = cutTimeline({ own, session, owedId, settings, week, env, cuts });
    // what the learned times change, against the same session built from the rules alone
    const paceLines = Object.keys(pacing).length ? pacingLines(buildTimeline({ plan: D.plan, rules: D.rules, settings, session, week, targets: withWeights(), engine }), tl) : [];
    const y = window.scrollY;
    view.innerHTML = '';
    const finish = Date.now() + tl.plannedSeconds * 1000;
    view.appendChild(el('div', { class: 'card accent', id: 'preview-hero' }, [
      el('h3', {}, `Week ${week}${phase.name ? ' · ' + phase.name : ''}`),
      el('h1', {}, session.name),
      // polish: same chips as the Home card; the session goal reads as the lead, the phase note small
      el('ul', { class: 'hero-facts' }, [
        el('li', {}, [el('b', {}, fmtMinutes(tl.plannedSeconds))]),
        el('li', {}, ['done by', el('b', {}, fmtTime(finish))]),
        tl.short && cutsWork(tl.short.cuts) ? el('li', { id: 'short-tag' }, `trimmed ${Math.round(tl.short.fullSeconds / 60) - Math.round(tl.plannedSeconds / 60)} min`) : null
      ]),
      trimBlock(fullTl),
      session.goal ? el('p', { class: 'hero-lead' }, session.goal) : null,
      phase.note ? el('p', { class: 'hero-note', style: 'margin:0' }, phase.note) : null
    ]));

    view.appendChild(targetsToday(tl, weights, estimated, lastTime));
    if (paceLines.length) {
      view.appendChild(el('div', { class: 'card', id: 'pacing-note' }, [
        el('h3', {}, ['Times set from your pace', infoBtn('Times set from your pace', pacingHelp())]),
        el('ul', { class: 'lines pace-list' }, paceLines.map(l => el('li', {}, [el('b', {}, `${l.name}: `), l.text])))
      ]));
    }

    const blocks = [];
    for (const st of tl.steps) {
      let b = blocks[blocks.length - 1];
      if (!b || b.id !== st.blockId) { b = { id: st.blockId, name: st.blockName, type: st.blockType, seconds: 0, ex: [] }; blocks.push(b); }
      b.seconds += st.seconds || 0;
      // v1.27.0: the Extra (this week's EMOM) is listed by name and minutes, and says it is not in the time
      if (st.extraName && st.kind === 'decision') { b.extra = st; continue; }
      // v1.29.0: the Engine lists each station with its target and how many rounds
      if (st.blockType === 'emom' && st.kind === 'timed' && !st.iftime) {
        const key = st.stationId || st.name.replace(/^Min \d+ of \d+:\s*/, '');
        const e = (b.stations = b.stations || []).find(x => x.key === key);
        if (e) e.rounds += 1;
        else b.stations.push({ key, id: st.stationId, name: st.name.replace(/^Min \d+ of \d+:\s*/, ''), rounds: 1, test: !st.stationId && !st.setIndex });
        continue;
      }
      if (st.kind === 'set' && !st.ramp && st.exerciseId) {
        // a baseline work-up comes before the block's sets; list exercises in the order their work sets run
        if (st.baseline) { (b.base = b.base || {})[st.exerciseId] = true; continue; }
        // v1.41.1: so does week 12's retest set of a main lift; it was counted with the sets after it ("5 sets × 5" for one set of 5 and 4 sets of 4-6)
        if (st.retest && st.setIndex === 0) { (b.top = b.top || {})[st.exerciseId] = st.target.reps; continue; }
        let e = b.ex.find(x => x.id === st.exerciseId);
        if (!e) { e = { id: st.exerciseId, name: st.name, sets: 0, step: st, baseline: !!(b.base && b.base[st.exerciseId]) }; b.ex.push(e); }
        e.sets += 1;
      }
    }
    const card = el('div', { class: 'card' }, [el('h3', {}, ['Today', infoBtn('Weights on this page', 'Weights are in lb. Lifts with two dumbbells show the total of both. Change any of them here. A number marked Estimate is a rough guess from your main lifts and bodyweight, so set it to what you know. Blank ones get filled in after the first set.')])]);
    for (const b of blocks) {
      const title = b.type === 'warmup' ? 'Warm-up' : (b.type === 'stretch' ? 'Stretch' : (b.type === 'iftime' ? (b.extra ? 'Extra, not in your time' : 'If time') : (/^[A-Z]$/.test(b.name) ? `Block ${b.name}` : b.name)));
      if (b.extra) {
        card.appendChild(el('div', { class: 'pre-block', id: 'pre-extra' }, [
          el('div', { class: 'row pre-head' }, [el('span', { class: 'pre-mark' }, '+'), el('b', {}, title), el('span', { class: 'muted' }, 'optional')]),
          el('div', { class: 'pre-ex' }, [el('div', {}, [el('div', { class: 'pre-name' }, b.extra.extraName), el('div', { class: 'pre-sub' }, b.extra.cue.replace(/ Not counted in your time.*$/, ''))]), el('div', { class: 'pre-fixed' }, 'Timed')])
        ]));
        continue;
      }
      const rows = b.ex.map(e => {
        const ex = D.plan.exercises[e.id] || {};
        const st = e.step;
        const reps = st.holdSeconds ? `${st.holdSeconds} s${st.perSide ? '/side' : ''}` : `${st.repRange ? repsText(st.repRange) : (st.target && st.target.reps) || 'max reps'}${st.perSide ? '/side' : ''}`;   // v1.39.5: week 12's max tests said "1 set ×" and nothing
        const unit = b.type === 'finisher' ? (e.sets === 1 ? 'round' : 'rounds') : (e.sets === 1 ? 'set' : 'sets');
        const top = b.top && b.top[e.id] ? `top set of ${b.top[e.id]}, then ` : '';
        const sub = [equipmentFor(ex), `${top}${e.sets} ${unit} × ${reps}`, st.effort ? effortPlain(st.effort) : ''].filter(Boolean).join(' · ');
        let right;
        if (isBodyweight(D.plan.exercises[e.id], st) || st.holdSeconds) right = el('div', { class: 'pre-fixed' }, st.holdSeconds ? 'Timed' : (st.target && st.target.height != null ? `${st.target.height} in` : 'Bodyweight'));
        else if (e.baseline && weights[e.id] == null) right = el('div', { class: 'pre-fixed' }, 'Work up today');
        else {
          const input = el('input', { type: 'number', step: String(incrementFor(D.rules, e.id, ex) || 2.5), inputmode: 'decimal', placeholder: 'lb', 'data-ex': e.id, 'aria-label': `${e.name} weight`, value: weights[e.id] == null ? '' : weights[e.id],
            onchange: ev => { weights[e.id] = ev.target.value === '' ? null : Number(ev.target.value); delete estimated[e.id]; paint(); } });
          right = el('div', {}, [input, isPair(ex) && weights[e.id] != null ? el('div', { class: 'pair-sub' }, `total · ${pairText(ex, weights[e.id])} lb`) : null, estimated[e.id] ? el('div', { class: 'est' }, 'Estimate') : null]);
        }
        return el('div', { class: 'pre-ex' }, [el('div', {}, [el('div', { class: 'pre-name' }, e.name), el('div', { class: 'pre-sub' }, sub)]), right]);
      });
      for (const e of b.stations || []) {
        rows.push(el('div', { class: `pre-ex pre-engine${e.test ? '' : ' wide'}` }, [el('div', {}, [el('div', { class: 'pre-name' }, e.name), el('div', { class: 'pre-sub' }, e.test ? 'Benchmark' : `${e.rounds} ${e.rounds === 1 ? 'round' : 'rounds'} of 1 min${engine[e.id] && engine[e.id].last ? ` · last ${engine[e.id].last}` : ''}`)]), e.test ? el('div', { class: 'pre-fixed' }, 'Timed') : null]));
      }
      const mark = /^[A-Z]$/.test(b.name) ? b.name : (b.type === 'warmup' ? 'W' : (b.type === 'stretch' ? 'S' : (b.type === 'finisher' || b.type === 'emom' ? 'F' : '+')));
      card.appendChild(el('div', { class: 'pre-block' }, [
        el('div', { class: 'row pre-head' }, [el('span', { class: 'pre-mark' + (b.type === 'warmup' || b.type === 'stretch' ? ' soft' : '') }, mark), el('b', {}, title), el('span', { class: 'muted' }, fmtMinutes(b.seconds))]),
        ...rows
      ]));
    }
    view.appendChild(card);
    view.appendChild(el('div', { class: 'stack' }, [
      el('button', { class: 'btn primary', id: 'start-workout', onclick: async () => {
        // a weight typed here becomes the saved target, tagged 'set by you'
        for (const [id, w] of Object.entries(weights)) {
          if (w == null || estimated[id]) continue;
          const t = targets[id];
          if (t && t.weight != null && t.weight !== w) await setTarget(id, { weight: w, source: 'you', flagged: ownTargetFlagged({ rules: D.rules, plan: D.plan, settings: await getSettings(), exerciseId: id, before: t, weight: w, reps: t.reps }), updated: new Date().toISOString() });
        }
        startSession({ own, session, owedId, cuts }, week, withWeights());
      } }, tl.short ? `Start the ${Math.round(tl.plannedSeconds / 60)} min version` : 'Start workout'),
      el('button', { class: 'btn ghost', onclick: () => transition(() => showTab('home'), 'back') }, 'Back')
    ]));
    // a typed weight repaints in place, so the page stays where it was
    window.scrollTo(0, y);
  };
  /**
   * v1.39.0 (Cameron, Dec 23: "today i want to cut engine, i should have that option and then it shows how much that
   * saves"): right under the minutes, what is in them that he may not expect (an Engine from another day), what he has
   * cut, and Trim, which opens the same sheet as the scissors in the workout.
   */
  const trimBlock = fullTl => {
    const steps = fullTl.steps;
    const choices = cutChoices({ steps, rules: D.rules, plan: D.plan });
    if (!choices.length) return null;
    const run = c => applyCuts({ steps, cuts: c, rules: D.rules, plan: D.plan });
    // a catch-up is short already: a version with nothing owed left in it is not offered (v1.37.0)
    const leavesWork = c => { const left = run(c).steps; return session.catchUp ? workOf(left).some(w => w.kind !== 'stretch') : workLeft(left.filter(st => st.blockType !== 'warmup')); };
    const open = () => openTrimSheet({ choices, cuts, leavesWork, secondsWith: c => run(c).remainingSeconds, finishAt: seconds => Date.now() + seconds * 1000,
      presets: timePresets(shortOptions({ steps, rules: D.rules, plan: D.plan }).filter(o => leavesWork(o.res.cuts)), fullTl.plannedSeconds),
      onApply: c => { cuts = c; paint(); } });
    const lines = Object.keys(cuts).length ? run(cuts).lines : [];
    const owedIn = addOn && !cuts[owedId];
    return el('div', { id: 'trim-block' }, [
      owedIn ? el('p', { class: 'hero-note', id: 'owed-in' }, `${addOnName(addOn)} is added at the end: ${addOn.minutes} of these minutes.`) : null,
      lines.length ? el('ul', { class: 'lines trim-lines' }, lines.map(l => el('li', {}, l.replace(/ \(saves \d+ min\)$/, '')))) : null,
      addOn && !owedIn ? el('p', { class: 'hero-note', id: 'owed-why' }, addOn.why || (cuts[owedId] === 'half' ? 'The rest stays on your catch-up list.' : 'It stays on your catch-up list.')) : null,
      el('button', { type: 'button', class: 'btn trim-open', id: 'trim-open', onclick: open }, [icon('scissors'), lines.length ? 'Change what is cut' : 'Trim: pick what to cut'])
    ]);
  };
  // v1.14: the Start card grows into this page (a view transition); Back on the phone returns Home
  onBack('page', () => transition(() => showTab('home'), 'back'));
  await transition(() => { window.scrollTo(0, 0); paint(); }, 'fwd');
}

/**
 * v1.15: the day's targets at a glance, at the top of the start page: one line per weighted lift in the order they
 * come, today's weight x the target reps, and what was done last time. (Home now lists only the main lifts.)
 */
function targetsToday(tl, weights, estimated, lastTime) {
  const seen = new Set();
  const rows = [];
  for (const st of tl.steps) {
    if (st.kind !== 'set' || st.ramp || !st.exerciseId || seen.has(st.exerciseId)) continue;
    if (['warmup', 'stretch'].includes(st.blockType)) continue;
    const ex = D.plan.exercises[st.exerciseId];
    if (!ex || ex.equipment === 'bodyweight' || st.holdSeconds) continue;
    seen.add(st.exerciseId);
    const id = st.exerciseId;
    const work = tl.steps.find(x => x.kind === 'set' && x.exerciseId === id && !x.ramp && !x.baseline) || st;
    const reps = work.target && work.target.reps != null ? work.target.reps : (work.repRange ? work.repRange[0] : null);
    const w = weights[id];
    const last = lastTime[id];
    const lastSets = last ? (last.sets.length ? last.sets : (last.topSet ? [last.topSet] : [])) : [];
    const same = k => lastSets.every(x => x[k] === lastSets[0][k]);
    // v1.39.4: weights that changed part-way show as they were, as in the workout: "last 165 × 2, 2 / 175 × 2, 3"
    // (it said 175 × 2, 2, 2, 3)
    const lastText = lastSets.length && lastSets[0].weight != null
      ? `last ${lastSets.length > 1 && same('reps') && same('weight') ? `${fmtWeight(lastSets[0].weight)} × ${lastSets[0].reps} (${lastSets.length} sets)` : weightRunsText(lastSets)}` : null;
    let value, sub;
    if (w == null && st.baseline) { value = 'Work up'; sub = 'baseline set today'; }
    else if (w == null) { value = 'Your pick'; sub = lastText || 'first time, log what you use'; }
    else {
      // kept short so the name keeps its room: a dumbbell pair says "two 35s" on the line under the name
      value = `${fmtWeight(w)} lb${reps != null ? ` × ${reps}${st.perSide ? '/side' : ''}` : ''}`;
      sub = [isPair(ex) ? `two ${fmtWeight(w / 2)}s` : null, estimated[id] ? 'estimate, change it below' : (lastText || 'first time')].filter(Boolean).join(' · ');
    }
    rows.push(el('tr', { 'data-ex': id }, [
      el('td', {}, [el('div', { class: 'tgt-name' }, ex.name), el('div', { class: 'tgt-sub' }, sub)]),
      el('td', { class: 'num tgt-val' + (w == null ? ' tgt-none' : '') }, value)
    ]));
  }
  if (!rows.length) return el('span');
  return el('div', { class: 'card', id: 'targets-today' }, [
    el('h3', {}, ['Targets today', infoBtn('Targets today', 'The weight and reps the app will ask for on each lift today, worked out from what you logged last time. Change any weight in the list below before you start; it saves as your new target.')]),
    el('table', { class: 'tgt-table compact' }, rows)
  ]);
}

/** v1.18: how the learned times work, in words. The counts come from rules.json > pacing. */
function pacingHelp() {
  const c = pacingConfig(D.rules);
  const word = n => ['zero', 'one', 'two', 'three', 'four', 'five', 'six'][n] || String(n);
  return [`When you end a set early with Done ${word(c.inARow)} sets in a row, the app gives that lift less time. When you have to add time or pause ${word(c.inARow)} sets in a row, it gives it more.`, `Set-up time before a lift changes the same way after ${word(c.setup.inARow)} sessions in a row.`, 'Rest times never change by themselves: they are part of the training plan. Lifts with a set tempo (the calf raise) are never shortened.', 'Settings has the switch, and a button to forget what was learned.'];
}

/**
 * v1.39.0: the workout with his cuts, ready to run. An owed Engine that he leaves out (owedId cut whole) is never put on
 * the lift, so the day still counts as its whole self and the Engine stays on the catch-up list. With other cuts the
 * plan is the shorter time, and fullSteps keeps the whole session so that the trim can be undone in the workout.
 */
function cutTimeline({ own, session, owedId, settings, week, env, cuts }) {
  const noOwed = !!owedId && cuts[owedId] === 'all';
  const tl = buildTimeline({ plan: D.plan, rules: D.rules, settings, session: noOwed ? own : session, week, ...env });
  const rest = Object.fromEntries(Object.entries(cuts).filter(([id]) => !(noOwed && id === owedId)));
  if (!Object.keys(rest).length) return tl;
  const res = applyCuts({ steps: tl.steps, cuts: rest, rules: D.rules, plan: D.plan });
  return { ...tl, steps: res.steps, plannedSeconds: res.remainingSeconds, fullSteps: tl.steps, short: { minutes: Math.round(res.remainingSeconds / 60), fullSeconds: tl.plannedSeconds, notes: res.lines, cuts: rest } };
}

// ---- Session flow ----
async function startSession({ own, session, owedId, cuts }, week, targetsForToday) {
  const settings = await getSettings();
  const targets = targetsForToday || await getTargets();
  const sessions = await getSessions();
  const history = lastResults(sessions);
  // v1.18: set and set-up times learned from how the last sessions went (pacing.js)
  const pacing = learnPacing({ sessions, plan: D.plan, rules: D.rules, settings });
  // v1.29.0: the Engine's targets this week, from his last Engine
  const engine = engineTargets({ plan: D.plan, rules: D.rules, sessions, week });
  const timeline = cutTimeline({ own, session, owedId, settings, week, cuts, env: { targets, history, pacing, engine } });
  await askNotificationPermission(settings);
  player = new Player({ timeline, plan: D.plan, rules: D.rules, settings, targets, container: view, onFinish: onSessionFinished, sessions, pacing, onLiftPlan: openWorkoutLiftPlan });
  transition(() => { window.scrollTo(0, 0); player.start(); }, 'fwd');
}

/**
 * v1.28.4 (Cameron, Dec 11, mid-workout): a lift's 12 weeks from the workout screen. The Plan tab's lift page, read-only
 * (no Edit or goal changes mid-session), with inWorkout = { sessionId, week, now } from the player. Read fresh from
 * the store, so it shows what the Plan tab would.
 */
async function openWorkoutLiftPlan(exerciseId, inWorkout) {
  const [settings, targets, sessions] = await Promise.all([getSettings(), getTargets(), getSessions()]);
  openLiftDetail({ plan: D.plan, rules: D.rules, goals: D.goals, settings, targets, sessions, today: new Date() }, exerciseId, { canWrite: false, sessionId: inWorkout.sessionId, inWorkout });
}

// Asked from the Start tap (a user gesture), only while the answer is still 'default'.
async function askNotificationPermission(settings) {
  if (!('Notification' in window) || !(settings.cues && settings.cues.notify !== false)) return;
  if (Notification.permission !== 'default') return;
  try { await Notification.requestPermission(); } catch (e) { /* ignore */ }
}

/** stale: v1.18, left open longer than the resume window: no Resume, only save what was logged or discard it. */
function offerResume(saved, { stale = false } = {}) {
  view.innerHTML = '';
  const tl = saved.timeline;
  view.appendChild(el('div', { class: 'card accent', id: 'resume-card' }, [
    el('h1', {}, stale ? 'Unfinished session' : 'Resume session?'),
    el('p', { class: 'muted' }, stale
      ? `${tl.sessionName}, started ${fmtDate(saved.startedISO)}, was left open for more than ${D.rules.timing.resumeWindowHours} hours. Save the sets you logged, or discard it.`
      : `${tl.sessionName}, step ${saved.idx + 1} of ${tl.steps.length}, started ${fmtDate(saved.startedISO)}.`),
    el('div', { class: 'stack' }, [
      stale ? null : el('button', { class: 'btn primary', onclick: async () => {
        const settings = await getSettings();
        const targets = await getTargets();
        const sessions = await getSessions();
        const pacing = learnPacing({ sessions, plan: D.plan, rules: D.rules, settings });
        player = new Player({ timeline: tl, plan: D.plan, rules: D.rules, settings, targets, container: view, onFinish: onSessionFinished, sessions, pacing, onLiftPlan: openWorkoutLiftPlan });
        player.resume(saved);
      } }, 'Resume'),
      el('button', { class: stale ? 'btn primary' : 'btn', id: 'resume-save', onclick: async () => {
        const settings = await getSettings();
        player = new Player({ timeline: tl, plan: D.plan, rules: D.rules, settings, container: view, onFinish: onSessionFinished });
        // v1.15.1: the session ended when the app was last used, not now (it counted the hours away as workout time)
        player.s = saved; player.finish('ended_early', saved.pausedAt != null ? saved.pausedAt : saved.lastTick);
      } }, 'Save what I did and stop'),
      stale ? null : el('button', { class: 'btn', id: 'arch-open', onclick: () => { closeModal(); showTab('architecture'); } }, 'How the app works'),
      el('button', { class: 'btn danger', id: 'resume-discard', onclick: async () => { await clearInProgress(); showTab('home'); } }, 'Discard it')
    ])
  ]));
}

async function onSessionFinished(draft, { restored = false } = {}) {
  player = null;
  // v1.14: the review is not saved yet, so Back must not leave it
  const guard = () => { onBack('page', guard); toast('Tap Save at the bottom to keep this session'); };
  onBack('page', guard);
  let saving = false;
  try {
    window.scrollTo(0, 0);
    await renderReview(view, draft, { plan: D.plan, rules: D.rules }, {
      // v1.18: each change on Review is kept with the draft, so a reload comes back to it as he left it
      onPaint: () => { if (!saving) setPendingReview(draft).catch(() => {}); },
      // v1.18: a review that came back after a reload (or from Home) can be thrown away, with a confirm
      onDiscard: restored ? async () => {
        if (!(await confirmDialog('Discard this session?', 'Nothing from it is saved: no sets, no new targets.', 'Discard', true))) return;
        await clearPendingReview().catch(() => {});
        showTab('home');
      } : null,
      onSave: async overrides => {
        // v1.18: one save per session. A second tap before the summary showed saved it twice, and the second run of
        // the engine counted a missed session again (flat sessions in a row drop the weight).
        if (saving) return;
        saving = true;
        const btn = document.getElementById('save-session');
        if (btn) btn.disabled = true;
        let record;
        try { record = await saveSession(draft, { plan: D.plan, rules: D.rules, overrides }); } catch (e) {
          saving = false; if (btn) btn.disabled = false;
          toast(`Could not save: ${e.message || e}`, 4000);
          return;
        }
        await clearPendingReview().catch(() => {});
        // and its in-progress copy, in case clearing that failed when the session ended (Resume would offer it again)
        getInProgress().then(ip => (ip && ip.startedISO === draft.startedAt ? clearInProgress() : null)).catch(() => {});
        await updateWeekChip();
        window.scrollTo(0, 0);
        const [settings, sessions, runs, cfg] = await Promise.all([getSettings(), getSessions(), getRuns(), getSync()]);
        // v1.14: the same session last time (for volume) and the week's rings for the done card
        const prev = lastSame(sessions, record);
        const rings = record.week >= 1 && record.week <= 12 ? weekRings({ plan: D.plan, rules: D.rules, settings, sessions, runs, week: record.week, today: new Date() }) : null;
        onBack('page', () => showTab('home'));
        // v1.18.1: a set the timer logged can be rated here; the summary is drawn again with the rated session
        const summary = rec => renderSummary(view, rec, {
          prev, rings, syncOn: !!(cfg && cfg.repo && cfg.role !== 'viewer'), plan: D.plan, rules: D.rules,
          onDone: () => showTab('home'),
          onBackup: () => backupNow(settings, D.plan.planVersion),
          onRate: i => rateSetSheet(rec, i, { onSaved: summary })
        });
        transition(() => summary(record), 'fade');
      }
    });
  } catch (e) {
    view.innerHTML = '';
    view.appendChild(el('div', { class: 'card' }, [el('h2', {}, 'Could not save the session'), el('p', {}, String(e.message || e)), el('button', { class: 'btn', onclick: () => showTab('home') }, 'Home')]));
  }
}

// ---- Progress: overview, sessions and exercises (v1.9: the Log tab merged in) ----
let progressMode = 'overview';
function progressHeader() {
  const b = (k, label) => el('button', { class: progressMode === k ? 'on' : '', 'data-mode': k, onclick: () => { progressMode = k; window.scrollTo(0, 0); renderProgressTab(); } }, label);
  return el('div', { class: 'row page-head' }, [el('h1', {}, 'Progress'), el('div', { class: 'segmented', id: 'progress-mode' }, [b('overview', 'Overview'), b('sessions', 'Sessions'), b('exercises', 'Exercises')])]);
}
async function renderHistory() {
  const sessions = await getSessions();
  if (currentTab !== 'progress') return;
  view.innerHTML = '';
  view.appendChild(progressHeader());
  if (!sessions.length) { view.appendChild(el('p', { class: 'muted' }, 'No sessions yet.')); return; }
  if (progressMode === 'exercises') { renderExerciseLog(sessions, await getSettings()); return; }
  const list = el('div', { class: 'card' });
  sessions.forEach(s => {
    const done = s.sets.filter(x => x.done && !x.ramp).length;
    const item = el('div', { class: 'list-item' }, [
      el('div', { class: 'row' }, [el('b', {}, `${s.sessionName}`), el('span', { class: 'muted' }, fmtDate(s.date))]),
      el('div', { class: 'muted' }, `Week ${s.week} · ${done} sets · ${fmtMinutes(s.actualSeconds)}${s.status !== 'complete' ? ' · ended early' : ''}${s.trims && s.trims.length ? ' · trimmed' : ''}`)
    ]);
    item.addEventListener('click', () => showSession(s));
    // v1.14: swipe a session left to delete it, with Undo
    list.appendChild(swipeToDelete(item, () => removeSession(s)));
  });
  view.appendChild(list);
}

// ---- Exercise log (v1.3) ----
function exerciseRows(sessions, id) {
  const rows = [];
  for (const s of sessions) for (const st of s.sets) if (st.exerciseId === id && !st.ramp && st.done && !st.skipped) rows.push({ date: s.date, week: s.week, sessionId: s.id, ...st });
  return rows;
}
function renderExerciseLog(sessions, settings) {
  const ids = [];
  for (const s of sessions) for (const st of s.sets) if (st.exerciseId && !st.ramp && st.done && !ids.includes(st.exerciseId)) ids.push(st.exerciseId);
  ids.sort((a, b) => exerciseName(D.plan, a).localeCompare(exerciseName(D.plan, b)));
  const card = el('div', { class: 'card' });
  ids.forEach(id => {
    const ex = D.plan.exercises[id];
    const rows = exerciseRows(sessions, id);
    const best = rows.reduce((m, r) => Math.max(m, r.weight != null && r.reps && !r.holdSeconds ? epley(r.weight + (ex && ex.equipment === 'weighted_bw' ? (settings.bodyweightLb || 0) : 0), r.reps) : 0), 0);
    // v1.15.1: the newest session's top set (it showed that session's first set, often a lighter warm-up weight)
    const last = rows.filter(r => r.sessionId === rows[0].sessionId).reduce((m, r) => (loadOf(r) > loadOf(m) || (loadOf(r) === loadOf(m) && (r.reps || 0) > (m.reps || 0)) ? r : m));
    card.appendChild(el('div', { class: 'list-item', onclick: () => showExercise(id, sessions, settings) }, [
      el('div', { class: 'row' }, [el('b', {}, exerciseName(D.plan, id)), el('span', { class: 'muted' }, best ? `best e1RM ${best}` : '')]),
      el('div', { class: 'muted' }, `${rows.length} ${rows.length === 1 ? 'set' : 'sets'} · last ${fmtDate(last.date)}: ${setText(ex, last, { pair: false })}`)
    ]));
  });
  view.appendChild(card);
}
function sparkline(points) {
  if (points.length < 2) return null;
  const W = 300, H = 60, pad = 4;
  const xs = points.map((_, i) => pad + i * (W - 2 * pad) / (points.length - 1));
  const min = Math.min(...points), max = Math.max(...points);
  const y = v => max === min ? H / 2 : H - pad - (v - min) * (H - 2 * pad) / (max - min);
  const d = points.map((v, i) => `${i ? 'L' : 'M'}${xs[i].toFixed(1)} ${y(v).toFixed(1)}`).join(' ');
  const wrap = el('div', { class: 'spark' });
  wrap.innerHTML = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><path d="${d}" fill="none" stroke="var(--accent)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>${points.map((v, i) => `<circle cx="${xs[i].toFixed(1)}" cy="${y(v).toFixed(1)}" r="3" fill="var(--accent)"/>`).join('')}</svg>`;
  return wrap;
}
function showExercise(id, sessions, settings) {
  const ex = D.plan.exercises[id];
  // v1.15.1: the bodyweight from Settings (it used the 165 lb default, so pull-up e1RMs did not match Progress)
  const bw = ex && ex.equipment === 'weighted_bw' ? (((settings || D.settingsDefaults).bodyweightLb) || 0) : 0;
  const rows = exerciseRows(sessions, id);
  // best e1RM per session, oldest first, for the trend
  const perSession = [];
  [...sessions].reverse().forEach(s => {
    const best = s.sets.filter(st => st.exerciseId === id && !st.ramp && st.done && !st.skipped && st.weight != null && st.reps && !st.holdSeconds).reduce((m, st) => Math.max(m, epley(st.weight + bw, st.reps)), 0);
    if (best) perSession.push({ date: s.date, best });
  });
  const table = el('table', {}, [
    el('tr', {}, [el('th', {}, 'Date'), el('th', { class: 'num' }, 'Set'), el('th', { class: 'num' }, 'Weight × reps'), el('th', { class: 'num' }, 'Effort'), el('th', { class: 'num' }, 'e1RM')]),
    ...rows.map(r => el('tr', {}, [
      el('td', {}, fmtDate(r.date)),
      el('td', { class: 'num' }, r.baseline ? 'Base' : (r.round ? `R${r.round}` : `${r.setIndex || ''}`)),
      el('td', { class: 'num' }, setText(ex, r, { pair: false })),
      el('td', { class: 'num' + (isUnchecked(r) ? ' muted' : '') }, isUnchecked(r) ? 'not rated' : (r.rpe != null ? effortLabel(D.rules, r.rpe) : '')),
      el('td', { class: 'num' }, [r.weight != null && r.reps && !r.holdSeconds ? `${epley(r.weight + bw, r.reps)}` : '', r.pr && r.pr.length ? el('span', { class: 'pr-badge' }, 'PR') : null])
    ]))
  ]);
  showModal(el('div', {}, [
    el('h2', {}, exerciseName(D.plan, id)),
    perSession.length >= 2 ? el('div', {}, [el('div', { class: 'label' }, `Estimated 1RM, ${perSession.length} sessions: ${perSession[0].best} → ${perSession[perSession.length - 1].best} lb`), sparkline(perSession.map(p => p.best))]) : (perSession.length === 1 ? el('p', { class: 'muted' }, `Estimated 1RM ${perSession[0].best} lb. The trend line appears after a second session.`) : null),
    table,
    el('button', { class: 'btn ghost', style: 'margin-top:12px', onclick: () => closeModal() }, 'Close')
  ]));
}

function showSession(s) {
  // v1.39.1: the pounds lifted, then how they compare (as Session done says it) once the other sessions are read
  const lifted = poundsLifted(s);
  const volume = lifted ? el('p', { id: 'session-volume' }, el('b', {}, `${lifted.toLocaleString()} lb lifted. `)) : null;
  if (volume) getSessions().then(all => volume.append(volumeLine(s, lastSame(all, s)))).catch(() => {});
  // v1.18.1: a set the timer logged can be rated here; the sheet comes back with the rated session
  const onRate = i => rateSetSheet(s, i, { onSaved: rec => showSession(rec), onCancel: () => showSession(s) });
  showModal(el('div', {}, [
    el('h2', {}, `${s.sessionName} · ${fmtDate(s.date)}`),
    el('p', { class: 'muted' }, `Week ${s.week} · ${fmtMinutes(s.actualSeconds)} (plan ${fmtMinutes(s.plannedSeconds)})${pausedInGym(s) > 30 ? ` · ${fmtLong(gymSecondsOf(s))} in the gym` : ''}${s.trims && s.trims.length ? ' · ' + s.trims.join('; ') : ''}`),
    volume,
    // v1.41.0: what changed is a question here too (next-view.js) until the lift comes round again; the Engine with it,
    // logged or changed from here as before (v1.29.0)
    (s.whatChanged && s.whatChanged.length) || engineDone(s) ? nextPart(s, { plan: D.plan, rules: D.rules, bare: true, canPick: getSync().then(cfg => !(cfg && cfg.role === 'viewer')), extra: el('div', { class: 'btn-row next-extra' }, [rateUnratedButton(s.sets, onRate),
      engineDone(s) ? el('button', { class: 'btn small', id: 'engine-edit', onclick: () => editEngineSheet(s) }, s.engine.stations.some(e => e.result) ? 'Change the Engine' : 'Log the Engine') : null]) }) : null,
    el('h3', { style: 'margin-top:12px' }, 'Sets'),
    setsTable(s.sets, { onRate }),
    el('div', { class: 'btn-row', style: 'margin-top:12px' }, [
      el('button', { class: 'btn ghost', onclick: () => closeModal() }, 'Close'),
      el('button', { class: 'btn', id: 'arch-open', onclick: () => { closeModal(); showTab('architecture'); } }, 'How the app works'),
      el('button', { class: 'btn danger', id: 'session-delete', onclick: () => { closeModal(); removeSession(s); } }, 'Delete')
    ])
  ]));
}

/** v1.29.0: a saved session with Engine stations done (record.engine). */
const engineDone = s => !!(s && s.engine && (s.engine.stations || []).some(e => e.rounds > 0));
/**
 * v1.29.0: log or change a saved session's Engine. The targets are worked out from the sessions each time (engine.js),
 * so saving the session is all it takes. The computer only views the phone's copy, so it is done on the phone.
 */
async function editEngineSheet(s) {
  const cfg = await getSync();
  if (cfg && cfg.role === 'viewer') { toast('This computer only views your phone’s log. Log the Engine on your phone.', 4000); return; }
  const copy = JSON.parse(JSON.stringify(s));
  const card = engineCard(copy.engine, { plan: D.plan, rules: D.rules, week: copy.week });
  showModal(el('div', {}, [
    el('h2', {}, `Engine · ${fmtDate(s.date)}`),
    card,
    el('div', { class: 'btn-row', style: 'margin-top:12px' }, [
      el('button', { class: 'btn ghost', onclick: () => { closeModal(); showSession(s); } }, 'Cancel'),
      el('button', { class: 'btn primary', id: 'engine-save', onclick: async () => {
        await putSession(copy);
        Object.assign(s, copy);
        closeModal();
        toast('Engine saved. Its next targets follow it.', 3500);
        showSession(copy);
        if (currentTab === 'progress') renderProgressTab();
      } }, 'Save')
    ])
  ]));
}

/** v1.14: delete a session at once and offer Undo, instead of asking first. Targets already set from it are kept. */
async function removeSession(s) {
  await deleteSession(s.id);
  if (currentTab === 'progress') renderProgressTab();
  toast(`Deleted ${s.sessionName}, ${fmtDate(s.date)}`, 6000, { action: 'Undo', onAction: async () => {
    await putSession(s);
    if (currentTab === 'progress') renderProgressTab();
    toast('Session restored');
  } });
}

// ---- Progress (v1.6) ----
async function renderProgressTab() {
  if (progressMode !== 'overview') return renderHistory();
  const [settings, sessions, runs, targets] = await Promise.all([getSettings(), getSessions(), getRuns(), getTargets()]);
  if (currentTab !== 'progress' || progressMode !== 'overview') return;
  const onLoadBackup = async file => {
    if (sessions.length && !(await confirmDialog('Load this backup?', 'It replaces the workouts stored in this browser with the ones in the file.', 'Load'))) return;
    try {
      const r = await restoreFromFile(file);
      toast(`Loaded ${r.sessions} sessions, ${r.runs} runs`);
      await updateWeekChip();
      if (!(await pairPrompt(() => showTab('progress')))) showTab('progress');
    } catch (err) { toast('Could not load that file: ' + err.message, 4000); }
  };
  const cfg = await getSync();
  renderProgress(view, { plan: D.plan, rules: D.rules, settings, sessions, runs, targets, muscles: D.muscles, today: new Date() }, {
    header: progressHeader(), syncOn: !!(cfg && cfg.repo), onExercise: id => showExercise(id, sessions, settings), onRuns: () => showTab('runs'), onSession: id => { const s = sessions.find(x => x.id === id); if (s) showSession(s); }, ...(onComputer() ? { onLoadBackup } : {})
  });
}

// ---- Plan and coach check-ins (v1.9) ----
async function planData() {
  const [settings, targets, sessions, runs, checkins, coachFile, cfg] = await Promise.all([getSettings(), getTargets(), getSessions(), getRuns(), getCheckins(), kvGet('coach'), getSync()]);
  const canWrite = !(cfg && cfg.role === 'viewer');
  // v1.18.8: a computer set to Only views shows the phone's last upload, so a coach target the phone has not applied
  // yet was missing from Plan (Cameron's sheet started at 185 x 6 after 195 x 5 was set). Show it here, marked pending.
  if (!canWrite && coachFile) {
    for (const a of pendingAdjustments(coachFile, await getCoachApplied(), D.plan)) {
      if (!a.exerciseId || (a.weight == null && a.reps == null)) continue;
      if (keepsOwnTarget(targets[a.exerciseId], sessions, a.exerciseId) || staleAdjustment(a, sessions)) continue; // v1.18.12: the phone keeps it too; v1.18.15: or a newer session
      targets[a.exerciseId] = { ...(targets[a.exerciseId] || {}), ...(a.weight != null ? { weight: snapLoad(D.rules, D.plan.exercises[a.exerciseId], Number(a.weight)) } : {}), ...(a.reps != null ? { reps: Number(a.reps) } : {}), source: 'coach', pendingCoach: true };
    }
  }
  // v1.31.0: the home core session's line in the week (its version, whether it is done)
  const core = coreWeek(D.core, await getCore(), settings, new Date());
  return { canWrite, data: { plan: D.plan, rules: D.rules, goals: D.goals, settings, targets, sessions, runs, checkins, coachFile, today: new Date(), core: core ? { ...core, dow: D.core.plannedDow } : null } };
}
const planOpts = canWrite => ({ canWrite, onSend: sendCheckin, onTab: name => showTab(name), onCore: () => openCore(coreCtx(canWrite)), ...(canWrite ? { saveTarget: saveLiftTarget, saveGoal: saveLiftGoal } : {}) });
async function renderPlanTab() {
  const { canWrite, data } = await planData();
  if (currentTab !== 'plan') return data;
  renderPlan(view, data, planOpts(canWrite));
  return data;
}

// v1.18.11 (Cameron, Nov 25: "Allow me to edit and override as an option if I want to push towards a goal"): the lift
// page in Plan sets a lift's next target or its week-12 goal. Both come back with an undo for the toast.
async function saveLiftTarget(id, { weight, reps, week, flagged }) {
  const before = (await getTargets())[id];
  const moved = !before || before.weight !== weight;
  // typed in for a heavier week whose 5% start has not been applied yet: it is that week's target, so it is not
  // raised 5% again when the session opens
  const ex = D.plan.exercises[id];
  const heavyNow = week && phaseForWeek(D.plan, week).id === 'heavy' && before && heavyStartDue(D.rules, id, ex, before, 'heavy');
  await setTarget(id, { weight, reps, source: 'you', flagged: !!flagged, updated: new Date().toISOString(), ...(moved ? { stall: 0 } : {}), ...(heavyNow ? { heavyStart: { week, from: { weight: before.weight, reps: before.reps } } } : {}) });
  return {
    data: await renderPlanTab(),
    undo: async () => {
      const all = await getTargets();
      if (before) all[id] = before; else delete all[id];
      await setTargets(all);
      return renderPlanTab();
    }
  };
}
async function saveLiftGoal(id, goal) {
  const before = ((await getSettings()).liftGoals || {})[id] || null;
  await saveSettings({ liftGoals: { [id]: goal } });
  return {
    data: await renderPlanTab(),
    undo: async () => { await saveSettings({ liftGoals: { [id]: before } }); return renderPlanTab(); }
  };
}
async function sendCheckin(input) {
  const settings = await getSettings();
  const targets = await getTargets();
  let runs = await getRuns();
  const c = { id: newId('chk'), at: new Date().toISOString(), ...input };
  const changes = changesFor(c, { plan: D.plan, rules: D.rules, targets, restAdjust: settings.restAdjust, runs });
  for (const ch of changes) {
    if (ch.kind === 'weight') await setTarget(ch.exerciseId, { weight: ch.to, source: 'coach', updated: c.at });
    else if (ch.kind === 'runFeel') {
      // v1.33.0: a run check-in's feel is saved on the run, where it moves the interval pace
      const r = runs.find(x => x.id === ch.runId);
      if (r) { await putRun({ ...r, feel: ch.to, feelFrom: 'checkin' }); runs = runs.map(x => (x.id === r.id ? { ...r, feel: ch.to, feelFrom: 'checkin' } : x)); }
    } else await saveSettings({ restAdjust: { [ch.key]: ch.to } });
  }
  c.changes = changes;
  const aboutRun = c.runId ? runs.find(x => x.id === c.runId) : null;
  c.reply = replyFor(c, changes, D.plan, { runSay: aboutRun ? runCheckinSay(D.plan, { ...settings, startDate: settings.startDate || D.plan.startDate }, runs, aboutRun, new Date()) : '' });
  await addCheckin(c);
  toast(changes.length ? 'Sent. Plan nudged.' : 'Sent');
  renderPlanTab();
}

// ---- Sync sheet (v1.7) ----
async function renderSyncSheet(note) {
  const cfg = (await getSync()) || {};
  let role = cfg.role || (onComputer() ? 'viewer' : 'phone');
  const when = iso => `${fmtDate(iso)} at ${new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`;
  const statusText = () => {
    if (!cfg.repo) return 'Off. Nothing leaves this device.';
    if (cfg.lastError) return cfg.lastError;
    if (cfg.role === 'viewer') return cfg.lastPulledExport ? `Showing the phone's upload from ${when(cfg.lastPulledExport)}.` : 'On. Nothing downloaded yet.';
    return cfg.lastPushedAt ? `On. Last upload ${when(cfg.lastPushedAt)}.` : 'On. Nothing uploaded yet.';
  };
  const repoIn = el('input', { type: 'text', id: 'sync-repo', value: cfg.repo || '', placeholder: 'yourname/training-data', autocapitalize: 'off', autocomplete: 'off', spellcheck: 'false' });
  const tokenIn = el('input', { type: 'password', id: 'sync-token', value: cfg.token || '', placeholder: 'github_pat_...', autocomplete: 'off' });
  const status = el('p', { class: cfg.lastError && !note ? 'sync-status bad' : 'sync-status muted', id: 'sync-state' }, note || statusText());
  const say = (text, bad) => { status.textContent = text; status.className = 'sync-status ' + (bad ? 'bad' : 'muted'); };
  const roleBtns = el('div', { class: 'segmented', id: 'sync-role' });
  const drawRole = () => { roleBtns.innerHTML = ''; [['phone', 'Logs workouts'], ['viewer', 'Only views']].forEach(([k, label]) => roleBtns.appendChild(el('button', { type: 'button', class: role === k ? 'on' : '', 'data-role': k, onclick: () => { role = k; drawRole(); } }, label))); };
  drawRole();
  const run = async () => {
    const r = role === 'phone' ? await pushNow(APP_VERSION, D.plan.planVersion) : await pullNow();
    Object.assign(cfg, await getSync());
    if (!r.ok) { say(r.error, true); return false; }
    say(statusText());
    if (role === 'viewer') { await updateWeekChip(); if (r.changed && !(await pairPrompt(() => showTab(currentTab)))) showTab(currentTab); }
    return true;
  };
  const save = async () => {
    const repo = parseRepo(repoIn.value);
    const token = tokenIn.value.trim();
    if (!repo) { say('Type the repo as owner/name, for example yourname/training-data.', true); return; }
    if (!token) { say('Paste the token from GitHub.', true); return; }
    say('Checking with GitHub...');
    try { await checkAccess({ repo, token }, role === 'phone'); } catch (e) { say(String(e.message || e), true); return; }
    Object.assign(cfg, await saveSync({ repo, token, role, lastError: null, ...(repo !== cfg.repo ? { lastPulledExport: null, lastPushedAt: null } : {}) }));
    // an empty phone must not wipe the copy on GitHub: if there is one, load it here instead of uploading nothing
    if (role === 'phone' && !(await getSessions()).length && !(await getRuns()).length) {
      const got = await pullNow();
      Object.assign(cfg, await getSync());
      if (got.ok && !got.empty && (got.sessions || got.runs)) {
        toast('Sync is on. Loaded your log.'); await updateWeekChip();
        renderSyncSheet(`This device had no workouts, so it loaded ${got.sessions} sessions and ${got.runs} runs from GitHub.`);
        return;
      }
    }
    if (await run()) { toast(role === 'phone' ? 'Sync is on. Uploaded.' : 'Sync is on.'); renderSyncSheet(); }
  };
  const copyLink = async () => {
    if (!cfg.repo || !cfg.token) { say('Save and test first.', true); return; }
    const link = setupLink(location.href, cfg);
    try { await navigator.clipboard.writeText(link); toast('Link copied. Open it once on the computer.', 3500); }
    catch (e) { showModal(el('div', {}, [el('h2', {}, 'Link for the computer'), el('p', { class: 'muted' }, 'Copy this and open it once on the computer.'), el('textarea', { readonly: 'readonly', rows: '5', style: 'width:100%' }, link), el('button', { class: 'btn', onclick: () => renderSyncSheet() }, 'Back')])); }
  };
  showModal(el('div', {}, [
    el('h2', {}, 'Sync with the computer'),
    el('p', { class: 'muted' }, `Keeps a copy of your log (${SYNC_FILE}) in a private GitHub repo of yours. The phone uploads after every saved workout or run. A computer set to "Only views" loads it when the app opens. The token is stored on this device only.`),
    el('div', { class: 'field' }, [el('label', {}, 'Private repo'), repoIn]),
    el('div', { class: 'field' }, [el('label', {}, 'Token'), tokenIn]),
    el('div', { class: 'field' }, [el('label', {}, 'This device'), roleBtns]),
    status,
    el('div', { class: 'stack' }, [
      el('button', { class: 'btn primary', id: 'sync-save', onclick: save }, 'Save and test'),
      cfg.repo ? el('button', { class: 'btn', id: 'sync-now', onclick: async () => { say('Working...'); if (await run()) toast(role === 'phone' ? 'Uploaded' : 'Up to date'); } }, 'Sync now') : null,
      cfg.repo ? el('button', { class: 'btn', id: 'sync-link', onclick: copyLink }, 'Copy set-up link for the computer') : null,
      cfg.repo ? el('button', { class: 'btn danger', id: 'sync-off', onclick: async () => { if (await confirmDialog('Turn sync off on this device?', 'The repo name and token are removed from this device. The copy on GitHub stays.', 'Turn off', true)) { await clearSync(); toast('Sync is off'); renderSyncSheet(); } else renderSyncSheet(); } }, 'Turn off') : null,
      el('button', { class: 'btn ghost', onclick: () => closeModal() }, 'Close')
    ])
  ]));
}

// ---- Settings ----
/** v1.18: play the set-end beep once, the way the workout would (Settings > Play the beep). */
let testCtx = null;
async function testBeep() {
  const st = await getSettings();
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    testCtx = testCtx || new Ctx();
    if (testCtx.state === 'suspended') await testCtx.resume();
    const cfg = D.rules.cues || {};
    const voice = cfg[st.cues && st.cues.loud === false ? 'normal' : 'loud'];
    playTones(testCtx, testCtx.destination, (cfg.tones && cfg.tones.setEnd) || [[1175, 0, 0.2], [784, 0.24, 0.42]], voice);
  } catch (e) { toast('This browser cannot play the beep'); }
}

/** v1.18: what the app has learned about his pace, and a way to forget it. */
function pacingSettings(s, learned) {
  const rows = Object.entries(learned).filter(([, e]) => e.repSeconds != null || e.setupSeconds != null).map(([id, e]) => {
    const ex = D.plan.exercises[id] || { name: id };
    const bits = [];
    if (e.repSeconds != null) bits.push(`${e.repSeconds} s a rep (the plan's tempo is ${Math.round(e.tempoSeconds * 10) / 10} s)`);
    if (e.setupSeconds != null) bits.push(`${e.setupSeconds} s to set up (was ${e.defaultSetup} s)`);
    return el('li', {}, [el('b', {}, `${ex.name}: `), bits.join(', ')]);
  });
  return el('div', { class: 'set-note', id: 'pacing-settings' }, [
    `After ${pacingConfig(D.rules).inARow} sets in a row ended early, extended or paused, that lift gets less or more time. Rest times never change by themselves. `,
    rows.length ? el('ul', { class: 'lines pace-list', style: 'margin-top:8px' }, rows) : (s.adaptTiming === false ? '' : 'Nothing has changed yet.'),
    rows.length ? el('button', { type: 'button', class: 'link-btn', id: 'pacing-reset', onclick: async () => {
      if (!(await confirmDialog('Forget the learned times?', 'Set and set-up times go back to the plan and start learning again from your next workout.', 'Forget them'))) { renderSettings(); return; }
      await saveSettings({ pacingSince: new Date().toISOString() });
      toast('Times are back to the plan'); renderSettings();
    } }, 'Forget the learned times') : null
  ]);
}

/** The switch was flipped: the list under it follows at once (off: nothing is applied; on: what was learned). */
async function refreshPacingSettings() {
  const node = document.getElementById('pacing-settings'); if (!node) return;
  const st = await getSettings();
  node.replaceWith(pacingSettings(st, learnPacing({ sessions: await getSessions(), plan: D.plan, rules: D.rules, settings: st })));
}

async function renderSettings() {
  const s = await getSettings();
  const learned = learnPacing({ sessions: await getSessions(), plan: D.plan, rules: D.rules, settings: s });
  const toggle = (label, path, val) => el('div', { class: 'toggle' }, [el('span', {}, label), el('input', { type: 'checkbox', checked: val, onchange: async e => { const patch = {}; let o = patch; const keys = path.split('.'); keys.forEach((k, i) => { if (i === keys.length - 1) o[k] = e.target.checked; else { o[k] = {}; o = o[k]; } }); await saveSettings(patch); if (path === 'cues.vibrate') setHaptics(e.target.checked); if (path === 'adaptTiming') refreshPacingSettings(); } })]);
  const numField = (label, key, step) => el('div', { class: 'field' }, [el('label', {}, label), el('input', { type: 'number', step: String(step), value: s[key], inputmode: 'decimal', onchange: async e => { const v = Number(e.target.value); if (e.target.value === '' || !(v > 0)) { e.target.value = s[key]; toast('Enter a number above 0'); return; } await saveSettings({ [key]: v }); s[key] = v; toast('Saved'); } })]);
  const fileInput = el('input', { type: 'file', accept: 'application/json,.json', style: 'display:none', onchange: async e => {
    const f = e.target.files[0]; if (!f) return;
    if (!(await confirmDialog('Restore from this file?', 'This replaces everything on the phone with the backup.', 'Restore', true))) return;
    try { const r = await restoreFromFile(f); toast(`Restored ${r.sessions} sessions, ${r.runs} runs`); closeModal(); await updateWeekChip(); if (!(await pairPrompt(() => showTab('home')))) showTab('home'); } catch (err) { toast('Restore failed: ' + err.message, 4000); }
  } });
  showModal(el('div', {}, [
    el('h2', {}, 'Settings'),
    toggle('Vibrate when a set or rest ends', 'cues.vibrate', s.cues.vibrate),
    toggle('Beep when a set or rest ends', 'cues.beep', s.cues.beep),
    toggle('Loud beeps', 'cues.loud', s.cues.loud !== false),
    el('div', { class: 'set-note' }, ['The beeps follow the phone\'s media volume. ', el('button', { type: 'button', class: 'link-btn', id: 'beep-test', onclick: testBeep }, 'Play the beep')]),
    toggle('Countdown ticks before a set starts', 'cues.warningTick', s.cues.warningTick),
    toggle('Say each exercise and rest out loud', 'cues.voice', s.cues.voice !== false),
    toggle('End each set on its own timer', 'autoAdvance', s.autoAdvance !== false),
    toggle('Wait for my tap before each exercise, each bar change and the stretches', 'confirmSetup', s.confirmSetup !== false),
    toggle('Set times follow my pace', 'adaptTiming', s.adaptTiming !== false),
    pacingSettings(s, learned),
    toggle('Notify when a rest ends while in another app', 'cues.notify', s.cues.notify !== false),
    ('Notification' in window && Notification.permission === 'denied') ? el('p', { class: 'muted', style: 'margin:4px 0 0' }, 'Notifications are blocked for this site in Android settings; allow them there to get the rest-end alert.') : null,
    toggle('Keep the screen on during a session', 'keepScreenOn', s.keepScreenOn !== false),
    el('div', { style: 'height:10px' }),
    el('div', { class: 'grid2' }, [numField('Bodyweight (lb)', 'bodyweightLb', 0.5), numField('Transition (s)', 'transitionSeconds', 5)]),
    el('div', { class: 'field' }, [el('label', {}, 'Week 1 start date'), el('input', { type: 'date', value: s.startDate, onchange: async e => { if (!/^\d{4}-\d{2}-\d{2}$/.test(e.target.value)) { e.target.value = s.startDate; toast('Pick a date'); return; } await saveSettings({ startDate: e.target.value }); s.startDate = e.target.value; await updateWeekChip(); toast('Saved'); } })]),
    el('h3', { style: 'margin-top:14px' }, 'Data'),
    el('div', { class: 'stack' }, [
      el('button', { class: 'btn', onclick: () => backupNow(s, D.plan.planVersion) }, 'Back up (share to Drive)'),
      el('button', { class: 'btn', onclick: () => downloadBackup(s, D.plan.planVersion) }, 'Download backup file'),
      el('button', { class: 'btn', onclick: async () => { const r = await exportExcel(s, D.plan); if (r) toast(`Exported ${r.sets} sets, ${r.runs} runs`); } }, 'Export to Excel'),
      el('button', { class: 'btn', id: 'sync-open', onclick: () => renderSyncSheet() }, 'Sync with the computer'),
      el('button', { class: 'btn', onclick: () => fileInput.click() }, 'Restore from backup file'),
      fileInput,
      el('button', { class: 'btn', id: 'arch-open', onclick: () => { closeModal(); showTab('architecture'); } }, 'How the app works'),
      el('button', { class: 'btn danger', onclick: async () => { if (await confirmDialog('Wipe all data on this phone?', 'Back up first. This cannot be undone.', 'Wipe', true)) { await wipeAll(); await setPairTotals('none'); toast('Wiped'); closeModal(); showTab('home'); } } }, 'Wipe all data')
    ]),
    el('p', { class: 'muted', style: 'margin-top:14px' }, `Cam's Training Tracker v${APP_VERSION} · plan v${D.plan.planVersion} · rules v${D.rules.rulesVersion}`),
    el('button', { class: 'btn ghost', onclick: () => closeModal() }, 'Close')
  ]));
}

boot();
