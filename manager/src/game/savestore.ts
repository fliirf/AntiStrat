// Save bodies live in IndexedDB: the real-database world is several MB, past what localStorage
// reliably holds. The small save index stays in localStorage. Where IndexedDB is missing (tests,
// very old browsers) it falls back to localStorage. Saves from older versions (in localStorage)
// are still read and move to IndexedDB on their next write.
const DB_NAME = "vm26", STORE = "saves";
const LS_KEY = (id: string) => `vm26.save.${id}`;

let dbp: Promise<IDBDatabase> | null = null;
const hasIdb = () => typeof indexedDB !== "undefined";

function open(): Promise<IDBDatabase> {
  dbp ??= new Promise((res, rej) => {
    const r = indexedDB.open(DB_NAME, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return dbp;
}

function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return open().then((db) => new Promise<T>((res, rej) => {
    const t = db.transaction(STORE, mode);
    const req = fn(t.objectStore(STORE));
    t.oncomplete = () => res(req.result);
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error);
  }));
}

export async function putSave(id: string, text: string): Promise<void> {
  if (!hasIdb()) { localStorage.setItem(LS_KEY(id), text); return; }
  await tx("readwrite", (s) => s.put(text, id));
  try { localStorage.removeItem(LS_KEY(id)); } catch { /* ignore */ }
}

export async function getSave(id: string): Promise<string | null> {
  if (hasIdb()) {
    const v = await tx<string | undefined>("readonly", (s) => s.get(id) as IDBRequest<string | undefined>);
    if (v) return v;
  }
  try { return localStorage.getItem(LS_KEY(id)); } catch { return null; }
}

export async function delSave(id: string): Promise<void> {
  if (hasIdb()) await tx("readwrite", (s) => s.delete(id));
  try { localStorage.removeItem(LS_KEY(id)); } catch { /* ignore */ }
}

/** JSON with numbers rounded to 3 decimals (attributes drift as long floats during development). */
export const compactJson = (x: unknown) => JSON.stringify(x, (_k, v) => (typeof v === "number" && !Number.isInteger(v) ? Math.round(v * 1000) / 1000 : v));
