// Agregados de cada módulo a partir del contexto analizado (analysis.js + opportunities.js).

import { inBase } from './analysis.js';
import { MOTIVO_GRUPOS, MODALIDADES } from './parse.js';
import { variation, percentile } from './util.js';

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

// ---------------- XYZ, matriz ABC-XYZ y Pareto ----------------
// XYZ por variabilidad de la demanda diaria (coeficiente de variación en días válidos). Con datos diarios se
// usan límites más amplios que con datos mensuales: X ≤ 1, Y ≤ 2, Z > 2. Requiere ≥ 14 días válidos.
export function xyz(list, lim = { x: 1, y: 2 }) {
  for (const s of list) {
    const cv = s.tr?.cv;
    s.xyz = s.u > 0 && cv !== null && cv !== undefined && (s.tr?.diasValidos ?? 0) >= 14 ? (cv <= lim.x ? 'X' : cv <= lim.y ? 'Y' : 'Z') : '—';
  }
}
export const ABCXYZ_ESTRATEGIA = {
  AX: 'Alto valor y demanda estable: reposición continua, stock de seguridad bajo, prioridad FBF.',
  AY: 'Alto valor y demanda variable: revisar cobertura seguido y stock de seguridad medio.',
  AZ: 'Alto valor y demanda errática: no sobrestockear; reponer contra demanda y vigilar quiebres.',
  BX: 'Valor medio estable: reposición periódica estándar.',
  BY: 'Valor medio variable: revisar cada semana; stock de seguridad medio.',
  BZ: 'Valor medio errático: stock bajo, preferir Dropshipping.',
  CX: 'Bajo valor estable: lotes económicos, revisión poco frecuente.',
  CY: 'Bajo valor variable: stock mínimo.',
  CZ: 'Bajo valor errático: candidato a Dropshipping o a salir del surtido.',
};
export function abcXyzMatrix(list) {
  const m = {};
  for (const a of ['A', 'B', 'C']) for (const x of ['X', 'Y', 'Z']) m[a + x] = { n: 0, m: 0, u: 0, skus: [] };
  for (const s of list) {
    const k = (s.abc || '') + (s.xyz || '');
    if (!m[k]) continue;
    m[k].n++; m[k].m += s.m; m[k].u += s.u; m[k].skus.push(s);
  }
  return m;
}
export function pareto(list) {
  const v = list.filter((s) => s.m > 0).sort((a, b) => b.m - a.m);
  const tot = v.reduce((a, s) => a + s.m, 0) || 1;
  let acc = 0, n80 = null;
  const curva = v.map((s, i) => { acc += s.m; if (n80 === null && acc / tot >= 0.8) n80 = i + 1; return { i: i + 1, acc: acc / tot }; });
  const share = (k) => v.slice(0, k).reduce((a, s) => a + s.m, 0) / tot;
  return { n: v.length, curva, n80, top10: share(10), top20: share(Math.max(1, Math.round(v.length * 0.2))), top1: share(1) };
}

// Portafolio: clases de surtido por SKU (no excluyentes; se informa la principal).
export const PORTAFOLIO = {
  estrella: 'Estrella (alto valor y creciendo)', volumen: 'Alto volumen', valor: 'Alto valor', emergente: 'Emergente', estable: 'Demanda estable',
  nicho: 'Nicho (precio alto, poco volumen)', baja: 'Baja rotación', declive: 'Demanda decreciente', concentracion: 'Concentración de inventario',
};
export function portfolioClass(s, ctx) {
  const tr = s.tr || {};
  const out = [];
  const pU = ctx._pU ??= percentile(ctx.list.filter((x) => x.u > 0).map((x) => x.u), 0.8);
  const pP = ctx._pP ??= percentile(ctx.list.filter((x) => x.puProm).map((x) => x.puProm), 0.8);
  if (s.abc === 'A' && ['acelerado', 'sostenido', 'emergente', 'recuperacion'].includes(tr.cls)) out.push('estrella');
  if (s.u >= pU && s.u > 0) out.push('volumen');
  if (s.abc === 'A') out.push('valor');
  if (tr.cls === 'emergente') out.push('emergente');
  if (tr.cls === 'estable' && s.xyz === 'X') out.push('estable');
  if (s.puProm >= pP && s.u > 0 && s.u < pU / 2) out.push('nicho');
  if (s.u > 0 && (tr.frecuencia ?? 1) < 0.15) out.push('baja');
  if (['decrecimiento', 'abrupta', 'sin_ventas'].includes(tr.cls)) out.push('declive');
  if (s.fbf?.cobertura !== null && s.fbf?.cobertura !== undefined && s.fbf.cobertura > (ctx.reglas.fbf.diasMax * 2)) out.push('concentracion');
  return out;
}

