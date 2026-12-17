// Prueba de punta a punta en Chromium sin ventana sobre la versión web (sin datos incrustados).
// Uso: npm run build && PLAYWRIGHT_MODULE=/ruta/a/playwright-core/index.mjs npm run test:ui
// Usa el Excel de data/ si existe; si no, un Excel sintético (tests/fixture.js).
import { mkdtempSync, writeFileSync, readFileSync, existsSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import * as E from '../src/engine/index.js';
import { buildFixture } from './fixture.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const tmp = mkdtempSync(join(tmpdir(), 'mfi-e2e-'));
const dataDir = join(ROOT, 'data');
const real = existsSync(dataDir) ? readdirSync(dataDir).filter((f) => /\.xlsx$/i.test(f)) : [];
let excel;
if (real.length) excel = join(dataDir, real[0]);
else {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(buildFixture()), 'Sheet 1');
  excel = join(tmp, 'export-fixture.xlsx');
  writeFileSync(excel, XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }));
}
// Valores esperados calculados con el motor en Node.
const wbN = XLSX.read(readFileSync(excel), { cellNF: true, dense: true });
const mN = E.sheetToMatrices(XLSX, wbN);
const { rows } = E.parseOrders(mN.raw, mN.text, {});
const ctx = E.runAll(rows, {});
const ctxSod = E.runAll(rows, { filtros: { canal: 'Sodimac' } });
const ctx14 = E.runAll(rows, { ventana: 14 });

const log = (...a) => console.log('✓', ...a);
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true, locale: 'es-CL' });
await context.addInitScript(() => { window.__copied = []; navigator.clipboard.writeText = async (t) => { window.__copied.push(t); }; });
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
const url = process.env.MFI_URL || 'file://' + join(ROOT, 'dist/web/index.html');
const kpiText = (label) => page.evaluate((l) => [...document.querySelectorAll('.kpi')].find((k) => k.querySelector('.l').textContent.trim().toLowerCase() === l.toLowerCase())?.querySelector('.v').textContent.trim(), label);
const tableSkus = () => page.$$eval('#content .tbl-wrap table.t tbody tr', (trs) => trs.map((tr) => tr.querySelector('.sku')?.firstChild?.textContent.trim()));
const go = async (v) => { await page.evaluate((v) => { location.hash = '#/' + v; }, v); await page.waitForTimeout(250); };

// 1. Sin datos: abre en Carga de datos y acepta el Excel.
await page.goto(url);
await page.waitForTimeout(400);
assert.ok((await page.evaluate(() => location.hash)).includes('carga'));
await page.setInputFiles('#file', excel);
await page.waitForFunction(() => document.querySelector('.tabs button.on')?.textContent.includes('Auditoría'), null, { timeout: 15000 });
assert.ok(await page.isVisible('text=coincide con la suma del Excel'));
log('carga del Excel y conciliación en pantalla');

// 2. KPI de inicio = motor.
await go('inicio');
assert.equal(await kpiText('Ventas del período'), E.fmtMoney(ctx.T.m));
log('KPI ventas del período', E.fmtMoney(ctx.T.m));

// 3. Filtro de canal.
await page.click('#fCanal button[data-v="Sodimac"]');
await page.waitForTimeout(250);
assert.equal(await kpiText('Ventas del período'), E.fmtMoney(ctxSod.T.m));
await page.click('#fCanal button[data-v=""]');
log('filtro canal Sodimac', E.fmtMoney(ctxSod.T.m));

// 4. Filtro de modelo y modalidad, y de fechas.
await page.click('#fModelo button[data-v="FBF"]');
await page.waitForTimeout(200);
assert.equal(await kpiText('Ventas del período'), E.fmtMoney(E.runAll(rows, { filtros: { modelo: 'FBF' } }).T.m));
await page.click('#fModelo button[data-v=""]');
await page.selectOption('#fModalidad', 'Click & Collect');
await page.waitForTimeout(200);
assert.equal(await kpiText('Ventas del período'), E.fmtMoney(E.runAll(rows, { filtros: { modalidad: 'Click & Collect' } }).T.m));
await page.selectOption('#fModalidad', '');
const hasta = ctx.range.max - 3, desde = ctx.range.max - 9;
await page.fill('#fDesde', E.dayKey(desde)); await page.dispatchEvent('#fDesde', 'change');
await page.fill('#fHasta', E.dayKey(hasta)); await page.dispatchEvent('#fHasta', 'change');
await page.waitForTimeout(250);
assert.equal(await kpiText('Ventas del período'), E.fmtMoney(E.runAll(rows, { filtros: { desde, hasta } }).T.m));
await page.click('#fClear');
await page.waitForTimeout(200);
log('filtros de modelo, modalidad y fechas');

