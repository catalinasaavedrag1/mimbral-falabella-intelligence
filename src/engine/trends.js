// Motor de crecimiento y decrecimiento: horizontes de 3 a 90 días (sólo los que el archivo permite calcular),
// métricas por SKU y clasificación en 11 tendencias. Las variaciones se calculan sobre la venta diaria
// promedio de los días válidos de cada período (sin días parciales, atípicos, de evento ni de quiebre), así un
// período con menos días comparables no se castiga por tener menos días.

import { winSum, skuValid } from './series.js';
import { fmtPct, fmtInt, fmtDec, dayLabel } from './util.js';

export const HORIZONTES = [3, 7, 14, 21, 30, 60, 90];

export const TENDENCIAS = {
  acelerado: 'Crecimiento acelerado',
  sostenido: 'Crecimiento sostenido',
  emergente: 'Demanda emergente',
  recuperacion: 'Recuperación',
  estable: 'Estable',
  irregular: 'Demanda irregular',
  desaceleracion: 'Desaceleración',
  decrecimiento: 'Decrecimiento sostenido',
  abrupta: 'Caída abrupta',
  sin_ventas: 'Sin ventas recientes',
  insuficiente: 'Demanda insuficiente para clasificar',
};
export const TEND_ORDEN = Object.keys(TENDENCIAS);
export const TEND_CRECE = ['acelerado', 'sostenido', 'emergente', 'recuperacion'];
export const TEND_CAE = ['desaceleracion', 'decrecimiento', 'abrupta', 'sin_ventas'];
export const tendSentido = (cls) => (TEND_CRECE.includes(cls) ? 1 : TEND_CAE.includes(cls) ? -1 : 0);

const countValid = (mask, ser, a, b) => {
  let d = 0;
  for (let i = Math.max(0, a - ser.a); i <= Math.min(ser.n - 1, b - ser.a); i++) if (mask[i]) d++;
  return d;
};

// Qué horizontes se pueden calcular con el archivo y con qué cobertura.
export function horizons(ser, minCob = 0.4) {
  return HORIZONTES.map((h) => {
    const cur = { a: ser.b - h + 1, b: ser.b }, prev = { a: ser.b - 2 * h + 1, b: ser.b - h };
    const disponible = cur.a >= ser.a;
    const curV = countValid(ser.valid, ser, cur.a, cur.b), prevV = countValid(ser.valid, ser, prev.a, prev.b);
    const need = Math.max(2, Math.ceil(h * minCob));
    const comparable = disponible && curV >= need && prevV >= need;
    let nota = '';
    if (!disponible) nota = `El archivo cubre ${ser.n} días: no alcanza para ${h} días.`;
    else if (!comparable) nota = prevV < need ? `Sin período anterior comparable (${prevV} de ${h} días válidos).` : `Período actual con pocos días válidos (${curV} de ${h}).`;
    else if (prevV < h || curV < h) nota = `Período incompleto: ${curV}/${h} días válidos actuales y ${prevV}/${h} anteriores (sin días parciales, atípicos o de evento).`;
    return { h, cur, prev, disponible, comparable, curV, prevV, incompleto: comparable && (prevV < h || curV < h), nota };
  });
}

