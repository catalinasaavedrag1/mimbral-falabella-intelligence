// Columnas y piezas compartidas entre módulos.
import { esc, fmtInt, fmtMoney, fmtPct, fmtDec, dayLabel, catTag, varHtml, moneyDiffHtml, tendTag, confBadge, nivelTag } from '../ui/dom.js';
import { explainScore, TEND_ORDEN, NIVELES } from '../../engine/index.js';

export const cSku = () => ({ key: 'sku', label: 'SKU', type: 'sku', v: (r) => r.sku, expLabel: 'SKU del vendedor', fixed: true });
export const cSkuF = () => ({ key: 'skuF', label: 'SKU Falabella', type: 'text', v: (r) => r.skuF || r.s?.skuF || '', hidden: true });
export const cProd = () => ({
  key: 'prod', label: 'Producto', type: 'text', v: (r) => r.prod, cls: 'wrap', wch: 50, fixed: true,
  html: (r) => `<div class="prod">${esc(r.prod)}<span class="sub">${esc(r.cat)} ${catTag(r.catSrc ?? r.s?.catSrc)}</span></div>`,
});
export const cCat = () => ({ key: 'cat', label: 'Categoría', type: 'text', v: (r) => r.cat, hidden: true, search: true });
export const cCatSrc = () => ({ key: 'catSrc', label: 'Fuente categoría', type: 'text', v: (r) => r.catSrc, hidden: true });
export const cVentas = (label = 'Ventas') => ({
  key: 'ventas', label, type: 'money', v: (r) => r.m, exp: false, title: 'Unidades y monto (precio pagado) en el rango',
  html: (r) => `${fmtMoney(r.m)}<span class="sub">${fmtInt(r.u)} u.</span>`,
});
export const cU = (label = 'Unidades') => ({ key: 'u', label, type: 'int', v: (r) => r.u, hidden: true });
export const cM = (label = 'Ventas $') => ({ key: 'm', label, type: 'money', v: (r) => r.m, hidden: true });
export const cVar = () => ({
  key: 'var', label: 'Var.', type: 'var', v: (r) => r.var, title: 'Variación de unidades: período actual vs anterior', sm: false,
  html: (r) => `${varHtml(r.var)}<span class="sub">${r.prev.u} → ${r.cur.u} u.</span>`, expLabel: 'Variación unidades',
});
export const cWin = () => [
  { key: 'prevU', label: 'Unid. período anterior', type: 'int', v: (r) => r.prev.u, hidden: true },
  { key: 'curU', label: 'Unid. período actual', type: 'int', v: (r) => r.cur.u, hidden: true },
  { key: 'prevM', label: 'Venta período anterior', type: 'money', v: (r) => r.prev.m, hidden: true },
  { key: 'curM', label: 'Venta período actual', type: 'money', v: (r) => r.cur.m, hidden: true },
  { key: 'dif', label: 'Diferencia $', type: 'money', v: (r) => r.dif, hidden: true },
];
export const cPrio = (R) => ({
  key: 'prio', label: 'Prioridad', type: 'text', v: (r) => r.prioridad || '', sv: (r) => r.score ?? -1, num: false,
  html: (r) => (r.prioridad ? `<span class="tag ${r.prioridad.toLowerCase()}" title="${esc(explainScore(r, R))}">${r.prioridad}</span>` : '<span class="muted">—</span>'),
});
export const cScore = () => ({ key: 'score', label: 'Puntaje', type: 'int', v: (r) => r.score ?? null, title: 'Puntaje 0-100 del eje principal (desglose en la ficha)', sm: false });
export const cScoreDesc = (R) => ({ key: 'scoreDesc', label: 'Desglose del puntaje', type: 'text', v: (r) => explainScore(r, R), hidden: true });
export const cDiasSin = () => ({ key: 'diasSin', label: 'Días sin ventas', type: 'int', v: (r) => r.diasSinVenta, title: 'Días desde la última venta hasta el fin del rango. No equivale a días sin stock.' });
export const cFbfShare = () => ({ key: 'fbfShare', label: 'Part. FBF', type: 'pct', v: (r) => r.fbfShare });
export const cTend = () => ({ key: 'tend', label: 'Tendencia', type: 'text', v: (r) => (r.tr || r.s?.tr)?.label || '', sv: (r) => TEND_ORDEN.indexOf((r.tr || r.s?.tr)?.cls ?? 'insuficiente'), html: (r) => tendTag(r.tr || r.s?.tr) });
export const cSpark = () => ({ key: 'spark', label: 'Últimos días', type: 'spark', v: (r) => (r.tr || r.s?.tr)?.spark, nosort: true, sm: false, title: 'Unidades por día (hasta 42 días); azul fuerte: última semana' });
export const cConf = () => ({ key: 'conf', label: 'Confianza', type: 'text', v: (r) => r.confianza || '', html: (r) => confBadge(r.confianza) || '<span class="muted">—</span>', sv: (r) => ['Insuficiente', 'Baja', 'Media', 'Alta'].indexOf(r.confianza) });
export const cNivel = (get = (r) => r.principal?.nivel) => ({ key: 'nivel', label: 'Nivel', type: 'text', v: (r) => NIVELES[get(r)] || '', html: (r) => nivelTag(get(r)) || '<span class="muted">—</span>' });
export const cImpacto = () => ({ key: 'impacto', label: 'Impacto', type: 'money', v: (r) => r.impacto || null, title: 'Mayor impacto económico estimado entre sus recomendaciones (no se suman para no duplicar)', sm: false });
export const cFc = (h = 30) => ({ key: `fc${h}`, label: `Pronóstico ${h} d`, type: 'dec', digits: 0, v: (r) => (r.fc || r.s?.fc)?.h[h]?.esp ?? null, title: `Unidades esperadas en ${h} días (escenario base)`, html: (r) => { const f = r.fc || r.s?.fc; return f ? `${fmtDec(f.h[h].esp, 0)}<span class="sub">${fmtDec(f.h[h].cons, 0)}–${fmtDec(f.h[h].opt, 0)}</span>` : '<span class="muted">—</span>'; } });

