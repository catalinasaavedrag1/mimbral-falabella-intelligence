// Pronóstico de demanda por SKU (y por categoría, como suma de sus SKU).
// Métodos simples, elegidos según el patrón de demanda y validados con el propio histórico:
//   · se reservan los últimos 7 días válidos de cada SKU, se ajusta con los anteriores y se mide el error;
//   · el método de cada patrón (regular o intermitente) es el de menor error agregado (WAPE) en el portafolio,
//     no el mejor SKU a SKU (eso sobreajusta con historias cortas).
// Los días parciales, atípicos, de evento y de quiebre (cancelación por falta de stock sin ventas o stock 0
// en el histórico de inventario) no se usan como demanda observada.

import { skuValid } from './series.js';
import { clamp01 } from './util.js';

export const METODOS = {
  ma7: 'Promedio móvil 7 días',
  ma14: 'Promedio móvil 14 días',
  ses: 'Suavización exponencial simple',
  croston: 'Croston-SBA (demanda intermitente)',
  holt: 'Holt amortiguado (con tendencia)',
};
export const PATRONES = { suave: 'Regular', erratico: 'Errática', intermitente: 'Intermitente', grumosa: 'Intermitente y errática' };
const CANDIDATOS = { regular: ['ma7', 'ma14', 'ses', 'holt'], intermitente: ['croston', 'ma14', 'ses'] };

const mean = (v) => (v.length ? v.reduce((a, x) => a + x, 0) / v.length : 0);
const flat = (r) => (r === null ? null : { rate: r, total: (h) => r * h, trend: 0 });

export const FITTERS = {
  ma7: (v) => (v.length >= 3 ? flat(mean(v.slice(-7))) : null),
  ma14: (v) => (v.length >= 7 ? flat(mean(v.slice(-14))) : null),
  ses: (v, a = 0.3) => {
    if (v.length < 5) return null;
    let l = mean(v.slice(0, Math.min(7, v.length)));
    for (const y of v) l = a * y + (1 - a) * l;
    return flat(l);
  },
  croston: (v, a = 0.2) => {
    const nz = [];
    v.forEach((y, i) => { if (y > 0) nz.push(i); });
    if (nz.length < 2) return null;
    let z = v[nz[0]], p = nz[0] + 1, last = nz[0];
    for (let k = 1; k < nz.length; k++) { const i = nz[k]; z = a * v[i] + (1 - a) * z; p = a * (i - last) + (1 - a) * p; last = i; }
    return flat(((1 - a / 2) * z) / p);
  },
  holt: (v, a = 0.3, b = 0.1, phi = 0.9) => {
    if (v.length < 21 || v.filter((y) => y > 0).length < 10) return null;
    let l = mean(v.slice(0, 7)), t = (mean(v.slice(7, 14)) - mean(v.slice(0, 7))) / 7;
    for (const y of v) { const lp = l; l = a * y + (1 - a) * (lp + phi * t); t = b * (l - lp) + (1 - b) * phi * t; }
    const total = (h) => { let s = 0, f = 0; for (let k = 1; k <= h; k++) { f += phi ** k; s += Math.max(0, l + f * t); } return s; };
    return { rate: Math.max(0, l), total, trend: t };
  },
};

// Patrón de demanda (Syntetos-Boylan): intervalo medio entre ventas (ADI) y variabilidad del tamaño (CV²).
export function demandPattern(v) {
  const nz = v.filter((y) => y > 0);
  if (nz.length < 2) return { patron: 'intermitente', adi: null, cv2: null };
  const adi = v.length / nz.length;
  const m = mean(nz);
  const cv2 = nz.reduce((a, y) => a + (y - m) ** 2, 0) / nz.length / (m * m);
  const patron = adi < 1.32 ? (cv2 < 0.49 ? 'suave' : 'erratico') : cv2 < 0.49 ? 'intermitente' : 'grumosa';
  return { patron, adi, cv2 };
}
const familia = (patron) => (patron === 'suave' || patron === 'erratico' ? 'regular' : 'intermitente');

function values(arr, mask, n) {
  const v = [];
  for (let i = 0; i < n; i++) if (mask[i]) v.push(arr[i]);
  return v;
}

// Factor de evento por día futuro (calendario comercial con «factor esperado»).
function horizonTotal(fit, h, futuros) {
  if (!futuros?.size) return fit.total(h);
  let extra = 0;
  for (let k = 1; k <= h; k++) { const f = futuros.get(k); if (f) extra += (f - 1) * fit.rate; }
  return Math.max(0, fit.total(h) + extra);
}

/**
 * @param {object} ctx  contexto (list, hasta)
 * @param {object} ser  series (series.js)
 * @param {object} R    reglas
 * @param {{eventosFuturos?: Map<number, number>, eventosSinFactor?: string[]}} o  días futuros (1 = mañana) con factor esperado
 */
