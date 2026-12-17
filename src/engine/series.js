// Series diarias densas por SKU, desde el primer día con datos hasta la fecha «hasta».
// Son la base de las tendencias, el pronóstico, la volatilidad (XYZ) y la ficha.
// Días «válidos» para medir demanda: se excluyen los días parciales del export (corte a mitad de día), los días
// que ningún archivo cubre (huecos entre exports), los días atípicos (peak) si la regla lo indica y los días de eventos del calendario comercial.

import { inBase } from './analysis.js';
import { weekdayOf } from './util.js';

const KEYS = ['u', 'm', 'pu', 'fbf', 'ds', 'fal', 'sod', 'canc', 'cancStock'];

// Días parciales: el primer día empieza tarde o el último termina temprano (corte del export).
export function partialDays(rows) {
  let min = Infinity, max = -Infinity;
  for (const r of rows) { if (r.dn < min) min = r.dn; if (r.dn > max) max = r.dn; }
  if (!Number.isFinite(min)) return { dias: [], primeraHora: null, ultimaHora: null };
  let first = Infinity, last = -Infinity;
  for (const r of rows) {
    const t = (r.hr || 0) * 60 + (r.mi || 0);
    if (r.dn === min && t < first) first = t;
    if (r.dn === max && t > last) last = t;
  }
  const dias = [];
  if (first > 6 * 60) dias.push(min);
  if (last < 20 * 60 && max !== min) dias.push(max);
  return { dias, primeraHora: first, ultimaHora: last };
}

// Cobertura de uno o varios exports de pedidos. Cada archivo cubre de su primer a su último día.
//   · sinArchivo: días dentro del rango total que ningún archivo cubre (hueco entre exports): no son días sin
//     ventas, son días sin datos, y no se usan para medir demanda.
//   · parciales: bordes de archivo cortados a mitad de día (primer pedido después de las 06:00 o último antes
//     de las 20:00) que ningún otro archivo completa.
// @param {{rango?:{desde:number,hasta:number,primeraHora:number,ultimaHora:number}}[]} archivos
export function coverage(archivos) {
  const segs = (archivos || []).map((a) => a?.rango).filter((r) => r && Number.isFinite(r.desde) && Number.isFinite(r.hasta));
  if (!segs.length) return null;
  const min = Math.min(...segs.map((x) => x.desde)), max = Math.max(...segs.map((x) => x.hasta));
  const sinArchivo = [];
  for (let d = min; d <= max; d++) if (!segs.some((x) => d >= x.desde && d <= x.hasta)) sinArchivo.push(d);
  const parciales = new Set();
  for (const x of segs) {
    const otros = segs.filter((o) => o !== x);
    const inicioCubierto = otros.some((o) => (o.desde < x.desde && o.hasta >= x.desde) || (o.desde === x.desde && o.primeraHora <= 6 * 60));
    if (x.primeraHora > 6 * 60 && !inicioCubierto) parciales.add(x.desde);
    const finCubierto = otros.some((o) => (o.hasta > x.hasta && o.desde <= x.hasta) || (o.hasta === x.hasta && o.ultimaHora >= 20 * 60));
    if (x.hasta !== x.desde && x.ultimaHora < 20 * 60 && !finCubierto) parciales.add(x.hasta);
  }
  const huecos = [];
  for (const d of sinArchivo) {
    const h = huecos[huecos.length - 1];
    if (h && h.hasta === d - 1) h.hasta = d; else huecos.push({ desde: d, hasta: d });
  }
  return { min, max, sinArchivo, huecos, parciales: [...parciales].sort((a, b) => a - b) };
}

/**
 * @param {object} ctx  contexto de analyze() (rows ya filtradas, range, hasta, base, atipicos)
 * @param {{excluirAtipicos?:boolean, eventos?:Set<number>, parciales?:number[], sinArchivo?:number[], censura?:Map<string,Set<number>>}} o
 */
export function buildSeries(ctx, o = {}) {
  const a = ctx.range.min, b = ctx.hasta, n = Math.max(0, b - a + 1);
  const mk = () => { const x = {}; for (const k of KEYS) x[k] = new Float32Array(n); return x; };
  const per = new Map();
  const tot = mk();
  for (const r of ctx.rows) {
    if (r.dn < a || r.dn > b) continue;
    const i = r.dn - a;
    let x = per.get(r.sku);
    if (!x) per.set(r.sku, (x = mk()));
    if (inBase(r.eg, ctx.base)) {
      for (const t of [x, tot]) {
        t.u[i] += r.q; t.m[i] += r.pp; t.pu[i] += r.pu * r.q;
        if (r.mod === 'FBF') t.fbf[i] += r.q; else if (r.mod === 'Dropshipping') t.ds[i] += r.q;
        if (r.canal === 'Falabella') t.fal[i] += r.q; else if (r.canal === 'Sodimac') t.sod[i] += r.q;
      }
    }
    if (r.eg === 'cancelada') {
      x.canc[i] += r.q; tot.canc[i] += r.q;
      if (r.mg === 'stock') { x.cancStock[i] += r.q; tot.cancStock[i] += r.q; }
    }
  }
  // Máscara de días válidos para medir demanda (1 = se usa).
  const valid = new Uint8Array(n).fill(1);
  const motivo = new Array(n).fill('');
  for (const d of o.parciales || []) if (d >= a && d <= b) { valid[d - a] = 0; motivo[d - a] = 'día parcial'; }
  for (const d of o.sinArchivo || []) if (d >= a && d <= b) { valid[d - a] = 0; motivo[d - a] = 'sin archivo'; }
  if (o.excluirAtipicos) for (const d of ctx.atipicos || []) if (d >= a && d <= b) { valid[d - a] = 0; motivo[d - a] ||= 'día atípico'; }
  for (const d of o.eventos || []) if (d >= a && d <= b) { valid[d - a] = 0; motivo[d - a] ||= 'evento comercial'; }
  return { a, b, n, per, tot, valid, motivo, censura: o.censura || new Map(), weekday: (i) => weekdayOf(a + i) };
}

// Días válidos de un SKU: válidos del portafolio menos los censurados (quiebre: cancelaciones por falta de
// stock sin ventas ese día, o stock 0 en el histórico de inventario).
export function skuValid(ser, sku) {
  const x = ser.per.get(sku);
  const v = ser.valid.slice();
  if (!x) return v;
  const cens = ser.censura.get(sku);
  for (let i = 0; i < ser.n; i++) {
    if (!v[i]) continue;
    if (x.cancStock[i] > 0 && x.u[i] === 0) v[i] = 0;
    else if (cens && cens.has(ser.a + i)) v[i] = 0;
  }
  return v;
}

// Suma de una clave en [desde, hasta] (días absolutos), sólo días válidos si se entrega la máscara.
export function winSum(ser, arr, desde, hasta, mask) {
  let s = 0, d = 0;
  const i0 = Math.max(0, desde - ser.a), i1 = Math.min(ser.n - 1, hasta - ser.a);
  for (let i = i0; i <= i1; i++) {
    if (mask && !mask[i]) continue;
    s += arr[i]; d++;
  }
  return { s, d };
}
