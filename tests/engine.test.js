import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import * as XLSX from 'xlsx';
import * as E from '../src/engine/index.js';
import { encodeRows, decodeRows } from '../src/web/store.js';
import { buildFixture } from './fixture.js';

const aoa = buildFixture();
const parsed = () => E.parseOrders(aoa, null, { archivo: 'fixture' });

test('lee el formato, omite duplicados por Item id y descarta columnas personales', () => {
  const { rows, audit } = parsed();
  assert.equal(audit.filasLeidas, aoa.length - 1);
  assert.equal(audit.duplicadosItemId, 1);
  assert.equal(rows.length, aoa.length - 2);
  assert.ok(audit.columnas.personales.includes('Nombre del cliente'));
  assert.ok(audit.columnas.personales.includes('N° Documento del cliente'));
  assert.ok(audit.columnas.personales.includes('Direccion de envio'));
  for (const r of rows) {
    const json = JSON.stringify(r);
    assert.ok(!json.includes('Ficticio') && !json.includes('Calle Falsa') && !json.includes('11111111'), 'no copia datos personales');
  }
});

test('conserva ceros iniciales del SKU y normaliza canal, modelo, modalidad y región', () => {
  const { rows } = parsed();
  const a = rows.find((r) => r.sku === '012345678');
  assert.ok(a, 'SKU con cero inicial');
  const c = rows.filter((r) => r.sku === '333');
  assert.deepEqual([...new Set(c.map((r) => r.mod))].sort(), ['Dropshipping', 'FBF']);
  assert.ok(c.some((r) => r.mda === 'Same Day') && c.some((r) => r.mda === 'Next Day'));
  assert.deepEqual([...new Set(rows.map((r) => r.canal))].sort(), ['Falabella', 'Sodimac']);
  assert.deepEqual([...new Set(rows.map((r) => r.reg))], ['Metropolitana']);
});

test('números en formato 13,990.00 y fechas «Nov 30, 2026 22:52»', () => {
  assert.equal(E.parseNumber('13,990.00'), 13990);
  assert.equal(E.parseNumber('13.990'), 13990);
  assert.equal(E.parseNumber('1.234.567,5'), 1234567.5);
  assert.equal(E.parseNumber(''), null);
  const f = E.parseDateTime('Nov 30, 2026 22:52');
  assert.equal(E.dayKey(f.dn), '2026-11-30');
  assert.equal(f.hour, 22);
  assert.equal(E.dayKey(E.parseDateTime('30/11/2026').dn), '2026-11-30');
  assert.equal(E.dayKey(E.parseDateTime('2026-11-30 10:00').dn), '2026-11-30');
});

test('venta neta = entregadas + en proceso; cancelaciones y devoluciones aparte; precio pagado = unitario − cupón', () => {
  const { rows } = parsed();
  const ctx = E.runAll(rows, {});
  const neta = rows.filter((r) => ['entregada', 'en_proceso'].includes(r.eg));
  assert.equal(ctx.T.u, neta.length);
  assert.equal(ctx.T.m, neta.reduce((a, r) => a + r.pp, 0));
  assert.equal(ctx.T.canc.u, 2);
  assert.equal(ctx.T.canc.m, 50000);
  assert.equal(ctx.T.dev.u, 1);
  const d = ctx.S.get('444');
  assert.equal(d.u, 2, 'pendiente + enviado de la misma orden');
  assert.equal(d.m, 40000, 'cupón descontado');
  assert.equal(d.ordenes, 1);
  const ent = E.runAll(rows, { base: 'entregadas' });
  assert.equal(ent.S.get('444')?.u || 0, 0);
});

test('períodos equivalentes de 7 días y segmentos de recuperación', () => {
  const { rows } = parsed();
  const ctx = E.runAll(rows, { ventana: 7 });
  assert.equal(E.dayKey(ctx.W.cur.a), '2026-11-22');
  assert.equal(E.dayKey(ctx.W.cur.b), '2026-11-28');
  assert.equal(E.dayKey(ctx.W.prev.a), '2026-11-15');
  const b = ctx.S.get('222');
  assert.equal(b.prev.u, 5); assert.equal(b.cur.u, 0);
  assert.ok(b.rec.includes('dejo'));
  assert.equal(b.diasSinVenta, 8, "última venta 20-nov, fin 28-nov");
  assert.equal(b.dif, -75000);
  const c = ctx.S.get('333');
  assert.ok(c.rec.includes('cayo_fbf'));
  assert.equal(c.fbf.cls, 'reponer');
  const a = ctx.S.get('012345678');
  assert.ok(a.rec.includes('subio'));
  assert.equal(a.fbf.cls, 'comenzar');
  assert.ok(a.opps.some((o) => o.filtro === 'enviar_fbf' && !o.confirmada), 'FBF es hipótesis sin inventario');
});