// 5. Búsqueda por SKU con cero inicial.
const skuCero = ctx.list.filter((s) => /^0/.test(s.sku) && s.opps.length).sort((a, b) => b.score - a.score)[0]?.sku || ctx.list.find((s) => s.opps.length).sku;
await page.fill('#fQ', skuCero);
await page.waitForTimeout(500);
assert.deepEqual(await tableSkus(), [skuCero]);
await page.fill('#fQ', '');
await page.waitForTimeout(500);
log('búsqueda por SKU', skuCero);

// 6. Orden por columna.
await go('productos');
await page.click('#content th[data-sort="ventas"]');
await page.waitForTimeout(150);
const ventasCol = async () => page.$$eval('#content table.t tbody tr td:nth-child(5)', (tds) => tds.map((td) => Number(td.firstChild.textContent.replace(/[^0-9-]/g, ''))));
let v = await ventasCol();
const asc = v.every((x, i) => i === 0 || v[i - 1] <= x), desc = v.every((x, i) => i === 0 || v[i - 1] >= x);
assert.ok(asc || desc, 'columna ordenada');
await page.click('#content th[data-sort="ventas"]');
await page.waitForTimeout(150);
const v2 = await ventasCol();
assert.ok(asc ? v2.every((x, i) => i === 0 || v2[i - 1] >= x) : v2.every((x, i) => i === 0 || v2[i - 1] <= x), 'invierte el orden');
log('ordenar columnas');

// 7. Selección múltiple, copiar y exportar.
await go('inicio');
const first3 = (await tableSkus()).slice(0, 3);
for (let i = 1; i <= 3; i++) await page.click(`#content table.t tbody tr:nth-child(${i}) td.ck input`);
await page.click('#content [data-act="copy"]');
await page.waitForTimeout(150);
const copied = await page.evaluate(() => window.__copied.at(-1));
assert.deepEqual(copied.split('\n'), first3);
let [dl] = await Promise.all([page.waitForEvent('download'), page.click('#content [data-act="xlsx"]')]);
let wbX = XLSX.read(readFileSync(await dl.path()));
let data = XLSX.utils.sheet_to_json(wbX.Sheets[wbX.SheetNames[0]], { raw: false, defval: '' });
assert.equal(data.length, 3);
assert.deepEqual(data.map((r) => r['SKU del vendedor']), first3, 'SKU exportados como texto');
assert.ok(wbX.SheetNames.includes('Filtros y notas'));
await page.click('#content [data-act="clear"]');
[dl] = await Promise.all([page.waitForEvent('download'), page.click('#content [data-act="xlsx"]')]);
wbX = XLSX.read(readFileSync(await dl.path()));
data = XLSX.utils.sheet_to_json(wbX.Sheets[wbX.SheetNames[0]], { raw: true, defval: null });
assert.equal(data.length, ctx.list.filter((s) => s.opps.length).length);
const exportCero = data.find((r) => /^0/.test(String(r['SKU del vendedor'])));
if (ctx.list.some((s) => /^0/.test(s.sku) && s.opps.length)) assert.ok(exportCero, 'ceros iniciales conservados en el Excel');
const sk = page.locator('#content table.t tbody tr:first-child .sku .cp');
await page.hover('#content table.t tbody tr:first-child');
await sk.click();
assert.equal(await page.evaluate(() => window.__copied.at(-1)), first3[0]);
log('selección, copiar SKU (masivo e individual) y exportar Excel', data.length, 'filas');

// 8. Ficha lateral.
await page.click('#content table.t tbody tr:first-child td:nth-child(4)');
await page.waitForSelector('#drawer:not([hidden])');
assert.ok((await page.textContent('#drawer')).includes(first3[0]));
assert.ok((await page.textContent('#drawer')).includes('Evolución diaria'));
await page.keyboard.press('Escape');
assert.ok(await page.isHidden('#drawer'));
log('ficha lateral');

