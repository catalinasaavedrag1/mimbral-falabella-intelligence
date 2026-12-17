// 9. Carga de datos: nuevo Excel de pedidos, auditoría y conciliación, archivos complementarios,
// parámetros de las reglas y fórmulas.
import { esc, fmtInt, fmtMoney, fmtPct, kpi, tabs, toast, dayLabel } from '../ui/dom.js';
import { EXTRA_TYPES, templateHeaders, DEFAULTS, CAMPO_LABEL, ESTADO_GRUPO_LABEL, estadoGrupo } from '../../engine/index.js';

const PARAMS = [
  ['fbf', 'minUnidadesDs', 'FBF: unidades Dropshipping mínimas para proponer FBF'],
  ['fbf', 'participacionBaja', 'FBF: participación bajo la cual aumentar (0-1)'],
  ['fbf', 'caidaFbf', 'FBF: caída que sugiere reponer (ej. -0,5)'],
  ['fbf', 'minPrevFbf', 'FBF: unidades previas mínimas para medir la caída'],
  ['fbf', 'diasSinFbf', 'FBF: días sin venta FBF (con Dropshipping vendiendo)'],
  ['fbf', 'rotacionBaja', 'FBF: rotación baja (u./día)'],
  ['fbf', 'diasObjetivo', 'FBF: días de cobertura objetivo (con inventario)'],
  ['fbf', 'coberturaMin', 'FBF: cobertura mínima antes de reponer (días)'],
  ['recuperacion', 'minPrevias', 'Recuperación: unidades previas mínimas'],
  ['recuperacion', 'caida', 'Recuperación: variación que es caída (ej. -0,3)'],
  ['recuperacion', 'alza', 'Recuperación: variación que es alza (ej. 0,3)'],
  ['recuperacion', 'minAlzaUnidades', 'Recuperación: unidades mínimas de alza'],
  ['recuperacion', 'minEmergente', 'Recuperación: unidades para demanda emergente'],
  ['recuperacion', 'cambioPrecio', 'Recuperación: cambio de precio que se informa'],
  ['canales', 'minUnidades', 'Canales: unidades mínimas para comparar'],
  ['canales', 'dominio', 'Canales: participación dominante (0-1)'],
  ['canales', 'minExclusivo', 'Canales: unidades para «sólo en un canal»'],
  ['canales', 'difPrecio', 'Canales: diferencia de precio a informar'],
  ['canales', 'divergencia', 'Canales: crece en uno y cae en otro'],
  ['cancelaciones', 'minCliente', 'Cancelaciones del cliente para revisar ficha'],
  ['prioridad', 'alta', 'Puntaje mínimo prioridad alta'],
  ['prioridad', 'media', 'Puntaje mínimo prioridad media'],
];

