// User-uploaded samples live in IndexedDB (they can't be embedded in JSON exports). A track that uses
// one has sample = "user:<id>"; resolveSampleUrl() turns that into an object URL for the engine.

const DB_NAME = 'beatmix-samples';
const STORE = 'samples';
let dbPromise = null;
const urlCache = new Map();

export const isUserSample = (path) => typeof path === 'string' && path.startsWith('user:');

function openDb() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      if (!('indexedDB' in window)) return reject(new Error('IndexedDB unavailable'));
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}

function tx(mode, fn) {
  return openDb().then((db) => new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const req = fn(t.objectStore(STORE));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }));
}

export function newSampleId() {
  return `user:${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

export const putSample = (record) => tx('readwrite', (s) => s.put(record));      // { id, name, type, blob, addedAt }
export const getSample = (id) => tx('readonly', (s) => s.get(id));
export const listSamples = () => tx('readonly', (s) => s.getAll());
export function deleteSample(id) {
  const url = urlCache.get(id);
  if (url) { URL.revokeObjectURL(url); urlCache.delete(id); }
  return tx('readwrite', (s) => s.delete(id));
}

// Bundled paths pass through; user samples become object URLs (null when missing).
export async function resolveSampleUrl(path) {
  if (!isUserSample(path)) return path;
  if (urlCache.has(path)) return urlCache.get(path);
  try {
    const rec = await getSample(path);
    if (!rec?.blob) return null;
    const url = URL.createObjectURL(rec.blob);
    urlCache.set(path, url);
    return url;
  } catch {
    return null;
  }
}
