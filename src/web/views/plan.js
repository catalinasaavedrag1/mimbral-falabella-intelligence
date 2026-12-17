// 16. Plan de acción comercial: mesa de trabajo diaria. Las tareas salen de las recomendaciones (una por SKU y
// tipo de acción); el estado, responsable, fechas y comentarios se guardan en este navegador.
// Seguimiento: antes y después de la ejecución contra la propia categoría (sin atribuir causalidad).
import { esc, fmtInt, fmtMoney, fmtPct, kpi, tabs, chips, info, toast, varHtml, nivelTag, confBadge, dayLabel } from '../ui/dom.js';
import { renderTable, tableState } from '../ui/table.js';
import { ESTADOS, PLAN_TIPOS, NIVELES, impactNoDup, trackResults, dayKey, keyToDay } from '../../engine/index.js';
import { cSku, cProd, cPrio } from './common.js';

const hoyDn = () => { const d = new Date(); return keyToDay(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`); };
const ABIERTAS = ['pendiente', 'revision', 'pospuesta'];

export function render(app, el) {
  const c = app.ctx, R = c.reglas;
  const vs = (app.vs.plan ||= { tab: '', estado: 'abiertas' });
  const all = app.tasks();
  const hoy = hoyDn();
  const byTipo = Object.fromEntries(Object.keys(PLAN_TIPOS).map((k) => [k, all.filter((t) => t.tipo === k && ABIERTAS.includes(t.estado)).length]));
  const n = Object.fromEntries(Object.keys(ESTADOS).map((k) => [k, all.filter((t) => t.estado === k).length]));
  const vencidas = all.filter((t) => t.estado === 'pospuesta' && t.posponerHasta !== null && t.posponerHasta <= hoy).length;
  const abiertas = all.filter((t) => ABIERTAS.includes(t.estado));

  el.innerHTML = `
    <div class="head"><h1>Plan de acción comercial</h1><span class="per">${fmtInt(all.length)} tareas · recomendaciones al ${dayLabel(c.hasta, true)}</span></div>
    <div class="kpis">
      ${kpi('Pendientes', fmtInt(n.pendiente), 'sin revisar', 'data-e="pendiente"')}
      ${kpi('En revisión', fmtInt(n.revision), 'alguien las está viendo', 'data-e="revision"')}
      ${kpi('Pospuestas', fmtInt(n.pospuesta), vencidas ? `${vencidas} ya vencieron` : 'con fecha de retorno', 'data-e="pospuesta"')}
      ${kpi('Ejecutadas', fmtInt(n.ejecutada), 'con seguimiento a 7, 14 y 30 días', 'data-t="seguimiento"')}
      ${kpi('Descartadas', fmtInt(n.descartada), 'con motivo', 'data-e="descartada"')}
      ${kpi('Impacto abierto', fmtMoney(impactNoDup(abiertas)), 'mayor impacto por SKU, sin duplicar')}
    </div>
    ${tabs([{ key: '', label: 'Todas', count: abiertas.length }, ...Object.entries(PLAN_TIPOS).map(([k, l]) => ({ key: k, label: l, count: byTipo[k] })), { key: 'seguimiento', label: 'Seguimiento de resultados', count: n.ejecutada }], vs.tab, 'data-tab')}
    <div id="body"></div>`;
  const body = el.querySelector('#body');
  el.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => { vs.tab = b.dataset.tab; app.render(); }));
  el.querySelector('.kpis').addEventListener('click', (e) => {
    const k = e.target.closest('[data-e],[data-t]');
    if (!k) return;
    if (k.dataset.t) vs.tab = k.dataset.t; else { vs.estado = k.dataset.e; if (vs.tab === 'seguimiento') vs.tab = ''; }
    app.render();
  });

  if (vs.tab === 'seguimiento') return renderSeguimiento(app, body, all);

  let rows = vs.tab ? all.filter((t) => t.tipo === vs.tab) : all;
  if (vs.estado === 'abiertas') rows = rows.filter((t) => ABIERTAS.includes(t.estado));
  else if (vs.estado) rows = rows.filter((t) => t.estado === vs.estado);
  const sel = tableState('plan').sel;

  body.innerHTML = `
    ${chips([{ key: 'abiertas', label: 'Abiertas', count: abiertas.length }, ...Object.entries(ESTADOS).map(([k, l]) => ({ key: k, label: l, count: n[k] })), { key: '', label: 'Todas', count: all.length }], vs.estado, { label: 'Estado', attr: 'data-st' })}
    <div class="form-row" id="bulk">
      <label>Cambiar estado de las seleccionadas<select class="ctl" id="bEstado">${Object.entries(ESTADOS).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></label>
      <label>Responsable<input class="ctl" id="bResp" placeholder="Nombre"></label>
      <button class="btn sm" id="bApply">Aplicar a seleccionadas</button>
      <span class="small muted">${sel.size ? `${sel.size} seleccionadas` : 'Selecciona filas con la casilla'}</span>
    </div>
    ${info('Cómo funciona', `<ul>
      <li>Cada recomendación vigente genera una tarea por SKU y tipo de acción (${Object.values(PLAN_TIPOS).join(', ')}). Si la recomendación deja de aparecer, la tarea se conserva sólo si tenía estado distinto de «Pendiente».</li>
      <li>Al marcar <b>Ejecutada</b> se registra la fecha de ejecución (editable); con ella se calcula el seguimiento cuando se carguen pedidos posteriores.</li>
      <li><b>Pospuesta</b> pide una fecha de retorno; <b>Descartada</b> pide un motivo. Todo queda en este navegador y se exporta con «Excel».</li>
      <li>El impacto abierto toma el mayor impacto de cada SKU: varias tareas del mismo producto no se suman.</li></ul>`)}
    <div id="tbl"></div>`;

  renderTable(body.querySelector('#tbl'), {
    id: 'plan', app, title: vs.tab ? PLAN_TIPOS[vs.tab] : 'Tareas', exportName: `plan_${vs.tab || 'todas'}`, sheet: 'Plan de acción', rows, key: (t) => t.id,
    sort: { key: 'prio', dir: 'desc' }, onRow: (t) => app.open(t.sku),
    columns: [
      cPrio(R), cSku(), cProd(),
      { key: 'tipo', label: 'Tipo', type: 'text', v: (t) => PLAN_TIPOS[t.tipo] || t.tipo, sm: false },
      { key: 'accion', label: 'Acción', type: 'text', v: (t) => t.accion, cls: 'wrap', html: (t) => `${esc(t.accion)}<span class="sub">${esc(t.motivo || '')}${t.vigente ? '' : ' · ya no vigente'}</span>` },
      { key: 'motivo', label: 'Motivo', type: 'text', v: (t) => t.motivo, hidden: true },
      { key: 'evid', label: 'Evidencia', type: 'text', v: (t) => t.evidencia, hidden: true },
      { key: 'impacto', label: 'Impacto', type: 'money', v: (t) => t.impacto, sm: false },
      { key: 'nivel', label: 'Nivel', type: 'text', v: (t) => NIVELES[t.nivel] || '', html: (t) => nivelTag(t.nivel), hidden: true },
      { key: 'conf', label: 'Confianza', type: 'text', v: (t) => t.confianza || '', html: (t) => confBadge(t.confianza), hidden: true },
      { key: 'estado', label: 'Estado', type: 'text', v: (t) => ESTADOS[t.estado], html: (t) => `<select class="ctl sm" data-tk="${esc(t.id)}" data-f="estado" aria-label="Estado">${Object.entries(ESTADOS).map(([k, l]) => `<option value="${k}" ${t.estado === k ? 'selected' : ''}>${l}</option>`).join('')}</select>${t.estado === 'pospuesta' && t.posponerHasta !== null && t.posponerHasta <= hoy ? '<span class="sub" style="color:var(--rojo)">venció la fecha</span>' : ''}` },
      { key: 'resp', label: 'Responsable', type: 'text', v: (t) => t.responsable, html: (t) => `<input class="ctl sm" data-tk="${esc(t.id)}" data-f="responsable" value="${esc(t.responsable)}" placeholder="—" aria-label="Responsable" style="width:110px">` },
      { key: 'fecha', label: 'Ejecución', type: 'date', v: (t) => t.fechaEjecucion, sm: false, html: (t) => `<input type="date" class="ctl sm" data-tk="${esc(t.id)}" data-f="fechaEjecucion" value="${t.fechaEjecucion !== null ? dayKey(t.fechaEjecucion) : ''}" aria-label="Fecha de ejecución">` },
      { key: 'pos', label: 'Posponer hasta', type: 'date', v: (t) => t.posponerHasta, hidden: true, html: (t) => `<input type="date" class="ctl sm" data-tk="${esc(t.id)}" data-f="posponerHasta" value="${t.posponerHasta !== null ? dayKey(t.posponerHasta) : ''}" aria-label="Posponer hasta">` },
      { key: 'coment', label: 'Comentario', type: 'text', v: (t) => t.comentario, sm: false, html: (t) => `<input class="ctl sm" data-tk="${esc(t.id)}" data-f="comentario" value="${esc(t.comentario)}" placeholder="—" aria-label="Comentario" style="width:150px">` },
      { key: 'descarte', label: 'Motivo de descarte', type: 'text', v: (t) => t.motivoDescarte, hidden: true },
    ],
  });

  body.querySelectorAll('[data-st]').forEach((b) => b.addEventListener('click', () => { vs.estado = b.dataset.st; app.render(); }));
  body.querySelector('#tbl').addEventListener('change', (e) => {
    const inp = e.target.closest('[data-tk]');
    if (!inp) return;
    const id = inp.dataset.tk, f = inp.dataset.f;
    let v = inp.value;
    if (f === 'fechaEjecucion' || f === 'posponerHasta') return app.setTask(id, { [f]: v ? keyToDay(v) : null }, { silent: true });
    if (f !== 'estado') return app.setTask(id, { [f]: v.trim() }, { silent: true });
    const patch = estadoPatch(v, all.find((t) => t.id === id), hoy);
    if (!patch) { inp.value = all.find((t) => t.id === id)?.estado || 'pendiente'; return; }
    app.setTask(id, patch);
  });
  body.querySelector('#bApply').addEventListener('click', () => {
    const ids = [...tableState('plan').sel];
    if (!ids.length) return toast('Selecciona tareas en la tabla');
    const patch = estadoPatch(body.querySelector('#bEstado').value, null, hoy);
    if (!patch) return;
    const resp = body.querySelector('#bResp').value.trim();
    if (resp) patch.responsable = resp;
    tableState('plan').sel.clear();
    app.setTask(ids, patch);
    toast(`${ids.length} tareas actualizadas`);
  });
}

function estadoPatch(estado, t, hoy) {
  const p = { estado };
  if (estado === 'ejecutada') p.fechaEjecucion = t?.fechaEjecucion ?? hoy;
  if (estado === 'pospuesta') {
    const v = prompt('¿Hasta qué fecha se pospone? (AAAA-MM-DD)', dayKey(hoy + 7));
    if (v === null) return null;
    const d = keyToDay(v.trim());
    p.posponerHasta = Number.isFinite(d) ? d : hoy + 7;
  }
  if (estado === 'descartada') {
    const v = prompt('Motivo del descarte', t?.motivoDescarte || '');
    if (v === null || !v.trim()) { toast('Para descartar hay que indicar el motivo'); return null; }
    p.motivoDescarte = v.trim();
  }
  return p;
}

function renderSeguimiento(app, body, all) {
  const c = app.ctx;
  const res = trackResults(app.rows, c, all);
  const fila = (h) => ({
    key: `r${h}`, label: `${h} días`, type: 'text', v: (r) => r.res[h].resultado || r.res[h].estado,
    html: (r) => { const x = r.res[h]; if (x.estado !== 'Evaluado') return `<span class="muted">Pendiente</span><span class="sub">faltan ${x.faltan} días de datos</span>`; const cls = x.resultado === 'Mejoró' ? 't-up' : x.resultado === 'Empeoró' ? 't-down' : 't-neu'; return `<span class="tag ${cls}">${x.resultado}</span><span class="sub">SKU ${x.varS === null ? '—' : varHtml(x.varS)} · cat. ${x.varC === null ? '—' : varHtml(x.varC)}${x.incompleto ? ' · antes incompleto' : ''}</span>`; },
  });
  body.innerHTML = `
    <div class="notice">Compara el SKU ${'antes y después'} de la fecha de ejecución (misma cantidad de días) contra el resto de su categoría en las mismas fechas. <b>Es una asociación, no prueba que la acción causó el resultado</b>: cambios de precio, quiebres o eventos también influyen y se advierten cuando se detectan.</div>
    ${res.length ? '' : '<div class="empty">Todavía no hay tareas ejecutadas con fecha. Marca tareas como «Ejecutada» en el plan; el seguimiento aparece al cargar pedidos posteriores a esa fecha.</div>'}
    <div id="tbl"></div>`;
  if (!res.length) return;
  renderTable(body.querySelector('#tbl'), {
    id: 'plan_seg', app, title: 'Resultados de acciones ejecutadas', exportName: 'seguimiento_plan', sheet: 'Seguimiento', rows: res, key: (r) => r.t.id, sku: (r) => r.t.sku,
    sort: { key: 'fecha', dir: 'desc' }, onRow: (r) => app.open(r.t.sku),
    columns: [
      { key: 'sku', label: 'SKU', type: 'sku', v: (r) => r.t.sku, fixed: true },
      { key: 'prod', label: 'Producto', type: 'text', v: (r) => r.t.prod, cls: 'wrap' },
      { key: 'accion', label: 'Acción', type: 'text', v: (r) => r.t.accion, cls: 'wrap' },
      { key: 'fecha', label: 'Ejecutada', type: 'date', v: (r) => r.t.fechaEjecucion },
      { key: 'resp', label: 'Responsable', type: 'text', v: (r) => r.t.responsable, hidden: true },
      fila(7), fila(14), fila(30),
      { key: 'imp7', label: 'Dif. venta 7 d', type: 'money', v: (r) => r.res[7].impacto ?? null, hidden: true },
      { key: 'imp30', label: 'Dif. venta 30 d', type: 'money', v: (r) => r.res[30].impacto ?? null, hidden: true },
      { key: 'margen', label: 'Margen antes → después (7 d)', type: 'text', v: (r) => (r.res[7].margenAntes !== null && r.res[7].margenAntes !== undefined ? `${fmtPct(r.res[7].margenAntes, 1)} → ${fmtPct(r.res[7].margenDespues, 1)}` : ''), hidden: true },
      { key: 'otros', label: 'Otros cambios', type: 'text', v: (r) => [7, 14, 30].map((h) => r.res[h].otrosCambios).filter(Boolean)[0] || '', cls: 'wrap' },
    ],
  });
}
