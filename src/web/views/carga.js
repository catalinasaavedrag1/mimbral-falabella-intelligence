// 17. Carga de datos y configuración: pedidos, auditoría y conciliación, centro de datos (17 fuentes con mapeo
// de columnas, vigencia y plantillas), reglas y pesos, reglas por categoría, fórmulas y limitaciones.
import { esc, fmtInt, fmtMoney, kpi, tabs, toast, dayLabel, info } from '../ui/dom.js';
import { EXTRA_TYPES, EXTRA_GRUPOS, templateHeaders, fieldLabel, staleness, DEFAULTS, CAT_RULE_KEYS, COMPONENTES, EJES, CAMPO_LABEL, ESTADO_GRUPO_LABEL, estadoGrupo } from '../../engine/index.js';

// Etiquetas de los parámetros editables (grupo → clave → texto).
const GRUPOS = {
  tendencias: ['Tendencias', {
    crecimiento: 'Variación mínima para crecimiento (0,25 = 25 %)', aceleracion: 'Variación de 7 días para crecimiento acelerado', decrecimiento: 'Variación máxima para decrecimiento (negativa)', abrupta: 'Caída de 7 días que es abrupta (negativa)',
    minUnidades: 'Unidades mínimas en el histórico para clasificar', minDias: 'Días con venta mínimos para clasificar', minVolumen: 'Unidades mínimas en alguno de los períodos', minDifUnidades: 'Diferencia mínima de unidades entre períodos',
    minEmergente: 'Unidades en la última semana para demanda emergente', diasSinVenta: 'Días sin ventas para «sin ventas recientes»', irregular: 'Variabilidad (CV) desde la cual la demanda es irregular', excluirAtipicos: 'Excluir días atípicos de tendencias y pronóstico (1 = sí, 0 = no)', coberturaMin: 'Fracción mínima de días válidos por período (0-1)',
  }],
  pronostico: ['Pronóstico', { minUnidades: 'Unidades mínimas para validar métodos' }],
  fbf: ['FBF', {
    minUnidadesDs: 'A: unidades por Dropshipping para comenzar FBF', minFrecuencia: 'A: fracción mínima de días con venta', participacionBaja: 'B: participación FBF bajo la cual aumentar', participacionObjetivo: 'Parte de la demanda que atendería FBF al comenzar',
    caidaFbf: 'C: caída de unidades FBF que sugiere reponer (negativa)', minPrevFbf: 'C: unidades FBF previas mínimas', diasSinFbf: 'C: días sin venta FBF con Dropshipping vendiendo', rotacionBaja: 'G/H: rotación FBF baja (u./día)',
    hibridaMin: 'I: participación FBF mínima para híbrida', hibridaMax: 'I: participación FBF máxima para híbrida', diasObjetivo: 'Cobertura objetivo (días)', diasMax: 'Cobertura máxima antes de reducir (días)', coberturaMin: 'Cobertura bajo la cual reponer (días)',
    leadTime: 'Tiempo de reposición (días)', frecuenciaEnvio: 'Frecuencia de envío (días)', diasSeguridad: 'Stock de seguridad (días)', diasReservaMimbral: 'Reserva para Dropshipping en Mimbral (días)',
  }],
  recuperacion: ['Recuperación de ventas', { minPrevias: 'Unidades previas mínimas', caida: 'Variación que es caída (negativa)', alza: 'Variación que es alza', minAlzaUnidades: 'Unidades mínimas de alza', minEmergente: 'Unidades para demanda emergente', cambioPrecio: 'Cambio de precio que se informa' }],
  canales: ['Canales', { minUnidades: 'Unidades mínimas para comparar', dominio: 'Participación dominante (0-1)', minExclusivo: 'Unidades para «sólo en un canal»', difPrecio: 'Diferencia de precio que se informa', divergencia: 'Crece en uno y cae en otro (fracción)' }],
  cancelaciones: ['Cancelaciones', { minCliente: 'Cancelaciones del cliente para revisar ficha (u.)', recurrente: 'Pedidos cancelados para «recurrente»' }],
  precios: ['Precios', { margenAlerta: 'Alerta de margen bajo (0,2 = 20 %)', margenMin: 'Margen mínimo del precio mínimo rentable', margenObjetivo: 'Margen sobre el cual no se propone subir', difCompetencia: 'Diferencia con la competencia que se informa' }],
  publicidad: ['Publicidad', { roasMin: 'ROAS mínimo' }],
  rentabilidad: ['Rentabilidad', { costoCapitalMensual: 'Costo de capital mensual del inventario' }],
  prioridad: ['Prioridad', { alta: 'Puntaje mínimo prioridad alta', media: 'Puntaje mínimo prioridad media' }],
};