// ---------------- Venta cruzada ----------------
// Pares de SKU comprados en la misma orden. Soporte = órdenes con ambos / órdenes; confianza A→B = órdenes con
// ambos / órdenes con A; lift = confianza / probabilidad de B. Asociación observada, no causalidad.
export function basket(ctx, minPares = 2) {
  const ords = new Map();
  for (const r of ctx.rows) {
    if (r.dn < ctx.desde || r.dn > ctx.hasta || !inBase(r.eg, ctx.base)) continue;
    let o = ords.get(r.ord);
    if (!o) ords.set(r.ord, (o = new Map()));
    o.set(r.sku, r.pu);
  }
  const N = ords.size;
  const nSku = new Map(), pares = new Map(), precio = new Map();
  let multi = 0;
  for (const o of ords.values()) {
    for (const [sku, pu] of o) { nSku.set(sku, (nSku.get(sku) || 0) + 1); precio.set(sku, pu); }
    if (o.size < 2) continue;
    multi++;
    const ks = [...o.keys()].sort();
    for (let i = 0; i < ks.length; i++) for (let j = i + 1; j < ks.length; j++) { const k = `${ks[i]}|${ks[j]}`; pares.set(k, (pares.get(k) || 0) + 1); }
  }
  const S = ctx.S;
  const out = [];
  for (const [k, n] of pares) {
    if (n < minPares) continue;
    let [a, b] = k.split('|');
    if ((precio.get(b) || 0) > (precio.get(a) || 0)) [a, b] = [b, a]; // a = producto principal (mayor precio)
    const na = nSku.get(a), nb = nSku.get(b);
    const pa = precio.get(a) || 0, pb = precio.get(b) || 0;
    out.push({
      key: k, a, b, prodA: S.get(a)?.prod || a, prodB: S.get(b)?.prod || b, catA: S.get(a)?.cat, catB: S.get(b)?.cat, n,
      soporte: n / N, confAB: n / na, confBA: n / nb, lift: (n * N) / (na * nb), accesorio: pa > 0 && pb / pa <= 0.35,
    });
  }
  return { pares: out.sort((x, y) => y.n - x.n || y.lift - x.lift), ordenes: N, multi };
}

