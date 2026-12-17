// Punto de entrada del motor: corre el análisis completo con el estado de la app.
import { analyze } from './analysis.js';
import { runOpportunities } from './opportunities.js';
import { abc } from './reports.js';
import { resolveCategories } from './categories.js';
import { buildExtrasIndex } from './extras.js';
import { mergeRules } from './config.js';

export * from './util.js';
export * from './parse.js';
export * from './analysis.js';
export * from './opportunities.js';
export * from './reports.js';
export * from './categories.js';
export * from './extras.js';
export * from './config.js';

/**
 * @param {object[]} rows
 * @param {{filtros?, base?, ventana?, custom?, reglas?, manualCats?, extras?}} st
 */
export function runAll(rows, st = {}) {
  const reglas = mergeRules(st.reglas);
  const names = new Map();
  const skuFtoSku = new Map();
  for (const r of rows) { if (!names.has(r.sku)) names.set(r.sku, r.prod); if (r.skuF) skuFtoSku.set(r.skuF, r.sku); }
  const ex = buildExtrasIndex(st.extras || {}, skuFtoSku);
  const master = {};
  for (const [sku, rec] of ex.catalogo) if (rec.categoria) master[sku] = rec.categoria;
  const cats = resolveCategories(names, master, st.manualCats || {});
  const ctx = analyze(rows, { filtros: st.filtros || {}, base: st.base || reglas.base, ventana: st.ventana ?? reglas.ventana, custom: st.custom, cats, reglas });
  if (ctx.vacio) return ctx;
  ctx.reglas = reglas;
  ctx.ex = ex;
  ctx.cats = cats;
  ctx.categorias = [...new Set([...cats.values()].map((c) => c.cat))].sort((a, b) => a.localeCompare(b, 'es'));
  runOpportunities(ctx, reglas, ex);
  abc(ctx.list);
  return ctx;
}
