// Mimbral Falabella Intelligence — aplicación (navegador). Todo se calcula en el equipo de quien la usa.
import * as E from '../engine/index.js';
import { $, $$, esc, toast, showLoading, hideLoading, fmtInt, dayLabel } from './ui/dom.js';
import { idbGet, idbSet, idbDel, lsGet, lsSet, lsDel, decodeRows, encodeRows } from './store.js';
import { openDrawer, renderDrawer, bindDrawer, closeDrawer } from './ui/drawer.js';
import { VIEWS, NAV, ALIAS } from './views/index.js';

const app = {
  rows: [], audit: null, archivos: [], extras: {}, origen: 'vacío',
  manualCats: lsGet('manualCats', {}),
  reglas: lsGet('reglas', {}),
  plan: lsGet('plan', {}),
  mapeos: lsGet('mapeos', {}),
  simul: lsGet('simul', {}),
  ui: Object.assign({ filtros: {}, base: 'neta', ventana: 7, custom: {} }, lsGet('ui', {})),
  view: 'inicio', ctx: null, drawerSku: null, vs: {}, pendingMap: null,
};
app.ui.filtros = {}; // los filtros de fecha y texto no se arrastran entre sesiones
window.MFI = app;

// ---------------- Cálculo ----------------
app.recompute = () => {
  app.ctx = app.rows.length ? E.runAll(app.rows, { archivos: app.archivos, filtros: app.ui.filtros, base: app.ui.base, ventana: app.ui.ventana, custom: app.ui.custom, reglas: app.reglas, manualCats: app.manualCats, extras: app.extras }) : null;
  app._tasks = null;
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

// Plan de acción: estado de cada tarea (responsable, fechas, comentarios) guardado en este navegador.
app.tasks = () => (app._tasks ||= app.ctx ? E.buildTasks(app.ctx, app.plan) : []);
app.setTask = (ids, patch, { silent = false } = {}) => {
  const list = Array.isArray(ids) ? ids : [ids];
  const byId = new Map(app.tasks().map((t) => [t.id, t]));
  for (const id of list) {
    const t = byId.get(id);
    const prev = app.plan[id] || {};
    app.plan[id] = { ...prev, ...patch, actualizada: Date.now(), ...(t ? { prod: t.prod, cat: t.cat, accion: t.accion, motivo: t.motivo } : {}) };
    if (patch.estado === 'pendiente' && !app.plan[id].responsable && !app.plan[id].comentario) delete app.plan[id];
  }
  lsSet('plan', app.plan);
  app._tasks = null;
  if (!silent) render();
};
app.saveSimul = (p) => { app.simul = p; lsSet('simul', p); };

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
    ['Fuentes complementarias', Object.entries(app.extras).map(([k, e]) => `${E.EXTRA_TYPES[k]?.label || k}: ${e.archivo} (${new Date(e.fecha).toLocaleDateString('es-CL')})`).join(' · ') || 'Ninguna'],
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
  if (c.parciales?.length) out.push(`Días parciales (corte del export a mitad de día): ${c.parciales.map((d) => dayLabel(d)).join(', ')}. No se usan para tendencias ni pronósticos.`);
  if (c.huecos?.length) out.push(`Ningún archivo cubre ${c.huecos.map((h) => (h.desde === h.hasta ? dayLabel(h.desde) : `${dayLabel(h.desde)} → ${dayLabel(h.hasta)}`)).join(', ')}: son días sin datos, no sin ventas. No se usan para tendencias ni pronósticos, y las comparaciones de períodos que los incluyan muestran menos venta. Carga el export de esas fechas para completarlos.`);
  if ((app.audit?.combinacion?.repetidas || 0) > 0) out.push(`${fmtInt(app.audit.combinacion.repetidas)} líneas estaban en más de un archivo (mismo Item id): se cuentan una vez, con el estado del archivo más reciente.`);
  if (c.atipicos.length) out.push(`Días atípicos (más de ${c.reglas.atipico}× la mediana diaria de ${fmtInt(c.mediana)} u.): ${c.atipicos.map((d) => dayLabel(d)).join(', ')}. ${c.reglas.tendencias.excluirAtipicos ? 'Se excluyen del cálculo de tendencias y pronósticos.' : 'Se incluyen en tendencias (parámetro).'}`);
  if (c.W.prevConDatos < c.W.prevDias) out.push(`El período anterior tiene datos en ${c.W.prevConDatos} de ${c.W.prevDias} días: la variación está subestimada o no es comparable.`);
  if (c.H) {
    const no = c.H.filter((h) => !h.disponible).map((h) => h.h), nc = c.H.filter((h) => h.disponible && !h.comparable).map((h) => h.h);
    if (no.length) out.push(`Horizontes de ${no.join(', ')} días no disponibles: el archivo cubre ${c.ser.n} días.`);
    if (nc.length) out.push(`Horizontes de ${nc.join(', ')} días sin período anterior comparable: se muestran sin variación.`);
  }
  if (c.fcResumen && c.ser.n < 30) out.push(`El pronóstico a 30 días supera la historia disponible (${c.ser.n} días): úsalo como referencia.`);
  const ex = c.ex.cargados;
  const st = E.staleness(app.extras);
  for (const [k, x] of Object.entries(st)) if (x.vencida) out.push(`«${E.EXTRA_TYPES[k].label}» se cargó hace ${x.dias} días (vigencia sugerida ${x.vigencia}): actualízalo antes de decidir.`);
  if (!ex.inv_fbf) out.push('Sin inventario FBF: las recomendaciones FBF son candidatos; no se calcula cobertura, sobrestock ni cantidades. Sin ventas no significa sin stock.');
  if (!ex.inv_sap) out.push('Sin stock SAP: no se calcula cuánto se puede enviar a FBF sin desabastecer otros canales.');
  if (!ex.catalogo && !ex.categorias) out.push('Sin maestro de productos: las categorías se infieren desde el nombre del producto (editables en la ficha).');
  if (!ex.visitas) out.push('Sin visitas ni conversión: no se puede afirmar que una modalidad, un canal o la publicidad convierta mejor.');
  if (!ex.costos) out.push('Sin costos: no se evalúa rentabilidad ni precio mínimo rentable.');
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
  $('#filtBtn').hidden = !has;
  renderNav();
  renderFilters();
  const el = $('#content');
  const view = VIEWS[app.view] ? app.view : 'inicio';
  if (!has && view !== 'carga') {
    el.innerHTML = `<div class="welcome"><h1>Mimbral Falabella Intelligence</h1><p>Carga el export de pedidos de Falabella Seller Center (Falabella y Sodimac) para ver decisiones comerciales, tendencias, FBF, recuperación de ventas, canales, categorías, logística y cancelaciones.</p><p><button class="btn primary" onclick="location.hash='#/carga'">Cargar Excel de pedidos</button></p><p class="small muted">El archivo se procesa en este navegador; no se envía a ningún servidor.</p></div>`;
  } else {
    try { VIEWS[view].render(app, el); }
    catch (err) { console.error(err); el.innerHTML = `<div class="notice warn">Error al mostrar el módulo: ${esc(err.message)}</div>`; }
  }
  if (app.drawerSku) renderDrawer(app);
  const notes = dataNotes();
  $('#notesBtn').textContent = `Notas de datos (${notes.length})`;
  $('#notesBtn').hidden = !has;
  lastW = window.innerWidth;
}
app.render = render;

