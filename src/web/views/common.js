// Columnas y piezas compartidas entre módulos.
import { esc, fmtInt, fmtMoney, fmtPct, dayLabel, catTag, varHtml, moneyDiffHtml } from '../ui/dom.js';
import { explainScore } from '../../engine/index.js';

export const cSku = () => ({ key: 'sku', label: 'SKU', type: 'sku', v: (r) => r.sku, expLabel: 'SKU del vendedor' });
export const cSkuF = () => ({ key: 'skuF', label: 'SKU Falabella', type: 'text', v: (r) => r.skuF || '', hidden: true });
export const cProd = () => ({
  key: 'prod', label: 'Producto', type: 'text', v: (r) => r.prod, cls: 'wrap', wch: 50,
  html: (r) => `<div class="prod">${esc(r.prod)}<span class="sub">${esc(r.cat)} ${catTag(r.catSrc)}</span></div>`,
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
  key: 'var', label: 'Var.', type: 'var', v: (r) => r.var, title: 'Variación de unidades: período actual vs anterior',
  html: (r) => `${varHtml(r.var)}<span class="sub">${r.prev.u} → ${r.cur.u} u.</span>`, expLabel: 'Variación unidades',
});
export const cWin = () => [
  { key: 'prevU', label: 'Unid. período anterior', type: 'int', v: (r) => r.prev.u, hidden: true },
  { key: 'curU', label: 'Unid. período actual', type: 'int', v: (r) => r.cur.u, hidden: true },
  { key: 'prevM', label: 'Venta período anterior', type: 'money', v: (r) => r.prev.m, hidden: true },
  { key: 'curM', label: 'Venta período actual', type: 'money', v: (r) => r.cur.m, hidden: true },
  { key: 'dif', label: 'Diferencia $', type: 'money', v: (r) => r.dif, hidden: true },
];
export const cPrio = () => ({
  key: 'prio', label: 'Prioridad', type: 'text', v: (r) => r.prioridad || '', sv: (r) => r.score ?? -1, num: false,
  html: (r) => (r.prioridad ? `<span class="tag ${r.prioridad.toLowerCase()}" title="${esc(explainScore(r))}">${r.prioridad}</span>` : '<span class="muted">—</span>'),
});
export const cScore = () => ({ key: 'score', label: 'Puntaje', type: 'int', v: (r) => r.score ?? null, title: 'Puntaje 0-100 (ver desglose en la ficha)' });
export const cScoreDesc = () => ({ key: 'scoreDesc', label: 'Desglose del puntaje', type: 'text', v: (r) => explainScore(r), hidden: true });
export const cDiasSin = () => ({ key: 'diasSin', label: 'Días sin ventas', type: 'int', v: (r) => r.diasSinVenta, title: 'Días desde la última venta hasta el fin del rango. No equivale a días sin stock.' });
export const cFbfShare = () => ({ key: 'fbfShare', label: 'Part. FBF', type: 'pct', v: (r) => r.fbfShare });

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

export const pctOf = (a, b) => (b ? a / b : null);
export { fmtPct, moneyDiffHtml };
