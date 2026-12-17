// Agregados de cada módulo a partir del contexto analizado (analysis.js + opportunities.js).

import { inBase } from './analysis.js';
import { MOTIVO_GRUPOS, MODALIDADES } from './parse.js';
import { variation } from './util.js';

// Pareto: A = SKU que suman el primer 80 % de la venta, B = hasta 95 %, C = resto.
export function abc(list) {
  const v = list.filter((s) => s.m > 0).sort((a, b) => b.m - a.m);
  const tot = v.reduce((a, s) => a + s.m, 0);
  let acc = 0;
  for (const s of v) { const antes = acc; acc += s.m; s.abc = antes / tot < 0.8 ? 'A' : antes / tot < 0.95 ? 'B' : 'C'; s.partVenta = s.m / tot; }
  for (const s of list) if (!(s.m > 0)) { s.abc = '—'; s.partVenta = 0; }
}

export function categoryReport(ctx) {
  const by = new Map();
  for (const s of ctx.list) {
    let c = by.get(s.cat);
    if (!c) by.set(s.cat, (c = { cat: s.cat, m: 0, u: 0, cur: 0, prev: 0, skus: 0, fbfU: 0, dsU: 0, cancU: 0, cancM: 0, dejaron: 0, oportunidades: 0, inferida: 0, top: null, lista: [] }));
    c.lista.push(s);
    c.m += s.m; c.u += s.u; c.cur += s.cur.m; c.prev += s.prev.m; c.fbfU += s.fbfU; c.dsU += s.dsU;
    c.cancU += s.canc.u; c.cancM += s.canc.m;
    if (s.u > 0) c.skus++;
    if (s.rec?.includes('dejo')) c.dejaron++;
    if (s.opps?.length) c.oportunidades++;
    if (s.catSrc === 'Inferida') c.inferida++;
    if (s.dif > 0 && (!c.top || s.dif > c.top.dif)) c.top = s;
  }
  const tot = ctx.T.m || 1;
  const out = [...by.values()].map((c) => ({
    ...c, crecimiento: variation(c.cur, c.prev), participacion: c.m / tot,
    fbfShare: c.fbfU + c.dsU ? c.fbfU / (c.fbfU + c.dsU) : null,
    topSku: c.top ? c.top.sku : '', topProd: c.top ? c.top.prod : '', topDif: c.top ? c.top.dif : null,
    fuente: c.inferida === c.lista.length ? 'Inferida' : c.inferida ? 'Mixta' : 'Maestro/manual',
  }));
  return out.sort((a, b) => b.m - a.m);
}

const emptyMet = () => ({ u: 0, m: 0, ords: new Set(), skus: new Set(), cancU: 0, cancM: 0, devU: 0, devM: 0, brutoU: 0 });

// Modelo logístico y modalidad de entrega por separado, más la combinación.
export function deliveryReport(ctx) {
  const modelo = new Map(), mda = new Map(), combo = new Map(), region = new Map(), comuna = new Map();
  const get = (m, k, extra) => { let x = m.get(k); if (!x) m.set(k, (x = { ...emptyMet(), key: k, ...(extra || {}) })); return x; };
  const operador = new Map();
  for (const r of ctx.rows) {
    if (r.dn < ctx.desde || r.dn > ctx.hasta) continue;
    const ok = inBase(r.eg, ctx.base);
    const targets = [get(modelo, r.mod), get(mda, r.mda), get(combo, `${r.mod}|${r.mda}`, { mod: r.mod, mda: r.mda }), get(region, r.reg), get(comuna, `${r.com}|${r.reg}`, { com: r.com, reg: r.reg })];
    if (r.op) targets.push(get(operador, `${r.mod}|${r.op}`, { mod: r.mod, op: r.op }));
    for (const t of targets) {
      t.brutoU += r.q;
      if (ok) { t.u += r.q; t.m += r.pp; t.ords.add(r.ord); t.skus.add(r.sku); }
      if (r.eg === 'cancelada') { t.cancU += r.q; t.cancM += r.pp; }
      if (r.eg === 'devolucion') { t.devU += r.q; t.devM += r.pp; }
    }
  }
  const tot = ctx.T.m || 1, totU = ctx.T.u || 1;
  const fin = (x) => ({
    ...x, ordenes: x.ords.size, nSkus: x.skus.size, part: x.m / tot, partU: x.u / totU, ticket: x.ords.size ? x.m / x.ords.size : null,
    cancRate: x.u + x.cancU ? x.cancU / (x.u + x.cancU) : null, devRate: x.u ? x.devU / x.u : null,
  });
  // Región y comuna: participación FBF, C&C y entregas rápidas.
  for (const m of [region, comuna]) for (const x of m.values()) { x.fbfU = 0; x.ccU = 0; x.rapU = 0; }
  for (const r of ctx.rows) {
    if (r.dn < ctx.desde || r.dn > ctx.hasta || !inBase(r.eg, ctx.base)) continue;
    for (const x of [region.get(r.reg), comuna.get(`${r.com}|${r.reg}`)]) {
      if (r.mod === 'FBF') x.fbfU += r.q;
      if (r.mda === 'Click & Collect') x.ccU += r.q;
      if (r.mda === 'Next Day' || r.mda === 'Same Day') x.rapU += r.q;
    }
  }
  const geo = (x) => ({ ...fin(x), fbfShare: x.u ? x.fbfU / x.u : null, ccShare: x.u ? x.ccU / x.u : null, rapShare: x.u ? x.rapU / x.u : null });
  // SKU × modalidad
  const skus = ctx.list.filter((s) => s.u > 0).map((s) => {
    const row = { s, sku: s.sku, prod: s.prod, cat: s.cat, total: s.u, totalM: s.m, rapidas: s.rapidasShare };
    for (const k of MODALIDADES) row[k] = s.mda[k]?.u || 0;
    return row;
  });
  const orderMda = (a, b) => (MODALIDADES.indexOf(a.key) + 1 || 99) - (MODALIDADES.indexOf(b.key) + 1 || 99);
  return {
    modelo: [...modelo.values()].map(fin).sort((a, b) => b.u - a.u),
    modalidad: [...mda.values()].map(fin).sort(orderMda),
    combo: [...combo.values()].map(fin).sort((a, b) => b.u - a.u),
    region: [...region.values()].map(geo).sort((a, b) => b.m - a.m),
    comuna: [...comuna.values()].map(geo).sort((a, b) => b.m - a.m),
    operador: [...operador.values()].map(fin).sort((a, b) => b.u - a.u),
    skus,
  };
}