function renderNav() {
  const c = app.ctx;
  const counts = c ? {
    inicio: c.list.filter((s) => s.prioridad === 'Alta').length,
    plan: app.tasks().filter((t) => t.vigente && t.estado === 'pendiente' && t.prioridad === 'Alta').length,
    fbf: c.list.filter((s) => ['comenzar', 'aumentar', 'reponer'].includes(s.fbf?.cls)).length,
    recuperacion: c.list.filter((s) => s.rec?.includes('dejo') || s.rec?.includes('cayo')).length,
  } : {};
  const titles = { inicio: 'SKU con prioridad alta', plan: 'Tareas pendientes de prioridad alta', fbf: 'Comenzar, aumentar o reponer FBF', recuperacion: 'Dejaron de vender o cayeron' };
  $('#nav').innerHTML = NAV.map((n) => (n.g ? `<div class="g">${esc(n.g)}</div>` : `<a href="#/${n.key}" class="${app.view === n.key ? 'active' : ''}"${app.view === n.key ? ' aria-current="page"' : ''}>${esc(n.label)}${counts[n.key] ? `<span class="n" title="${esc(titles[n.key])}">${fmtInt(counts[n.key])}</span>` : ''}</a>`)).join('');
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
  const badge = $('#filtCount');
  badge.hidden = !activos; badge.textContent = activos;
}

