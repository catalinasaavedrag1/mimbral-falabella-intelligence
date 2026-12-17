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
if (real.length && !process.env.MFI_FIXTURE) excel = join(dataDir, real[0]);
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

// 1b. Varios Excel a la vez: el mismo export partido en dos archivos que se traslapan 3 días.
const txt = XLSX.utils.sheet_to_json(wbN.Sheets[mN.name], { header: 1, raw: false, defval: '' });
const iFecha = txt[0].findIndex((h) => /^fecha de creaci/i.test(String(h).trim()));
const corte = ctx.range.min + Math.floor((ctx.range.max - ctx.range.min) / 2);
const parte = (nombre, ok) => {
  const w = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(w, XLSX.utils.aoa_to_sheet([txt[0], ...txt.slice(1).filter((r) => { const f = E.parseDateTime(r[iFecha]); return f && ok(f.dn); })]), 'Sheet 1');
  const p = join(tmp, nombre);
  writeFileSync(p, XLSX.write(w, { type: 'buffer', bookType: 'xlsx' }));
  return p;
};
const p1 = parte('pedidos-parte-1.xlsx', (d) => d <= corte + 1), p2 = parte('pedidos-parte-2.xlsx', (d) => d >= corte - 1);
await page.click('.tabs button[data-tab="pedidos"]');
await page.setInputFiles('#file', [p1, p2]);
await page.waitForFunction(() => document.querySelector('.tabs button.on')?.textContent.includes('Auditoría'), null, { timeout: 20000 });
assert.ok(await page.isVisible('text=coincide con la suma de los 2 Excel combinados'));
assert.equal(await page.locator('#porArchivo table.mini tbody tr').count(), 3, 'una fila por archivo y el total');
await page.click('.tabs button[data-tab="pedidos"]');
assert.equal(await page.locator('#tblArchivos tbody tr').count(), 2);
assert.ok(await page.isVisible('text=sin días faltantes'));
await go('inicio');
assert.equal(await kpiText('Ventas del período'), E.fmtMoney(ctx.T.m), 'dos archivos traslapados = el export completo');
await go('carga');
log('dos Excel a la vez: combinados por Item id y conciliados con el total');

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
const nSkuCat = Math.min(2, await page.locator('#tblSku table.t tbody tr td.ck input').count());
for (let i = 1; i <= nSkuCat; i++) await page.click(`#tblSku table.t tbody tr:nth-child(${i}) td.ck input`);
await page.fill('#bulkCat', 'Prueba E2E');
await page.click('#bulkApply');
await page.waitForTimeout(300);
assert.ok((await page.$$eval('#fCategoria option', (o) => o.map((x) => x.textContent))).includes('Prueba E2E'));
log('asignación de categoría en bloque');

// 12. Los 17 módulos se muestran sin error; exporta los que tienen tabla.
const MODULOS = ['inicio', 'plan', 'evolucion', 'productos', 'demanda', 'pronostico', 'recuperacion', 'categorias', 'canales', 'geografia', 'fbf', 'logistica', 'cancelaciones', 'precios', 'publicidad', 'rentabilidad', 'carga'];
let exportados = 0;
for (const m of MODULOS) {
  await go(m);
  const h1 = await page.textContent('#content h1');
  assert.ok(h1 && h1.trim().length > 2, `${m} con título`);
  assert.ok(!(await page.isVisible('text=Error al mostrar')), `${m} sin error`);
  if (await page.locator('#content [data-act="xlsx"]').count()) {
    const [d] = await Promise.all([page.waitForEvent('download'), page.click('#content [data-act="xlsx"] >> nth=0')]);
    const w = XLSX.read(readFileSync(await d.path()));
    assert.ok(w.SheetNames.length >= 1);
    exportados++;
  }
  await page.screenshot({ path: join(tmp, `${m}.png`) });
}
await go('modalidades');
assert.match(await page.textContent('#content h1'), /Logística/);
log('17 módulos sin error,', exportados, 'reportes exportados; la ruta antigua «modalidades» lleva a Logística');

// 12b. Plan de acción: estado y responsable por tarea (se guardan en el navegador).
await go('plan');
const tk = await page.getAttribute('#content table.t tbody tr:first-child [data-f="estado"]', 'data-tk');
await page.selectOption(`[data-tk="${tk}"][data-f="estado"]`, 'revision');
await page.waitForTimeout(250);
await page.fill(`[data-tk="${tk}"][data-f="responsable"]`, 'Equipo E2E');
await page.dispatchEvent(`[data-tk="${tk}"][data-f="responsable"]`, 'change');
await page.waitForTimeout(150);
assert.equal(await page.inputValue(`[data-tk="${tk}"][data-f="estado"]`), 'revision');
log('plan: estado y responsable de una tarea', tk);

