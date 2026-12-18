// sync.js - v1.7: optional copy of the backup JSON in a private GitHub repo that belongs to Cameron, so a
// computer can show what the phone logged. Off until a repo and token are entered in Settings.
// The phone uploads after every change; a device set to "only views" downloads when the app opens and never uploads.
// The repo name and token live in IndexedDB on the device (kv "sync"). They are never part of a backup file,
// and nothing here writes to the app's own repo.

import { kvGet, kvSet, kvDel, exportAll, importAll, onDataChange, getFoodLog, setFoodLog } from './store.js';
import { runUpgrades } from './upgrade.js';
import { applyFoodOps } from './nutrition.js';

export const SYNC_FILE = 'tracker-data.json';
// v1.10: Garmin. A job in the same private repo writes GARMIN_FILE; the phone reads it and adds the runs.
export const GARMIN_FILE = 'garmin-activities.json';
export const GARMIN_REQUEST = 'garmin-request.json';
export const GARMIN_JOB = '.github/workflows/garmin.yml';
export const GARMIN_SECRET = 'GARMIN_PERSONAL_API_KEY';
export const GARMIN_KEY_PAGE = 'https://connect.garmin.com/app/settings/personalApiToken';
export const COACH_FILE = 'coach.json'; // v1.9: written by the coach review, read by the app
// v1.20.2: food tapped on a computer that only views. The computer adds its steps; the phone applies them, uploads,
// then takes them out. The phone's tracker-data.json stays the one copy of record.
export const FOOD_INBOX = 'food-from-computer.json';
const API = 'https://api.github.com';

// ---- pure helpers (tested in node) ----

/** "owner/name" from what was typed: owner/name, a github.com URL, or a clone URL. null if it is neither. */
export function parseRepo(text) {
  const m = String(text || '').trim().replace(/\.git$/, '').replace(/\/+$/, '').match(/^(?:(?:https?:\/\/)?github\.com\/|git@github\.com:)?([A-Za-z0-9-]+)\/([A-Za-z0-9._-]+)$/);
  return m ? `${m[1]}/${m[2]}` : null;
}

