// Mimbral Falabella Intelligence — aplicación (navegador). Todo se calcula en el equipo de quien la usa.
import * as E from '../engine/index.js';
import { $, $$, esc, toast, showLoading, hideLoading, fmtInt, fmtMoney, dayLabel } from './ui/dom.js';
import { idbGet, idbSet, idbDel, lsGet, lsSet, lsDel, decodeRows, encodeRows } from './store.js';
import { openDrawer, renderDrawer, bindDrawer, closeDrawer } from './ui/drawer.js';
import { VIEWS, NAV } from './views/index.js';

const app = {
  rows: [], audit: null, archivos: [], extras: {}, origen: 'vacío',
  manualCats: lsGet('manualCats', {}),
  reglas: lsGet('reglas', {}),
  ui: Object.assign({ filtros: {}, base: 'neta', ventana: 7, custom: {} }, lsGet('ui', {})),
  view: 'inicio', ctx: null, drawerSku: null, vs: {},
};
app.ui.filtros = {}; // los filtros de fecha y texto no se arrastran entre sesiones
window.MFI = app;

// ---------------- Cálculo ----------------
app.recompute = () => {
  app.ctx = app.rows.length ? E.runAll(app.rows, { filtros: app.ui.filtros, base: app.ui.base, ventana: app.ui.ventana, custom: app.ui.custom, reglas: app.reglas, manualCats: app.manualCats, extras: app.extras }) : null;
};
app.refresh = () => { app.recompute(); render(); };
app.saveUi = () => lsSet('ui', { base: app.ui.base, ventana: app.ui.ventana, custom: app.ui.custom });
app.setFilter = (patch) => { Object.assign(app.ui.filtros, patch); for (const k of Object.keys(patch)) if (patch[k] === '' || patch[k] === null) delete app.ui.filtros[k]; app.refresh(); };
app.setUi = (patch) => { Object.assign(app.ui, patch); app.saveUi(); app.refresh(); };
app.open = (sku) => openDrawer(app, sku);
app.go = (view, vsPatch) => { if (vsPatch) app.vs[view] = Object.assign(app.vs[view] || {}, vsPatch); if (location.hash !== `#/${view}`) location.hash = `#/${view}`; else render(); };
app.setManualCats = (skus, cat) => {
  for (const s of skus) app.manualCats[s] = cat;
  lsSet('manualCats', app.manualCats);
  app.refresh();
  toast(`${skus.length === 1 ? 'Categoría actualizada' : `${skus.length} SKU asignados a «${cat}»`}`);
};
app.clearManualCats = () => { app.manualCats = {}; lsDel('manualCats'); app.refresh(); };
app.saveRules = (r) => { app.reglas = r; lsSet('reglas', r); app.refresh(); };

// Hoja «Filtros y notas» de cada exportación.
app.exportMeta = (titulo, n) => {
  const c = app.ctx, f = app.ui.filtros;
  if (!c) return null;
  return [
    ['Mimbral Falabella Intelligence'], ['Reporte', titulo], ['Filas exportadas', n], ['Generado', new Date().toLocaleString('es-CL')],
    ['Rango de fechas', `${E.dayKey(c.desde)} a ${E.dayKey(c.hasta)}`],
    ['Comparación', c.W.custom ? 'Personalizada' : `${c.W.n} días`], ['Período actual', `${E.dayKey(c.W.cur.a)} a ${E.dayKey(c.W.cur.b)}`], ['Período anterior', `${E.dayKey(c.W.prev.a)} a ${E.dayKey(c.W.prev.b)}`],
    ['Base de venta', E.BASE_LABEL[c.base]], ['Canal', f.canal || 'Todos'], ['Modelo logístico', f.modelo || 'Todos'], ['Modalidad', f.modalidad || 'Todas'], ['Categoría', f.categoria || 'Todas'], ['Búsqueda', f.q || ''],
    ['Archivo(s)', app.archivos.map((a) => a.nombre).join(' + ')],
    [],
    ['Notas'], ...dataNotes().map((t) => [t]),
  ];
};