// 12c. Simulador FBF con el inventario cargado.
await go('fbf');
await page.click('#content .tabs button[data-tab="simulador"]');
await page.waitForSelector('#simForm');
await page.click('#simRun');
await page.waitForTimeout(300);
assert.ok(await page.locator('#content .kpi').count() >= 3);
assert.ok(!(await page.isVisible('text=Error al mostrar')));
await page.click('#content .tabs button[data-tab="estrategias"]');
log('simulador FBF');

// 12d. Archivo con columnas no reconocidas: mapeo manual, que se guarda.
const cosFile = join(tmp, 'costos_raros.xlsx');
const wbC = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(wbC, XLSX.utils.aoa_to_sheet([['Código interno', 'Valor neto'], ...ctx.list.slice(0, 20).map((s) => [s.sku, Math.round((s.ppProm || 10000) * 0.5)])]), 'Costos');
writeFileSync(cosFile, XLSX.write(wbC, { type: 'buffer', bookType: 'xlsx' }));
await go('carga');
await page.click('.tabs button[data-tab="extras"]');
const [fc2] = await Promise.all([page.waitForEvent('filechooser'), page.click('[data-up="costos"]')]);
await fc2.setFiles(cosFile);
await page.waitForSelector('#mapper', { timeout: 5000 });
await page.selectOption('#mapper select[name="sku"]', 'Código interno');
await page.selectOption('#mapper select[name="costo"]', 'Valor neto');
await page.click('#mapOk');
await page.waitForTimeout(700);
assert.ok(!(await page.isVisible('#mapper')));
const mapeos = await page.evaluate(() => JSON.parse(localStorage.getItem('mfi:mapeos') || '{}'));
assert.equal(mapeos.costos?.sku, 'Código interno');
await go('rentabilidad');
assert.equal(await page.locator('#content .req').count(), 0, 'con costos la rentabilidad se calcula');
assert.ok(await page.locator('#content .kpi').count() >= 3);
log('mapeo manual de columnas guardado y rentabilidad con costos');

// 13. Persistencia al recargar.
await page.reload();
await page.waitForTimeout(800);
await go('inicio');
assert.equal(await kpiText('Ventas del período'), E.fmtMoney(ctx.T.m));
assert.ok((await page.$$eval('#fCategoria option', (o) => o.map((x) => x.textContent))).includes('Prueba E2E'));
await go('plan');
await page.click('#content [data-st="revision"]');
await page.waitForTimeout(200);
assert.equal(await page.inputValue(`[data-tk="${tk}"][data-f="estado"]`), 'revision');
assert.equal(await page.inputValue(`[data-tk="${tk}"][data-f="responsable"]`), 'Equipo E2E');
log('datos, inventario, categorías, costos y plan persisten al recargar');

// 14. Responsivo: sin desborde horizontal en 4 anchos; en móvil, menú y filtros plegables.
const VISTAS_R = ['inicio', 'plan', 'productos', 'fbf', 'categorias', 'geografia', 'carga'];
for (const w of [1440, 1024, 768, 390]) {
  await page.setViewportSize({ width: w, height: 900 });
  for (const m of VISTAS_R) {
    await go(m);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(over <= 2, `${m} a ${w}px sin desborde horizontal (${over}px)`);
  }
}
await page.setViewportSize({ width: 390, height: 844 });
await go('inicio');
assert.ok(await page.isVisible('#menuBtn'));
assert.ok(!(await page.isVisible('#nav a[href="#/fbf"]')), 'menú lateral oculto en móvil');
await page.click('#menuBtn');
await page.waitForTimeout(250);
assert.ok(await page.isVisible('#nav a[href="#/fbf"]'));
await page.click('#nav a[href="#/fbf"]');
await page.waitForTimeout(350);
assert.match(await page.textContent('#content h1'), /FBF/);
assert.equal(await page.getAttribute('#menuBtn', 'aria-expanded'), 'false', 'el menú se cierra al navegar');
await go('inicio');
assert.ok(await page.isVisible('#filtBtn'));
await page.click('#filtBtn');
await page.waitForTimeout(250);
assert.ok(await page.isVisible('#fCanal button[data-v="Sodimac"]'));
await page.click('#fCanal button[data-v="Sodimac"]');
await page.waitForTimeout(300);
assert.equal(await kpiText('Ventas del período'), E.fmtMoney(ctxSod.T.m));
assert.ok(await page.isVisible('#filtCount'), 'contador de filtros activos');
await page.keyboard.press('Escape');
await page.waitForTimeout(200);
assert.equal(await page.getAttribute('#filtBtn', 'aria-expanded'), 'false');
await page.click('#filtBtn');
await page.click('#fClear');
await page.keyboard.press('Escape');
await page.screenshot({ path: join(tmp, 'movil.png') });
log('sin desborde en 390/768/1024/1440; menú y filtros plegables en móvil');

assert.deepEqual(errors, [], 'sin errores en consola');
console.log(`\nTodo OK. Capturas en ${tmp}`);
await browser.close();
