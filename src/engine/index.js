// Punto de entrada del motor: corre el análisis completo con el estado de la app.
import { analyze } from './analysis.js';
import { runOpportunities } from './opportunities.js';
import { abc, xyz } from './reports.js';
import { resolveCategories } from './categories.js';
import { buildExtrasIndex } from './extras.js';
import { mergeRules } from './config.js';
import { buildSeries, partialDays, coverage } from './series.js';
import { runTrends } from './trends.js';
import { runForecast } from './forecast.js';
import { norm } from './util.js';

export * from './util.js';
export * from './parse.js';
export * from './analysis.js';
export * from './opportunities.js';
export * from './reports.js';
export * from './categories.js';
export * from './extras.js';
export * from './config.js';
export * from './series.js';
export * from './trends.js';
export * from './forecast.js';
export * from './fbf.js';
export * from './priority.js';
export * from './prices.js';
export * from './plan.js';
export * from './profit.js';
export * from './ads.js';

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
  for (const [sku, rec] of ex.categorias) if (rec.categoria) master[sku] = rec.categoria;
  const cats = resolveCategories(names, master, st.manualCats || {});
  // Cobertura de los archivos cargados (con varios exports puede haber huecos entre ellos).
  const cob = coverage(st.archivos);
  const sinArchivo = cob?.sinArchivo || [];
  const ctx = analyze(rows, { filtros: st.filtros || {}, base: st.base || reglas.base, ventana: st.ventana ?? reglas.ventana, custom: st.custom, cats, reglas, sinArchivo });
  if (ctx.vacio) return ctx;
  ctx.reglas = reglas;
  ctx.ex = ex;
  ctx.cats = cats;
  ctx.categorias = [...new Set([...cats.values()].map((c) => c.cat))].sort((a, b) => a.localeCompare(b, 'es'));
  // Tarifas FBF por categoría → por SKU (si el SKU no tiene la suya).
  if (ex.tarifasCat.size) for (const s of ctx.list) if (!ex.tarifas.get(s.sku)) { const t = ex.tarifasCat.get(norm(s.cat)); if (t) ex.tarifas.set(s.sku, t); }
  // Días parciales (corte del export) y eventos del calendario comercial.
  const parc = cob ? { dias: cob.parciales } : partialDays(rows);
  ctx.parciales = parc.dias;
  ctx.sinArchivo = sinArchivo;
  ctx.huecos = cob?.huecos || [];
  const eventos = new Set(), eventosFuturos = new Map(), eventosSinFactor = [];
  for (const e of ex.calendario) {
    for (let d = e.desde; d <= e.hasta; d++) {
      if (d <= ctx.hasta) eventos.add(d);
      else if (d - ctx.hasta <= 30) {
        if (e.factor) eventosFuturos.set(d - ctx.hasta, e.factor);
        else if (!eventosSinFactor.includes(e.evento)) eventosSinFactor.push(e.evento);
      }
    }
  }
  // Censura: días con stock 0 en el histórico de inventario.
  const censura = new Map();
  for (const [sku, m] of ex.histInv) { const z = new Set(); for (const [d, st0] of m) if (st0 <= 0) z.add(d); if (z.size) censura.set(sku, z); }
  ctx.eventos = [...eventos].sort((a, b) => a - b);
  ctx.ser = buildSeries(ctx, { excluirAtipicos: !!reglas.tendencias.excluirAtipicos, eventos, parciales: parc.dias, sinArchivo, censura });
  runTrends(ctx, ctx.ser, reglas);
  runForecast(ctx, ctx.ser, reglas, { eventosFuturos, eventosSinFactor });
  runOpportunities(ctx, reglas, ex);
  abc(ctx.list);
  xyz(ctx.list);
  return ctx;
}
