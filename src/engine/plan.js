// Plan de acción comercial (mesa de trabajo diaria) y seguimiento de resultados.
// Las tareas salen de las recomendaciones: una por SKU y tipo de acción. Su estado (responsable, comentarios,
// fechas, descarte) lo guarda la app en el navegador. El seguimiento compara el SKU antes y después de la
// fecha de ejecución contra su propia categoría en las mismas fechas; no atribuye causalidad.

import { inBase } from './analysis.js';
import { variation } from './util.js';
import { unitCosts, marginAt } from './prices.js';

export const ESTADOS = { pendiente: 'Pendiente', revision: 'En revisión', ejecutada: 'Ejecutada', pospuesta: 'Pospuesta', descartada: 'Descartada' };

export function buildTasks(ctx, state = {}) {
  const tasks = [];
  const ids = new Set();
  for (const s of ctx.list) {
    if (!s.opps?.length) continue;
    const byTipo = new Map();
    for (const o of s.opps) if (o.plan && !byTipo.has(o.plan)) byTipo.set(o.plan, o);
    for (const [tipo, o] of byTipo) {
      const id = `${s.sku}|${tipo}`;
      ids.add(id);
      tasks.push(task(id, s, tipo, o, state[id], ctx, true));
    }
  }
  // Tareas con historia cuya recomendación ya no está vigente (p. ej. ejecutadas): se conservan para el seguimiento.
  for (const [id, st] of Object.entries(state)) {
    if (ids.has(id) || !st || (st.estado || 'pendiente') === 'pendiente') continue;
    const [sku, tipo] = id.split('|');
    const s = ctx.S.get(sku) || { sku, prod: st.prod || sku, cat: st.cat || '', prioridad: null, score: 0 };
    tasks.push(task(id, s, tipo, { accion: st.accion || 'Recomendación ya no vigente', label: st.motivo || '', evidencia: '', impacto: null, confianza: null, nivel: null }, st, ctx, false));
  }
  return tasks;
}

function task(id, s, tipo, o, st = {}, ctx, vigente) {
  st = st || {};
  return {
    id, s, sku: s.sku, prod: s.prod, cat: s.cat, tipo, accion: o.accion, motivo: o.label, evidencia: o.evidencia, impacto: o.impacto, impactoTxt: o.impactoTxt || '',
    prioridad: s.prioridad, score: s.score ?? 0, confianza: o.confianza, nivel: o.nivel, vigente,
    estado: st.estado || 'pendiente', responsable: st.responsable || '', comentario: st.comentario || '', fechaEjecucion: st.fechaEjecucion ?? null,
    posponerHasta: st.posponerHasta ?? null, motivoDescarte: st.motivoDescarte || '', creada: st.creada ?? ctx.hasta, actualizada: st.actualizada || null,
  };
}

// Impacto sin duplicar: por SKU se toma el mayor impacto entre sus tareas.
export function impactNoDup(tasks) {
  const m = new Map();
  for (const t of tasks) m.set(t.sku, Math.max(m.get(t.sku) || 0, t.impacto || 0));
  let s = 0;
  for (const v of m.values()) s += v;
  return s;
}

/**
 * Seguimiento de las tareas ejecutadas.
 * @param {object[]} rowsAll  todas las líneas (sin filtros de la interfaz)
 * @param {object} ctx
 * @param {object[]} tasks
 */
export function trackResults(rowsAll, ctx, tasks) {
  const done = tasks.filter((t) => t.estado === 'ejecutada' && Number.isFinite(t.fechaEjecucion));
  if (!done.length) return [];
  let min = Infinity, max = -Infinity;
  for (const r of rowsAll) { if (r.dn < min) min = r.dn; if (r.dn > max) max = r.dn; }
  const skus = new Set(done.map((t) => t.sku));
  const catOf = (sku) => ctx.cats.get(sku)?.cat || 'Otros';
  const cats = new Set(done.map((t) => catOf(t.sku)));
  const daySku = new Map(), dayCat = new Map();
  const bump = (map, k, dn, r) => { let m = map.get(k); if (!m) map.set(k, (m = new Map())); let d = m.get(dn); if (!d) m.set(dn, (d = { u: 0, m: 0, pu: 0 })); d.u += r.q; d.m += r.pp; d.pu += r.pu * r.q; };
  for (const r of rowsAll) {
    if (!inBase(r.eg, ctx.base)) continue;
    if (skus.has(r.sku)) bump(daySku, r.sku, r.dn, r);
    const c = catOf(r.sku);
    if (cats.has(c)) bump(dayCat, c, r.dn, r);
  }
  const win = (m, a, b) => { const o = { u: 0, m: 0, pu: 0 }; if (!m) return o; for (let d = a; d <= b; d++) { const x = m.get(d); if (x) { o.u += x.u; o.m += x.m; o.pu += x.pu; } } return o; };
  return done.map((t) => {
    const E = t.fechaEjecucion;
    const k = ctx.S.get(t.sku) ? unitCosts(ctx.S.get(t.sku), ctx.ex) : null;
    const res = {};
    for (const h of [7, 14, 30]) {
      if (E + h - 1 > max) { res[h] = { estado: 'Pendiente de datos', faltan: E + h - 1 - max }; continue; }
      const b0 = E - h, b1 = E - 1, a0 = E, a1 = E + h - 1;
      const sB = win(daySku.get(t.sku), b0, b1), sA = win(daySku.get(t.sku), a0, a1);
      const cB = win(dayCat.get(catOf(t.sku)), b0, b1), cA = win(dayCat.get(catOf(t.sku)), a0, a1);
      cB.u -= sB.u; cB.m -= sB.m; cA.u -= sA.u; cA.m -= sA.m;
      const varS = variation(sA.u, sB.u), varC = variation(cA.u, cB.u);
      const rel = varS !== null && varC !== null ? varS - varC : null;
      const puB = sB.u ? sB.pu / sB.u : null, puA = sA.u ? sA.pu / sA.u : null;
      const ppB = sB.u ? sB.m / sB.u : null, ppA = sA.u ? sA.m / sA.u : null;
      const cambioPrecio = puB && puA ? (puA - puB) / puB : null;
      let resultado;
      if (sB.u === 0 && sA.u === 0) resultado = 'Sin ventas';
      else if (rel === null) resultado = varS === null ? (sA.u > 0 ? 'Mejoró' : 'Sin cambio') : varS >= 0.1 ? 'Mejoró' : varS <= -0.1 ? 'Empeoró' : 'Sin cambio';
      else resultado = rel >= 0.1 ? 'Mejoró' : rel <= -0.1 ? 'Empeoró' : 'Sin cambio';
      res[h] = {
        estado: 'Evaluado', incompleto: b0 < min, antes: sB, despues: sA, varS, varC, rel, resultado, impacto: sA.m - sB.m, cambioPrecio,
        margenAntes: k && ppB ? marginAt(ppB, k) : null, margenDespues: k && ppA ? marginAt(ppA, k) : null,
        otrosCambios: cambioPrecio !== null && Math.abs(cambioPrecio) >= 0.05 ? `El precio cambió ${Math.round(cambioPrecio * 100)} %: el resultado no se puede atribuir sólo a la acción.` : '',
      };
    }
    return { t, res };
  });
}