export function render(app, el) {
  const vs = (app.vs.carga ||= { tab: 'pedidos' });
  if (app.pendingMap) vs.tab = 'extras';
  const st = staleness(app.extras);
  const vencidas = Object.values(st).filter((x) => x.vencida).length;
  el.innerHTML = `
    <div class="head"><h1>Carga de datos y configuración</h1><span class="per">${app.rows.length ? `${esc(app.origen)} · ${fmtInt(app.rows.length)} líneas` : 'Sin datos'}</span></div>
    ${tabs([{ key: 'pedidos', label: 'Pedidos' }, { key: 'auditoria', label: 'Auditoría y conciliación' }, { key: 'extras', label: 'Centro de datos', count: `${Object.keys(app.extras).length}/${Object.keys(EXTRA_TYPES).length}${vencidas ? ` · ${vencidas} vencidas` : ''}` }, { key: 'params', label: 'Reglas y pesos' }, { key: 'cat', label: 'Reglas por categoría', count: Object.keys(app.ctx?.reglas.porCategoria || {}).length || undefined }, { key: 'formulas', label: 'Fórmulas y limitaciones' }], vs.tab, 'data-tab')}
    <div id="body"></div>`;
  const body = el.querySelector('#body');
  el.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => { vs.tab = b.dataset.tab; app.render(); }));
  if (vs.tab === 'pedidos') renderPedidos(app, body, vs);
  else if (vs.tab === 'auditoria') body.innerHTML = app.audit ? auditHtml(app, app.audit) : '<div class="empty">Carga un archivo de pedidos.</div>';
  else if (vs.tab === 'extras') renderExtras(app, body, st);
  else if (vs.tab === 'params') renderParams(app, body);
  else if (vs.tab === 'cat') renderCatRules(app, body);
  else body.innerHTML = formulasHtml(app);
}

function renderPedidos(app, body, vs) {
  const a = app.audit;
  body.innerHTML = `
    <div class="drop" id="drop" tabindex="0" role="button" aria-label="Elegir uno o varios Excel de pedidos"><b>Arrastra aquí uno o varios Excel de pedidos</b> o haz clic para elegirlos<br><span class="small muted">Exports de pedidos de Falabella Seller Center (.xlsx, .xls o .csv), por ejemplo uno por mes. Si una línea (Item id) está en más de un archivo, se cuenta una vez con el estado del archivo más reciente.</span></div>
    <input type="file" id="file" accept=".xlsx,.xls,.csv,.xlsm" multiple hidden>
    <div class="chips" style="margin-top:8px"><span class="lbl">Al cargar</span>
      <label class="chip${(vs.modo || 'reemplazar') === 'reemplazar' ? ' on' : ''}"><input type="radio" name="modo" value="reemplazar" hidden ${(vs.modo || 'reemplazar') === 'reemplazar' ? 'checked' : ''}>Reemplazar los datos actuales</label>
      <label class="chip${vs.modo === 'combinar' ? ' on' : ''}"><input type="radio" name="modo" value="combinar" hidden ${vs.modo === 'combinar' ? 'checked' : ''}>Agregar a los datos actuales</label>
    </div>
    ${app.lastError ? `<div class="notice warn">${esc(app.lastError)}</div>` : ''}
    <div class="notice info">El archivo se procesa en este navegador y se guarda sólo aquí (IndexedDB). Al leerlo se descartan nombres, RUT, direcciones, teléfonos, correos y códigos de seguimiento de los clientes: la app nunca los guarda ni los muestra.</div>
    ${app.rows.length ? `
      <div class="kpis k4">
        ${kpi('Líneas válidas', fmtInt(app.rows.length), `${fmtInt(a?.skus || 0)} SKU · ${fmtInt(a?.ordenes || 0)} órdenes`)}
        ${kpi('Período', a?.rango ? `${dayLabel(a.rango.desde)} → ${dayLabel(a.rango.hasta)}` : '—', a?.rango ? `${a.rango.dias} días` : '')}
        ${kpi('Precio pagado total', fmtMoney(a?.totales?.precioPagado), 'todas las líneas y estados')}
        ${kpi('Archivos', fmtInt(app.archivos.length), a?.combinacion?.repetidas ? `${fmtInt(a.combinacion.repetidas)} líneas repetidas entre archivos` : app.archivos.length === 1 ? esc(app.archivos[0].nombre) : '')}
      </div>
      ${archivosHtml(app)}
      <div class="chips">
        <button class="btn" id="goAudit">Ver auditoría y conciliación</button>
        ${app.origen.includes('navegador') ? `<button class="btn" id="clearData">${app.embedded() ? 'Volver a los datos incluidos en el archivo' : 'Borrar datos de este navegador'}</button>` : ''}
      </div>` : ''}`;
  const file = body.querySelector('#file'), drop = body.querySelector('#drop');
  const modo = () => body.querySelector('input[name=modo]:checked')?.value || 'reemplazar';
  const done = async (fs) => { if (fs?.length && await app.loadOrders([...fs], modo())) { vs.tab = 'auditoria'; app.render(); } };
  body.querySelectorAll('input[name=modo]').forEach((r) => r.addEventListener('change', () => { vs.modo = r.value; app.render(); }));
  drop.addEventListener('click', () => file.click());
  drop.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); file.click(); } });
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', async (e) => { e.preventDefault(); drop.classList.remove('over'); await done(e.dataTransfer.files); });
  file.addEventListener('change', async () => { await done(file.files); file.value = ''; });
  body.querySelector('#goAudit')?.addEventListener('click', () => { vs.tab = 'auditoria'; app.render(); });
  body.querySelector('#clearData')?.addEventListener('click', () => app.clearBrowserData());
}