test('canales: ventas sólo en un canal y diferencia de precio', () => {
  const { rows } = parsed();
  const ctx = E.runAll(rows, {});
  const e = ctx.S.get('555');
  assert.ok(e.ch.tags.includes('falabella_mayor'));
  assert.ok(e.ch.tags.includes('dif_precio'));
  assert.ok(e.opps.some((o) => o.tipo === 'precio_canal' && o.confirmada));
});

test('cancelaciones por motivo real y acción de stock confirmada', () => {
  const { rows } = parsed();
  const ctx = E.runAll(rows, {});
  const rep = E.cancelReport(ctx);
  assert.equal(rep.u, 2);
  assert.equal(rep.du, 1);
  assert.deepEqual(rep.porMotivo.map((m) => m.original).sort(), ['Delayed delivery', 'Devoluciones', 'Out of stock']);
  const d = ctx.S.get('444');
  assert.ok(d.opps.some((o) => o.tipo === 'cancel_stock' && o.confirmada && o.filtros.includes('perdiendo')));
});

test('filtros por canal, modelo, modalidad, categoría y búsqueda', () => {
  const { rows } = parsed();
  const sod = E.runAll(rows, { filtros: { canal: 'Sodimac' } });
  assert.equal(sod.T.u, rows.filter((r) => r.canal === 'Sodimac' && ['entregada', 'en_proceso'].includes(r.eg)).length);
  const fbf = E.runAll(rows, { filtros: { modelo: 'FBF' } });
  assert.deepEqual([...fbf.S.keys()], ['333']);
  const cc = E.runAll(rows, { filtros: { modalidad: 'Click & Collect' } });
  assert.equal(cc.T.u, 2);
  const q = E.runAll(rows, { filtros: { q: '0123' } });
  assert.deepEqual([...q.S.keys()], ['012345678']);
  const cat = E.runAll(rows, { filtros: { categoria: 'Camping y coolers' } });
  assert.deepEqual([...cat.S.keys()], ['444']);
  const fecha = E.runAll(rows, { filtros: { desde: E.keyToDay('2026-11-20'), hasta: E.keyToDay('2026-11-25') } });
  assert.equal(E.dayKey(fecha.W.cur.b), '2026-11-25');
});

test('categoría manual y maestro tienen prioridad sobre la inferida', () => {
  const { rows } = parsed();
  const ctx = E.runAll(rows, { manualCats: { 222: 'Cercos' }, extras: { catalogo: { registros: { 333: { sku: '333', categoria: 'Pinturas maestro' } } } } });
  assert.equal(ctx.S.get('222').cat, 'Cercos'); assert.equal(ctx.S.get('222').catSrc, 'Manual');
  assert.equal(ctx.S.get('333').catSrc, 'Maestro');
  assert.equal(ctx.S.get('555').catSrc, 'Inferida');
});

test('inventario FBF: cobertura, sugerido con tope SAP y reposición confirmada', () => {
  const { rows } = parsed();
  const inv = E.parseExtra('inv_fbf', [['SKU del vendedor', 'Stock disponible'], ['333', 0], ['012345678', 5]], null);
  const sap = E.parseExtra('inv_sap', [['Material', 'Libre utilizacion'], ['012345678', 3]], null);
  const ctx = E.runAll(rows, { extras: { inv_fbf: inv, inv_sap: sap } });
  const c = ctx.S.get('333');
  assert.equal(c.fbf.stockFbf, 0);
  assert.ok(c.opps.some((o) => o.tipo === 'fbf_reponer' && o.confirmada));
  const a = ctx.S.get('012345678');
  assert.ok(a.fbf.sugerido <= 3, 'tope en stock SAP');
});

