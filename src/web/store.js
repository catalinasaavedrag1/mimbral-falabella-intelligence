// Persistencia local: los pedidos y archivos complementarios se guardan sólo en este navegador (IndexedDB);
// preferencias, categorías manuales y parámetros en localStorage. Nada se envía a un servidor.

const DB = 'mimbral-falabella-intelligence', STORE = 'kv';
const LS = 'mfi:';

function openDb() {
  return new Promise((resolve, reject) => {
    if (!globalThis.indexedDB) return reject(new Error('IndexedDB no disponible'));
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function idbGet(key) {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly');
      const r = tx.objectStore(STORE).get(key);
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
  } catch { return undefined; }
}

export async function idbSet(key, value) {
  try {
    const db = await openDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(value, key);
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    return true;
  } catch { return false; }
}

export async function idbDel(key) {
  try {
    const db = await openDb();
    await new Promise((resolve) => { const tx = db.transaction(STORE, 'readwrite'); tx.objectStore(STORE).delete(key); tx.oncomplete = resolve; tx.onerror = resolve; });
  } catch { /* nada */ }
}

export function lsGet(key, def) {
  try { const v = localStorage.getItem(LS + key); return v === null ? def : JSON.parse(v); } catch { return def; }
}
export function lsSet(key, value) {
  try { localStorage.setItem(LS + key, JSON.stringify(value)); } catch { /* sin almacenamiento */ }
}
export function lsDel(key) { try { localStorage.removeItem(LS + key); } catch { /* nada */ } }

// Formato columnar compacto para incrustar los datos en el HTML (sin datos personales).
export const ROW_FIELDS = ['id', 'sku', 'skuF', 'prod', 'vari', 'dn', 'hr', 'mi', 'ord', 'nord', 'canal', 'mod', 'mda', 'est', 'eg', 'mot', 'motL', 'mg', 'pu', 'pp', 'desc', 'env', 'op', 'reg', 'com', 'doc', 'mon', 'lim', 'q'];
const DICT = new Set(['canal', 'mod', 'mda', 'est', 'eg', 'mot', 'motL', 'mg', 'op', 'reg', 'com', 'doc', 'mon', 'vari', 'prod', 'skuF']);

export function encodeRows(rows) {
  const cols = {}, dicts = {};
  for (const f of ROW_FIELDS) {
    if (DICT.has(f)) {
      const map = new Map(), vals = [];
      cols[f] = rows.map((r) => { const v = r[f] ?? ''; if (!map.has(v)) { map.set(v, vals.length); vals.push(v); } return map.get(v); });
      dicts[f] = vals;
    } else cols[f] = rows.map((r) => r[f] ?? null);
  }
  return { v: 1, n: rows.length, cols, dicts };
}

export function decodeRows(enc) {
  if (!enc || !enc.cols) return [];
  const out = new Array(enc.n);
  for (let i = 0; i < enc.n; i++) {
    const r = {};
    for (const f of ROW_FIELDS) {
      const col = enc.cols[f];
      if (!col) continue;
      r[f] = enc.dicts[f] ? enc.dicts[f][col[i]] : col[i];
    }
    out[i] = r;
  }
  return out;
}