// Archivos de pedidos cargados, su período y los días que ninguno cubre.
function archivosHtml(app) {
  const ar = app.archivos || [];
  if (!ar.length) return '';
  const c = app.ctx;
  const huecos = c?.huecos || [];
  const per = (r) => (r ? `${dayLabel(r.desde)} → ${dayLabel(r.hasta)}` : '—');
  const filas = ar.map((x) => `<tr><td>${esc(x.nombre)}</td><td>${per(x.rango)}</td><td class="num">${fmtInt(x.filas)}</td><td class="num">${x.nuevas === undefined ? '—' : fmtInt(x.nuevas)}</td><td class="num">${x.actualizadas === undefined ? '—' : fmtInt(x.actualizadas)}</td><td class="num">${new Date(x.fecha).toLocaleDateString('es-CL')}</td></tr>`).join('');
  return `<section style="margin-top:8px"><h2 style="margin-bottom:6px">Archivos de pedidos</h2>
    <div class="tbl-scroll"><table class="mini" id="tblArchivos"><thead><tr><th>Archivo</th><th>Período</th><th class="num">Líneas</th><th class="num" title="Item id que no estaban en los archivos anteriores">Nuevas</th><th class="num" title="Item id que ya estaban: se reemplazan por la versión de este archivo">Repetidas</th><th class="num">Cargado</th></tr></thead><tbody>${filas}</tbody></table></div>
    ${huecos.length ? `<div class="notice warn">Sin datos entre archivos: ${huecos.map((h) => (h.desde === h.hasta ? dayLabel(h.desde) : `${dayLabel(h.desde)} → ${dayLabel(h.hasta)}`)).join(', ')}. Esos días no se usan para tendencias ni pronósticos; carga el export de esas fechas para completarlos.</div>` : ar.length > 1 ? '<div class="small muted" style="margin-top:4px">Los archivos cubren el período sin días faltantes.</div>' : ''}
  </section>`;
}