export function render(app, el) {
  const vs = (app.vs.carga ||= { tab: 'pedidos' });
  const a = app.audit;
  el.innerHTML = `
    <div class="head"><h1>Carga de datos</h1><span class="per">${app.rows.length ? `${esc(app.origen)} · ${fmtInt(app.rows.length)} líneas` : 'Sin datos'}</span></div>
    ${tabs([{ key: 'pedidos', label: 'Pedidos' }, { key: 'auditoria', label: 'Auditoría y conciliación' }, { key: 'extras', label: 'Archivos complementarios', count: Object.keys(app.extras).length }, { key: 'params', label: 'Parámetros' }, { key: 'formulas', label: 'Fórmulas y limitaciones' }], vs.tab, 'data-tab')}
    <div id="body"></div>`;
  const body = el.querySelector('#body');
  el.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => { vs.tab = b.dataset.tab; app.render(); }));

  if (vs.tab === 'pedidos') {
    body.innerHTML = `
      <div class="drop" id="drop"><b>Arrastra aquí el Excel de pedidos</b> o haz clic para elegirlo<br><span class="small muted">Export de pedidos de Falabella Seller Center (.xlsx, .xls o .csv) con columnas como «SKU del vendedor», «Fecha de creacion», «Estado», «Precio pagado», «Tipo de envio».</span></div>
      <input type="file" id="file" accept=".xlsx,.xls,.csv,.xlsm" hidden>
      <div class="chips" style="margin-top:8px"><span class="lbl">Al cargar</span>
        <label class="chip${(vs.modo || 'reemplazar') === 'reemplazar' ? ' on' : ''}"><input type="radio" name="modo" value="reemplazar" hidden ${(vs.modo || 'reemplazar') === 'reemplazar' ? 'checked' : ''}>Reemplazar los datos actuales</label>
        <label class="chip${vs.modo === 'combinar' ? ' on' : ''}"><input type="radio" name="modo" value="combinar" hidden ${vs.modo === 'combinar' ? 'checked' : ''}>Combinar (por Item id gana el archivo nuevo)</label>
      </div>
      ${app.lastError ? `<div class="notice warn">Último error: ${esc(app.lastError)}</div>` : ''}
      <div class="notice info">El archivo se procesa en este navegador y se guarda sólo aquí (IndexedDB). Al leerlo se descartan nombres, RUT, direcciones, teléfonos, correos y códigos de seguimiento de los clientes: la app nunca los guarda ni los muestra.</div>
      ${app.rows.length ? `
        <div class="kpis k4">
          ${kpi('Líneas válidas', fmtInt(app.rows.length), `${fmtInt(a?.skus || 0)} SKU · ${fmtInt(a?.ordenes || 0)} órdenes`)}
          ${kpi('Período', a?.rango ? `${dayLabel(a.rango.desde)} → ${dayLabel(a.rango.hasta)}` : '—', a?.rango ? `${a.rango.dias} días` : '')}
          ${kpi('Precio pagado total', fmtMoney(a?.totales?.precioPagado), 'todas las líneas y estados')}
          ${kpi('Archivo(s)', fmtInt(app.archivos.length), esc(app.archivos.map((x) => x.nombre).join(' + ')))}
        </div>
        <div class="chips">
          <button class="btn" id="goAudit">Ver auditoría y conciliación</button>
          ${app.origen.includes('navegador') ? `<button class="btn" id="clearData">${app.embedded() ? 'Volver a los datos incluidos en el archivo' : 'Borrar datos de este navegador'}</button>` : ''}
        </div>` : ''}`;
    const file = body.querySelector('#file'), drop = body.querySelector('#drop');
    const modo = () => body.querySelector('input[name=modo]:checked')?.value || 'reemplazar';
    body.querySelectorAll('input[name=modo]').forEach((r) => r.addEventListener('change', () => { vs.modo = r.value; app.render(); }));
    drop.addEventListener('click', () => file.click());
    drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
    drop.addEventListener('dragleave', () => drop.classList.remove('over'));
    drop.addEventListener('drop', async (e) => { e.preventDefault(); drop.classList.remove('over'); const f = e.dataTransfer.files[0]; if (f && await app.loadOrders(f, modo())) { app.lastError = null; vs.tab = 'auditoria'; app.render(); } });
    file.addEventListener('change', async () => { const f = file.files[0]; if (f && await app.loadOrders(f, modo())) { app.lastError = null; vs.tab = 'auditoria'; app.render(); } file.value = ''; });
    body.querySelector('#goAudit')?.addEventListener('click', () => { vs.tab = 'auditoria'; app.render(); });
    body.querySelector('#clearData')?.addEventListener('click', () => app.clearBrowserData());
  } else if (vs.tab === 'auditoria') {
    body.innerHTML = a ? auditHtml(app, a) : '<div class="empty">Carga un archivo de pedidos.</div>';
  } else if (vs.tab === 'extras') {
    const c = app.ctx;
    body.innerHTML = `
      <div class="notice">Opcionales. Se cruzan con los pedidos por <b>SKU del vendedor</b> (o por SKU de Falabella si no viene). Con ellos se habilitan reposición, cobertura, precios, publicidad y rentabilidad. Descarga la plantilla para ver las columnas esperadas; los nombres de columna admiten variantes.</div>
      <div class="extras">${Object.entries(EXTRA_TYPES).map(([k, t]) => {
        const e = app.extras[k];
        const cr = c?.ex?.cargados?.[k];
        return `<div class="extra"><div class="h"><b>${esc(t.label)}</b>${e ? '<span class="tag conf">cargado</span>' : ''}</div>
          <div class="u">${esc(t.uso)}</div>
          <div class="st${e ? ' ok' : ''}">${e ? `${esc(e.archivo)} · ${fmtInt(Object.keys(e.registros).length)} SKU${cr ? ` · ${fmtInt(cr.cruzados)} cruzados con pedidos` : ''}` : 'Sin archivo'}</div>
          <div class="acts"><button class="btn sm" data-up="${k}">${e ? 'Reemplazar' : 'Cargar'}</button><button class="btn sm" data-tpl="${k}">Plantilla</button>${e ? `<button class="btn link sm" data-rm="${k}">Quitar</button>` : ''}</div></div>`;
      }).join('')}</div>
      <input type="file" id="xfile" accept=".xlsx,.xls,.csv" hidden>`;
    const xf = body.querySelector('#xfile');
    let tipo = null;
    body.querySelectorAll('[data-up]').forEach((b) => b.addEventListener('click', () => { tipo = b.dataset.up; xf.click(); }));
    xf.addEventListener('change', async () => { const f = xf.files[0]; if (f && tipo) await app.loadExtra(tipo, f); xf.value = ''; });
    body.querySelectorAll('[data-rm]').forEach((b) => b.addEventListener('click', () => app.removeExtra(b.dataset.rm)));
    body.querySelectorAll('[data-tpl]').forEach((b) => b.addEventListener('click', () => {
      const XLSX = globalThis.XLSX;
      const wb = XLSX.utils.book_new();
      const ws = XLSX.utils.aoa_to_sheet([templateHeaders(b.dataset.tpl)]);
      XLSX.utils.book_append_sheet(wb, ws, 'Plantilla');
      XLSX.writeFile(wb, `plantilla_${b.dataset.tpl}.xlsx`);
    }));
  } else if (vs.tab === 'params') {
    const r = app.ctx?.reglas || DEFAULTS;
    body.innerHTML = `
      <div class="notice">Umbrales de las reglas. Sólo deciden cuándo un hecho del Excel se marca como oportunidad; no cambian los datos. Se guardan en este navegador.</div>
      <form id="pform" class="params">${PARAMS.map(([g, k, l]) => `<label>${esc(l)}<input class="ctl" name="${g}.${k}" value="${r[g][k]}" inputmode="decimal"></label>`).join('')}
        <label>Día atípico: múltiplo de la mediana diaria<input class="ctl" name="atipico" value="${r.atipico}" inputmode="decimal"></label>
      </form>
      <div class="chips" style="margin-top:8px"><button class="btn primary" id="psave">Guardar y recalcular</button><button class="btn" id="preset">Restablecer valores por defecto</button></div>`;
    body.querySelector('#psave').addEventListener('click', () => {
      const out = {};
      for (const inp of body.querySelectorAll('#pform input')) {
        const v = Number(String(inp.value).replace(',', '.'));
        if (!Number.isFinite(v)) { toast(`Valor inválido: ${inp.name}`); return; }
        const [g, k] = inp.name.split('.');
        if (k) (out[g] ||= {})[k] = v; else out[g] = v;
      }
      app.saveRules(out);
      toast('Parámetros guardados');
    });
    body.querySelector('#preset').addEventListener('click', () => { app.saveRules({}); toast('Parámetros restablecidos'); });
  } else {
    body.innerHTML = formulasHtml(app);
  }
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
  const tbl = (head, rows) => `<table class="mini"><thead><tr>${head.map((h, i) => `<th class="${i ? 'num' : ''}">${h}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((x, i) => `<td class="${i ? 'num' : ''}">${x}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  const cnt = (o) => Object.entries(o).sort((x, y) => y[1] - x[1]).map(([k, n]) => [esc(k), fmtInt(n)]);
  return `
    <div class="grid2">
      <section>
        <h2 style="margin-bottom:6px">Conciliación con el Excel</h2>
        ${tbl(['Estado en el Excel', 'Grupo', 'Líneas', 'Precio pagado'], [...estados.map(([e, n]) => [esc(e), ESTADO_GRUPO_LABEL[estadoGrupo(e)], fmtInt(n), fmtMoney(a.montos.estado[e])]), ['<b>Total</b>', '', `<b>${fmtInt(totLineas)}</b>`, `<b>${fmtMoney(totMonto)}</b>`]].map((r) => [r[0], r[1], r[2], r[3]]))}
        <div style="margin-top:6px">${tbl(['Base', 'Líneas', 'Monto'], [
          ['Venta neta (entregadas + en proceso)', fmtInt((grupoSum.entregada?.n || 0) + (grupoSum.en_proceso?.n || 0)), fmtMoney(neta)],
          ['Sólo entregadas', fmtInt(grupoSum.entregada?.n || 0), fmtMoney(grupoSum.entregada?.m || 0)],
          ['Canceladas', fmtInt(grupoSum.cancelada?.n || 0), fmtMoney(grupoSum.cancelada?.m || 0)],
          ['Devoluciones', fmtInt(grupoSum.devolucion?.n || 0), fmtMoney(grupoSum.devolucion?.m || 0)],
        ])}</div>
        <div class="small ${cuadra === false ? '' : 'muted'}" style="margin-top:6px">${cuadra === null ? '' : cuadra ? '✓ La venta neta de la app sin filtros coincide con la suma del Excel.' : 'Con filtros activos o con otra base de venta, la app muestra un subconjunto: quita los filtros para comparar con el total.'}</div>
        <div style="margin-top:8px">${tbl(['Totales del archivo', 'Valor'], [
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
          ['Monedas', esc(a.monedas.join(', ') || '—')],
          ...(a.combinacion ? [['Combinación: líneas actualizadas por Item id', fmtInt(a.combinacion.reemplazadas)]] : []),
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
  return `<div class="grid2">
    <section><h2 style="margin-bottom:6px">Fórmulas</h2><ul class="small">
      <li><b>Unidad</b>: cada línea del export (Item id único). Si el archivo trae columna «Cantidad», se usa.</li>
      <li><b>Venta $</b> = Σ «Precio pagado» (= Precio unitario − Cupón/Descuentos). El costo de envío no se suma.</li>
      <li><b>Venta neta</b> = estados Entregadas + Enviados + Listo para despachar + Pendientes. Alternativas: sólo entregadas o bruta (todas).</li>
      <li><b>Canal</b>: «Origen del pedido» contiene «sodimac» → Sodimac; «falabella» → Falabella.</li>
      <li><b>Modelo logístico</b>: «Tipo de envio» (Dropshipping / Fulfillment by Falabella), validado con «Tipo de Fulfillment».</li>
      <li><b>Modalidad</b>: «Tipo de proveedor de envio» (Regular, Click &amp; Collect, Next Day, Same day).</li>
      <li><b>Períodos equivalentes</b>: actual = últimos N días hasta la fecha «hasta»; anterior = los N días previos. Variación = (actual − anterior) / anterior; sin base no se calcula.</li>
      <li><b>Días sin ventas</b> = fecha «hasta» − fecha de la última venta neta.</li>
      <li><b>Venta diaria</b> = unidades del rango / días del rango.</li>
      <li><b>Participación FBF</b> = unidades FBF / (FBF + Dropshipping).</li>
      <li><b>Precio unitario promedio</b> = Σ(precio unitario × unidades) / unidades.</li>
      <li><b>Tasa de cancelación</b> = canceladas / (vendidas + canceladas), en unidades.</li>
      <li><b>Valor cancelado</b> = Σ precio pagado de líneas en estado «Canceladas».</li>
      <li><b>ABC</b>: A hasta 80 % acumulado de la venta, B hasta 95 %, C resto.</li>
      <li><b>Día atípico</b>: unidades del día &gt; ${app.ctx?.reglas.atipico ?? 2} × mediana diaria.</li>
      <li><b>Puntaje</b> (0-100): caída $ (30, relativa al P90 del archivo) + demanda (20, percentil de venta) + tendencia (10) + valor cancelado (15, P90) + canales/precio (10) + FBF (10); × calidad del dato (0,7–1,0; ×0,85 si el período anterior está incompleto). Alta ≥ ${app.ctx?.reglas.prioridad.alta ?? 45}, media ≥ ${app.ctx?.reglas.prioridad.media ?? 25}.</li>
      <li><b>Cobertura FBF</b> (con inventario) = stock FBF / venta diaria. <b>Sugerido</b> = venta diaria × días objetivo − stock FBF, con tope en stock SAP.</li>
    </ul></section>
    <section><h2 style="margin-bottom:6px">Limitaciones de los datos</h2><ul class="small">${notes.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
      <h2 style="margin:10px 0 6px">Columnas que el formato debe traer</h2>
      <div class="small">Obligatorias: ${['sku', 'fecha', 'estado', 'producto', 'precioPagado'].map((k) => esc(CAMPO_LABEL[k])).join(', ')}. Recomendadas: ${['itemId', 'origen', 'modelo', 'modalidad', 'precioUnitario', 'descuento', 'motivo', 'ordenId', 'skuFala', 'region', 'comuna'].map((k) => esc(CAMPO_LABEL[k])).join(', ')}.</div>
    </section></div>`;
}
