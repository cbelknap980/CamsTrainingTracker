// store.js - IndexedDB wrapper, settings, backup and restore.
// All of Cameron's data lives here, on the phone. Nothing in this file ever reaches the repo.

const DB_NAME = 'cams-training-tracker';
const DB_VERSION = 1;
const STORES = ['kv', 'sessions', 'runs'];

let dbPromise = null;

export function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
      if (!db.objectStoreNames.contains('sessions')) db.createObjectStore('sessions', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('runs')) db.createObjectStore('runs', { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function tx(storeName, mode, fn) {
  return openDB().then(db => new Promise((resolve, reject) => {
    const t = db.transaction(storeName, mode);
    const store = t.objectStore(storeName);
    const result = fn(store);
    t.oncomplete = () => resolve(result && result.result !== undefined ? result.result : result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  }));
}

function reqToPromise(storeName, mode, fn) {
  return openDB().then(db => new Promise((resolve, reject) => {
    const t = db.transaction(storeName, mode);
    const req = fn(t.objectStore(storeName));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }));
}

// ---- v1.7: tell listeners (the sync) when saved data changes ----
const listeners = [];
export function onDataChange(fn) { listeners.push(fn); }
function changed(result) { listeners.forEach(fn => { try { fn(); } catch (e) { /* a listener must not break a save */ } }); return result; }

// ---- key/value ----
export const kvGet = key => reqToPromise('kv', 'readonly', s => s.get(key));
export const kvSet = (key, value) => tx('kv', 'readwrite', s => s.put(value, key));
export const kvDel = key => tx('kv', 'readwrite', s => s.delete(key));

// ---- targets ----
// { exerciseId: { weight, reps, e1rm, stall, source: 'engine'|'you'|'baseline', updated, sessionId } }
export async function getTargets() { return (await kvGet('targets')) || {}; }
export async function setTargets(targets) { return kvSet('targets', targets).then(changed); }
export async function setTarget(exerciseId, target) {
  const all = await getTargets();
  all[exerciseId] = { ...(all[exerciseId] || {}), ...target };
  await setTargets(all);
  return all[exerciseId];
}
/** v1.18.1: one target swapped whole (a re-run that drops a field, such as a heavy-start mark, must drop it here too). */
export async function replaceTarget(exerciseId, target) {
  const all = await getTargets();
  all[exerciseId] = { ...target };
  await setTargets(all);
  return all[exerciseId];
}

// ---- sessions ----
export const putSession = s => tx('sessions', 'readwrite', st => st.put(s)).then(changed);
export const getSession = id => reqToPromise('sessions', 'readonly', st => st.get(id));
export const deleteSession = id => tx('sessions', 'readwrite', st => st.delete(id)).then(changed);
export async function getSessions() {
  const all = await reqToPromise('sessions', 'readonly', st => st.getAll());
  return all.sort((a, b) => (b.startedAt || '').localeCompare(a.startedAt || ''));
}

// ---- runs ----
export const putRun = r => tx('runs', 'readwrite', st => st.put(r)).then(changed);
export const deleteRun = id => tx('runs', 'readwrite', st => st.delete(id)).then(changed);
/** v1.10: Garmin ids that stay out of the log (runs Cameron deleted). */
export const getGarminIgnored = async () => (await kvGet('garminIgnored')) || [];
export async function ignoreGarmin(garminId) {
  const list = await getGarminIgnored();
  if (!list.includes(String(garminId))) await kvSet('garminIgnored', [...list, String(garminId)]);
}
export async function getRuns() {
  const all = await reqToPromise('runs', 'readonly', st => st.getAll());
  return all.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
}

// ---- v1.9: coach check-ins ----
// ---- v1.20: the Nutrition tab. foodLog: every food he logged ({ id, date, at, foodId, name, g, qty, unit, units,
// servings }, see nutrition.js); foods: his own buttons once he edits them (until then data/foods.json) ----
export async function getFoodLog() { return (await kvGet('foodLog')) || []; }
export async function setFoodLog(log) { return kvSet('foodLog', log).then(changed); }
export async function getFoods() { return (await kvGet('foods')) || null; }
export async function setFoods(list) { return kvSet('foods', list).then(changed); }
export async function getCheckins() { return (await kvGet('checkins')) || []; }
export async function addCheckin(c) { const all = await getCheckins(); all.push(c); await kvSet('checkins', all); changed(); return all; }
export async function getCoachApplied() { return (await kvGet('coachApplied')) || []; }
export async function setCoachApplied(ids) { await kvSet('coachApplied', ids); changed(); }

// ---- in-progress session (for Resume) ----
export const getInProgress = () => kvGet('inProgress');
export const setInProgress = state => kvSet('inProgress', state);
export const clearInProgress = () => kvDel('inProgress');
// v1.18: a finished session waiting on Review. It is kept until Save (or Discard), so closing the app or a reload on
// the Review page does not lose the workout.
export const getPendingReview = () => kvGet('pendingReview');
export const setPendingReview = draft => kvSet('pendingReview', JSON.parse(JSON.stringify(draft)));
export const clearPendingReview = () => kvDel('pendingReview');

// ---- settings: defaults from data/settings.json + overrides in kv ----
let defaults = null;
export function setSettingsDefaults(d) { defaults = d; }
export async function getSettings() {
  const overrides = (await kvGet('settings')) || {};
  const merged = deepMerge(defaults || {}, overrides);
  // v1.15.1: a cleared date or bodyweight falls back to the default (a blank start date made every week number NaN)
  if (defaults && !/^\d{4}-\d{2}-\d{2}$/.test(String(merged.startDate || ''))) merged.startDate = defaults.startDate;
  if (defaults && !(Number(merged.bodyweightLb) > 0)) merged.bodyweightLb = defaults.bodyweightLb;
  return merged;
}
export async function saveSettings(partial) {
  const overrides = (await kvGet('settings')) || {};
  const next = deepMerge(overrides, partial);
  await kvSet('settings', next);
  changed();
  return getSettings();
}

function deepMerge(a, b) {
  const out = { ...(a || {}) };
  for (const k of Object.keys(b || {})) {
    if (b[k] && typeof b[k] === 'object' && !Array.isArray(b[k])) out[k] = deepMerge(a ? a[k] : {}, b[k]);
    else out[k] = b[k];
  }
  return out;
}

// ---- v1.5: two-dumbbell lifts are stored as totals ----
// kv 'pairTotals': 'none' (nothing to convert), 'doubled' (old per-dumbbell numbers were doubled), 'kept' (left as they were),
// 'mixed' (v1.7.1: some lifts doubled, some kept, answered per lift).
export const getPairTotals = () => kvGet('pairTotals');
export const setPairTotals = v => kvSet('pairTotals', v);

/** Saved weights for the given exercise ids that were entered before totals: [{ id, weight }] from targets, else from the log. */
export async function pairWeightsOnFile(ids) {
  const targets = await getTargets();
  const sessions = await getSessions();
  const out = [];
  for (const id of ids) {
    let w = targets[id] && targets[id].weight != null ? targets[id].weight : null;
    if (w == null) { for (const s of sessions) { const st = (s.sets || []).find(x => x.exerciseId === id && x.weight != null); if (st) { w = st.weight; break; } } }
    if (w != null) out.push({ id, weight: w });
  }
  return out;
}

/** Double every stored weight for the given exercise ids: targets, logged sets, bests, and a session in progress. */
export async function doublePairWeights(ids) {
  const set = new Set(ids);
  const x2 = (o, keys) => { for (const k of keys) if (o && typeof o[k] === 'number') o[k] = o[k] * 2; };
  const lbText = t => (typeof t === 'string' ? t.replace(/(\d+(?:\.\d+)?) lb/g, (m, n) => `${Number(n) * 2} lb`) : t);
  const targets = await getTargets();
  for (const id of ids) x2(targets[id], ['weight', 'bestWeight', 'bestE1rm', 'e1rm', 'baselineWeight', 'baselineE1rm', 'benchmarkWeight', 'retestE1rm']);
  await setTargets(targets);
  for (const s of await getSessions()) {
    let touched = false;
    for (const st of s.sets || []) { if (set.has(st.exerciseId)) { x2(st, ['weight']); x2(st.target, ['weight']); touched = true; } }
    for (const id of ids) if (s.e1rms && typeof s.e1rms[id] === 'number') { s.e1rms[id] *= 2; touched = true; }
    for (const p of s.prs || []) if (set.has(p.exerciseId)) { x2(p, ['value', 'prev']); touched = true; }
    for (const l of s.whatChanged || []) if (set.has(l.exerciseId)) { x2(l.next, ['weight']); l.text = lbText(l.text); l.reason = lbText(l.reason); touched = true; }
    if (touched) await putSession(s);
  }
  const ip = await getInProgress();
  if (ip && ip.timeline && ip.timeline.steps) {
    for (const st of ip.timeline.steps) if (set.has(st.exerciseId)) { x2(st.target, ['weight']); x2(st.record, ['weight']); if (st.record) x2(st.record.target, ['weight']); }
    await setInProgress(ip);
  }
  const pr = await getPendingReview();
  if (pr && pr.sets) {
    for (const st of pr.sets) if (set.has(st.exerciseId)) { x2(st, ['weight']); x2(st.target, ['weight']); }
    await setPendingReview(pr);
  }
}

// ---- home core session (v1.31.0): where each ladder stands, the log and the plank tests; and a session left part-way ----
export async function getCore() { return (await kvGet('core')) || null; }
export async function setCore(core) { return kvSet('core', core).then(changed); }
export const getCoreInProgress = () => kvGet('coreInProgress');
export const setCoreInProgress = run => kvSet('coreInProgress', run);
export const clearCoreInProgress = () => kvDel('coreInProgress');

// ---- backup and restore ----
export async function exportAll(appVersion, planVersion) {
  return {
    app: 'CamsTrainingTracker',
    appVersion,
    planVersion,
    exportedAt: new Date().toISOString(),
    targets: await getTargets(),
    sessions: await getSessions(),
    runs: await getRuns(),
    settings: (await kvGet('settings')) || {},
    pairTotals: (await kvGet('pairTotals')) || null,
    // v1.9: coach check-ins and which coach changes the phone has applied
    checkins: (await kvGet('checkins')) || [],
    coachApplied: (await kvGet('coachApplied')) || [],
    // v1.10: Garmin activities Cameron deleted from the log, so they are not added again
    garminIgnored: (await kvGet('garminIgnored')) || [],
    // v1.20: the Nutrition tab's log and his own food buttons (null until he edits them)
    foodLog: (await kvGet('foodLog')) || [],
    foods: (await kvGet('foods')) || null,
    // v1.31.0: the home core session (levels, log, plank tests); null until he opens it
    core: (await kvGet('core')) || null
  };
}

export async function importAll(backup, opts = {}) {
  if (!backup || backup.app !== 'CamsTrainingTracker') throw new Error('Not a Cam\'s Training Tracker backup file.');
  const db = await openDB();
  await new Promise((resolve, reject) => {
    const t = db.transaction(STORES, 'readwrite');
    t.objectStore('sessions').clear();
    t.objectStore('runs').clear();
    for (const s of backup.sessions || []) t.objectStore('sessions').put(s);
    for (const r of backup.runs || []) t.objectStore('runs').put(r);
    t.objectStore('kv').put(backup.targets || {}, 'targets');
    t.objectStore('kv').put(backup.settings || {}, 'settings');
    t.objectStore('kv').delete('inProgress');
    t.objectStore('kv').delete('pendingReview');
    // v1.18.1: the version that wrote this data, so upgrade.js runs the one-time changes it has not had yet
    t.objectStore('kv').put(String(backup.appVersion || '0'), 'dataVersion');
    // v1.9: a backup from before check-ins existed leaves them as they are
    if (backup.checkins) t.objectStore('kv').put(backup.checkins, 'checkins');
    if (backup.coachApplied) t.objectStore('kv').put(backup.coachApplied, 'coachApplied');
    if (backup.garminIgnored) t.objectStore('kv').put(backup.garminIgnored, 'garminIgnored');
    // v1.20: a backup from before the Nutrition tab leaves the food log as it is
    if (backup.foodLog) t.objectStore('kv').put(backup.foodLog, 'foodLog');
    if ('foods' in backup) { if (backup.foods) t.objectStore('kv').put(backup.foods, 'foods'); else t.objectStore('kv').delete('foods'); }
    // v1.31.0: a backup from before the home core session leaves it as it is
    if (backup.core) t.objectStore('kv').put(backup.core, 'core');
    t.objectStore('kv').delete('coreInProgress');
    // a backup from before v1.5 has per-dumbbell numbers: clear the flag so the app asks again
    if (backup.pairTotals) t.objectStore('kv').put(backup.pairTotals, 'pairTotals'); else t.objectStore('kv').delete('pairTotals');
    t.oncomplete = resolve;
    t.onerror = () => reject(t.error);
  });
  if (!opts.quiet) changed();
  return { sessions: (backup.sessions || []).length, runs: (backup.runs || []).length };
}

export async function wipeAll() {
  const db = await openDB();
  await new Promise((resolve, reject) => {
    const t = db.transaction(STORES, 'readwrite');
    for (const s of STORES) t.objectStore(s).clear();
    t.oncomplete = resolve;
    t.onerror = () => reject(t.error);
  });
}

export function newId(prefix) {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}