// ---------------- Centro de datos ----------------
function renderExtras(app, body, st) {
  const c = app.ctx;
  const pm = app.pendingMap;
  const card = (k, t) => {
    const e = app.extras[k];
    const cr = c?.ex?.cargados?.[k];
    const s = st[k];
    const n = e ? (e.filas ? e.filas.length : Object.keys(e.registros || {}).length) : 0;
    return `<div class="extra"><div class="h"><b>${esc(t.label)}</b>${e ? (s?.vencida ? '<span class="tag hip">desactualizado</span>' : '<span class="tag conf">cargado</span>') : ''}</div>
      <div class="u">${esc(t.uso)} · vigencia sugerida ${t.vigencia} días</div>
      <div class="st${e ? (s?.vencida ? ' old' : ' ok') : ''}">${e ? `${esc(e.archivo)} · ${new Date(e.fecha).toLocaleDateString('es-CL')} (hace ${s?.dias ?? 0} días) · ${fmtInt(n)} ${e.filas ? 'filas' : 'registros'}${cr && !t.sinSku ? ` · ${fmtInt(cr.cruzados)} cruzados con pedidos` : ''}` : 'Sin archivo'}</div>
      ${e?.mapeo ? `<div class="small muted" style="margin-bottom:6px">Columnas: ${Object.entries(e.mapeo).map(([f, h]) => `${esc(fieldLabel(k, f))} ← «${esc(h)}»`).join(' · ')}${e.sinSku ? ` · ${fmtInt(e.sinSku)} filas sin SKU omitidas` : ''}</div>` : ''}
      <div class="acts"><button class="btn sm" data-up="${k}">${e ? 'Reemplazar' : 'Cargar'}</button><button class="btn sm" data-tpl="${k}">Plantilla</button>${e ? `<button class="btn link sm" data-rm="${k}">Quitar</button>` : ''}${app.mapeos[k] ? `<button class="btn link sm" data-forget="${k}" title="Las próximas cargas vuelven a reconocer columnas automáticamente">Olvidar mapeo</button>` : ''}</div></div>`;
  };
  body.innerHTML = `
    ${pm ? mapperHtml(pm) : ''}
    <div class="notice">Fuentes opcionales que se cruzan con los pedidos por <b>SKU del vendedor</b> (o SKU de Falabella). Cada una habilita recomendaciones concretas; sin ellas, las recomendaciones que dependen de esos datos quedan como «candidato». Descarga la plantilla para ver las columnas; los nombres admiten variantes y, si no se reconocen, puedes elegirlas a mano (el mapeo se recuerda).</div>
    ${EXTRA_GRUPOS.map((g) => `<div class="sec-t"><h2>${esc(g)}</h2></div><div class="extras">${Object.entries(EXTRA_TYPES).filter(([, t]) => t.grupo === g).map(([k, t]) => card(k, t)).join('')}</div>`).join('')}
    <input type="file" id="xfile" accept=".xlsx,.xls,.csv" hidden>`;
  const xf = body.querySelector('#xfile');
  let tipo = null;
  body.querySelectorAll('[data-up]').forEach((b) => b.addEventListener('click', () => { tipo = b.dataset.up; xf.click(); }));
  xf.addEventListener('change', async () => { const f = xf.files[0]; if (f && tipo) await app.loadExtra(tipo, f); xf.value = ''; });
  body.querySelectorAll('[data-rm]').forEach((b) => b.addEventListener('click', () => app.removeExtra(b.dataset.rm)));
  body.querySelectorAll('[data-forget]').forEach((b) => b.addEventListener('click', () => app.forgetMapping(b.dataset.forget)));
  body.querySelectorAll('[data-tpl]').forEach((b) => b.addEventListener('click', () => {
    const XLSX = globalThis.XLSX;
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([templateHeaders(b.dataset.tpl)]), 'Plantilla');
    const t = EXTRA_TYPES[b.dataset.tpl];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Fuente', t.label], ['Uso', t.uso], ['Vigencia sugerida (días)', t.vigencia], ['Clave', t.sinSku ? 'Sin SKU (por fecha)' : 'SKU del vendedor o SKU de Falabella'], [], ['Columna', 'Nombres aceptados'], ...Object.entries(t.cols).map(([f, al]) => [fieldLabel(b.dataset.tpl, f), al.join(', ')])]), 'Instrucciones');
    XLSX.writeFile(wb, `plantilla_${b.dataset.tpl}.xlsx`);
  }));
  if (pm) {
    body.querySelector('#mapCancel').addEventListener('click', () => { app.pendingMap = null; app.render(); });
    body.querySelector('#mapOk').addEventListener('click', async () => {
      const mapeo = {};
      for (const s of body.querySelectorAll('#mapper select')) if (s.value) mapeo[s.name] = s.value;
      await app.loadExtra(pm.tipo, pm.file, mapeo);
    });
  }
}

function mapperHtml(pm) {
  const t = EXTRA_TYPES[pm.tipo];
  const req = new Set([...(t.req || []), ...(t.reqAny || []).flat()]);
  return `<div class="mapper" id="mapper"><b>Elige las columnas de «${esc(t.label)}»</b> <span class="small muted">(${esc(pm.file.name)})</span>
    <div class="small" style="margin-top:3px">${esc(pm.msg)} Indica qué columna del archivo corresponde a cada dato; el mapeo se guarda para las próximas cargas de esta fuente.</div>
    <div class="grid">${Object.keys(t.cols).map((f) => `<label>${esc(fieldLabel(pm.tipo, f))}${req.has(f) || (!t.sinSku && (f === 'sku')) ? ' *' : ''}<select class="ctl" name="${f}"><option value="">—</option>${pm.headers.map((h) => `<option>${esc(h)}</option>`).join('')}</select></label>`).join('')}</div>
    <div class="small muted">* Obligatorio (SKU del vendedor o SKU de Falabella${t.req?.length ? `, y ${t.req.map((f) => fieldLabel(pm.tipo, f)).join(', ')}` : ''}).</div>
    <div class="chips" style="margin-top:6px"><button class="btn primary" id="mapOk">Cargar con estas columnas</button><button class="btn link" id="mapCancel">Cancelar</button></div></div>`;
}