// Métricas de una serie (SKU, categoría o total) para todos los horizontes disponibles.
export function seriesMetrics(ser, x, mask, H) {
  const out = { h: {} };
  const rate = (arr, w) => { const r = winSum(ser, arr, w.a, w.b, mask); return r.d ? r.s / r.d : null; };
  const raw = (arr, w) => winSum(ser, arr, w.a, w.b).s;
  const need = (h) => Math.max(2, Math.ceil(h * 0.4));
  for (const hz of H) {
    if (!hz.disponible) continue;
    const cv = countValid(mask, ser, hz.cur.a, hz.cur.b), pv = countValid(mask, ser, hz.prev.a, hz.prev.b);
    const okCur = cv >= need(hz.h), okPrev = hz.comparable && pv >= need(hz.h);
    const r = okCur ? rate(x.u, hz.cur) : null, rp = okPrev ? rate(x.u, hz.prev) : null;
    const mr = okCur ? rate(x.m, hz.cur) : null, mrp = okPrev ? rate(x.m, hz.prev) : null;
    out.h[hz.h] = {
      u: raw(x.u, hz.cur), m: raw(x.m, hz.cur), prevU: hz.comparable ? raw(x.u, hz.prev) : null, prevM: hz.comparable ? raw(x.m, hz.prev) : null,
      rate: r, prevRate: rp,
      var: r !== null && rp !== null && rp > 0 ? (r - rp) / rp : null,
      nuevo: r > 0 && rp === 0,
      difU: r !== null && rp !== null ? (r - rp) * hz.h : null,
      difM: mr !== null && mrp !== null ? (mr - mrp) * hz.h : null,
      incompleto: okPrev && (pv < hz.h || cv < hz.h),
    };
  }
  // Historia completa (días válidos).
  let su = 0, sm = 0, d = 0, con = 0, sq = 0, conTodos = 0;
  for (let i = 0; i < ser.n; i++) {
    if (x.u[i] > 0) conTodos++;
    if (!mask[i]) continue;
    su += x.u[i]; sm += x.m[i]; d++; sq += x.u[i] * x.u[i];
    if (x.u[i] > 0) con++;
  }
  const mean = d ? su / d : 0;
  out.rateTotal = d ? mean : null;
  out.diasValidos = d;
  out.diasConVenta = conTodos;
  out.frecuencia = d ? con / d : null;
  out.cv = mean > 0 ? Math.sqrt(Math.max(0, sq / d - mean * mean)) / mean : null;
  out.ma7 = rate(x.u, { a: ser.b - 6, b: ser.b });
  // Semanas consecutivas: w0 = últimos 7 días, w1 = los 7 previos, w2 = los 7 anteriores.
  const wk = (k) => ({ a: ser.b - 7 * (k + 1) + 1, b: ser.b - 7 * k });
  const wRate = (k) => { const w = wk(k); if (w.a < ser.a) return null; return countValid(mask, ser, w.a, w.b) >= 3 ? rate(x.u, w) : null; };
  out.w = [0, 1, 2].map((k) => ({ ...wk(k), u: wk(k).a >= ser.a ? raw(x.u, wk(k)) : null, rate: wRate(k) }));
  out.v12 = out.w[1].rate !== null && out.w[2].rate > 0 ? (out.w[1].rate - out.w[2].rate) / out.w[2].rate : null;
  out.corto = out.h[7]?.var ?? null;
  out.medio = out.h[14]?.var ?? null;
  out.aceleracion = out.corto !== null && out.medio !== null ? out.corto - out.medio : null;
  // Precio unitario promedio por semana (todas las líneas vendidas, sin máscara).
  const pw = (k) => { const w = wk(k); if (w.a < ser.a) return null; const u = raw(x.u, w); return u ? raw(x.pu, w) / u : null; };
  out.pu0 = pw(0); out.pu1 = pw(1);
  out.cambioPrecio7 = out.pu0 && out.pu1 ? (out.pu0 - out.pu1) / out.pu1 : null;
  // Evolución por canal y por modelo logístico (7 días).
  const h7 = H.find((z) => z.h === 7);
  const v7 = (arr) => {
    if (!h7?.comparable) return null;
    const r = rate(arr, h7.cur), rp = rate(arr, h7.prev);
    return r !== null && rp > 0 ? (r - rp) / rp : null;
  };
  out.falVar7 = v7(x.fal); out.sodVar7 = v7(x.sod); out.fbfVar7 = v7(x.fbf); out.dsVar7 = v7(x.ds);
  // Unidades antes de la última semana (para «demanda emergente»).
  out.uAntes = winSum(ser, x.u, ser.a, ser.b - 7).s;
  out.diasAntes = Math.max(0, ser.b - 7 - ser.a + 1);
  out.uTotal = winSum(ser, x.u, ser.a, ser.b).s;
  out.uValid = su;
  return out;
}

