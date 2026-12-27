// Browser-local persistence: drafts + settings in a namespaced IndexedDB database,
// with graceful fallback to namespaced localStorage and finally memory.
const DB_NAME = 'gc-native-lab';
const DB_VERSION = 1;
const LS_PREFIX = 'gc-native-lab:';
const STORE_DRAFTS = 'drafts';
const STORE_META = 'meta';

let dbPromise = null;
let memory = new Map();
let backend = 'unknown'; // 'indexeddb' | 'localstorage' | 'memory'

function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    let settled = false;
    const done = (v) => { if (!settled) { settled = true; resolve(v); } };
    try {
      if (typeof indexedDB === 'undefined' || !indexedDB) return done(null);
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_DRAFTS)) db.createObjectStore(STORE_DRAFTS, { keyPath: 'id' });
        if (!db.objectStoreNames.contains(STORE_META)) db.createObjectStore(STORE_META, { keyPath: 'key' });
      };
      req.onsuccess = () => done(req.result);
      req.onerror = () => done(null);
      req.onblocked = () => done(null);
      setTimeout(() => done(null), 2500);
    } catch (e) { done(null); }
  });
  return dbPromise;
}

function idbReq(db, store, mode, fn) {
  return new Promise((resolve, reject) => {
    let tx;
    try { tx = db.transaction(store, mode); } catch (e) { return reject(e); }
    const os = tx.objectStore(store);
    let req;
    try { req = fn(os); } catch (e) { return reject(e); }
    tx.oncomplete = () => resolve(req ? req.result : undefined);
    tx.onerror = () => reject(tx.error || req?.error || new Error('Storage transaction failed'));
    tx.onabort = () => reject(tx.error || new Error('Storage transaction aborted'));
  });
}

function lsGet(key) {
  try { const s = localStorage.getItem(LS_PREFIX + key); return s == null ? null : JSON.parse(s); } catch (e) { return null; }
}
function lsSet(key, val) {
  try { localStorage.setItem(LS_PREFIX + key, JSON.stringify(val)); return true; } catch (e) { return false; }
}
function lsDel(key) { try { localStorage.removeItem(LS_PREFIX + key); } catch (e) {} }

export function storageBackend() { return backend; }

export async function initStorage() {
  const db = await openDb();
  if (db) {
    try {
      await idbReq(db, STORE_META, 'readonly', (os) => os.get('__probe'));
      backend = 'indexeddb';
      return backend;
    } catch (e) { /* fall through */ }
  }
  // Probe localStorage.
  try {
    const k = LS_PREFIX + '__probe';
    localStorage.setItem(k, '1'); localStorage.removeItem(k);
    backend = 'localstorage';
  } catch (e) {
    backend = 'memory';
  }
  return backend;
}

async function metaGet(key) {
  if (backend === 'indexeddb') {
    try {
      const db = await openDb();
      const row = await idbReq(db, STORE_META, 'readonly', (os) => os.get(key));
      return row ? row.value : undefined;
    } catch (e) { /* fall back below */ }
  }
  if (backend === 'localstorage') { const v = lsGet('meta:' + key); return v == null ? undefined : v; }
  return memory.get('meta:' + key);
}

async function metaSet(key, value) {
  if (backend === 'indexeddb') {
    try {
      const db = await openDb();
      await idbReq(db, STORE_META, 'readwrite', (os) => os.put({ key, value }));
      return true;
    } catch (e) { /* fall back below */ }
  }
  if (backend === 'localstorage' && lsSet('meta:' + key, value)) return true;
  if (backend === 'memory') { memory.set('meta:' + key, value); return true; }
  // Last resort: keep in memory even if persistent backend failed (e.g. quota).
  memory.set('meta:' + key, value);
  return backend === 'indexeddb' || backend === 'localstorage' ? false : true;
}

export async function getSetting(key, def) {
  const v = await metaGet(key);
  return v === undefined ? def : v;
}
export async function setSetting(key, value) { return metaSet(key, value); }

// Save a self-contained project object (with embedded assets) as a browser draft.
export async function saveDraft(project) {
  const record = {
    id: project.id, name: project.name || 'Untitled', updatedAt: project.updatedAt || new Date().toISOString(),
    paper: project.paper || 'letter', data: JSON.stringify(project),
  };
  if (backend === 'indexeddb') {
    try {
      const db = await openDb();
      await idbReq(db, STORE_DRAFTS, 'readwrite', (os) => os.put(record));
      return { ok: true, backend };
    } catch (e) {
      // Quota or blocked: try localStorage, then memory.
      if (lsSet('draft:' + record.id, record)) return { ok: true, backend: 'localstorage-after-idb-error', error: String(e && e.message || e) };
      memory.set('draft:' + record.id, record);
      return { ok: false, backend: 'memory', error: String(e && e.message || e) };
    }
  }
  if (backend === 'localstorage') {
    if (lsSet('draft:' + record.id, record)) return { ok: true, backend };
    memory.set('draft:' + record.id, record);
    return { ok: false, backend: 'memory', error: 'Storage quota exceeded' };
  }
  memory.set('draft:' + record.id, record);
  return { ok: false, backend: 'memory', error: 'Persistent storage is unavailable' };
}

export async function listDrafts() {
  let rows = [];
  if (backend === 'indexeddb') {
    try {
      const db = await openDb();
      rows = (await idbReq(db, STORE_DRAFTS, 'readonly', (os) => os.getAll())) || [];
    } catch (e) { rows = []; }
  } else if (backend === 'localstorage') {
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith(LS_PREFIX + 'draft:')) {
          const r = lsGet(k.slice(LS_PREFIX.length));
          if (r && r.id) rows.push(r);
        }
      }
    } catch (e) { rows = []; }
  } else {
    for (const [k, v] of memory) if (k.startsWith('draft:')) rows.push(v);
  }
  const seen = new Set();
  const out = [];
  for (const r of rows.concat([...memory.entries()].filter(([k]) => k.startsWith('draft:')).map(([, v]) => v))) {
    if (!r || !r.id || seen.has(r.id)) continue;
    seen.add(r.id);
    let size = (r.data || '').length;
    out.push({ id: r.id, name: r.name || 'Untitled', updatedAt: r.updatedAt || '', paper: r.paper || 'letter', size });
  }
  out.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
  return out;
}

export async function loadDraft(id) {
  if (backend === 'indexeddb') {
    try {
      const db = await openDb();
      const row = await idbReq(db, STORE_DRAFTS, 'readonly', (os) => os.get(id));
      if (row) return JSON.parse(row.data);
    } catch (e) { /* try other backends */ }
  }
  if (backend === 'localstorage') {
    const r = lsGet('draft:' + id);
    if (r) return JSON.parse(r.data);
  }
  const m = memory.get('draft:' + id);
  if (m) return JSON.parse(m.data);
  return null;
}

export async function deleteDraft(id) {
  let ok = false;
  if (backend === 'indexeddb') {
    try {
      const db = await openDb();
      await idbReq(db, STORE_DRAFTS, 'readwrite', (os) => os.delete(id));
      ok = true;
    } catch (e) { /* ignore */ }
  }
  if (backend === 'localstorage') { lsDel('draft:' + id); ok = true; }
  memory.delete('draft:' + id);
  return ok;
}

export async function clearDrafts() {
  const items = await listDrafts();
  for (const it of items) await deleteDraft(it.id);
  return items.length;
}