test('combinar archivos: por Item id gana el archivo nuevo', () => {
  const { rows } = parsed();
  const nuevo = rows.slice(0, 3).map((r) => ({ ...r, est: 'Entregadas', eg: 'entregada' }));
  const m = E.mergeRows(rows, nuevo);
  assert.equal(m.rows.length, rows.length);
  assert.equal(m.reemplazadas, 3);
});

test('codificación compacta ida y vuelta', () => {
  const { rows } = parsed();
  assert.deepEqual(decodeRows(encodeRows(rows)), rows);
});

test('xlsx real con SKU numérico y formato 000 conserva ceros', () => {
  const ws = XLSX.utils.aoa_to_sheet([['SKU del vendedor', 'Fecha de creacion', 'Estado', 'Producto', 'Precio pagado'], [12345, 'Nov 3, 2026 10:00', 'Entregadas', 'X', 1000]]);
  ws.A2.z = '000000000';
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'S');
  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  const wb2 = XLSX.read(buf, { cellNF: true, dense: true });
  const m = E.sheetToMatrices(XLSX, wb2);
  const { rows } = E.parseOrders(m.raw, m.text, {});
  assert.equal(rows[0].sku, '000012345');
});

test('error claro si el archivo no tiene el formato', () => {
  assert.throws(() => E.parseOrders([['a', 'b'], [1, 2]], null, {}), /No se reconoce el formato/);
  assert.throws(() => E.parseOrders([['SKU del vendedor', 'Fecha de creacion', 'Producto'], ['1', 'Nov 3, 2026', 'x']], null, {}), /faltan columnas obligatorias/);
});

// Conciliación con el Excel real (sólo si existe en data/, que no se sube a git).
const dataDir = new URL('../data/', import.meta.url);
const real = existsSync(dataDir) ? readdirSync(dataDir).filter((f) => /\.xlsx$/i.test(f)) : [];
test('conciliación con el Excel real', { skip: !real.length && 'sin Excel en data/' }, () => {
  const wb = XLSX.read(readFileSync(new URL(real[0], dataDir)), { cellNF: true, dense: true });
  // Cálculo independiente directo sobre las celdas.
  const raw = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { raw: true, defval: null });
  const n = (v) => Number(String(v).replace(/,/g, ''));
  const netaEst = new Set(['Entregadas', 'Enviados', 'Pendientes', 'Listo para despachar']);
  const esperado = { lineas: raw.length, neta: 0, netaU: 0, canc: 0, cancU: 0, total: 0 };
  for (const r of raw) {
    esperado.total += n(r['Precio pagado']);
    if (netaEst.has(r['Estado'])) { esperado.neta += n(r['Precio pagado']); esperado.netaU++; }
    if (r['Estado'] === 'Canceladas') { esperado.canc += n(r['Precio pagado']); esperado.cancU++; }
  }
  const m = E.sheetToMatrices(XLSX, wb);
  const { rows, audit } = E.parseOrders(m.raw, m.text, {});
  assert.equal(rows.length, esperado.lineas, 'sin pérdida ni duplicación de líneas');
  assert.equal(Math.round(audit.totales.precioPagado), Math.round(esperado.total));
  const ctx = E.runAll(rows, {});
  assert.equal(ctx.T.u, esperado.netaU);
  assert.equal(Math.round(ctx.T.m), Math.round(esperado.neta));
  assert.equal(Math.round(ctx.T.canc.m), Math.round(esperado.canc));
  assert.equal(ctx.T.canc.u, esperado.cancU);
  // La suma por SKU, por canal y por modelo cuadra con el total.
  const sumSku = ctx.list.reduce((a, s) => a + s.m, 0);
  assert.equal(Math.round(sumSku), Math.round(esperado.neta));
  const sumCanal = Object.values(ctx.T.canal).reduce((a, x) => a + x.m, 0);
  assert.equal(Math.round(sumCanal), Math.round(esperado.neta));
  const sumMod = Object.values(ctx.T.modelo).reduce((a, x) => a + x.u, 0);
  assert.equal(sumMod, esperado.netaU);
  // Ceros iniciales: los SKU leídos coinciden exactamente con el texto del Excel.
  const skusExcel = new Set(raw.map((r) => String(r['SKU del vendedor'])));
  for (const s of ctx.S.keys()) assert.ok(skusExcel.has(s), `SKU ${s} idéntico al Excel`);
  // Períodos: actual + anterior = suma de los días correspondientes.
  const ctx7 = E.runAll(rows, { ventana: 7 });
  const enVentana = (w) => rows.filter((r) => r.dn >= w.a && r.dn <= w.b && ['entregada', 'en_proceso'].includes(r.eg)).length;
  assert.equal(ctx7.T.cur.u, enVentana(ctx7.W.cur));
  assert.equal(ctx7.T.prev.u, enVentana(ctx7.W.prev));
  // Filtro por canal = suma parcial.
  const f = E.runAll(rows, { filtros: { canal: 'Falabella' } }), s = E.runAll(rows, { filtros: { canal: 'Sodimac' } });
  assert.equal(Math.round(f.T.m + s.T.m), Math.round(esperado.neta));
  // Reporte de categorías y de modalidades suman el total.
  assert.equal(Math.round(E.categoryReport(ctx).reduce((a, c) => a + c.m, 0)), Math.round(esperado.neta));
  const del = E.deliveryReport(ctx);
  assert.equal(del.modalidad.reduce((a, x) => a + x.u, 0), esperado.netaU);
  assert.equal(E.cancelReport(ctx).u, esperado.cancU);
});

