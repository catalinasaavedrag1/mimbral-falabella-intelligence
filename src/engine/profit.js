// Rentabilidad por SKU, canal, modelo logístico y categoría. Sólo con costos cargados: sin ellos no se
// calcula nada (no se inventan márgenes). Lo que falte (comisiones, tarifas FBF, publicidad) se informa.

import { unitCosts } from './prices.js';
import { ruleFor } from './fbf.js';

export function profitReport(ctx) {
  const ex = ctx.ex;
  const faltan = [];
  if (!ex.cargados.costos) return { disponible: false, faltan: ['costos (SAP)'] };
  if (!ex.cargados.comisiones) faltan.push('comisiones y costo de despacho');
  if (!ex.cargados.tarifas) faltan.push('tarifas FBF');
  if (!ex.cargados.publicidad) faltan.push('publicidad');
  const capital = ctx.reglas.rentabilidad.costoCapitalMensual;
  const rows = [];
  const acc = () => ({ ingresos: 0, costo: 0, comision: 0, logistica: 0, prep: 0, publicidad: 0, u: 0 });
  const porCanal = { Falabella: acc(), Sodimac: acc() }, porModelo = { FBF: acc(), Dropshipping: acc() }, porCat = new Map();
  const total = acc();
  let sinCosto = 0;
  for (const s of ctx.list) {
    if (!(s.u > 0)) continue;
    const k = unitCosts(s, ex);
    if (k.costo === null) { sinCosto++; continue; }
    const F = ruleFor(ctx.reglas, s.cat).fbf;
    const pub = ex.ads.get(s.sku)?.inversion || 0;
    const logU = { FBF: k.logFbf ?? k.logDs ?? 0, Dropshipping: k.logDs ?? k.logFbf ?? 0 };
    const linea = (u, m, mod) => ({ ingresos: m, costo: k.costo * u, comision: (k.comision || 0) * m, logistica: (mod ? logU[mod] : (k.log || 0)) * u, prep: (k.prep || 0) * u, publicidad: 0, u });
    const sum = (dst, x) => { for (const kk of Object.keys(dst)) dst[kk] += x[kk] || 0; };
    const r = acc();
    for (const mod of ['FBF', 'Dropshipping']) { const x = s.modelo[mod]; if (x) { const l = linea(x.u, x.m, mod); sum(r, l); sum(porModelo[mod], l); } }
    r.publicidad = pub;
    for (const c of ['Falabella', 'Sodimac']) { const x = s.canal[c]; if (x) sum(porCanal[c], linea(x.u, x.m, null)); }
    let cat = porCat.get(s.cat); if (!cat) porCat.set(s.cat, (cat = { cat: s.cat, ...acc() }));
    sum(cat, r); sum(total, r);
    const bruto = r.ingresos - r.costo;
    const contrib = bruto - r.comision - r.logistica - r.prep - r.publicidad;
    const pp = s.ppProm;
    const unitDs = pp - k.costo - (k.comision || 0) * pp - (k.logDs ?? 0) - (k.prep || 0);
    const unitFbf = pp - k.costo - (k.comision || 0) * pp - (k.logFbf ?? 0) - (k.prep || 0) - (k.almacenamiento ?? 0) * (F.diasObjetivo / 2);
    const stockFbf = s.fbf?.stockFbf ?? null;
    const valorInv = stockFbf !== null ? stockFbf * k.costo : null;
    const mantener = valorInv !== null ? valorInv * capital + (k.almacenamiento ?? 0) * stockFbf * 30 : null;
    rows.push({
      s, sku: s.sku, prod: s.prod, cat: s.cat, u: s.u, ...r, bruto, contrib, margenBruto: r.ingresos ? bruto / r.ingresos : null, margenContrib: r.ingresos ? contrib / r.ingresos : null,
      porUnidad: s.u ? contrib / s.u : null, unitDs, unitFbf: k.logFbf === null && k.almacenamiento === null ? null : unitFbf,
      mejorModelo: k.logFbf === null && k.almacenamiento === null ? null : unitFbf > unitDs ? 'FBF' : 'Dropshipping', valorInv, mantener,
    });
  }
  const fin = (x) => { const bruto = x.ingresos - x.costo; const contrib = bruto - x.comision - x.logistica - x.prep - x.publicidad; return { ...x, bruto, contrib, margenBruto: x.ingresos ? bruto / x.ingresos : null, margenContrib: x.ingresos ? contrib / x.ingresos : null }; };
  return {
    disponible: true, faltan, sinCosto, rows: rows.sort((a, b) => a.contrib - b.contrib),
    total: fin(total), porCanal: Object.entries(porCanal).map(([k, x]) => ({ key: k, ...fin(x) })), porModelo: Object.entries(porModelo).map(([k, x]) => ({ key: k, ...fin(x) })),
    porCategoria: [...porCat.values()].map(fin).sort((a, b) => b.contrib - a.contrib),
  };
}
