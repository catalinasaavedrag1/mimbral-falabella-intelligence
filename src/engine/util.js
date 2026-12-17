// Utilidades sin dependencias: texto, números, fechas y estadística simple.
// Todo el motor trabaja con "días" enteros (número de día desde 1970-01-01, sin zona horaria)
// porque el export de Falabella trae fechas locales sin zona: "Nov 30, 2026 22:52".

export const norm = (s) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

// Normaliza un encabezado: sin tildes, sin símbolos (°, ., :), espacios simples.
export const normHeader = (s) =>
  norm(s)
    .replace(/[^a-z0-9/ ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

export const isBlank = (v) => v === null || v === undefined || (typeof v === 'string' && v.trim() === '');

// Convierte "13,990.00", "13.990", "13990", 13990 o "$ 13.990" en número. Devuelve null si no es número.
export function parseNumber(v) {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  let s = String(v).trim().replace(/[$\s]|CLP/gi, '');
  if (!s) return null;
  let neg = false;
  if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
  if (s.startsWith('-')) { neg = true; s = s.slice(1); }
  const hasComma = s.includes(','), hasDot = s.includes('.');
  if (hasComma && hasDot) {
    // El último separador es el decimal.
    if (s.lastIndexOf(',') > s.lastIndexOf('.')) s = s.replace(/\./g, '').replace(',', '.');
    else s = s.replace(/,/g, '');
  } else if (hasComma) {
    s = /^\d{1,3}(,\d{3})+$/.test(s) ? s.replace(/,/g, '') : s.replace(',', '.');
  } else if (hasDot) {
    // "13.990" en pesos chilenos es miles; "13.99" es decimal.
    if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  }
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  return neg ? -n : n;
}

const MONTHS = {
  jan: 1, ene: 1, feb: 2, mar: 3, apr: 4, abr: 4, may: 5, jun: 6, jul: 7, aug: 8, ago: 8,
  sep: 9, set: 9, oct: 10, nov: 11, dec: 12, dic: 12,
};

const DAY_MS = 86400000;
export const dayNumber = (y, m, d) => Math.round(Date.UTC(y, m - 1, d) / DAY_MS);
export function dayKey(dn) {
  const d = new Date(dn * DAY_MS);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}
export function keyToDay(key) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key || ''));
  return m ? dayNumber(+m[1], +m[2], +m[3]) : null;
}
const MES_CORTO = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
export function dayLabel(dn, withYear = false) {
  if (dn === null || dn === undefined) return '—';
  const d = new Date(dn * DAY_MS);
  const s = `${String(d.getUTCDate()).padStart(2, '0')}-${MES_CORTO[d.getUTCMonth()]}`;
  return withYear ? `${s}-${d.getUTCFullYear()}` : s;
}
export function weekdayOf(dn) { return new Date(dn * DAY_MS).getUTCDay(); }

// Devuelve { dn, hour, minute } o null. Acepta texto en inglés o español, ISO, dd/mm/aaaa,
// número de serie de Excel y objetos Date.
export function parseDateTime(v) {
  if (v === null || v === undefined || v === '') return null;
  if (v instanceof Date && !isNaN(v)) {
    return { dn: dayNumber(v.getFullYear(), v.getMonth() + 1, v.getDate()), hour: v.getHours(), minute: v.getMinutes() };
  }
  if (typeof v === 'number' && v > 20000 && v < 80000) {
    const ms = Date.UTC(1899, 11, 30) + Math.round(v * DAY_MS);
    const d = new Date(ms);
    return { dn: dayNumber(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()), hour: d.getUTCHours(), minute: d.getUTCMinutes() };
  }
  const s = String(v).trim();
  let m = /^([A-Za-zñÑ]{3,})\.?\s+(\d{1,2}),?\s+(\d{4})(?:[ T,]+(\d{1,2}):(\d{2}))?/.exec(s);
  if (m) {
    const mo = MONTHS[norm(m[1]).slice(0, 3)];
    if (mo) return { dn: dayNumber(+m[3], mo, +m[2]), hour: m[4] ? +m[4] : 0, minute: m[5] ? +m[5] : 0 };
  }
  m = /^(\d{1,2})[\s-]+([A-Za-zñÑ]{3,})\.?[\s-]+(\d{4})(?:[ T,]+(\d{1,2}):(\d{2}))?/.exec(s);
  if (m) {
    const mo = MONTHS[norm(m[2]).slice(0, 3)];
    if (mo) return { dn: dayNumber(+m[3], mo, +m[1]), hour: m[4] ? +m[4] : 0, minute: m[5] ? +m[5] : 0 };
  }
  m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2}))?/.exec(s);
  if (m) return { dn: dayNumber(+m[1], +m[2], +m[3]), hour: m[4] ? +m[4] : 0, minute: m[5] ? +m[5] : 0 };
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})(?:[ T,]+(\d{1,2}):(\d{2}))?/.exec(s);
  if (m) return { dn: dayNumber(+m[3], +m[2], +m[1]), hour: m[4] ? +m[4] : 0, minute: m[5] ? +m[5] : 0 };
  return null;
}

export const sum = (arr, f = (x) => x) => arr.reduce((a, x) => a + (f(x) || 0), 0);

// Percentil (0-1) con interpolación lineal. Devuelve 0 si no hay valores.
export function percentile(values, p) {
  const v = values.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return 0;
  const idx = (v.length - 1) * p;
  const lo = Math.floor(idx), hi = Math.ceil(idx);
  return v[lo] + (v[hi] - v[lo]) * (idx - lo);
}

// Variación relativa; null si la base es 0 (no se inventa un porcentaje infinito).
export const variation = (cur, prev) => (prev > 0 ? (cur - prev) / prev : null);

export const clamp01 = (x) => Math.max(0, Math.min(1, x));
export const round = (x, d = 0) => { const f = 10 ** d; return Math.round(x * f) / f; };

export const fmtInt = (n) => (n === null || n === undefined || !Number.isFinite(n) ? '—' : Math.round(n).toLocaleString('es-CL'));
export const fmtMoney = (n) => (n === null || n === undefined || !Number.isFinite(n) ? '—' : (Math.round(n) < 0 ? '-$' : '$') + Math.abs(Math.round(n)).toLocaleString('es-CL'));
export function fmtMoneyShort(n) {
  if (n === null || n === undefined || !Number.isFinite(n)) return '—';
  const a = Math.abs(n), s = n < 0 ? '-' : '';
  if (a >= 1e9) return `${s}$${(a / 1e9).toLocaleString('es-CL', { maximumFractionDigits: 1 })} MM`;
  if (a >= 1e6) return `${s}$${(a / 1e6).toLocaleString('es-CL', { maximumFractionDigits: 1 })} M`;
  if (a >= 1e4) return `${s}$${Math.round(a / 1e3).toLocaleString('es-CL')} mil`;
  return `${s}$${Math.round(a).toLocaleString('es-CL')}`;
}
export function fmtPct(x, d = 0, signed = false) {
  if (x === null || x === undefined || !Number.isFinite(x)) return '—';
  const v = (x * 100).toLocaleString('es-CL', { minimumFractionDigits: d, maximumFractionDigits: d });
  return (signed && x > 0 ? '+' : '') + v + '%';
}
export const fmtDec = (n, d = 1) => (n === null || n === undefined || !Number.isFinite(n) ? '—' : n.toLocaleString('es-CL', { minimumFractionDigits: d, maximumFractionDigits: d }));