// ---------------- Geografía ----------------
export function geoReport(ctx) {
  const W = ctx.W;
  const reg = new Map();
  const get = (k) => { let x = reg.get(k); if (!x) reg.set(k, (x = { region: k, u: 0, m: 0, ords: new Set(), skus: new Set(), cur: 0, prev: 0, curU: 0, prevU: 0, cancU: 0, cancM: 0, logU: 0, fbfU: 0, rapU: 0, ccU: 0, cat: new Map(), mda: new Map(), comunas: new Set() })); return x; };
  for (const r of ctx.rows) {
    const x = get(r.reg);
    const ok = inBase(r.eg, ctx.base);
    if (ok && r.dn >= W.cur.a && r.dn <= W.cur.b) { x.cur += r.pp; x.curU += r.q; }
    if (ok && r.dn >= W.prev.a && r.dn <= W.prev.b) { x.prev += r.pp; x.prevU += r.q; }
    if (r.dn < ctx.desde || r.dn > ctx.hasta) continue;
    if (ok) {
      x.u += r.q; x.m += r.pp; x.ords.add(r.ord); x.skus.add(r.sku); x.comunas.add(r.com);
      if (r.mod === 'FBF') x.fbfU += r.q;
      if (r.mda === 'Next Day' || r.mda === 'Same Day') x.rapU += r.q;
      if (r.mda === 'Click & Collect') x.ccU += r.q;
      const cat = ctx.cats.get(r.sku)?.cat || 'Otros';
      x.cat.set(cat, (x.cat.get(cat) || 0) + r.pp);
      x.mda.set(r.mda, (x.mda.get(r.mda) || 0) + r.q);
    }
    if (r.eg === 'cancelada') { x.cancU += r.q; x.cancM += r.pp; if (r.mg === 'atraso' || r.mg === 'logistica') x.logU += r.q; }
  }
  const tot = ctx.T.m || 1;
  const rows = [...reg.values()].map((x) => {
    const topCat = [...x.cat].sort((a, b) => b[1] - a[1])[0];
    const topMda = [...x.mda].sort((a, b) => b[1] - a[1])[0];
    return {
      ...x, ordenes: x.ords.size, nSkus: x.skus.size, nComunas: x.comunas.size, part: x.m / tot, var: variation(x.cur, x.prev), varU: variation(x.curU, x.prevU),
      topCat: topCat ? topCat[0] : '', topCatPart: topCat && x.m ? topCat[1] / x.m : null, topMda: topMda ? topMda[0] : '', topMdaPart: topMda && x.u ? topMda[1] / x.u : null,
      fbfShare: x.u ? x.fbfU / x.u : null, rapShare: x.u ? x.rapU / x.u : null, ccShare: x.u ? x.ccU / x.u : null, cancRate: x.u + x.cancU ? x.cancU / (x.u + x.cancU) : null,
    };
  }).sort((a, b) => b.m - a.m);
  const top3 = rows.slice(0, 3).reduce((a, r) => a + r.part, 0);
  const hhi = rows.reduce((a, r) => a + r.part * r.part, 0);
  return { rows, top3, hhi };
}
export function regionSkus(ctx, region) {
  const W = ctx.W, by = new Map();
  for (const r of ctx.rows) {
    if (r.reg !== region || !inBase(r.eg, ctx.base)) continue;
    let x = by.get(r.sku);
    if (!x) by.set(r.sku, (x = { sku: r.sku, s: ctx.S.get(r.sku), u: 0, m: 0, cur: 0, prev: 0, curU: 0, prevU: 0 }));
    if (r.dn >= ctx.desde && r.dn <= ctx.hasta) { x.u += r.q; x.m += r.pp; }
    if (r.dn >= W.cur.a && r.dn <= W.cur.b) { x.cur += r.pp; x.curU += r.q; }
    if (r.dn >= W.prev.a && r.dn <= W.prev.b) { x.prev += r.pp; x.prevU += r.q; }
  }
  return [...by.values()].map((x) => ({ ...x, prod: x.s?.prod || '', cat: x.s?.cat || '', var: variation(x.curU, x.prevU), dif: x.cur - x.prev })).sort((a, b) => b.m - a.m);
}