// ---------------- Notas de datos (limitaciones calculadas) ----------------
function dataNotes() {
  const c = app.ctx, a = app.audit, out = [];
  if (!c) return out;
  out.push('Cada línea del export es una unidad (Item id único; el archivo no trae columna de cantidad).');
  out.push('Venta = «Precio pagado» (precio unitario menos cupón), sin costo de envío. Venta neta = entregadas + en proceso (enviados, listos para despachar y pendientes).');
  if (c.range && a?.rango) {
    const h = Math.floor(a.rango.primeraHora / 60), m = a.rango.primeraHora % 60;
    if (a.rango.primeraHora > 6 * 60) out.push(`El primer día (${dayLabel(c.range.min)}) sólo tiene pedidos desde las ${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}: es un día parcial (corte del export).`);
    if (a.rango.ultimaHora < 20 * 60) out.push(`El último día (${dayLabel(c.range.max)}) termina a las ${Math.floor(a.rango.ultimaHora / 60)}:${String(a.rango.ultimaHora % 60).padStart(2, '0')}: puede estar incompleto.`);
  }
  if (c.atipicos.length) out.push(`Días atípicos (más de ${c.reglas.atipico}× la mediana diaria de ${fmtInt(c.mediana)} u.): ${c.atipicos.map((d) => dayLabel(d)).join(', ')}. Comparar contra ellos exagera las caídas.`);
  if (c.W.prevConDatos < c.W.prevDias) out.push(`El período anterior tiene datos en ${c.W.prevConDatos} de ${c.W.prevDias} días: la variación está subestimada o no es comparable.`);
  const ex = c.ex.cargados;
  if (!ex.inv_fbf) out.push('Sin inventario FBF: las recomendaciones de FBF requieren validación; sin ventas no significa sin stock.');
  if (!ex.catalogo) out.push('Sin catálogo maestro: las categorías se infieren desde el nombre del producto (editables en la ficha).');
  if (!ex.visitas) out.push('Sin visitas ni conversión: no se puede afirmar que una modalidad o un canal convierte mejor.');
  if (!ex.costos) out.push('Sin costos ni márgenes: no se evalúa rentabilidad.');
  if (!ex.publicaciones) out.push('Sin archivo de publicaciones: una caída o la ausencia de ventas en un canal no confirma que la publicación esté inactiva.');
  out.push('El valor cancelado es venta no concretada (precio pagado de líneas canceladas), no una pérdida contable.');
  out.push('El export no trae imágenes, stock, visitas ni motivo de devolución.');
  return out;
}
app.dataNotes = dataNotes;

// ---------------- Render ----------------
function render() {
  const has = !!app.ctx;
  $('#filters').hidden = !has;
  renderNav();
  renderFilters();
  const el = $('#content');
  const view = VIEWS[app.view] ? app.view : 'inicio';
  if (!has && view !== 'carga') {
    el.innerHTML = `<div class="welcome"><h1>Mimbral Falabella Intelligence</h1><p>Carga el export de pedidos de Falabella Seller Center (Falabella y Sodimac) para ver oportunidades, FBF, recuperación de ventas, canales, categorías, modalidades y cancelaciones.</p><p><button class="btn primary" onclick="location.hash='#/carga'">Cargar Excel de pedidos</button></p><p class="small muted">El archivo se procesa en este navegador; no se envía a ningún servidor.</p></div>`;
  } else {
    try { VIEWS[view].render(app, el); }
    catch (err) { console.error(err); el.innerHTML = `<div class="notice warn">Error al mostrar el módulo: ${esc(err.message)}</div>`; }
  }
  if (app.drawerSku) renderDrawer(app);
  const notes = dataNotes();
  $('#notesBtn').textContent = `Notas de datos (${notes.length})`;
  $('#notesBtn').hidden = !has;
}
app.render = render;

function renderNav() {
  const c = app.ctx;
  const counts = c ? {
    inicio: c.list.filter((s) => s.opps?.length).length,
    fbf: c.list.filter((s) => ['comenzar', 'aumentar', 'reponer'].includes(s.fbf?.cls)).length,
    recuperacion: c.list.filter((s) => s.rec?.includes('dejo') || s.rec?.includes('cayo')).length,
  } : {};
  $('#nav').innerHTML = NAV.map((n) => n === '-' ? '<div class="sep"></div>' : `<a href="#/${n.key}" class="${app.view === n.key ? 'active' : ''}">${esc(n.label)}${counts[n.key] !== undefined ? `<span class="n">${fmtInt(counts[n.key])}</span>` : ''}</a>`).join('');
  const a = app.audit;
  $('#sideFoot').innerHTML = app.rows.length ? `<b>${esc(app.origen)}</b><br>${app.archivos.map((x) => esc(x.nombre)).join('<br>')}<br>${fmtInt(app.rows.length)} líneas · ${a?.rango ? `${dayLabel(a.rango.desde)} → ${dayLabel(a.rango.hasta)}` : ''}` : 'Sin datos cargados';
}