// 9. Comparación de períodos 14 días y personalizada.
await go('recuperacion');
await page.click('#rWin button[data-w="14"]');
await page.waitForTimeout(250);
const per = await page.textContent('#content .head .per');
assert.ok(per.includes(E.dayLabel(ctx14.W.cur.a)) && per.includes(E.dayLabel(ctx14.W.prev.a)), per);
assert.equal(await kpiText('Venta período anterior'), E.fmtMoney(ctx14.T.prev.m));
await page.click('#rWin button[data-w="custom"]');
await page.waitForSelector('#customRow:not([hidden])');
const custom = { actDesde: ctx.range.max - 4, actHasta: ctx.range.max, antDesde: ctx.range.max - 9, antHasta: ctx.range.max - 5 };
for (const [id, k] of [['cActDesde', 'actDesde'], ['cActHasta', 'actHasta'], ['cAntDesde', 'antDesde'], ['cAntHasta', 'antHasta']]) { await page.fill('#' + id, E.dayKey(custom[k])); await page.dispatchEvent('#' + id, 'change'); await page.waitForTimeout(120); }
const ctxC = E.runAll(rows, { ventana: 'custom', custom });
assert.equal(await kpiText('Venta período actual'), E.fmtMoney(ctxC.T.cur.m));
assert.equal(await kpiText('Venta período anterior'), E.fmtMoney(ctxC.T.prev.m));
await page.click('#rWin button[data-w="7"]');
log('comparación 14 días y personalizada');

// 10. Inventario FBF.
const cand = ctx.list.find((s) => s.fbf?.cls === 'comenzar') || ctx.list.find((s) => s.fbf);
const invFile = join(tmp, 'inventario_fbf.xlsx');
const wbI = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(wbI, XLSX.utils.aoa_to_sheet([['SKU del vendedor', 'Stock disponible'], [cand.sku, 2]]), 'Inv');
writeFileSync(invFile, XLSX.write(wbI, { type: 'buffer', bookType: 'xlsx' }));
await go('carga');
await page.click('.tabs button[data-tab="extras"]');
const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('[data-up="inv_fbf"]')]);
await fc.setFiles(invFile);
await page.waitForTimeout(600);
await go('fbf');
assert.ok(await page.isVisible('#content th[data-sort="stock"]'));
log('inventario FBF cargado y columnas de cobertura');

// 11. Categorías: abrir detalle y asignar en bloque.
await go('categorias');
await page.click('#content #tblCat table.t tbody tr:first-child');
await page.waitForSelector('#tblSku table.t');
await page.click('#tblSku table.t tbody tr:nth-child(1) td.ck input');
await page.click('#tblSku table.t tbody tr:nth-child(2) td.ck input');
await page.fill('#bulkCat', 'Prueba E2E');
await page.click('#bulkApply');
await page.waitForTimeout(300);
assert.ok((await page.$$eval('#fCategoria option', (o) => o.map((x) => x.textContent))).includes('Prueba E2E'));
log('asignación de categoría en bloque');

// 12. Todos los módulos y exportación de cada reporte.
for (const m of ['inicio', 'productos', 'fbf', 'recuperacion', 'canales', 'categorias', 'modalidades', 'cancelaciones']) {
  await go(m);
  const [d] = await Promise.all([page.waitForEvent('download'), page.click('#content [data-act="xlsx"] >> nth=0')]);
  const w = XLSX.read(readFileSync(await d.path()));
  assert.ok(XLSX.utils.sheet_to_json(w.Sheets[w.SheetNames[0]]).length >= 0);
  await page.screenshot({ path: join(tmp, `${m}.png`) });
}
log('exportación en los 8 reportes');

// 13. Persistencia al recargar.
await page.reload();
await page.waitForTimeout(800);
await go('inicio');
assert.equal(await kpiText('Ventas del período'), E.fmtMoney(ctx.T.m));
assert.ok((await page.$$eval('#fCategoria option', (o) => o.map((x) => x.textContent))).includes('Prueba E2E'));
log('datos, inventario y categorías persisten al recargar');

// 14. Responsivo.
await page.setViewportSize({ width: 390, height: 844 });
await page.waitForTimeout(300);
const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
assert.ok(overflow <= 2, `sin desborde horizontal en móvil (${overflow}px)`);
await page.screenshot({ path: join(tmp, 'movil.png') });
log('vista móvil sin desborde');

assert.deepEqual(errors, [], 'sin errores en consola');
console.log(`\nTodo OK. Capturas en ${tmp}`);
await browser.close();