export const sumFooter = (defs) => (rows) => {
  const o = {};
  for (const [k, f, fmt] of defs) o[k] = (fmt || fmtInt)(rows.reduce((a, r) => a + (f(r) || 0), 0));
  return o;
};

export function periodLine(c) {
  return `${dayLabel(c.desde)} → ${dayLabel(c.hasta)} (${c.diasRango} días) · comparación ${c.W.custom ? 'personalizada' : `${c.W.n} días`}: ${dayLabel(c.W.cur.a)}–${dayLabel(c.W.cur.b)} vs ${dayLabel(c.W.prev.a)}–${dayLabel(c.W.prev.b)}`;
}

// Avisos de comparabilidad de los períodos (una línea).
export function periodNotices(c) {
  let h = '';
  if (c.W.prevConDatos === 0) h += `<div class="notice warn">El período anterior (${dayLabel(c.W.prev.a)}–${dayLabel(c.W.prev.b)}) no tiene datos en el archivo: las variaciones no son calculables. Usa una comparación más corta.</div>`;
  else if (c.W.prevConDatos < c.W.prevDias) h += `<div class="notice warn">El período anterior tiene datos en ${c.W.prevConDatos} de ${c.W.prevDias} días: las caídas pueden estar subestimadas y los aumentos exagerados.</div>`;
  if (c.atipicosEnPrev.length && !c.atipicosEnCur.length) h += `<div class="notice">El período anterior incluye días de demanda atípica (${c.atipicosEnPrev.map((d) => dayLabel(d)).join(', ')}; más de ${c.reglas.atipico}× la mediana diaria). Parte de las caídas puede reflejar el fin de ese peak.</div>`;
  else if (c.atipicosEnCur.length && !c.atipicosEnPrev.length) h += `<div class="notice">El período actual incluye días de demanda atípica (${c.atipicosEnCur.map((d) => dayLabel(d)).join(', ')}). Parte de los aumentos puede deberse a ese peak.</div>`;
  return h;
}

// Días excluidos de las tendencias (parciales, atípicos, eventos) para marcarlos en los gráficos.
export function excludedDays(c) {
  const ser = c.ser, out = [];
  if (!ser) return out;
  for (let i = 0; i < ser.n; i++) if (!ser.valid[i]) out.push(ser.a + i);
  return out;
}

export const pctOf = (a, b) => (b ? a / b : null);
export { fmtPct, moneyDiffHtml };

// Serie diaria para los gráficos desde la serie densa del motor (total, un SKU o un grupo).
export function serieOf(c, x = c.ser?.tot, desde = c.desde) {
  const ser = c.ser, out = [];
  if (!ser || !x) return out;
  for (let i = Math.max(0, desde - ser.a); i < ser.n; i++) {
    out.push({ dn: ser.a + i, u: x.u[i], m: x.m ? x.m[i] : undefined, fbf: x.fbf?.[i] || 0, ds: x.ds?.[i] || 0, fal: x.fal?.[i] || 0, sod: x.sod?.[i] || 0, canc: x.canc?.[i] || 0 });
  }
  return out;
}

// Suma de las series de varios SKU (para un grupo: categoría, región…).
export function sumSeries(c, skus) {
  const ser = c.ser, n = ser.n;
  const x = { u: new Float32Array(n), m: new Float32Array(n), fbf: new Float32Array(n), ds: new Float32Array(n), fal: new Float32Array(n), sod: new Float32Array(n), canc: new Float32Array(n) };
  for (const sku of skus) {
    const y = ser.per.get(sku);
    if (!y) continue;
    for (const k of Object.keys(x)) for (let i = 0; i < n; i++) x[k][i] += y[k][i];
  }
  return x;
}
