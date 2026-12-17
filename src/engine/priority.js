// Motor de priorización: cinco puntajes independientes (0–100) y una prioridad por SKU.
//   · Cada componente vale 0–1 o «sin datos» (null). Un dato faltante NO se convierte en cero: el puntaje se
//     reparte entre los componentes con datos y se informa qué faltó.
//   · La prioridad del SKU es el mayor puntaje entre los ejes donde tiene recomendaciones. Así el mismo impacto
//     económico no se suma varias veces cuando un SKU tiene varias oportunidades.
//   · Las referencias (P90) salen del propio archivo, así los puntajes se adaptan al tamaño del negocio.

import { clamp01, percentile, fmtDec } from './util.js';
import { TEND_CRECE, TEND_CAE } from './trends.js';
import { ruleFor } from './fbf.js';

export const COMPONENTES = {
  impacto: 'Impacto económico', demanda: 'Magnitud de demanda', crecimiento: 'Crecimiento', aceleracion: 'Aceleración',
  decrecimiento: 'Decrecimiento', recuperable: 'Ventas recuperables', quiebre: 'Riesgo de quiebre', sobrestock: 'Riesgo de sobrestock',
  cancelaciones: 'Valor cancelado', tasaCanc: 'Tasa de cancelación', devoluciones: 'Devoluciones', rentabilidad: 'Rentabilidad',
  urgencia: 'Urgencia', dsShare: 'Concentración en Dropshipping', frecuencia: 'Frecuencia de venta',
};

const SEVERIDAD = ['cancel_stock', 'dejo', 'fbf_reponer', 'cayo', 'margen_negativo', 'cancel_logistica', 'cancel_precio', 'decrecimiento', 'fbf_comenzar', 'fbf_aumentar',
  'fbf_retiro', 'fbf_suspender', 'fbf_reducir', 'fbf_migrar', 'canal_sodimac', 'canal_falabella', 'precio_canal', 'pub_inactiva', 'precio_competencia', 'margen_bajo',
  'crecimiento', 'devoluciones', 'cancel_clientes', 'cancel_cliente', 'precio_cambio', 'precio_subir', 'roas_bajo', 'ads_candidato'];

function rankFn(values) {
  const v = values.filter((x) => x > 0).sort((a, b) => a - b);
  return (m) => {
    if (!v.length || !(m > 0)) return 0;
    let lo = 0, hi = v.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (v[mid] <= m) lo = mid + 1; else hi = mid; }
    return lo / v.length;
  };
}

