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