function setPanel(which, open) {
  if (which === 'side') {
    $('#side').classList.toggle('open', open);
    $('#sideBg').hidden = !open;
    $('#menuBtn').setAttribute('aria-expanded', String(open));
  } else {
    $('#filters').classList.toggle('open', open);
    $('#filtBtn').setAttribute('aria-expanded', String(open));
  }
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
    p.innerHTML = `<h3>Notas de datos y limitaciones</h3><ul>${dataNotes().map((x) => `<li>${esc(x)}</li>`).join('')}</ul><div class="small muted">Fórmulas y reglas en «Carga de datos › Fórmulas y limitaciones».</div>`;
    p.hidden = false;
    setPanel('filters', false);
  });
  document.addEventListener('click', (e) => { if (!e.target.closest('#notesPanel') && !e.target.closest('#notesBtn')) $('#notesPanel').hidden = true; });
  // Barra superior (pantallas angostas): menú lateral y filtros plegables.
  $('#menuBtn').addEventListener('click', () => setPanel('side', !$('#side').classList.contains('open')));
  $('#sideBg').addEventListener('click', () => setPanel('side', false));
  $('#nav').addEventListener('click', (e) => { if (e.target.closest('a')) setPanel('side', false); });
  $('#filtBtn').addEventListener('click', () => setPanel('filters', !$('#filters').classList.contains('open')));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { setPanel('side', false); if (!app.drawerSku) setPanel('filters', false); } });
  // Enlaces que abren una pestaña concreta de Carga de datos (p. ej. el Centro de datos).
  document.addEventListener('click', (e) => { const g = e.target.closest('[data-tab-go]'); if (g) app.vs.carga = Object.assign(app.vs.carga || {}, { tab: g.dataset.tabGo }); });
}

// Tooltip global para los gráficos (atributo data-tip con HTML generado por la app). En pantallas táctiles
// se muestra al tocar y se oculta al tocar fuera o a los 4 segundos.
function bindTips() {
  const tip = document.createElement('div');
  tip.className = 'tip'; tip.hidden = true; document.body.appendChild(tip);
  let timer;
  const show = (t, x, y) => {
    tip.innerHTML = t.getAttribute('data-tip');
    tip.hidden = false;
    const left = Math.max(8, Math.min(x + 12, window.innerWidth - tip.offsetWidth - 8));
    const top = y + 14 + tip.offsetHeight > window.innerHeight ? y - tip.offsetHeight - 10 : y + 14;
    tip.style.left = left + 'px'; tip.style.top = Math.max(8, top) + 'px';
  };
  document.addEventListener('mousemove', (e) => {
    const t = e.target.closest?.('[data-tip]');
    if (!t) { tip.hidden = true; return; }
    show(t, e.clientX, e.clientY);
  });
  document.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse') return;
    const t = e.target.closest?.('[data-tip]');
    clearTimeout(timer);
    if (!t) { tip.hidden = true; return; }
    show(t, e.clientX, e.clientY);
    timer = setTimeout(() => { tip.hidden = true; }, 4000);
  });
  window.addEventListener('scroll', () => { tip.hidden = true; }, { passive: true });
}