export function scoreAll(list, ctx, R) {
  const P = R.pesos;
  const impactos = list.map((s) => Math.max(0, ...s.opps.map((o) => o.impacto || 0)));
  const impEje = (s, eje) => { const v = s.opps.filter((o) => o.eje === eje && o.impacto !== null); return v.length ? Math.max(...v.map((o) => o.impacto)) : null; };
  const ref = {
    impacto: Math.max(1, percentile(impactos.filter((x) => x > 0), 0.9)),
    recuperable: Math.max(1, percentile(list.filter((s) => s.dif < 0).map((s) => -s.dif), 0.9)),
    cancel: Math.max(1, percentile(list.filter((s) => s.canc.m > 0).map((s) => s.canc.m), 0.9)),
    dev: Math.max(1, percentile(list.filter((s) => s.dev.m > 0).map((s) => s.dev.m), 0.9)),
    stockCanc: Math.max(1, percentile(list.filter((s) => s.canc.grupo.stock?.m > 0).map((s) => s.canc.grupo.stock.m), 0.9)),
  };
  const rank = rankFn(list.map((s) => s.m));
  const rankDs = rankFn(list.map((s) => s.dsU));
  list.forEach((s, i) => {
    const tr = s.tr || null;
    const fb = s.fbf || null;
    const F = ruleFor(R, s.cat).fbf;
    const c = {};
    c.demanda = rank(s.m);
    const corto = tr?.corto ?? tr?.medio ?? null;
    c.crecimiento = tr ? (tr.cls === 'emergente' ? 1 : TEND_CRECE.includes(tr.cls) && corto !== null ? clamp01(corto) : corto === null ? null : 0) : null;
    c.aceleracion = tr?.aceleracion === null || tr?.aceleracion === undefined ? null : clamp01(tr.aceleracion);
    c.decrecimiento = tr ? (tr.cls === 'sin_ventas' ? 1 : TEND_CAE.includes(tr.cls) && corto !== null ? clamp01(-corto) : corto === null ? null : 0) : null;
    c.recuperable = s.dif < 0 ? clamp01(-s.dif / ref.recuperable) : 0;
    if (fb?.inv) {
      const lim = F.leadTime + F.diasSeguridad;
      c.quiebre = fb.cobertura === null ? (fb.sinDemanda ? 0 : null) : clamp01(1 - fb.cobertura / Math.max(1, lim * 2));
      c.sobrestock = fb.sinDemanda ? 1 : fb.cobertura === null ? null : clamp01((fb.cobertura - F.diasMax) / F.diasMax);
    } else {
      c.quiebre = s.canc.grupo.stock?.m ? clamp01(s.canc.grupo.stock.m / ref.stockCanc) * 0.8 : null;
      c.sobrestock = null;
    }
    c.cancelaciones = clamp01(s.canc.m / ref.cancel);
    c.tasaCanc = s.cancRate === null ? null : clamp01(s.cancRate / 0.3);
    c.devoluciones = clamp01(s.dev.m / ref.dev);
    c.rentabilidad = s.precio?.margen === null || s.precio?.margen === undefined ? null : clamp01(s.precio.margen / 0.4);
    const urg = [];
    if (s.diasSinVenta !== null && (s.rec?.length || (tr && TEND_CAE.includes(tr.cls)))) urg.push(clamp01(s.diasSinVenta / 14));
    if (fb?.quiebre !== null && fb?.quiebre !== undefined) urg.push(clamp01(1 - (fb.quiebre - ctx.hasta) / 30));
    c.urgencia = urg.length ? Math.max(...urg) : null;
    c.dsShare = s.dsU > 0 ? (1 - (s.fbfShare ?? 0)) * rankDs(s.dsU) : s.fbfU > 0 ? 0 : null;
    c.frecuencia = tr?.frecuencia ?? null;
    const scores = {}, faltan = {};
    for (const [eje, pesos] of Object.entries(P)) {
      const ie = s.opps.length ? impEje(s, eje) : 0;
      c.impacto = ie === null ? (s.opps.some((o) => o.eje === eje) ? null : clamp01(impactos[i] / ref.impacto)) : clamp01(ie / ref.impacto);
      c['impacto_' + eje] = c.impacto;
      let num = 0, den = 0, tot = 0;
      const sin = [];
      for (const [k, w] of Object.entries(pesos)) {
        if (!(w > 0)) continue;
        tot += w;
        if (c[k] === null || c[k] === undefined) { sin.push(k); continue; }
        num += w * c[k]; den += w;
      }
      // Promedio de los componentes con datos, moderado por la raíz de la fracción del peso que tuvo datos:
      // un faltante no vale cero, pero un puntaje apoyado en poca información pesa menos.
      const cob = tot ? den / tot : 0;
      scores[eje] = den ? Math.round(((100 * num) / den) * Math.sqrt(cob)) : null;
      faltan[eje] = { sin, cobertura: cob };
    }
    s.componentes = c;
    s.scores = scores;
    s.scoresFaltan = faltan;
    if (!s.opps.length) { s.score = 0; s.prioridad = null; s.eje = null; s.principal = null; s.confianza = null; s.impacto = 0; return; }
    const ejes = [...new Set(s.opps.map((o) => o.eje))];
    let eje = ejes[0];
    for (const e of ejes) if ((scores[e] ?? -1) > (scores[eje] ?? -1)) eje = e;
    s.eje = eje;
    s.score = scores[eje] ?? 0;
    s.prioridad = s.score >= R.prioridad.alta ? 'Alta' : s.score >= R.prioridad.media ? 'Media' : 'Baja';
    for (const o of s.opps) o.peso = (scores[o.eje] ?? 0) * 1000 + (o.impacto || 0) / ref.impacto;
    s.opps.sort((a, b) => b.peso - a.peso || SEVERIDAD.indexOf(a.tipo) - SEVERIDAD.indexOf(b.tipo));
    s.principal = s.opps[0];
    s.confirmada = s.principal.confirmada;
    s.confianza = s.principal.confianza;
    s.impacto = impactos[i];
  });
  return { ref, conOportunidad: list.filter((s) => s.opps.length).length };
}

export function explainScore(s, R) {
  if (!s.scores || !s.eje) return '';
  const c = { ...s.componentes, impacto: s.componentes['impacto_' + s.eje] };
  const pesos = R?.pesos?.[s.eje];
  if (!pesos) return `${s.score}`;
  const partes = Object.entries(pesos).filter(([, w]) => w > 0).map(([k, w]) => (c[k] === null || c[k] === undefined ? `${COMPONENTES[k]}: sin datos` : `${COMPONENTES[k]} ${fmtDec(c[k], 2)}×${w}`));
  const cob = s.scoresFaltan?.[s.eje]?.cobertura;
  return `${s.score} (${s.eje}) = ${partes.join(' · ')}${cob !== undefined && cob < 1 ? ` · × √${fmtDec(cob, 2)} por datos faltantes` : ''}`;
}