function renderFilters() {
  const c = app.ctx;
  if (!c) return;
  const f = app.ui.filtros;
  const minK = E.dayKey(c.range.min), maxK = E.dayKey(c.range.max);
  const dFrom = $('#fDesde'), dTo = $('#fHasta');
  dFrom.min = minK; dFrom.max = maxK; dTo.min = minK; dTo.max = maxK;
  dFrom.value = E.dayKey(c.desde); dTo.value = E.dayKey(c.hasta);
  $$('#fCanal button').forEach((b) => b.classList.toggle('on', (f.canal || '') === b.dataset.v));
  $$('#fModelo button').forEach((b) => b.classList.toggle('on', (f.modelo || '') === b.dataset.v));
  $('#fModalidad').value = f.modalidad || '';
  const cs = $('#fCategoria');
  const cur = f.categoria || '';
  cs.innerHTML = `<option value="">Todas</option>${c.categorias.map((x) => `<option ${x === cur ? 'selected' : ''}>${esc(x)}</option>`).join('')}`;
  if ($('#fQ') !== document.activeElement) $('#fQ').value = f.q || '';
  $('#fVentana').value = String(app.ui.ventana);
  $('#fBase').value = app.ui.base;
  const cu = app.ui.custom || {};
  $('#customRow').hidden = app.ui.ventana !== 'custom';
  for (const [id, k, def] of [['cActDesde', 'actDesde', c.W.cur.a], ['cActHasta', 'actHasta', c.W.cur.b], ['cAntDesde', 'antDesde', c.W.prev.a], ['cAntHasta', 'antHasta', c.W.prev.b]]) {
    const el = $('#' + id); el.min = minK; el.max = maxK; el.value = E.dayKey(cu[k] ?? def);
  }
  const activos = ['canal', 'modelo', 'modalidad', 'categoria', 'q'].filter((k) => f[k]).length + (f.desde || f.hasta ? 1 : 0);
  $('#fClear').hidden = !activos;
}

function bindFilters() {
  const toDay = (v) => (v ? E.keyToDay(v) : null);
  $('#fDesde').addEventListener('change', (e) => app.setFilter({ desde: toDay(e.target.value) }));
  $('#fHasta').addEventListener('change', (e) => app.setFilter({ hasta: toDay(e.target.value) }));
  $('#fPreset').addEventListener('change', (e) => {
    const v = e.target.value; e.target.value = '';
    if (!app.ctx) return;
    const max = app.ctx.range.max;
    if (v === 'todo') app.setFilter({ desde: null, hasta: null });
    else app.setFilter({ desde: max - (+v) + 1, hasta: max });
  });
  $('#fCanal').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) app.setFilter({ canal: b.dataset.v }); });
  $('#fModelo').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) app.setFilter({ modelo: b.dataset.v }); });
  $('#fModalidad').addEventListener('change', (e) => app.setFilter({ modalidad: e.target.value }));
  $('#fCategoria').addEventListener('change', (e) => app.setFilter({ categoria: e.target.value }));
  let t;
  $('#fQ').addEventListener('input', (e) => { clearTimeout(t); t = setTimeout(() => app.setFilter({ q: e.target.value.trim() }), 250); });
  $('#fVentana').addEventListener('change', (e) => app.setUi({ ventana: e.target.value === 'custom' ? 'custom' : +e.target.value }));
  $('#fBase').addEventListener('change', (e) => app.setUi({ base: e.target.value }));
  $('#fClear').addEventListener('click', () => { app.ui.filtros = {}; app.refresh(); });
  for (const [id, k] of [['cActDesde', 'actDesde'], ['cActHasta', 'actHasta'], ['cAntDesde', 'antDesde'], ['cAntHasta', 'antHasta']]) {
    $('#' + id).addEventListener('change', (e) => {
      const c = app.ctx;
      const cu = Object.assign({ actDesde: c.W.cur.a, actHasta: c.W.cur.b, antDesde: c.W.prev.a, antHasta: c.W.prev.b }, app.ui.custom);
      cu[k] = toDay(e.target.value);
      app.setUi({ custom: cu });
    });
  }
  $('#notesBtn').addEventListener('click', () => {
    const p = $('#notesPanel');
    if (!p.hidden) { p.hidden = true; return; }
    p.innerHTML = `<h3>Notas de datos y limitaciones</h3><ul>${dataNotes().map((t) => `<li>${esc(t)}</li>`).join('')}</ul><div class="small muted">Las fórmulas están en «Carga de datos › Fórmulas».</div>`;
    p.hidden = false;
  });
  document.addEventListener('click', (e) => { if (!e.target.closest('#notesPanel') && !e.target.closest('#notesBtn')) $('#notesPanel').hidden = true; });
  $('#menuBtn').addEventListener('click', () => $('.side').classList.toggle('open'));
  $('#nav').addEventListener('click', () => $('.side').classList.remove('open'));
}

// Tooltip global para los gráficos (atributo data-tip con HTML generado por la app).
function bindTips() {
  const tip = document.createElement('div');
  tip.className = 'tip'; tip.hidden = true; document.body.appendChild(tip);
  document.addEventListener('mousemove', (e) => {
    const t = e.target.closest?.('[data-tip]');
    if (!t) { tip.hidden = true; return; }
    tip.innerHTML = t.getAttribute('data-tip');
    tip.hidden = false;
    const x = Math.min(e.clientX + 12, window.innerWidth - tip.offsetWidth - 8);
    tip.style.left = x + 'px'; tip.style.top = (e.clientY + 14) + 'px';
  });
}

