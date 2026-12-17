// Núcleo del análisis: filtra las líneas, arma los períodos de comparación y agrega por SKU.
// Una línea del export es una unidad (cada Item id es único). El monto de venta es el «Precio pagado»
// (precio unitario menos cupón; sin costo de envío).

import { norm, variation, dayLabel, percentile } from './util.js';

export const inBase = (eg, base) =>
  base === 'bruta' ? true : base === 'entregadas' ? eg === 'entregada' : eg === 'entregada' || eg === 'en_proceso';

export const BASE_LABEL = {
  neta: 'Venta neta (entregadas + en proceso)',
  entregadas: 'Sólo entregadas',
  bruta: 'Bruta (incluye canceladas y devoluciones)',
};

export function datasetRange(rows) {
  let min = Infinity, max = -Infinity;
  for (const r of rows) { if (r.dn < min) min = r.dn; if (r.dn > max) max = r.dn; }
  return rows.length ? { min, max } : null;
}

// Períodos equivalentes: el actual termina en «hasta»; el anterior son los N días previos.
export function buildWindows(ventana, hasta, range, custom, sinArchivo = []) {
  let cur, prev, n;
  if (ventana === 'custom' && custom && custom.actDesde != null && custom.actHasta != null && custom.antDesde != null && custom.antHasta != null) {
    cur = { a: Math.min(custom.actDesde, custom.actHasta), b: Math.max(custom.actDesde, custom.actHasta) };
    prev = { a: Math.min(custom.antDesde, custom.antHasta), b: Math.max(custom.antDesde, custom.antHasta) };
    n = cur.b - cur.a + 1;
  } else {
    n = Math.max(1, +ventana || 7);
    cur = { a: hasta - n + 1, b: hasta };
    prev = { a: hasta - 2 * n + 1, b: hasta - n };
  }
  // Días del período con datos: dentro del rango de los archivos y no en un hueco entre archivos.
  const cov = (w) => {
    const a = Math.max(w.a, range.min), b = Math.min(w.b, range.max);
    if (b < a) return 0;
    return b - a + 1 - sinArchivo.filter((d) => d >= a && d <= b).length;
  };
  return {
    n, custom: ventana === 'custom', cur, prev,
    curDias: cur.b - cur.a + 1, prevDias: prev.b - prev.a + 1,
    curConDatos: cov(cur), prevConDatos: cov(prev),
    label: `${dayLabel(cur.a)} → ${dayLabel(cur.b)} vs ${dayLabel(prev.a)} → ${dayLabel(prev.b)}`,
  };
}

const agg = () => ({ u: 0, m: 0 });
const add = (o, k, q, m) => { const x = o[k] || (o[k] = agg()); x.u += q; x.m += m; return x; };

function newSku(r, cat) {
  return {
    sku: r.sku, skuF: r.skuF, prod: r.prod, cat: cat.cat, catSrc: cat.src, vari: new Set(),
    u: 0, m: 0, pu: 0, desc: 0, ords: new Set(), dias: new Set(),
    canal: {}, modelo: {}, mda: {}, region: {},
    cur: { u: 0, m: 0, pu: 0, canal: {}, modelo: {} },
    prev: { u: 0, m: 0, pu: 0, canal: {}, modelo: {} },
    canc: { u: 0, m: 0, grupo: {}, motivo: {}, mda: {}, modelo: {} },
    cancCur: {}, cancPrev: {},
    dev: { u: 0, m: 0 }, bruto: { u: 0, m: 0 }, entregada: { u: 0, m: 0 }, proceso: { u: 0, m: 0 },
    first: null, last: null, lastModelo: {}, lastCanal: {},
    minPu: Infinity, maxPu: -Infinity, firstPu: null, firstPuDn: Infinity, lastPu: null, lastPuDn: -Infinity,
  };
}

/**
 * @param {object[]} rows   líneas normalizadas (parse.js)
 * @param {object} o        { filtros, base, ventana, custom, cats: Map, reglas }
 */