// ---------------- Reglas y pesos ----------------
function renderParams(app, body) {
  const r = app.ctx?.reglas || DEFAULTS;
  const fld = (name, label, v) => `<label>${esc(label)}<input class="ctl" name="${name}" value="${v}" inputmode="decimal"></label>`;
  body.innerHTML = `
    <div class="notice">Los umbrales sólo deciden cuándo un hecho de los datos se convierte en recomendación y cuánto pesa cada variable; no cambian los datos. Se guardan en este navegador. Fracciones: 0,25 = 25 %.</div>
    <form id="pform" onsubmit="return false">
      ${Object.entries(GRUPOS).map(([g, [titulo, campos]]) => `<h3 class="sec-t">${esc(titulo)}</h3><div class="params">${Object.entries(campos).map(([k, l]) => fld(`${g}.${k}`, l, r[g][k])).join('')}${g === 'prioridad' ? fld('atipico', 'Día atípico: múltiplo de la mediana diaria', r.atipico) : ''}</div>`).join('')}
      <h3 class="sec-t">Pesos de los puntajes</h3>
      ${info('Cómo se usan los pesos', 'Cada eje es un promedio ponderado de sus componentes (0–1) con datos; un componente sin datos no cuenta como cero. Un peso 0 lo desactiva. Los pesos no necesitan sumar 100.')}
      ${Object.entries(r.pesos).map(([eje, comps]) => `<div class="small" style="margin:6px 0 2px"><b>${esc(EJES[eje] || eje)}</b></div><div class="params">${Object.entries(comps).map(([k, w]) => fld(`pesos.${eje}.${k}`, COMPONENTES[k] || k, w)).join('')}</div>`).join('')}
    </form>
    <div class="chips" style="margin-top:10px"><button class="btn primary" id="psave">Guardar y recalcular</button><button class="btn" id="preset">Restablecer valores por defecto</button><button class="btn" id="pexport">Exportar reglas</button></div>`;
  body.querySelector('#psave').addEventListener('click', () => {
    const out = {};
    for (const inp of body.querySelectorAll('#pform input')) {
      const v = Number(String(inp.value).trim().replace(',', '.'));
      if (!Number.isFinite(v)) { toast(`Valor inválido: ${inp.closest('label').textContent.trim()}`); inp.focus(); return; }
      const path = inp.name.split('.');
      let o = out;
      for (let i = 0; i < path.length - 1; i++) o = o[path[i]] ||= {};
      o[path[path.length - 1]] = v;
    }
    app.saveRules({ ...out, porCategoria: app.reglas.porCategoria || {} });
    toast('Reglas guardadas');
  });
  body.querySelector('#preset').addEventListener('click', () => { if (confirm('¿Restablecer todas las reglas y pesos? Las reglas por categoría se conservan.')) { app.saveRules({ porCategoria: app.reglas.porCategoria || {} }); toast('Reglas restablecidas'); } });
  body.querySelector('#pexport').addEventListener('click', () => {
    const XLSX = globalThis.XLSX, aoa = [['Grupo', 'Parámetro', 'Valor', 'Por defecto']];
    for (const [g, [titulo, campos]] of Object.entries(GRUPOS)) for (const [k, l] of Object.entries(campos)) aoa.push([titulo, l, r[g][k], DEFAULTS[g][k]]);
    for (const [eje, comps] of Object.entries(r.pesos)) for (const [k, w] of Object.entries(comps)) aoa.push([`Pesos · ${EJES[eje]}`, COMPONENTES[k] || k, w, DEFAULTS.pesos[eje][k]]);
    for (const [cat, o] of Object.entries(r.porCategoria || {})) for (const [k, v] of Object.entries(o)) aoa.push([`Categoría · ${cat}`, CAT_RULE_KEYS[k], v, '']);
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), 'Reglas'); XLSX.writeFile(wb, 'MFI_reglas.xlsx');
  });
}

// ---------------- Reglas por categoría ----------------
function renderCatRules(app, body) {
  const c = app.ctx;
  if (!c) { body.innerHTML = '<div class="empty">Carga un archivo de pedidos para ver sus categorías.</div>'; return; }
  const r = c.reglas, pc = r.porCategoria || {};
  const global = { ...r.fbf, margenMin: r.precios.margenMin };
  body.innerHTML = `
    <div class="notice">Excepciones por categoría para FBF y precios (por ejemplo, cobertura más corta en productos de temporada). Deja vacío para usar el valor general (en gris).</div>
    <div class="tbl-wrap"><div class="tbl-scroll"><table class="t" id="catRules"><thead><tr><th class="nosort">Categoría</th>${Object.values(CAT_RULE_KEYS).map((l) => `<th class="num nosort">${esc(l)}</th>`).join('')}</tr></thead><tbody>
      ${c.categorias.map((cat) => `<tr><td>${esc(cat)}</td>${Object.keys(CAT_RULE_KEYS).map((k) => `<td class="num"><input class="ctl sm" style="width:70px" data-cat="${esc(cat)}" data-k="${k}" value="${pc[cat]?.[k] ?? ''}" placeholder="${global[k]}" inputmode="decimal" aria-label="${esc(cat)}: ${esc(CAT_RULE_KEYS[k])}"></td>`).join('')}</tr>`).join('')}
    </tbody></table></div></div>
    <div class="chips" style="margin-top:8px"><button class="btn primary" id="csave">Guardar y recalcular</button>${Object.keys(pc).length ? '<button class="btn link" id="cclear">Quitar todas las excepciones</button>' : ''}</div>`;
  body.querySelector('#csave').addEventListener('click', () => {
    const out = {};
    for (const inp of body.querySelectorAll('#catRules input')) {
      const v = String(inp.value).trim().replace(',', '.');
      if (v === '') continue;
      const n = Number(v);
      if (!Number.isFinite(n)) { toast(`Valor inválido en ${inp.dataset.cat}`); inp.focus(); return; }
      (out[inp.dataset.cat] ||= {})[inp.dataset.k] = n;
    }
    app.saveRules({ ...app.reglas, porCategoria: out });
    toast(`Reglas por categoría guardadas (${Object.keys(out).length})`);
  });
  body.querySelector('#cclear')?.addEventListener('click', () => { app.saveRules({ ...app.reglas, porCategoria: {} }); toast('Excepciones por categoría borradas'); });
}