/** Text to base64 by way of UTF-8 (the GitHub contents API wants base64). */
export function toBase64(text) {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

export function fromBase64(b64) {
  const bin = atob(String(b64).replace(/\s/g, ''));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

/** A link that sets up another device: the repo and token ride in the part after #, which is never sent to a server. */
export function setupLink(base, cfg) {
  const packed = toBase64(JSON.stringify({ r: cfg.repo, t: cfg.token })).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `${String(base).split('#')[0]}#sync=${packed}`;
}

export function readSetupLink(hash) {
  const m = String(hash || '').match(/[#&]sync=([A-Za-z0-9_-]+)/);
  if (!m) return null;
  try {
    const o = JSON.parse(fromBase64(m[1].replace(/-/g, '+').replace(/_/g, '/')));
    const repo = parseRepo(o.r);
    return repo && o.t ? { repo, token: String(o.t) } : null;
  } catch (e) { return null; }
}

/** What a GitHub status code means, in words Cameron can act on. */
export function explainStatus(status) {
  if (status === 401) return 'GitHub did not accept the token. It may have expired or been deleted. Make a new one and paste it in Settings.';
  if (status === 403) return 'The token is not allowed to do that. It needs Contents: Read and write on this repo.';
  if (status === 404) return 'GitHub cannot find that repo with this token. Check the name, and that the token covers it.';
  return `GitHub answered ${status}. Try again in a minute.`;
}

/**
 * The three pages Garmin set-up needs: Garmin's key page, the repo's new-secret page, and GitHub's new-file page with
 * the job filled in. v1.36.0: a page address past JOB_LINK_MAX is cut off by GitHub, so a job that long (the job with
 * each rep's laps) opens the new file by name only and is pasted from Copy job text (jobFilled false).
 */
export const JOB_LINK_MAX = 7500;
export function garminLinks(repo, branch, jobText) {
  const page = `https://github.com/${repo}/new/${encodeURIComponent(branch || 'main')}?filename=${encodeURIComponent(GARMIN_JOB)}`;
  const filled = `${page}&value=${encodeURIComponent(jobText)}`;
  const jobFilled = filled.length <= JOB_LINK_MAX;
  return {
    key: GARMIN_KEY_PAGE,
    secret: `https://github.com/${repo}/settings/secrets/actions/new`,
    job: jobFilled ? filled : page,
    jobFilled,
    runs: `https://github.com/${repo}/actions`
  };
}

// ---- settings on this device ----
export const getSync = async () => (await kvGet('sync')) || null;
export async function saveSync(patch) {
  const next = { ...((await getSync()) || {}), ...patch };
  await kvSet('sync', next);
  return next;
}
export const clearSync = () => kvDel('sync');

// ---- GitHub ----
function call(cfg, path, { method = 'GET', body, raw } = {}) {
  return fetch(`${API}/repos/${cfg.repo}${path}`, {
    method, cache: 'no-store',
    headers: { Authorization: `Bearer ${cfg.token}`, Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json', ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
}
const offline = e => (e instanceof TypeError ? new Error('No connection to GitHub right now.') : e);

/** Does the token reach the repo, is the repo private, and (for the phone) can it write? Throws with the reason if not. */
export async function checkAccess(cfg, needsWrite) {
  let res;
  try { res = await call(cfg, ''); } catch (e) { throw offline(e); }
  if (!res.ok) throw new Error(explainStatus(res.status));
  const repo = await res.json();
  if (!repo.private) throw new Error('That repo is public. Use a private one, so your logs stay yours.');
  if (needsWrite && repo.permissions && repo.permissions.push === false) throw new Error(explainStatus(403));
  return true;
}

/** Upload everything on this device as one file. Remembers a failed upload so the next open retries it. */
export async function pushNow(appVersion, planVersion) {
  const cfg = await getSync();
  if (!cfg || !cfg.repo || !cfg.token) return { ok: false, skipped: true };
  try {
    const clearIds = (await kvGet('foodOpsToClear')) || []; // v1.20.2: computer steps already in this upload
    const data = await exportAll(appVersion, planVersion);
    const content = toBase64(JSON.stringify(data));
    for (let attempt = 0; attempt < 2; attempt++) {
      const head = await call(cfg, `/contents/${SYNC_FILE}`);
      if (!head.ok && head.status !== 404) throw new Error(explainStatus(head.status));
      const sha = head.ok ? (await head.json()).sha : undefined;
      const put = await call(cfg, `/contents/${SYNC_FILE}`, { method: 'PUT', body: { message: `Tracker data ${data.exportedAt}`, content, ...(sha ? { sha } : {}) } });
      if (put.ok) {
        await saveSync({ dirty: false, lastPushedAt: data.exportedAt, lastError: null });
        if (clearIds.length) await clearFoodInbox(cfg, clearIds).catch(() => null);
        return { ok: true, at: data.exportedAt, sessions: data.sessions.length, runs: data.runs.length };
      }
      if (put.status !== 409 && put.status !== 422) throw new Error(explainStatus(put.status)); // 409: the file changed under us, read it again
    }
    throw new Error('GitHub kept refusing the upload. Tap Sync now to try again.');
  } catch (e) {
    const err = offline(e);
    await saveSync({ dirty: true, lastError: String(err.message || err) });
    return { ok: false, error: String(err.message || err) };
  }
}

/** Download the phone's file and replace what this device holds, if the file is newer than the last one loaded. */
export async function pullNow() {
  const cfg = await getSync();
  if (!cfg || !cfg.repo || !cfg.token) return { ok: false, skipped: true };
  try {
    // v1.20.2: the computer's food steps are read before the phone's file, so a step the phone takes out after
    // uploading is never missing from both
    const inbox = cfg.role === 'viewer' ? await readFoodInbox(cfg).catch(() => null) : null;
    const res = await call(cfg, `/contents/${SYNC_FILE}`, { raw: true });
    if (res.status === 404) {
      const probe = await call(cfg, '');
      if (!probe.ok) throw new Error(explainStatus(probe.status));
      await saveSync({ lastError: null });
      return { ok: true, empty: true };
    }
    if (!res.ok) throw new Error(explainStatus(res.status));
    const data = await res.json();
    if (!data || data.app !== 'CamsTrainingTracker') throw new Error(`${SYNC_FILE} in that repo is not a tracker file.`);
    const changed = cfg.lastPulledExport !== data.exportedAt;
    if (changed) {
      await importAll(data, { quiet: true });
      // v1.18.1: the phone's copy may come from an older version (it updates when it next opens)
      await runUpgrades().catch(() => null);
    }
    if (cfg.role === 'viewer' && (changed || (inbox && inbox.ops.length))) await overlayFoodOps(inbox ? inbox.ops : []);
    await saveSync({ lastPulledExport: data.exportedAt, lastPulledAt: new Date().toISOString(), lastError: null });
    if (cfg.role === 'viewer') sendFoodOps().catch(() => null);
    return { ok: true, changed, at: data.exportedAt, sessions: (data.sessions || []).length, runs: (data.runs || []).length };
  } catch (e) {
    const err = offline(e);
    await saveSync({ lastError: String(err.message || err) });
    return { ok: false, error: String(err.message || err) };
  }
}

/**
 * v1.9: the coach's replies and adjustments (coach.json in the same private repo). Both devices read it; only the
 * phone applies adjustments. Keeps the last copy on the device so it shows with no signal.
 */
export async function pullCoach() {
  const cfg = await getSync();
  if (!cfg || !cfg.repo || !cfg.token) return { ok: false, skipped: true, file: (await kvGet('coach')) || null };
  try {
    const res = await call(cfg, `/contents/${COACH_FILE}`, { raw: true });
    if (res.status === 404) return { ok: true, empty: true, file: (await kvGet('coach')) || null };
    if (!res.ok) throw new Error(explainStatus(res.status));
    const file = await res.json();
    if (!file || typeof file !== 'object') throw new Error(`${COACH_FILE} is not a coach file.`);
    await kvSet('coach', file);
    return { ok: true, file };
  } catch (e) {
    return { ok: false, error: String(offline(e).message || e), file: (await kvGet('coach')) || null };
  }
}

// ---- v1.20.2: food from the computer ----

async function readFoodInbox(cfg) {
  const res = await call(cfg, `/contents/${FOOD_INBOX}`);
  if (res.status === 404) return { ops: [], sha: undefined };
  if (!res.ok) throw new Error(explainStatus(res.status));
  const meta = await res.json();
  let file = null;
  try { file = JSON.parse(fromBase64(meta.content || '')); } catch (e) { file = null; }
  return { ops: file && Array.isArray(file.ops) ? file.ops : [], sha: meta.sha };
}

/** Read, change, write back with the sha it read; GitHub refuses a write over a newer copy (409) and it reads again. */
async function editFoodInbox(cfg, change, message) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const { ops, sha } = await readFoodInbox(cfg);
    const next = change(ops);
    if (!next) return { ok: true, unchanged: true };
    const body = { app: 'CamsTrainingTracker', file: 'food steps from the computer, applied by the phone', ops: next };
    const put = await call(cfg, `/contents/${FOOD_INBOX}`, { method: 'PUT', body: { message, content: toBase64(JSON.stringify(body, null, 1)), ...(sha ? { sha } : {}) } });
    if (put.ok) return { ok: true };
    if (put.status !== 409 && put.status !== 422) throw new Error(explainStatus(put.status));
  }
  throw new Error('GitHub kept refusing the food upload.');
}

/** Computer: keep a step on this computer and send it. A step that cannot go yet waits and goes with the next one. */
export async function queueFoodOp(op) {
  const step = { id: `op_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`, at: new Date().toISOString(), ...op };
  const box = (await kvGet('foodOutbox')) || [];
  box.push(step);
  await kvSet('foodOutbox', box); // kept here first, so a failed send loses nothing
  return sendFoodOps().catch(() => ({ ok: false }));
}

let sending = null;
/** Computer: send the waiting steps. Returns { ok, waiting }. */
export function sendFoodOps() {
  if (sending) return sending.then(() => sendFoodOps());
  sending = (async () => {
    const cfg = await getSync();
    const box = (await kvGet('foodOutbox')) || [];
    if (!cfg || cfg.role !== 'viewer' || !cfg.repo || !cfg.token || !box.length) return { ok: true, waiting: box.length };
    try {
      await editFoodInbox(cfg, ops => [...ops, ...box.filter(b => !ops.some(o => o.id === b.id))], `Food from the computer ${new Date().toISOString()}`);
      const left = ((await kvGet('foodOutbox')) || []).filter(b => !box.some(x => x.id === b.id));
      await kvSet('foodOutbox', left);
      await kvSet('foodOutboxError', null);
      return { ok: true, waiting: left.length };
    } catch (e) {
      const msg = String(offline(e).message || e);
      await kvSet('foodOutboxError', msg);
      return { ok: false, error: msg, waiting: box.length };
    }
  })();
  return sending.finally(() => { sending = null; });
}

/** Computer: how many taps are still on this computer only, and why. */
export async function foodOutboxState() {
  return { waiting: ((await kvGet('foodOutbox')) || []).length, error: (await kvGet('foodOutboxError')) || null };
}

/** Computer: lay the steps (from the repo and the ones still here) over the phone's copy just downloaded. */
async function overlayFoodOps(repoOps) {
  const box = (await kvGet('foodOutbox')) || [];
  const ops = [...repoOps, ...box.filter(b => !repoOps.some(o => o.id === b.id))];
  if (!ops.length) return;
  const { log } = applyFoodOps(await getFoodLog(), ops);
  await setFoodLog(log);
}

/** Phone: apply the computer's steps it has not applied yet. They go up with the next upload, then come out of the file. */
export async function pullFoodInbox() {
  const cfg = await getSync();
  if (!cfg || cfg.role !== 'phone' || !cfg.repo || !cfg.token) return { ok: false, skipped: true };
  try {
    const { ops } = await readFoodInbox(cfg);
    const done = (await kvGet('foodOpsApplied')) || [];
    const todo = ops.filter(o => o && o.id && !done.includes(o.id));
    const toClear = (await kvGet('foodOpsToClear')) || [];
    if (!todo.length) {
      // steps applied before whose upload went through but were not taken out yet
      const stale = ops.filter(o => done.includes(o.id) && !toClear.includes(o.id)).map(o => o.id);
      if (stale.length) await kvSet('foodOpsToClear', [...toClear, ...stale]);
      return { ok: true, added: 0, removed: 0, changed: 0 };
    }
    const before = await getFoodLog();
    const { log, applied, bad } = applyFoodOps(before, todo);
    const ids = [...applied, ...bad];
    await kvSet('foodOpsApplied', [...done, ...ids].slice(-500));
    await kvSet('foodOpsToClear', [...toClear, ...ids]);
    const add = todo.filter(o => o.type === 'add' && applied.includes(o.id) && !before.some(e => e.id === o.entry.id)).length;
    const rem = todo.filter(o => o.type === 'remove' && applied.includes(o.id)).length;
    const set = todo.filter(o => o.type === 'set' && applied.includes(o.id)).length;
    await setFoodLog(log); // marks the phone's copy changed, so it uploads, and then the steps come out
    return { ok: true, added: add, removed: rem, changed: set, bad: bad.length };
  } catch (e) {
    return { ok: false, error: String(offline(e).message || e) };
  }
}

/** Phone, after an upload that holds them: take the applied steps out of the computer's file. */
async function clearFoodInbox(cfg, ids) {
  await editFoodInbox(cfg, ops => (ops.some(o => ids.includes(o.id)) ? ops.filter(o => !ids.includes(o.id)) : null), 'Phone has the food from the computer');
  const left = ((await kvGet('foodOpsToClear')) || []).filter(id => !ids.includes(id));
  await kvSet('foodOpsToClear', left);
}

// ---- Garmin (v1.10) ----

/** Is the Garmin job in the repo yet, and which branch does the repo use? */
export async function garminJobState() {
  const cfg = await getSync();
  if (!cfg || !cfg.repo || !cfg.token) return { ok: false, skipped: true };
  try {
    const [repo, job] = await Promise.all([call(cfg, ''), call(cfg, `/contents/${GARMIN_JOB}`)]);
    if (!repo.ok) throw new Error(explainStatus(repo.status));
    return { ok: true, job: job.ok, branch: (await repo.json()).default_branch || 'main' };
  } catch (e) { return { ok: false, error: String(offline(e).message || e) }; }
}

/** The file the Garmin job wrote: { fetchedAt, ok, status, error, activities }. `missing` when the job has not run yet. */
export async function readGarminFile() {
  const cfg = await getSync();
  if (!cfg || !cfg.repo || !cfg.token) return { ok: false, skipped: true };
  try {
    const res = await call(cfg, `/contents/${GARMIN_FILE}`, { raw: true });
    if (res.status === 404) return { ok: true, missing: true };
    if (!res.ok) throw new Error(explainStatus(res.status));
    return { ok: true, data: await res.json() };
  } catch (e) { return { ok: false, error: String(offline(e).message || e) }; }
}

/** Ask the job to run now: saving this small file in the repo is what starts it. */
export async function requestGarminPull() {
  const cfg = await getSync();
  if (!cfg || !cfg.repo || !cfg.token) return { ok: false, skipped: true };
  try {
    const at = new Date().toISOString();
    for (let attempt = 0; attempt < 2; attempt++) {
      const head = await call(cfg, `/contents/${GARMIN_REQUEST}`);
      if (!head.ok && head.status !== 404) throw new Error(explainStatus(head.status));
      const sha = head.ok ? (await head.json()).sha : undefined;
      const put = await call(cfg, `/contents/${GARMIN_REQUEST}`, { method: 'PUT', body: { message: `Check Garmin ${at}`, content: toBase64(JSON.stringify({ requestedAt: at })), ...(sha ? { sha } : {}) } });
      if (put.ok) return { ok: true, at };
      if (put.status !== 409 && put.status !== 422) throw new Error(explainStatus(put.status));
    }
    throw new Error('GitHub kept refusing the request. Try again in a minute.');
  } catch (e) { return { ok: false, error: String(offline(e).message || e) }; }
}

// ---- automatic upload on the phone ----
let timer = null;
/** Call once at start-up. After any saved change the phone uploads a few seconds later; a failed upload retries when signal returns. */
export function startAutoSync(versions, onResult) {
  const run = async () => {
    const cfg = await getSync();
    if (!cfg || cfg.role !== 'phone') return;
    const v = versions();
    const r = await pushNow(v.appVersion, v.planVersion);
    if (onResult && !r.skipped) onResult(r);
  };
  const soon = () => { clearTimeout(timer); timer = setTimeout(run, 2500); };
  onDataChange(soon);
  window.addEventListener('online', async () => { const cfg = await getSync(); if (cfg && cfg.role === 'phone' && cfg.dirty) soon(); });
  getSync().then(cfg => { if (cfg && cfg.role === 'phone' && cfg.dirty) soon(); });
}