export function analyze(rows, o) {
  const range = datasetRange(rows);
  if (!range) return { vacio: true };
  const f = o.filtros || {};
  const base = o.base || 'neta';
  let hasta = Math.min(f.hasta ?? range.max, range.max);
  let desde = Math.max(f.desde ?? range.min, range.min);
  if (desde > hasta) [desde, hasta] = [hasta, desde];
  const sinArchivo = o.sinArchivo || [];
  const W = buildWindows(o.ventana ?? 7, hasta, range, o.custom, sinArchivo);
  const cats = o.cats || new Map();
  const catOf = (sku) => cats.get(sku) || { cat: 'Otros', src: 'Inferida' };
  const q = norm(f.q || '');
  const qTokens = q ? q.split(' ').filter(Boolean) : [];

  const match = (r) => {
    if (f.canal && r.canal !== f.canal) return false;
    if (f.modelo && r.mod !== f.modelo) return false;
    if (f.modalidad && r.mda !== f.modalidad) return false;
    if (f.categoria && catOf(r.sku).cat !== f.categoria) return false;
    if (qTokens.length) {
      const hay = r._q || (r._q = norm(`${r.sku} ${r.skuF} ${r.prod}`));
      for (const t of qTokens) if (!hay.includes(t)) return false;
    }
    return true;
  };
  const nd = rows.filter(match);

  const S = new Map();
  const T = {
    u: 0, m: 0, ords: new Set(), cur: { u: 0, m: 0 }, prev: { u: 0, m: 0 },
    canc: { u: 0, m: 0 }, dev: { u: 0, m: 0 }, bruto: { u: 0, m: 0 }, proceso: { u: 0, m: 0 }, entregada: { u: 0, m: 0 },
    daily: new Map(), canal: {}, modelo: {}, mda: {},
  };
  const dayAgg = (dn) => { let d = T.daily.get(dn); if (!d) T.daily.set(dn, (d = { u: 0, m: 0, fbf: 0, ds: 0, canc: 0 })); return d; };

  for (const r of nd) {
    let s = S.get(r.sku);
    if (!s) S.set(r.sku, (s = newSku(r, catOf(r.sku))));
    if (r.vari) s.vari.add(r.vari);
    const inR = r.dn >= desde && r.dn <= hasta;
    const inC = r.dn >= W.cur.a && r.dn <= W.cur.b;
    const inP = r.dn >= W.prev.a && r.dn <= W.prev.b;
    const ok = inBase(r.eg, base);
    const q1 = r.q, m1 = r.pp;
    if (r.dn <= hasta) {
      const d = dayAgg(r.dn);
      if (ok) { d.u += q1; d.m += m1; if (r.mod === 'FBF') d.fbf += q1; else if (r.mod === 'Dropshipping') d.ds += q1; }
      if (r.eg === 'cancelada') d.canc += q1;
    }
    if (ok && r.dn <= hasta) {
      if (s.last === null || r.dn > s.last) s.last = r.dn;
      if (s.first === null || r.dn < s.first) s.first = r.dn;
      if (!(s.lastModelo[r.mod] >= r.dn)) s.lastModelo[r.mod] = r.dn;
      if (!(s.lastCanal[r.canal] >= r.dn)) s.lastCanal[r.canal] = r.dn;
    }
    if (inR) {
      add(s, 'bruto', q1, m1); add(T, 'bruto', q1, m1);
      if (ok) {
        s.u += q1; s.m += m1; s.pu += r.pu * q1; s.desc += r.desc;
        s.ords.add(r.ord); s.dias.add(r.dn);
        T.u += q1; T.m += m1; T.ords.add(r.ord);
        const c = add(s.canal, r.canal, q1, m1); c.pu = (c.pu || 0) + r.pu * q1;
        const md = add(s.modelo, r.mod, q1, m1); md.pu = (md.pu || 0) + r.pu * q1; add(s.mda, r.mda, q1, m1); add(s.region, r.reg, q1, m1);
        add(T.canal, r.canal, q1, m1); add(T.modelo, r.mod, q1, m1); add(T.mda, r.mda, q1, m1);
        if (r.pu < s.minPu) s.minPu = r.pu;
        if (r.pu > s.maxPu) s.maxPu = r.pu;
        if (r.dn < s.firstPuDn) { s.firstPuDn = r.dn; s.firstPu = r.pu; }
        if (r.dn >= s.lastPuDn) { s.lastPuDn = r.dn; s.lastPu = r.pu; }
      }
      if (r.eg === 'cancelada') {
        s.canc.u += q1; s.canc.m += m1; T.canc.u += q1; T.canc.m += m1;
        add(s.canc.grupo, r.mg || 'otros', q1, m1);
        add(s.canc.motivo, r.motL || 'Sin motivo informado', q1, m1);
        add(s.canc.mda, r.mda, q1, m1); add(s.canc.modelo, r.mod, q1, m1);
      } else if (r.eg === 'devolucion') { add(s, 'dev', q1, m1); add(T, 'dev', q1, m1); }
      else if (r.eg === 'entregada') { add(s, 'entregada', q1, m1); add(T, 'entregada', q1, m1); }
      else if (r.eg === 'en_proceso') { add(s, 'proceso', q1, m1); add(T, 'proceso', q1, m1); }
    }
    if (ok && (inC || inP)) {
      const w = inC ? s.cur : s.prev;
      w.u += q1; w.m += m1; w.pu += r.pu * q1;
      const c = add(w.canal, r.canal, q1, m1); c.pu = (c.pu || 0) + r.pu * q1;
      add(w.modelo, r.mod, q1, m1);
      const tw = inC ? T.cur : T.prev; tw.u += q1; tw.m += m1;
    }
    if (r.eg === 'cancelada' && (inC || inP)) {
      const w = inC ? s.cancCur : s.cancPrev;
      add(w, r.mg || 'otros', q1, m1);
    }
  }

  const diasRango = hasta - desde + 1;
  const list = [];
  for (const s of S.values()) {
    derive(s, { hasta, diasRango, W });
    list.push(s);
  }
  T.ordenes = T.ords.size;
  T.skusConVenta = list.filter((s) => s.u > 0).length;
  T.var = variation(T.cur.m, T.prev.m);
  T.varU = variation(T.cur.u, T.prev.u);

  // Días atípicos: unidades diarias sobre «atipico» × mediana del rango con datos.
  const dias = [];
  for (let d = range.min; d <= hasta; d++) dias.push({ dn: d, ...(T.daily.get(d) || { u: 0, m: 0, fbf: 0, ds: 0, canc: 0 }) });
  const sinArch = new Set(sinArchivo);
  const med = percentile(dias.filter((d) => !sinArch.has(d.dn)).map((d) => d.u), 0.5);
  const factor = o.reglas?.atipico ?? 2;
  const atipicos = med > 0 ? dias.filter((d) => d.u > factor * med).map((d) => d.dn) : [];

  return {
    vacio: false, base, range, desde, hasta, diasRango, W, filtros: f, rows: nd, S, list, T,
    serie: dias, mediana: med, atipicos,
    atipicosEnPrev: atipicos.filter((d) => d >= W.prev.a && d <= W.prev.b),
    atipicosEnCur: atipicos.filter((d) => d >= W.cur.a && d <= W.cur.b),
  };
}