// ───────────────────────── v2: tendencias, pronóstico, FBF, puntajes, plan, datos complementarios ─────────────────────────
const ctxBase = () => E.runAll(parsed().rows, {});
const xtra = (tipo, aoa) => ({ ...E.parseExtra(tipo, aoa, null), archivo: `${tipo}.xlsx`, fecha: new Date().toISOString() });

test('horizontes: sólo los que el archivo permite y con nota explicativa', () => {
  const ctx = ctxBase();
  const h = Object.fromEntries(ctx.H.map((x) => [x.h, x]));
  assert.ok(h[3].comparable && h[7].comparable);
  for (const d of [21, 30, 60, 90]) { assert.equal(h[d].disponible, false); assert.match(h[d].nota, /no alcanza/); }
  assert.ok(ctx.parciales.length >= 1, 'primer y último día del corte se marcan como parciales');
});

test('tendencias: 11 clases, cada una con razón; SKU que dejó de vender, que crece y con poco volumen', () => {
  const ctx = ctxBase();
  for (const s of ctx.list) { assert.ok(E.TEND_ORDEN.includes(s.tr.cls)); assert.ok(s.tr.razon.length > 5); }
  assert.equal(ctx.S.get('222').tr.cls, 'sin_ventas');
  assert.ok(E.TEND_CRECE.includes(ctx.S.get('012345678').tr.cls));
  assert.equal(ctx.S.get('444').tr.cls, 'insuficiente');
});

test('pronóstico: rangos ordenados, confianza y días de quiebre que no cuentan como demanda baja', () => {
  const ctx = ctxBase();
  for (const s of ctx.list) {
    for (const h of [7, 14, 30]) { const x = s.fc.h[h]; assert.ok(x.cons <= x.esp && x.esp <= x.opt, `${s.sku} h${h}`); }
    assert.ok(s.fc.h[7].esp <= s.fc.h[14].esp && s.fc.h[14].esp <= s.fc.h[30].esp);
    assert.ok(['Alta', 'Media', 'Baja', 'Insuficiente'].includes(s.fc.confianza));
  }
  assert.equal(ctx.S.get('444').fc.confianza, 'Insuficiente');
  assert.ok(ctx.S.get('444').fc.censurados >= 1, 'cancelación por falta de stock sin venta ese día = día censurado');
  assert.ok(ctx.fcResumen.tabla.length > 0 && ctx.fcResumen.notas.some((n) => /30 días/.test(n)), 'avisa que 30 días supera la historia');
  // Con histórico de inventario en 0 los días sin venta dejan de leerse como demanda nula.
  const dias = []; for (let d = 18; d <= 28; d++) dias.push([`2026-11-${d}`, '555', 0]);
  const hist = xtra('hist_inv', [['Fecha', 'SKU del vendedor', 'Stock'], ...dias]);
  const c2 = E.runAll(parsed().rows, { extras: { hist_inv: hist } });
  const sin = ctx.S.get('555').fc, con = c2.S.get('555').fc;
  assert.ok(con.censurados > sin.censurados);
  assert.ok(con.rate > sin.rate, `ritmo con quiebre excluido ${con.rate} > ${sin.rate}`);
  assert.ok(con.notas.some((n) => /falta de stock/.test(n)));
});