// ---------------- Cancelaciones por SKU ----------------
export const CONTROLABLE = { stock: true, atraso: true, precio: true, cliente: false, logistica: false, devolucion: false, otros: false };
export function cancelBySku(ctx, R) {
  const by = new Map();
  for (const r of ctx.rows) {
    if (r.dn < ctx.desde || r.dn > ctx.hasta) continue;
    if (r.eg !== 'cancelada' && r.eg !== 'devolucion') continue;
    let x = by.get(r.sku);
    if (!x) by.set(r.sku, (x = { sku: r.sku, s: ctx.S.get(r.sku), ords: new Set(), u: 0, m: 0, devU: 0, devM: 0, grupos: {}, canal: {}, modelo: {} }));
    if (r.eg === 'devolucion') { x.devU += r.q; x.devM += r.pp; continue; }
    x.ords.add(r.ord); x.u += r.q; x.m += r.pp;
    const g = r.mg || 'otros';
    x.grupos[g] = (x.grupos[g] || 0) + r.q;
    x.canal[r.canal] = (x.canal[r.canal] || 0) + r.q;
    x.modelo[r.mod] = (x.modelo[r.mod] || 0) + r.q;
  }
  const top = (o) => Object.entries(o).sort((a, b) => b[1] - a[1])[0]?.[0] || '';
  return [...by.values()].map((x) => {
    const s = x.s;
    const g = top(x.grupos);
    const cur = Object.values(s?.cancCur || {}).reduce((a, y) => a + y.u, 0), prev = Object.values(s?.cancPrev || {}).reduce((a, y) => a + y.u, 0);
    return {
      ...x, prod: s?.prod || '', cat: s?.cat || '', pedidos: x.ords.size, grupo: g, grupoLabel: g ? MOTIVO_GRUPOS[g] : 'Sólo devoluciones',
      controlable: g ? (CONTROLABLE[g] ? 'Controlable por Mimbral' : 'Requiere investigación') : 'Requiere investigación',
      cancRate: s ? s.cancRate : null, devRate: s && s.u ? x.devU / s.u : null, canalTop: top(x.canal), modeloTop: top(x.modelo),
      tendencia: cur - prev, cur, prev, recurrente: x.ords.size >= (R?.cancelaciones?.recurrente ?? 3),
    };
  }).sort((a, b) => b.m - a.m);
}

// ---------------- Cambios de modelo logístico (antes y después) ----------------
// SKU que empezaron a vender por FBF después de al menos 7 días vendiendo sólo por Dropshipping.
export function logisticsChanges(ctx) {
  const ser = ctx.ser;
  if (!ser) return [];
  const out = [];
  for (const s of ctx.list) {
    const x = ser.per.get(s.sku);
    if (!x || !s.fbfU) continue;
    let f = -1;
    for (let i = 0; i < ser.n; i++) if (x.fbf[i] > 0) { f = i; break; }
    if (f < 7 || ser.n - f < 7) continue;
    let dsAntes = 0, fbfAntes = 0;
    for (let i = 0; i < f; i++) { dsAntes += x.ds[i]; fbfAntes += x.fbf[i]; }
    if (dsAntes < 2 || fbfAntes > 0) continue;
    const w = (a, b) => { let u = 0, pu = 0, d = 0, atip = 0; for (let i = a; i <= b; i++) { if (!ser.valid[i]) { atip++; continue; } u += x.u[i]; pu += x.pu[i]; d++; } return { u, rate: d ? u / d : null, pu: u ? pu / u : null, dias: d, excluidos: atip }; };
    const antes = w(f - 7, f - 1), despues = w(f, Math.min(ser.n - 1, f + 6));
    const varU = antes.rate > 0 && despues.rate !== null ? (despues.rate - antes.rate) / antes.rate : null;
    const varP = antes.pu && despues.pu ? (despues.pu - antes.pu) / antes.pu : null;
    const comparable = varP !== null && Math.abs(varP) < 0.05 && antes.excluidos === 0 && despues.excluidos === 0;
    out.push({ s, sku: s.sku, prod: s.prod, cat: s.cat, inicio: ser.a + f, antes, despues, varU, varP, comparable,
      nota: comparable ? 'Precio estable y sin días atípicos: comparación razonable (sigue sin probar causalidad).' : 'No comparable sin reservas: cambió el precio o hay días atípicos en alguna ventana.' });
  }
  return out.sort((a, b) => (b.varU ?? -9) - (a.varU ?? -9));
}