export function runForecast(ctx, ser, R, o = {}) {
  const F = R.pronostico;
  const prep = [];
  // 1) Backtest por SKU y método.
  const agg = {};
  for (const fam of Object.keys(CANDIDATOS)) for (const m of CANDIDATOS[fam]) agg[`${fam}|${m}`] = { abs: 0, act: 0, bias: 0, n: 0 };
  for (const s of ctx.list) {
    const x = ser.per.get(s.sku);
    if (!x) continue;
    const mask = skuValid(ser, s.sku);
    const v = values(x.u, mask, ser.n);
    let censurados = 0;
    for (let i = 0; i < ser.n; i++) if (ser.valid[i] && !mask[i]) censurados++;
    const pat = demandPattern(v);
    const fam = familia(pat.patron);
    const tot = v.reduce((a, y) => a + y, 0);
    const p = { s, x, mask, v, pat, fam, tot, censurados, bt: {} };
    if (v.length >= 14 && tot >= F.minUnidades) {
      const train = v.slice(0, -7), test = v.slice(-7);
      const A = test.reduce((a, y) => a + y, 0);
      for (const m of CANDIDATOS[fam]) {
        const fit = FITTERS[m](train);
        if (!fit) continue;
        const f = fit.total(7);
        p.bt[m] = { f, a: A, err: Math.abs(f - A) };
        const g = agg[`${fam}|${m}`];
        g.abs += Math.abs(f - A); g.act += A; g.bias += f - A; g.n++;
      }
    }
    prep.push(p);
  }
  // 2) Mejor método por familia (menor WAPE, con un mínimo de SKU evaluados).
  const mejor = {};
  const tabla = [];
  for (const fam of Object.keys(CANDIDATOS)) {
    let best = null;
    for (const m of CANDIDATOS[fam]) {
      const g = agg[`${fam}|${m}`];
      const wape = g.act > 0 ? g.abs / g.act : null;
      tabla.push({ familia: fam, metodo: m, label: METODOS[m], wape, sesgo: g.act > 0 ? g.bias / g.act : null, n: g.n });
      if (wape !== null && g.n >= 5 && (!best || wape < best.wape - 0.005)) best = { metodo: m, wape };
    }
    mejor[fam] = best || { metodo: fam === 'regular' ? 'ses' : 'croston', wape: null };
  }
  // 3) Pronóstico con todo el histórico válido.
  const dow = ser.valid.reduce((a, x) => a + x, 0) >= 28;
  for (const p of prep) {
    const { s, v, fam } = p;
    let metodo = mejor[fam].metodo;
    let fit = FITTERS[metodo](v);
    for (const alt of ['ma14', 'ma7']) if (!fit) { fit = FITTERS[alt](v); metodo = alt; }
    if (!fit) { fit = flat(v.length ? mean(v) : 0); metodo = 'promedio'; }
    const bt = p.bt[metodo];
    const errSku = bt ? bt.err / Math.max(bt.a, bt.f, 1) : null;
    const k = Math.min(0.9, Math.max(0.15, p.tot >= 20 && errSku !== null ? errSku : mejor[fam].wape ?? 0.6));
    const notas = [];
    let confianza;
    if (p.tot < F.minUnidades || v.length < 7) { confianza = 'Insuficiente'; notas.push(`Sólo ${p.tot} u. en ${v.length} días válidos: el pronóstico es referencial.`); }
    else if (errSku !== null && errSku <= 0.3 && p.tot >= 20) confianza = 'Alta';
    else if ((errSku === null || errSku <= 0.6) && p.tot >= 8) confianza = 'Media';
    else confianza = 'Baja';
    if (p.censurados) notas.push(`${p.censurados} día(s) con quiebre o cancelación por falta de stock no se usaron como demanda.`);
    if (s.tr?.cambioPrecio7 !== null && s.tr?.cambioPrecio7 !== undefined && Math.abs(s.tr.cambioPrecio7) >= 0.05) notas.push(`El precio promedio cambió ${Math.round(s.tr.cambioPrecio7 * 100)} % en la última semana: el pronóstico no lo modela.`);
    if (o.eventosSinFactor?.length) notas.push(`Eventos en el horizonte sin factor esperado (${o.eventosSinFactor.join(', ')}): no se incluyen.`);
    const hz = {};
    for (const h of [7, 14, 30]) {
      const esp = horizonTotal(fit, h, o.eventosFuturos);
      hz[h] = { esp, cons: esp * (1 - k), opt: esp * (1 + k) };
    }
    s.fc = {
      metodo, metodoLabel: METODOS[metodo] || 'Promedio simple', patron: p.pat.patron, patronLabel: PATRONES[p.pat.patron], adi: p.pat.adi, cv2: p.pat.cv2,
      rate: fit.rate, tendencia: fit.trend, h: hz, error: errSku, banda: k, confianza, notas, censurados: p.censurados,
      backtest: bt || null, diasValidos: v.length, unidades: p.tot,
    };
  }
  ctx.fcResumen = {
    tabla, mejor, dow, diasValidos: ser.valid.reduce((a, x) => a + x, 0),
    notas: [
      dow ? 'Se dispone de 4 o más semanas: el perfil por día de la semana se puede estimar.' : 'Menos de 4 semanas de días válidos: no se aplica estacionalidad por día de la semana.',
      ser.n < 30 ? `El histórico cubre ${ser.n} días: el horizonte de 30 días es mayor que la historia disponible (menor confianza).` : '',
      'Escenarios: conservador y optimista = pronóstico × (1 ∓ error de validación), con un mínimo de ±15 % y un máximo de ±90 %.',
    ].filter(Boolean),
  };
  return ctx.fcResumen;
}

// Escenario de demanda diaria para el simulador.
export const ESCENARIOS = { conservador: 'Conservador', base: 'Base', crecimiento: 'Crecimiento', alta: 'Alta demanda' };
export function scenarioRate(fc, esc, crecimiento = 0) {
  if (!fc) return 0;
  const base = fc.rate * (1 + crecimiento);
  if (esc === 'conservador') return base * (1 - fc.banda);
  if (esc === 'crecimiento') return base * (1 + clamp01(fc.banda / 2));
  if (esc === 'alta') return base * (1 + fc.banda);
  return base;
}