function derive(s, { hasta, diasRango, W }) {
  s.ordenes = s.ords.size;
  s.diasConVenta = s.dias.size;
  s.rate = s.u / diasRango;
  s.puProm = s.u ? s.pu / s.u : null;
  s.ppProm = s.u ? s.m / s.u : null;
  s.fbfU = s.modelo.FBF?.u || 0;
  s.dsU = s.modelo.Dropshipping?.u || 0;
  s.fbfM = s.modelo.FBF?.m || 0;
  s.dsM = s.modelo.Dropshipping?.m || 0;
  s.fbfShare = s.fbfU + s.dsU > 0 ? s.fbfU / (s.fbfU + s.dsU) : null;
  s.falU = s.canal.Falabella?.u || 0;
  s.sodU = s.canal.Sodimac?.u || 0;
  s.falM = s.canal.Falabella?.m || 0;
  s.sodM = s.canal.Sodimac?.m || 0;
  s.falPu = s.falU ? s.canal.Falabella.pu / s.falU : null;
  s.fbfPu = s.fbfU ? s.modelo.FBF.pu / s.fbfU : null;
  s.dsPu = s.dsU ? s.modelo.Dropshipping.pu / s.dsU : null;
  s.sodPu = s.sodU ? s.canal.Sodimac.pu / s.sodU : null;
  s.var = variation(s.cur.u, s.prev.u);
  s.varM = variation(s.cur.m, s.prev.m);
  s.dif = s.cur.m - s.prev.m;
  s.difU = s.cur.u - s.prev.u;
  s.curPu = s.cur.u ? s.cur.pu / s.cur.u : null;
  s.prevPu = s.prev.u ? s.prev.pu / s.prev.u : null;
  s.cambioPrecio = s.curPu && s.prevPu ? (s.curPu - s.prevPu) / s.prevPu : null;
  s.diasSinVenta = s.last === null ? null : hasta - s.last;
  s.diasSinFbf = s.lastModelo.FBF === undefined ? null : hasta - s.lastModelo.FBF;
  s.diasSinDs = s.lastModelo.Dropshipping === undefined ? null : hasta - s.lastModelo.Dropshipping;
  s.fbfCur = s.cur.modelo.FBF?.u || 0; s.fbfPrev = s.prev.modelo.FBF?.u || 0;
  s.dsCur = s.cur.modelo.Dropshipping?.u || 0; s.dsPrev = s.prev.modelo.Dropshipping?.u || 0;
  s.fbfVar = s.fbfPrev ? (s.fbfCur - s.fbfPrev) / s.fbfPrev : null;
  s.dsVar = s.dsPrev ? (s.dsCur - s.dsPrev) / s.dsPrev : null;
  s.falCur = s.cur.canal.Falabella?.u || 0; s.falPrev = s.prev.canal.Falabella?.u || 0;
  s.sodCur = s.cur.canal.Sodimac?.u || 0; s.sodPrev = s.prev.canal.Sodimac?.u || 0;
  s.cancRate = s.u + s.canc.u > 0 ? s.canc.u / (s.u + s.canc.u) : null;
  s.rapidasU = (s.mda['Next Day']?.u || 0) + (s.mda['Same Day']?.u || 0);
  s.rapidasShare = s.u ? s.rapidasU / s.u : null;
  s.variaciones = [...s.vari];
  if (!Number.isFinite(s.minPu)) { s.minPu = null; s.maxPu = null; }
  s.varPrecio = s.firstPu && s.lastPu ? (s.lastPu - s.firstPu) / s.firstPu : null;
  s.coberturaPrev = W.prevConDatos / W.prevDias;
}

// Serie diaria de un SKU (para la ficha): unidades por día por modelo y canal, y cancelaciones.
export function skuDaily(ctx, sku) {
  const out = new Map();
  for (let d = ctx.range.min; d <= ctx.hasta; d++) out.set(d, { dn: d, u: 0, m: 0, fbf: 0, ds: 0, fal: 0, sod: 0, canc: 0, pu: 0 });
  for (const r of ctx.rows) {
    if (r.sku !== sku || r.dn > ctx.hasta || r.dn < ctx.range.min) continue;
    const d = out.get(r.dn);
    if (inBase(r.eg, ctx.base)) {
      d.u += r.q; d.m += r.pp; d.pu += r.pu * r.q;
      if (r.mod === 'FBF') d.fbf += r.q; else if (r.mod === 'Dropshipping') d.ds += r.q;
      if (r.canal === 'Falabella') d.fal += r.q; else if (r.canal === 'Sodimac') d.sod += r.q;
    }
    if (r.eg === 'cancelada') d.canc += r.q;
  }
  return [...out.values()];
}