test('FBF: clases A–I, sin inventario son candidatos y el simulador pide inventario', () => {
  const ctx = ctxBase();
  for (const s of ctx.list) assert.ok(E.FBF_ORDEN.includes(s.fbf.cls));
  for (const s of ctx.list) for (const o of s.opps.filter((o) => /^fbf_/.test(o.tipo))) assert.notEqual(o.nivel, 'respaldada', 'sin inventario no hay acción FBF respaldada');
  const sim = E.simulate(ctx, { escenario: 'base' });
  assert.equal(sim.requiereInventario, true);
  assert.ok(sim.filas.every((f) => f.sugerido === null));
});

test('simulador FBF: tope en stock SAP asignable y recorte por capacidad', () => {
  const inv = xtra('inv_fbf', [['SKU del vendedor', 'Stock disponible'], ['333', 0], ['012345678', 0]]);
  const sap = xtra('inv_sap', [['Material', 'Libre utilizacion'], ['333', 500], ['012345678', 500]]);
  const ctx = E.runAll(parsed().rows, { extras: { inv_fbf: inv, inv_sap: sap } });
  const sim = E.simulate(ctx, { escenario: 'alta' });
  const env = sim.filas.filter((f) => f.sugerido > 0);
  assert.ok(env.length >= 1);
  for (const f of env) assert.ok(f.sugerido <= f.asignable && f.sugerido <= f.necesidad);
  const tope = E.simulate(ctx, { escenario: 'alta', capacidad: 1 });
  assert.ok(tope.totales.unidades <= 1);
  if (sim.totales.unidades > 1) assert.ok(tope.totales.recortes >= 1, 'informa el recorte por capacidad');
});

test('puntajes: un dato faltante no vale cero, impacto sin duplicar y confianza aparte de la prioridad', () => {
  const ctx = ctxBase();
  for (const s of ctx.list) {
    assert.equal(s.componentes.sobrestock, null, 'sin inventario: sobrestock «sin datos», no cero');
    assert.ok(s.scoresFaltan.inventario.sin.includes('sobrestock'));
    assert.ok(s.scoresFaltan.inventario.cobertura < 1);
    if (!s.opps.length) continue;
    assert.equal(s.impacto, Math.max(0, ...s.opps.map((o) => o.impacto || 0)), 'impacto = el mayor, no la suma');
    const ejes = [...new Set(s.opps.map((o) => o.eje))];
    assert.equal(s.score, Math.max(...ejes.map((e) => s.scores[e] ?? 0)));
    assert.equal(s.confianza, s.principal.confianza);
  }
  // Pesos configurables: cambiar el peso del eje comercial cambia sus puntajes.
  const R = E.mergeRules({});
  R.pesos.comercial = Object.fromEntries(Object.keys(R.pesos.comercial).map((k) => [k, k === 'demanda' ? 1 : 0]));
  const c2 = E.runAll(parsed().rows, { reglas: R });
  const top = c2.list.reduce((a, s) => (s.m > a.m ? s : a));
  assert.equal(top.scores.comercial, 100, 'sólo demanda: el SKU de mayor venta queda en 100');
});