export const ACCION_MOTIVO = {
  stock: 'Revisar stock y sincronización de inventario',
  atraso: 'Revisar tiempos de preparación y despacho',
  precio: 'Revisar precio, promoción y condiciones de pago publicadas',
  cliente: 'Revisar ficha (medidas, fotos, descripción) si se repite',
  logistica: 'Revisar con el operador logístico y la dirección',
  devolucion: 'Revisar causa de la devolución (calidad, descripción, daño)',
  otros: 'Revisar caso',
};

// Cancelaciones y devoluciones por SKU y por motivo real del Excel.
export function cancelReport(ctx) {
  const porSku = new Map(), porMotivo = new Map(), porGrupo = new Map();
  let u = 0, m = 0, du = 0, dm = 0;
  for (const r of ctx.rows) {
    if (r.dn < ctx.desde || r.dn > ctx.hasta) continue;
    if (r.eg !== 'cancelada' && r.eg !== 'devolucion') continue;
    const dev = r.eg === 'devolucion';
    const grupo = dev ? 'devolucion' : r.mg || 'otros';
    const motivo = dev ? 'Devolución (motivo no informado)' : r.motL || 'Sin motivo informado';
    const original = dev ? r.est : r.mot || '(vacío)';
    if (dev) { du += r.q; dm += r.pp; } else { u += r.q; m += r.pp; }
    const k = `${r.sku}|${grupo}`;
    let x = porSku.get(k);
    if (!x) porSku.set(k, (x = { sku: r.sku, prod: r.prod, grupo, grupoLabel: MOTIVO_GRUPOS[grupo], u: 0, m: 0, motivos: {}, canal: {}, modelo: {}, accion: ACCION_MOTIVO[grupo] }));
    x.u += r.q; x.m += r.pp;
    x.motivos[motivo] = (x.motivos[motivo] || 0) + r.q;
    x.canal[r.canal] = (x.canal[r.canal] || 0) + r.q;
    x.modelo[r.mod] = (x.modelo[r.mod] || 0) + r.q;
    let y = porMotivo.get(original);
    if (!y) porMotivo.set(original, (y = { original, motivo, grupo, grupoLabel: MOTIVO_GRUPOS[grupo], u: 0, m: 0, skus: new Set(), fbf: 0, ds: 0 }));
    y.u += r.q; y.m += r.pp; y.skus.add(r.sku);
    if (r.mod === 'FBF') y.fbf += r.q; else y.ds += r.q;
    let z = porGrupo.get(grupo);
    if (!z) porGrupo.set(grupo, (z = { grupo, label: MOTIVO_GRUPOS[grupo], u: 0, m: 0, skus: new Set() }));
    z.u += r.q; z.m += r.pp; z.skus.add(r.sku);
  }
  const filas = [...porSku.values()].map((x) => ({
    ...x,
    motivo: Object.entries(x.motivos).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} (${v})`).join(', '),
  })).sort((a, b) => b.m - a.m);
  const brutoU = ctx.T.bruto.u || 1;
  return {
    filas, u, m, du, dm,
    tasa: ctx.T.u + u ? u / (ctx.T.u + u) : null,
    porMotivo: [...porMotivo.values()].map((y) => ({ ...y, nSkus: y.skus.size, part: y.grupo === 'devolucion' ? (dm ? y.m / dm : 0) : (m ? y.m / m : 0) })).sort((a, b) => b.m - a.m),
    porGrupo: [...porGrupo.values()].map((z) => ({ ...z, nSkus: z.skus.size })).sort((a, b) => b.m - a.m),
    brutoU,
  };
}

// Totales por canal (Falabella vs Sodimac).
export function channelTotals(ctx) {
  const out = {};
  for (const [k, v] of Object.entries(ctx.T.canal)) out[k] = { ...v, part: ctx.T.m ? v.m / ctx.T.m : 0, partU: ctx.T.u ? v.u / ctx.T.u : 0 };
  const cnt = { Falabella: 0, Sodimac: 0, ambos: 0 };
  for (const s of ctx.list) {
    if (s.falU > 0 && s.sodU > 0) cnt.ambos++;
    else if (s.falU > 0) cnt.Falabella++;
    else if (s.sodU > 0) cnt.Sodimac++;
  }
  return { canal: out, soloEn: cnt };
}