// Clasificación en tendencias. Considera a la vez magnitud porcentual, volumen, frecuencia y persistencia.
export function classifyTrend(t, R, diasSinVenta, last) {
  const T = R.tendencias;
  const h7 = t.h[7], h14 = t.h[14];
  const corto = t.corto, medio = t.medio;
  const w0 = t.w[0], w1 = t.w[1];
  const p = (x) => fmtPct(x, 0, true);
  const material7 = h7 && h7.difU !== null && Math.max(w0.u || 0, w1.u || 0) >= T.minVolumen && Math.abs(h7.difU) >= T.minDifUnidades;
  const material14 = h14 && h14.difU !== null && Math.max(h14.u, h14.prevU || 0) >= T.minVolumen * 2 && Math.abs(h14.difU) >= T.minDifUnidades;
  const r14p = h14?.prevRate ?? null;
  const bajo = (r) => r !== null && r14p !== null && r < r14p * (1 + T.decrecimiento);
  const alto = (r) => r !== null && r14p !== null && r > r14p * (1 + T.crecimiento);
  const susDown = r14p > 0 && bajo(w0.rate) && bajo(w1.rate);
  const susUp = r14p !== null && alto(w0.rate) && alto(w1.rate);
  const d7 = h7 ? `7 días: ${corto === null ? (h7.nuevo ? 'sin ventas antes' : 'sin base') : p(corto)} (${fmtInt(w1.u)} → ${fmtInt(w0.u)} u.)` : '';
  const d14 = h14 && h14.prevU !== null ? `14 días: ${medio === null ? 'sin base' : p(medio)} (${fmtInt(h14.prevU)} → ${fmtInt(h14.u)} u.)` : '';
  const ev = [d7, d14].filter(Boolean).join('; ');
  const out = (cls, razon) => ({ cls, label: TENDENCIAS[cls], razon });

  if (diasSinVenta !== null && diasSinVenta >= T.diasSinVenta && t.uValid >= T.minEmergente) {
    return out('sin_ventas', `${diasSinVenta} días sin ventas (última ${dayLabel(last)}); ${fmtInt(t.uValid)} u. en días normales del histórico`);
  }
  if (t.uAntes <= 1 && t.diasAntes >= 7 && (w0.u || 0) >= T.minEmergente) {
    return out('emergente', `${fmtInt(w0.u)} u. en los últimos 7 días y ${fmtInt(t.uAntes)} en los ${t.diasAntes} días anteriores`);
  }
  if (t.uTotal < T.minUnidades || t.diasConVenta < T.minDias) {
    return out('insuficiente', `${fmtInt(t.uTotal)} u. en ${fmtInt(t.diasConVenta)} días con venta (mínimo ${T.minUnidades} u. y ${T.minDias} días)`);
  }
  if (corto === null && medio === null) return out('insuficiente', 'Sin períodos comparables con suficientes días válidos');
  if (corto !== null && corto <= T.abrupta && material7) return out('abrupta', ev);
  if ((corto !== null && corto <= T.decrecimiento && material7 && (susDown || (t.v12 !== null && t.v12 <= 0))) || (material14 && susDown && (corto === null || corto <= 0.1))) {
    return out('decrecimiento', `${ev}${susDown ? '; las dos últimas semanas bajo el nivel de las dos anteriores' : ''}`);
  }
  if (corto !== null && corto >= T.crecimiento && material7) {
    if ((t.v12 !== null && t.v12 <= T.decrecimiento) || (medio !== null && medio <= T.decrecimiento)) return out('recuperacion', `${ev}; venía cayendo`);
    if (corto >= T.aceleracion && (w0.u || 0) >= 2 * T.minVolumen && (t.v12 === null || corto - t.v12 >= 0.2)) return out('acelerado', ev);
    if (medio === null || medio >= 0) return out('sostenido', ev);
    return out('recuperacion', `${ev}; nivel aún bajo el de las semanas previas`);
  }
  if (material14 && susUp) return out('sostenido', `${ev}; las dos últimas semanas sobre el nivel de las dos anteriores`);
  if (corto !== null && corto <= -0.1 && material7) return out('desaceleracion', ev);
  if (medio !== null && medio >= T.crecimiento && corto !== null && corto < medio - 0.3 && material14) return out('desaceleracion', `${ev}; el crecimiento se frena`);
  if (t.cv !== null && t.cv >= T.irregular && t.frecuencia !== null && t.frecuencia < 0.35) {
    return out('irregular', `Venta en ${fmtPct(t.frecuencia)} de los días; variabilidad diaria ${fmtDec(t.cv, 1)} (coef. de variación)`);
  }
  return out('estable', ev || 'Sin cambios relevantes');
}

// Corre las métricas y la clasificación para todos los SKU y el total. Agrega a cada SKU `s.tr`.
export function runTrends(ctx, ser, R) {
  const H = horizons(ser, R.tendencias.coberturaMin);
  ctx.H = H;
  const catM = new Map();
  for (const s of ctx.list) catM.set(s.cat, (catM.get(s.cat) || 0) + s.m);
  for (const s of ctx.list) {
    const x = ser.per.get(s.sku);
    if (!x) { s.tr = null; continue; }
    const mask = skuValid(ser, s.sku);
    const t = seriesMetrics(ser, x, mask, H);
    t.partCat = catM.get(s.cat) ? s.m / catM.get(s.cat) : null;
    const c = classifyTrend(t, R, s.diasSinVenta, s.last);
    t.cls = c.cls; t.label = c.label; t.razon = c.razon;
    t.spark = Array.from(x.u.slice(Math.max(0, ser.n - 42)));
    s.tr = t;
  }
  ctx.trTotal = seriesMetrics(ser, ser.tot, ser.valid, H);
  return H;
}

// Tendencia por grupo (categoría, región, modalidad…): suma de las series de sus SKU.
export function groupTrend(ser, skus, H) {
  const n = ser.n;
  const x = { u: new Float32Array(n), m: new Float32Array(n), pu: new Float32Array(n), fbf: new Float32Array(n), ds: new Float32Array(n), fal: new Float32Array(n), sod: new Float32Array(n) };
  for (const sku of skus) {
    const y = ser.per.get(sku);
    if (!y) continue;
    for (const k of Object.keys(x)) for (let i = 0; i < n; i++) x[k][i] += y[k][i];
  }
  return seriesMetrics(ser, x, ser.valid, H);
}