test('plan de acción: una tarea por SKU y tipo, impacto sin duplicar y seguimiento sin causalidad', () => {
  const ctx = ctxBase();
  const tasks = E.buildTasks(ctx, {});
  assert.equal(new Set(tasks.map((t) => t.id)).size, tasks.length);
  const porSku = new Map();
  for (const t of tasks) porSku.set(t.sku, Math.max(porSku.get(t.sku) || 0, t.impacto || 0));
  assert.equal(E.impactNoDup(tasks), [...porSku.values()].reduce((a, b) => a + b, 0));
  const t0 = tasks.find((t) => t.sku === '012345678');
  const ejec = ctx.hasta - 6;
  const st = { [t0.id]: { estado: 'ejecutada', fechaEjecucion: ejec, responsable: 'Comercial' }, '999|precio': { estado: 'descartada', motivoDescarte: 'No aplica', prod: 'Viejo' } };
  const t2 = E.buildTasks(ctx, st);
  assert.ok(t2.some((t) => t.sku === '999' && !t.vigente), 'conserva tareas con historia aunque ya no estén vigentes');
  const seg = E.trackResults(parsed().rows, ctx, t2);
  assert.equal(seg.length, 1);
  assert.equal(seg[0].res[7].estado, 'Evaluado');
  assert.ok(['Mejoró', 'Empeoró', 'Sin cambio', 'Sin ventas'].includes(seg[0].res[7].resultado));
  assert.equal(seg[0].res[14].estado, 'Pendiente de datos');
});

test('datos complementarios: mapeo manual de columnas y vigencia de cada fuente', () => {
  let err;
  try { E.parseExtra('costos', [['Código', 'Valor'], ['333', 1000]], null); } catch (e) { err = e; }
  assert.ok(err?.mapeable, 'error que ofrece mapear columnas');
  assert.deepEqual(err.headers, ['Código', 'Valor']);
  const r = E.parseExtra('costos', [['Código', 'Valor'], ['333', 1000]], null, { sku: 'Código', costo: 'Valor' });
  assert.equal(r.registros['333'].costo, 1000);
  assert.deepEqual(r.mapeo, { sku: 'Código', costo: 'Valor' });
  const hace10 = new Date(Date.now() - 10 * 86400000).toISOString();
  const st = E.staleness({ inv_fbf: { fecha: hace10 }, catalogo: { fecha: hace10 } });
  assert.equal(st.inv_fbf.vencida, true);
  assert.equal(st.catalogo.vencida, false);
  assert.equal(E.templateHeaders('costos')[0], 'SKU del vendedor');
});

test('precios: nunca sugiere bajo el precio mínimo rentable y alerta margen bajo 20 %', () => {
  const comp = xtra('competencia', [['SKU del vendedor', 'Precio competencia'], ['555', 40000]]);
  const caro = E.runAll(parsed().rows, { extras: { competencia: comp, costos: xtra('costos', [['SKU del vendedor', 'Costo'], ['555', 45000]]) } }).S.get('555').precio;
  assert.ok(caro.minRentable > caro.compPrecio);
  assert.equal(caro.sugerido, null, 'no propone igualar a la competencia bajo el mínimo rentable');
  assert.ok(caro.recs.some((r) => r.tipo === 'precio_competencia' && /No bajar/.test(r.accion)));
  assert.ok(caro.recs.some((r) => r.tipo === 'margen_bajo'));
  const barato = E.runAll(parsed().rows, { extras: { competencia: comp, costos: xtra('costos', [['SKU del vendedor', 'Costo'], ['555', 20000]]) } }).S.get('555').precio;
  assert.ok(barato.sugerido >= barato.minRentable);
  const sinCosto = E.runAll(parsed().rows, { extras: { competencia: comp } }).S.get('555').precio;
  assert.ok(sinCosto.recs.every((r) => r.nivel !== 'respaldada' || r.tipo !== 'precio_competencia'), 'sin costos la sugerencia es candidata');
});

test('rentabilidad sólo con costos; publicidad sin datos sólo propone auditar', () => {
  assert.equal(E.profitReport(ctxBase()).disponible, false);
  const c = E.runAll(parsed().rows, { extras: { costos: xtra('costos', [['SKU del vendedor', 'Costo'], ['555', 20000], ['333', 10000]]) } });
  const p = E.profitReport(c);
  assert.equal(p.disponible, true);
  assert.ok(p.faltan.some((f) => /comisiones/.test(f)));
  const a0 = E.adsReport(ctxBase());
  assert.equal(a0.hayAds, false);
  assert.ok(a0.rows.every((r) => r.clase === 'auditar' && r.nivel === 'candidato'));
  const ads = xtra('publicidad', [['SKU del vendedor', 'Inversion', 'Ventas atribuidas'], ['012345678', 100000, 50000]]);
  const a1 = E.adsReport(E.runAll(parsed().rows, { extras: { publicidad: ads } }));
  const r = a1.rows.find((x) => x.sku === '012345678');
  assert.equal(r.clase, 'revisar_roas');
  assert.equal(r.roas, 0.5);
  assert.equal(r.nivel, 'respaldada');
});