// ---------------- Carga de archivos ----------------
async function readMatrices(file) {
  const XLSX = globalThis.XLSX;
  const buf = await file.arrayBuffer();
  const isCsv = /\.(csv|txt)$/i.test(file.name);
  const wb = XLSX.read(buf, { type: 'array', cellNF: true, dense: true, raw: isCsv, codepage: 65001 });
  return E.sheetToMatrices(XLSX, wb);
}

app.loadOrders = async (file, modo = 'reemplazar') => {
  showLoading(`Leyendo ${file.name}…`);
  await new Promise((r) => setTimeout(r, 30));
  try {
    const m = await readMatrices(file);
    const { rows, audit } = E.parseOrders(m.raw, m.text, { archivo: file.name, hoja: m.name });
    if (!rows.length) throw new Error('El archivo no tiene líneas válidas.');
    let final = rows, reemplazadas = 0;
    const archivo = { nombre: file.name, fecha: new Date().toISOString(), filas: rows.length, modo };
    if (modo === 'combinar' && app.rows.length) {
      const r = E.mergeRows(app.rows, rows);
      final = r.rows; reemplazadas = r.reemplazadas;
      app.archivos = [...app.archivos, archivo];
    } else app.archivos = [archivo];
    const resumen = E.summarize(final);
    app.audit = { ...audit, ...(modo === 'combinar' ? resumen : {}), combinacion: modo === 'combinar' ? { reemplazadas, total: final.length } : null };
    app.rows = final;
    app.origen = 'Datos cargados en este navegador';
    app.ui.filtros = {};
    await idbSet('data', { rows: encodeRows(final), audit: app.audit, archivos: app.archivos });
    app.refresh();
    toast(`${fmtInt(rows.length)} líneas leídas de ${file.name}${reemplazadas ? ` · ${reemplazadas} actualizadas por Item id` : ''}`, 3500);
    return true;
  } catch (err) {
    console.error(err);
    toast(`No se pudo leer el archivo: ${err.message}`, 6000);
    app.lastError = err.message;
    render();
    return false;
  } finally { hideLoading(); }
};

app.loadExtra = async (tipo, file) => {
  showLoading(`Leyendo ${file.name}…`);
  try {
    const m = await readMatrices(file);
    const r = E.parseExtra(tipo, m.raw, m.text);
    app.extras[tipo] = { archivo: file.name, fecha: new Date().toISOString(), registros: r.registros, filas: r.filas, columnas: r.columnas, faltan: r.faltan };
    await idbSet('extras', app.extras);
    app.refresh();
    toast(`${E.EXTRA_TYPES[tipo].label}: ${fmtInt(Object.keys(r.registros).length)} SKU leídos`, 3500);
  } catch (err) {
    toast(`No se pudo leer: ${err.message}`, 6000);
  } finally { hideLoading(); }
};
app.removeExtra = async (tipo) => { delete app.extras[tipo]; await idbSet('extras', app.extras); app.refresh(); };

app.clearBrowserData = async () => {
  await idbDel('data'); await idbDel('extras');
  app.extras = {};
  await loadInitial();
  app.refresh();
  toast('Datos del navegador borrados');
};
app.embedded = () => !!globalThis.__MFI_DATA__;

async function loadInitial() {
  const saved = await idbGet('data');
  const extras = await idbGet('extras');
  app.extras = extras || {};
  if (saved && saved.rows) {
    app.rows = decodeRows(saved.rows); app.audit = saved.audit; app.archivos = saved.archivos || []; app.origen = 'Datos cargados en este navegador';
  } else if (globalThis.__MFI_DATA__) {
    const d = globalThis.__MFI_DATA__;
    app.rows = decodeRows(d.rows); app.audit = d.audit; app.archivos = d.archivos || []; app.origen = 'Datos incluidos en el archivo';
  } else { app.rows = []; app.audit = null; app.archivos = []; app.origen = 'Sin datos'; }
}

// ---------------- Arranque ----------------
function route() {
  const v = (location.hash.replace(/^#\/?/, '').split('?')[0]) || 'inicio';
  app.view = VIEWS[v] ? v : 'inicio';
  window.scrollTo(0, 0);
  render();
}

async function boot() {
  bindFilters();
  bindTips();
  bindDrawer(app);
  await loadInitial();
  app.recompute();
  if (!app.rows.length && !location.hash) location.hash = '#/carga';
  window.addEventListener('hashchange', route);
  route();
}
boot();

export { app, closeDrawer };