// Re-dibuja al cambiar el ancho (gráficos y columnas se adaptan). Sólo el ancho: el teclado del teléfono
// cambia el alto y no debe borrar lo que se escribe.
let lastW = window.innerWidth, rt;
function bindResize() {
  window.addEventListener('resize', () => {
    clearTimeout(rt);
    rt = setTimeout(() => {
      if (Math.abs(window.innerWidth - lastW) < 40) return;
      if (window.innerWidth > 860) { setPanel('side', false); setPanel('filters', false); }
      const ae = document.activeElement;
      if (ae && ae.matches('input,textarea,select') && ae.closest('#content')) return;
      render();
    }, 200);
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

// Uno o varios exports de pedidos. Se combinan por Item id: si una línea aparece en más de un archivo gana la
// del archivo más reciente (se procesan del más antiguo al más nuevo según su fecha de modificación). Un archivo
// que no se puede leer no detiene a los demás: se informa y se cargan los válidos.
app.loadOrders = async (files, modo = 'reemplazar') => {
  const lista = [...(files instanceof File ? [files] : files || [])].sort((x, y) => (x.lastModified || 0) - (y.lastModified || 0) || x.name.localeCompare(y.name));
  if (!lista.length) return false;
  const leidos = [], fallas = [];
  try {
    for (const [i, file] of lista.entries()) {
      showLoading(lista.length > 1 ? `Leyendo ${i + 1} de ${lista.length}: ${file.name}…` : `Leyendo ${file.name}…`);
      await new Promise((r) => setTimeout(r, 30));
      try {
        const m = await readMatrices(file);
        const { rows, audit } = E.parseOrders(m.raw, m.text, { archivo: file.name, hoja: m.name });
        if (!rows.length) throw new Error('el archivo no tiene líneas válidas.');
        leidos.push({ file, rows, audit });
      } catch (err) {
        console.error(err);
        fallas.push(/No se reconoce el formato/.test(err.message) ? `${file.name} (no es un export de pedidos)` : `${file.name} (${err.message})`);
      }
    }
    if (!leidos.length) throw new Error(`${fallas.join(' · ')}${fallas.some((f) => f.includes('no es un export')) ? '. Si es inventario, costos u otra fuente, súbelo en Centro de datos.' : ''}`);
    const combinar = modo === 'combinar' && app.rows.length;
    let final = combinar ? app.rows : [];
    let porArchivo = combinar ? (app.audit?.porArchivo || (app.audit ? [E.fileSummary(app.archivos.map((x) => x.nombre).join(' + ') || 'Datos anteriores', app.audit)] : [])) : [];
    const archivos = combinar ? [...app.archivos] : [];
    let actualizadas = 0;
    for (const { file, rows, audit } of leidos) {
      const r = E.mergeRows(final, rows);
      final = r.rows;
      actualizadas += r.reemplazadas;
      const sum = E.fileSummary(file.name, audit);
      porArchivo = [...porArchivo, sum];
      archivos.push({ nombre: file.name, fecha: new Date().toISOString(), filas: rows.length, nuevas: rows.length - r.reemplazadas, actualizadas: r.reemplazadas, rango: sum.rango, modo });
    }
    const unico = porArchivo.length === 1;
    app.audit = unico ? { ...leidos[0].audit, porArchivo, combinacion: null } : E.combinedAudit(porArchivo, final, leidos[leidos.length - 1].audit);
    app.archivos = archivos;
    app.rows = final;
    app.origen = 'Datos cargados en este navegador';
    app.ui.filtros = {};
    app.lastError = fallas.length ? `No se cargó: ${fallas.join(' · ')}.${fallas.some((f) => f.includes('no es un export')) ? ' Si es inventario, costos u otra fuente, súbelo en Centro de datos.' : ''}` : null;
    await idbSet('data', { rows: encodeRows(final), audit: app.audit, archivos: app.archivos });
    app.refresh();
    const nLineas = leidos.reduce((x, l) => x + l.rows.length, 0);
    toast(`${leidos.length > 1 ? `${leidos.length} archivos · ` : ''}${fmtInt(nLineas)} líneas leídas${leidos.length === 1 ? ` de ${leidos[0].file.name}` : ''}${actualizadas ? ` · ${fmtInt(actualizadas)} repetidas por Item id (gana el archivo más reciente)` : ''}${fallas.length ? ` · ${fallas.length} con error` : ''}`, fallas.length ? 7000 : 4000);
    return true;
  } catch (err) {
    toast(`No se pudo leer: ${err.message}`, 7000);
    app.lastError = err.message;
    render();
    return false;
  } finally { hideLoading(); }
};

// Fuente complementaria. Intenta con el mapeo guardado, luego con el reconocimiento automático; si nada
// sirve, deja el archivo pendiente para que la persona elija las columnas (Centro de datos).
app.loadExtra = async (tipo, file, mapeo = null) => {
  showLoading(`Leyendo ${file.name}…`);
  try {
    const m = await readMatrices(file);
    const intentos = mapeo ? [mapeo] : [app.mapeos[tipo], null].filter((x, i) => i === 1 || x);
    let r = null, err = null;
    for (const mp of intentos) {
      try { r = E.parseExtra(tipo, m.raw, m.text, mp || undefined); break; } catch (e) { err = e; }
    }
    if (!r) {
      if (err?.mapeable) { app.pendingMap = { tipo, file, headers: err.headers, msg: err.message }; app.go('carga', { tab: 'extras' }); render(); toast('Elige las columnas del archivo', 4000); return false; }
      throw err;
    }
    if (mapeo) { app.mapeos[tipo] = r.mapeo; lsSet('mapeos', app.mapeos); }
    app.pendingMap = null;
    app.extras[tipo] = { archivo: file.name, fecha: new Date().toISOString(), registros: r.registros, filas: r.filas, nFilas: r.nFilas, columnas: r.columnas, mapeo: r.mapeo, faltan: r.faltan, sinSku: r.sinSku, malas: r.malas };
    await idbSet('extras', app.extras);
    app.refresh();
    const n = r.filas ? r.filas.length : Object.keys(r.registros).length;
    toast(`${E.EXTRA_TYPES[tipo].label}: ${fmtInt(n)} ${r.filas ? 'filas' : 'registros'} leídos`, 3500);
    return true;
  } catch (e) {
    toast(`No se pudo leer: ${e.message}`, 6000);
    return false;
  } finally { hideLoading(); }
};
app.removeExtra = async (tipo) => { delete app.extras[tipo]; await idbSet('extras', app.extras); app.refresh(); };
app.forgetMapping = (tipo) => { delete app.mapeos[tipo]; lsSet('mapeos', app.mapeos); render(); };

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
  let v = (location.hash.replace(/^#\/?/, '').split('?')[0]) || 'inicio';
  if (ALIAS[v]) { location.replace(`#/${ALIAS[v]}`); return; }
  app.view = VIEWS[v] ? v : 'inicio';
  setPanel('side', false);
  setPanel('filters', false);
  window.scrollTo(0, 0);
  render();
}

async function boot() {
  bindFilters();
  bindTips();
  bindResize();
  bindDrawer(app);
  await loadInitial();
  app.recompute();
  if (!app.rows.length && !location.hash) location.hash = '#/carga';
  window.addEventListener('hashchange', route);
  route();
}
boot();

export { app, closeDrawer };