test('cada recomendación trae datos, regla, nivel y confianza', () => {
  const ctx = ctxBase();
  const niveles = new Set(['respaldada', 'candidato', 'insuficiente']);
  for (const s of ctx.list) for (const o of s.opps) {
    assert.ok(niveles.has(o.nivel), `${s.sku} ${o.tipo} nivel`);
    assert.ok(o.regla && o.datos && o.accion && o.evidencia, `${s.sku} ${o.tipo} explica datos, regla y evidencia`);
    assert.ok(Array.isArray(o.faltan));
    assert.ok(o.confianza);
  }
});

// ───────────────────────── Varios archivos de pedidos ─────────────────────────
const partes = (filtro) => { const [h, ...r] = aoa; return [h, ...r.filter((x) => filtro(E.parseDateTime(x[3]).dn - E.keyToDay('2026-11-01')))]; };
const leer = (nombre, m) => { const p = E.parseOrders(m, null, { archivo: nombre }); return { nombre, ...p, sum: E.fileSummary(nombre, p.audit) }; };

test('varios archivos: se combinan por Item id sin duplicar y la auditoría concilia con el total', () => {
  const todo = parsed();
  const a = leer('noviembre-1.xlsx', partes((d) => d <= 18)), b = leer('noviembre-2.xlsx', partes((d) => d >= 15));
  const m1 = E.mergeRows([], a.rows), m2 = E.mergeRows(m1.rows, b.rows);
  assert.equal(m2.rows.length, todo.rows.length, 'la unión tiene las mismas líneas que el archivo completo');
  const solapadas = b.rows.filter((r) => a.rows.some((x) => x.id === r.id)).length;
  assert.ok(solapadas > 0);
  assert.equal(m2.reemplazadas, solapadas);
  const au = E.combinedAudit([a.sum, b.sum], m2.rows, b.audit);
  assert.equal(au.combinacion.archivos, 2);
  assert.equal(au.combinacion.repetidas, solapadas);
  assert.equal(au.filasValidas, a.rows.length + b.rows.length);
  assert.equal(au.totales.precioPagado, todo.audit.totales.precioPagado, 'totales sobre las líneas combinadas');
  const ctxM = E.runAll(m2.rows, { archivos: [{ rango: a.sum.rango }, { rango: b.sum.rango }] });
  const ctxT = E.runAll(todo.rows, {});
  assert.equal(ctxM.T.m, ctxT.T.m);
  assert.deepEqual(ctxM.huecos, []);
});

test('varios archivos: los días que ningún archivo cubre no se leen como días sin ventas', () => {
  const a = leer('a.xlsx', partes((d) => d <= 14)), b = leer('b.xlsx', partes((d) => d >= 20));
  const cob = E.coverage([{ rango: a.sum.rango }, { rango: b.sum.rango }]);
  assert.deepEqual(cob.huecos.map((h) => [E.dayKey(h.desde), E.dayKey(h.hasta)]), [[E.dayKey(a.sum.rango.hasta + 1), E.dayKey(b.sum.rango.desde - 1)]]);
  assert.ok(cob.parciales.includes(a.sum.rango.hasta) && cob.parciales.includes(b.sum.rango.desde), 'bordes cortados a mitad de día');
  const rows = E.mergeRows(a.rows, b.rows).rows;
  const ctx = E.runAll(rows, { archivos: [{ rango: a.sum.rango }, { rango: b.sum.rango }] });
  for (const d of cob.sinArchivo) {
    const i = d - ctx.ser.a;
    assert.equal(ctx.ser.valid[i], 0);
    assert.equal(ctx.ser.motivo[i], 'sin archivo');
  }
  const sinCob = E.runAll(rows, {});
  assert.ok(ctx.W.prevConDatos <= sinCob.W.prevConDatos, 'el período anterior descuenta los días sin archivo');
  // Un solo archivo: mismos días parciales que la regla clásica.
  const uno = E.coverage([{ rango: E.fileSummary('x', parsed().audit).rango }]);
  assert.deepEqual(uno.parciales, E.partialDays(parsed().rows).dias);
});