function auditHtml(app, a) {
  const estados = Object.entries(a.conteos.estado).sort((x, y) => y[1] - x[1]);
  const totLineas = estados.reduce((s, [, n]) => s + n, 0);
  const totMonto = Object.values(a.montos.estado).reduce((s, x) => s + x, 0);
  const grupoSum = {};
  for (const [e, n] of estados) { const g = estadoGrupo(e); grupoSum[g] ||= { n: 0, m: 0 }; grupoSum[g].n += n; grupoSum[g].m += a.montos.estado[e] || 0; }
  const neta = (grupoSum.entregada?.m || 0) + (grupoSum.en_proceso?.m || 0);
  const c = app.ctx;
  const cuadra = c ? Math.round(c.T.m) === Math.round(neta) && !Object.keys(app.ui.filtros).length && c.base === 'neta' : null;
  const tbl = (head, rows) => `<div class="tbl-scroll"><table class="mini"><thead><tr>${head.map((h, i) => `<th class="${i ? 'num' : ''}">${h}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((x, i) => `<td class="${i ? 'num' : ''}">${x}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  const cnt = (o) => Object.entries(o).sort((x, y) => y[1] - x[1]).map(([k, n]) => [esc(k), fmtInt(n)]);
  const porArchivo = a.porArchivo?.length > 1 ? `<section id="porArchivo" style="margin-bottom:10px"><h2 style="margin-bottom:6px">Por archivo</h2>${tbl(['Archivo', 'Hoja · encabezado', 'Período', 'Filas leídas', 'Líneas válidas', 'Repetidas dentro del archivo', 'Precio pagado'], [
    ...a.porArchivo.map((x) => [esc(x.nombre), `${esc(x.hoja || '—')} · ${x.filaEncabezado ?? '—'}`, x.rango ? `${dayLabel(x.rango.desde)} → ${dayLabel(x.rango.hasta)}` : '—', fmtInt(x.filasLeidas), fmtInt(x.filasValidas), fmtInt(x.duplicadosItemId), x.precioPagado === null ? '—' : fmtMoney(x.precioPagado)]),
    ['<b>Total de los archivos</b>', '', '', `<b>${fmtInt(a.filasLeidas)}</b>`, `<b>${fmtInt(a.filasValidas)}</b>`, `<b>${fmtInt(a.duplicadosItemId)}</b>`, `<b>${fmtMoney(a.porArchivo.reduce((x, f) => x + (f.precioPagado || 0), 0))}</b>`],
  ])}<div class="small muted" style="margin-top:4px">${a.combinacion?.repetidas ? `${fmtInt(a.combinacion.repetidas)} líneas estaban en más de un archivo: se cuentan una vez (gana el archivo más reciente).` : 'Ninguna línea se repite entre archivos.'} La conciliación de abajo es sobre las líneas combinadas.</div>${(app.ctx?.huecos || []).length ? `<div class="notice warn">Sin datos entre archivos: ${app.ctx.huecos.map((h) => (h.desde === h.hasta ? dayLabel(h.desde) : `${dayLabel(h.desde)} → ${dayLabel(h.hasta)}`)).join(', ')}.</div>` : ''}</section>` : '';
  return `${app.lastError ? `<div class="notice warn">${esc(app.lastError)}</div>` : ''}${porArchivo}
    <div class="grid2">
      <section>
        <h2 style="margin-bottom:6px">Conciliación con el Excel</h2>
        ${tbl(['Estado en el Excel', 'Grupo', 'Líneas', 'Precio pagado'], [...estados.map(([e, n]) => [esc(e), ESTADO_GRUPO_LABEL[estadoGrupo(e)], fmtInt(n), fmtMoney(a.montos.estado[e])]), ['<b>Total</b>', '', `<b>${fmtInt(totLineas)}</b>`, `<b>${fmtMoney(totMonto)}</b>`]])}
        <div style="margin-top:6px">${tbl(['Base', 'Líneas', 'Monto'], [
          ['Venta neta (entregadas + en proceso)', fmtInt((grupoSum.entregada?.n || 0) + (grupoSum.en_proceso?.n || 0)), fmtMoney(neta)],
          ['Sólo entregadas', fmtInt(grupoSum.entregada?.n || 0), fmtMoney(grupoSum.entregada?.m || 0)],
          ['Canceladas', fmtInt(grupoSum.cancelada?.n || 0), fmtMoney(grupoSum.cancelada?.m || 0)],
          ['Devoluciones', fmtInt(grupoSum.devolucion?.n || 0), fmtMoney(grupoSum.devolucion?.m || 0)],
        ])}</div>
        <div class="small ${cuadra === false ? '' : 'muted'}" style="margin-top:6px">${cuadra === null ? '' : cuadra ? (a.combinacion ? `✓ La venta neta de la app sin filtros coincide con la suma de los ${a.combinacion.archivos} Excel combinados (cada Item id una vez).` : '✓ La venta neta de la app sin filtros coincide con la suma del Excel.') : 'Con filtros activos o con otra base de venta, la app muestra un subconjunto: quita los filtros para comparar con el total.'}</div>
        <div style="margin-top:8px">${tbl([a.combinacion ? 'Totales combinados' : 'Totales del archivo', 'Valor'], [
          ['Líneas (unidades)', fmtInt(a.totales.lineas)], ['Precio unitario (antes de cupón)', fmtMoney(a.totales.precioUnitario)], ['Cupones y descuentos', fmtMoney(a.totales.descuento)],
          ['Precio pagado', fmtMoney(a.totales.precioPagado)], ['Costo de envío cobrado (no se suma a la venta)', fmtMoney(a.totales.costoEnvio)],
        ])}</div>
      </section>
      <section>
        <h2 style="margin-bottom:6px">Calidad y estructura</h2>
        ${tbl(['Control', 'Resultado'], [
          ['Hoja · fila de encabezados', `${esc(a.hoja || '—')} · ${a.filaEncabezado}`],
          ['Filas leídas · válidas', `${fmtInt(a.filasLeidas)} · ${fmtInt(a.filasValidas)}`],
          ['Líneas repetidas (mismo Item id) omitidas', fmtInt(a.duplicadosItemId)],
          ['Órdenes con varias líneas (legítimas, no se eliminan)', fmtInt(a.ordenesMultilinea)],
          ['Descartadas sin SKU · sin fecha · sin precio', `${a.descartadas.sinSku} · ${a.descartadas.sinFecha} · ${a.descartadas.sinPrecio}`],
          ['SKU distintos · con cero inicial (conservado)', `${fmtInt(a.skus)} · ${fmtInt(a.skuConCero)}`],
          ['Primer pedido · último pedido', a.rango ? `${dayLabel(a.rango.desde, true)} ${String(Math.floor(a.rango.primeraHora / 60)).padStart(2, '0')}:${String(a.rango.primeraHora % 60).padStart(2, '0')} · ${dayLabel(a.rango.hasta, true)} ${String(Math.floor(a.rango.ultimaHora / 60)).padStart(2, '0')}:${String(a.rango.ultimaHora % 60).padStart(2, '0')}` : '—'],
          ['Días parciales excluidos de tendencias', c?.parciales?.length ? c.parciales.map((d) => dayLabel(d)).join(', ') : 'ninguno'],
          ['Monedas', esc(a.monedas.join(', ') || '—')],
          ...(a.combinacion ? [['Archivos combinados', fmtInt(a.combinacion.archivos)], ['Líneas en los archivos · combinadas', `${fmtInt(a.combinacion.lineasArchivos)} · ${fmtInt(a.combinacion.total)}`], ['Líneas repetidas entre archivos (mismo Item id, se cuentan una vez)', fmtInt(a.combinacion.repetidas ?? a.combinacion.reemplazadas ?? 0)]] : []),
        ])}
        ${a.notaUnidades ? `<div class="small muted" style="margin-top:4px">${esc(a.notaUnidades)}</div>` : ''}
        ${(a.advertencias || []).map((w) => `<div class="notice warn">${esc(w)}</div>`).join('')}
        <div class="grid2" style="margin-top:8px">
          <div>${tbl(['Canal', 'Líneas'], cnt(a.conteos.canal))}</div>
          <div>${tbl(['Modelo logístico', 'Líneas'], cnt(a.conteos.modelo))}</div>
          <div>${tbl(['Modalidad', 'Líneas'], cnt(a.conteos.modalidad))}</div>
          <div>${tbl(['Operador', 'Líneas'], cnt(a.conteos.operador))}</div>
        </div>
        <div style="margin-top:8px">${tbl(['Motivo de cancelación (todas las líneas)', 'Líneas'], cnt(a.conteos.motivo))}</div>
      </section>
    </div>
    <section style="margin-top:10px">
      <h2 style="margin-bottom:6px">Columnas</h2>
      <div class="small"><b>Usadas (${a.columnas.reconocidas.length})</b>: ${a.columnas.reconocidas.map((r) => `${esc(r.columna)}`).join(' · ')}</div>
      ${a.columnas.faltantesOpcionales.length ? `<div class="small" style="margin-top:4px"><b>Opcionales no encontradas</b>: ${a.columnas.faltantesOpcionales.map(esc).join(' · ')}</div>` : ''}
      <div class="small" style="margin-top:4px"><b>Datos personales descartados al leer (${a.columnas.personales.length})</b>: ${a.columnas.personales.map(esc).join(' · ')}</div>
      <div class="small muted" style="margin-top:4px"><b>Otras columnas no usadas (${a.columnas.noUsadas.length})</b>: ${a.columnas.noUsadas.map(esc).join(' · ')}</div>
    </section>`;
}

function formulasHtml(app) {
  const notes = app.dataNotes();
  const r = app.ctx?.reglas || DEFAULTS;
  return `<div class="grid2">
    <section><h2 style="margin-bottom:6px">Fórmulas</h2><ul class="small">
      <li><b>Unidad</b>: cada línea del export (Item id único). <b>Venta $</b> = Σ «Precio pagado» (precio unitario − cupón); el costo de envío no se suma. <b>Venta neta</b> = Entregadas + Enviados + Listo para despachar + Pendientes.</li>
      <li><b>Varios archivos</b>: se combinan por Item id; una línea repetida entre archivos se cuenta una vez, con la versión del archivo más reciente. Los días que ningún archivo cubre son días sin datos (no sin ventas) y no se usan para medir demanda.</li>
      <li><b>Canal</b>: «Origen del pedido». <b>Modelo</b>: «Tipo de envio» (Dropshipping / FBF). <b>Modalidad</b>: «Tipo de proveedor de envio» (Regular, Click &amp; Collect, Next Day, Same Day).</li>
      <li><b>Días válidos</b>: se excluyen los días parciales del corte del export, los días sin archivo, los días atípicos (&gt; ${r.atipico}× la mediana diaria), los eventos del calendario y, por SKU, los días con quiebre (cancelación por falta de stock sin ventas, o stock 0 en el histórico).</li>
      <li><b>Variación por horizonte</b> (3, 7, 14, 21, 30, 60, 90 días, los que el archivo permite) = (venta diaria actual − anterior) / anterior, con venta diaria = unidades / días válidos del período.</li>
      <li><b>Tendencias</b>: 11 clases según magnitud (umbrales), volumen (≥ ${r.tendencias.minVolumen} u.), diferencia mínima (${r.tendencias.minDifUnidades} u.), frecuencia y persistencia (bloques semanales). Detalle en Demanda y tendencias.</li>
      <li><b>Pronóstico</b>: promedio móvil 7/14, suavizamiento exponencial, Croston-SBA y Holt amortiguado; el método por familia se elige por menor error (WAPE) en los últimos 7 días válidos. Rango = ± error (mín. 15 %, máx. 90 %).</li>
      <li><b>FBF</b>: demanda FBF proyectada; con inventario, posición = disponible + tránsito; cobertura = posición / demanda; objetivo = demanda × (reposición + frecuencia + seguridad); sugerido = mín.(objetivo − posición, stock SAP − reserva para Dropshipping).</li>
      <li><b>Puntajes</b> (0–100) por eje = Σ peso × componente / Σ pesos con datos × √(fracción de peso con datos). Prioridad = mayor puntaje entre los ejes con recomendaciones (alta ≥ ${r.prioridad.alta}, media ≥ ${r.prioridad.media}). Impacto por SKU = el mayor de sus recomendaciones.</li>
      <li><b>Margen de contribución</b> = (precio pagado − costo − comisión − logística − preparación) / precio pagado. <b>Precio mínimo rentable</b> = (costo + logística + preparación) / (1 − comisión − margen mínimo).</li>
      <li><b>ABC</b>: A hasta 80 % acumulado de la venta, B hasta 95 %. <b>XYZ</b>: CV de la venta diaria (X ≤ 1, Y ≤ 2). <b>Tasa de cancelación</b> = canceladas / (vendidas + canceladas).</li>
      <li><b>Seguimiento</b>: SKU antes vs después de la ejecución (misma cantidad de días) menos la variación del resto de su categoría; no prueba causalidad.</li>
    </ul></section>
    <section><h2 style="margin-bottom:6px">Limitaciones de los datos</h2><ul class="small">${notes.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
      <h2 style="margin:10px 0 6px">Columnas que el formato debe traer</h2>
      <div class="small">Obligatorias: ${['sku', 'fecha', 'estado', 'producto', 'precioPagado'].map((k) => esc(CAMPO_LABEL[k])).join(', ')}. Recomendadas: ${['itemId', 'origen', 'modelo', 'modalidad', 'precioUnitario', 'descuento', 'motivo', 'ordenId', 'skuFala', 'region', 'comuna'].map((k) => esc(CAMPO_LABEL[k])).join(', ')}.</div>
    </section></div>`;
}
