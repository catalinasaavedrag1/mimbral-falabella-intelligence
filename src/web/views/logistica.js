// 11. Logística y modalidades: modelo logístico (Dropshipping / FBF) y modalidad (Regular, C&C, Next Day,
// Same Day) se analizan por separado; la combinación va en una matriz aparte. Incluye el antes y después de los
// SKU que empezaron a vender por FBF.
import { esc, fmtInt, fmtMoney, fmtPct, fmtDec, kpi, tabs, info, varHtml, dayLabel } from '../ui/dom.js';
import { renderTable } from '../ui/table.js';
import { deliveryReport, MODALIDADES, logisticsChanges } from '../../engine/index.js';
import { cSku, cSkuF, cProd, cCat, periodLine, sumFooter } from './common.js';

const metricCols = (labelKey, labelFn) => [
  { key: 'key', label: labelKey, type: 'text', v: labelFn },
  { key: 'u', label: 'Unidades', type: 'int', v: (r) => r.u },
  { key: 'm', label: 'Ventas', type: 'money', v: (r) => r.m },
  { key: 'part', label: 'Part. ventas', type: 'pct', digits: 1, v: (r) => r.part },
  { key: 'ord', label: 'Órdenes', type: 'int', v: (r) => r.ordenes },
  { key: 'ticket', label: 'Ticket prom.', type: 'money', v: (r) => r.ticket },
  { key: 'skus', label: 'SKU', type: 'int', v: (r) => r.nSkus },
  { key: 'cancU', label: 'Cancel. u.', type: 'int', v: (r) => r.cancU },
  { key: 'cancM', label: 'Valor cancelado', type: 'money', v: (r) => r.cancM },
  { key: 'cancRate', label: 'Tasa cancel.', type: 'pct', digits: 1, v: (r) => r.cancRate },
  { key: 'devU', label: 'Devol. u.', type: 'int', v: (r) => r.devU },
];

export function render(app, el) {
  const c = app.ctx;
  const vs = (app.vs.logistica ||= { tab: 'resumen', combo: '' });
  const rep = deliveryReport(c);
  const fast = rep.modalidad.filter((r) => r.key === 'Next Day' || r.key === 'Same Day').reduce((a, r) => a + r.u, 0);
  const cc = rep.modalidad.find((r) => r.key === 'Click & Collect');
  const top = [...rep.modalidad].sort((a, b) => b.u - a.u)[0];
  const cambios = logisticsChanges(c);
  const worst = rep.modalidad.filter((r) => r.u + r.cancU >= 20).sort((a, b) => (b.cancRate ?? 0) - (a.cancRate ?? 0))[0];

  el.innerHTML = `
    <div class="head"><h1>Logística y modalidades</h1><span class="per">${periodLine(c)}</span></div>
    <div class="kpis">
      ${kpi('Dropshipping', fmtPct(rep.modelo.find((r) => r.key === 'Dropshipping')?.partU, 1), `${fmtInt(rep.modelo.find((r) => r.key === 'Dropshipping')?.u || 0)} u.`)}
      ${kpi('FBF', fmtPct(rep.modelo.find((r) => r.key === 'FBF')?.partU, 1), `${fmtInt(rep.modelo.find((r) => r.key === 'FBF')?.u || 0)} u.`)}
      ${kpi('Mayor demanda', esc(top?.key || '—'), top ? `${fmtPct(top.partU, 1)} de las unidades` : '')}
      ${kpi('Click & Collect', fmtPct(cc?.partU, 1), `${fmtInt(cc?.u || 0)} u.`)}
      ${kpi('Entregas rápidas', fmtPct(c.T.u ? fast / c.T.u : null, 1), `${fmtInt(fast)} u. Next Day + Same Day`)}
      ${kpi('Mayor tasa de cancelación', esc(worst?.key || '—'), worst ? `${fmtPct(worst.cancRate, 1)} de sus unidades` : '')}
    </div>
    ${tabs([{ key: 'resumen', label: 'Modelo y modalidad' }, { key: 'skus', label: 'Productos por modalidad', count: rep.skus.length }, { key: 'geo', label: 'Regiones y comunas', count: rep.region.length }, { key: 'op', label: 'Operadores', count: rep.operador.length }, { key: 'cambios', label: 'Cambios a FBF: antes y después', count: cambios.length }], vs.tab, 'data-tab')}
    ${info('Cómo leer este módulo', `<ul><li><b>Modelo logístico</b> (Dropshipping / FBF, columna «Tipo de envio») y <b>modalidad de entrega</b> (columna «Tipo de proveedor de envio») son dimensiones independientes: no se mezclan; la matriz muestra la combinación.</li><li><b>Tasa de cancelación</b> = unidades canceladas / (vendidas + canceladas) en esa modalidad.</li><li>El archivo no trae visitas: <b>no se puede afirmar que una modalidad aumente la conversión</b>; sólo se describe dónde se concentra la demanda y cómo se comporta.</li><li>Las regiones se normalizan (el export las escribe de varias formas); la comuna se agrupa por su nombre.</li></ul>`)}
    <div id="body"></div>`;
  const body = el.querySelector('#body');

  if (vs.tab === 'resumen') {
    const modelos = [...new Set(rep.combo.map((r) => r.mod))];
    const cell = (m, d) => rep.combo.find((r) => r.mod === m && r.mda === d);
    body.innerHTML = `
      <div id="tMod"></div><div id="tMda"></div>
      <div class="sec-t"><h2>Combinación modelo × modalidad</h2><span class="small muted">Unidades · haz clic para ver los productos</span></div>
      <div class="tbl-wrap"><div class="tbl-scroll"><table class="t"><thead><tr><th class="nosort">Modelo</th>${MODALIDADES.map((d) => `<th class="num nosort">${d}</th>`).join('')}<th class="num nosort">Total</th></tr></thead><tbody>
        ${modelos.map((m) => `<tr><td><b>${esc(m)}</b></td>${MODALIDADES.map((d) => { const x = cell(m, d); return `<td class="num" data-combo="${esc(m)}|${esc(d)}" title="Cancel. ${x ? fmtInt(x.cancU) : 0} u. · ${x ? fmtMoney(x.m) : '$0'}">${x && x.u ? `${fmtInt(x.u)}<span class="sub">${fmtPct(x.partU, 1)} · ${fmtInt(x.nSkus)} SKU</span>` : '<span class="muted">0</span>'}</td>`; }).join('')}<td class="num">${fmtInt(rep.modelo.find((r) => r.key === m)?.u || 0)}</td></tr>`).join('')}
      </tbody></table></div></div>`;
    renderTable(body.querySelector('#tMod'), { id: 'mod_modelo', app, title: 'Modelo logístico', exportName: 'modelo_logistico', rows: rep.modelo, key: (r) => r.key, sku: null, sort: { key: 'u', dir: 'desc' }, columns: metricCols('Modelo', (r) => r.key), onRow: (r) => app.setFilter({ modelo: r.key }) });
    renderTable(body.querySelector('#tMda'), { id: 'mod_mda', app, title: 'Modalidad de entrega', exportName: 'modalidad_entrega', rows: rep.modalidad, key: (r) => r.key, sku: null, sort: { key: 'u', dir: 'desc' }, columns: metricCols('Modalidad', (r) => r.key), onRow: (r) => app.setFilter({ modalidad: r.key }) });
    body.querySelectorAll('[data-combo]').forEach((td) => td.addEventListener('click', () => { vs.combo = td.dataset.combo; vs.tab = 'skus'; app.render(); }));
  } else if (vs.tab === 'skus') {
    let rows = rep.skus;
    let titulo = 'Unidades por modalidad de entrega';
    if (vs.combo) {
      const [m, d] = vs.combo.split('|');
      rows = rows.filter((r) => (r.s.modelo[m]?.u || 0) > 0 && (r.s.mda[d]?.u || 0) > 0);
      titulo = `Productos vendidos con ${m} y ${d}`;
    }
    body.innerHTML = `${vs.combo ? `<div class="notice info">Mostrando SKU con ventas en <b>${esc(vs.combo.replace('|', ' + '))}</b> (cada uno vende en ambos; las columnas muestran todas sus unidades). <button class="btn link sm" id="noCombo">Quitar</button></div>` : ''}<div id="tSku"></div>`;
    body.querySelector('#noCombo')?.addEventListener('click', () => { vs.combo = ''; app.render(); });
    renderTable(body.querySelector('#tSku'), {
      id: 'mod_skus', app, title: titulo, exportName: 'productos_por_modalidad', rows, key: (r) => r.sku, sort: { key: 'total', dir: 'desc' }, onRow: (r) => app.open(r.sku),
      columns: [cSku(), { ...cSkuF(), v: (r) => r.s.skuF }, { ...cProd(), html: (r) => `<div class="prod">${esc(r.prod)}<span class="sub">${esc(r.cat)}</span></div>` }, { ...cCat() },
        ...MODALIDADES.map((d) => ({ key: d, label: d, type: 'int', v: (r) => r[d] })),
        { key: 'total', label: 'Total u.', type: 'int', v: (r) => r.total },
        { key: 'rap', label: '% rápidas', type: 'pct', v: (r) => r.rapidas, title: '(Next Day + Same Day) / total' },
        { key: 'fbf', label: 'FBF u.', type: 'int', v: (r) => r.s.fbfU }, { key: 'ds', label: 'Drop. u.', type: 'int', v: (r) => r.s.dsU },
        { key: 'cancMda', label: 'Cancel. por modalidad', type: 'text', v: (r) => Object.entries(r.s.canc.mda).map(([k, x]) => `${k}: ${x.u}`).join(', '), hidden: true }],
      footer: sumFooter([...MODALIDADES.map((d) => [d, (r) => r[d]]), ['total', (r) => r.total], ['fbf', (r) => r.s.fbfU], ['ds', (r) => r.s.dsU]]),
    });
  } else if (vs.tab === 'geo') {
    body.innerHTML = '<div id="tReg"></div><div id="tCom"></div>';
    const geoCols = (first) => [first,
      { key: 'u', label: 'Unidades', type: 'int', v: (r) => r.u }, { key: 'm', label: 'Ventas', type: 'money', v: (r) => r.m }, { key: 'part', label: 'Part.', type: 'pct', digits: 1, v: (r) => r.part },
      { key: 'ord', label: 'Órdenes', type: 'int', v: (r) => r.ordenes }, { key: 'fbf', label: '% FBF', type: 'pct', v: (r) => r.fbfShare }, { key: 'cc', label: '% C&C', type: 'pct', v: (r) => r.ccShare },
      { key: 'rap', label: '% rápidas', type: 'pct', v: (r) => r.rapShare }, { key: 'cancU', label: 'Cancel. u.', type: 'int', v: (r) => r.cancU }, { key: 'cancRate', label: 'Tasa cancel.', type: 'pct', digits: 1, v: (r) => r.cancRate }];
    renderTable(body.querySelector('#tReg'), { id: 'mod_region', app, title: 'Regiones (de envío)', exportName: 'regiones', rows: rep.region, key: (r) => r.key, sku: null, sort: { key: 'm', dir: 'desc' }, columns: geoCols({ key: 'key', label: 'Región', type: 'text', v: (r) => r.key }), footer: sumFooter([['u', (r) => r.u], ['m', (r) => r.m, fmtMoney], ['cancU', (r) => r.cancU]]) });
    renderTable(body.querySelector('#tCom'), { id: 'mod_comuna', app, title: 'Comunas (de envío)', exportName: 'comunas', rows: rep.comuna, key: (r) => r.key, sku: null, sort: { key: 'm', dir: 'desc' }, pageSize: 50, columns: geoCols({ key: 'key', label: 'Comuna', type: 'text', v: (r) => r.com, html: (r) => `${esc(r.com)}<span class="sub">${esc(r.reg)}</span>` }) });
  } else if (vs.tab === 'cambios') {
    renderCambios(app, body, cambios);
  } else {
    body.innerHTML = '<div id="tOp"></div><div class="small muted">Operador logístico informado en el export (última milla). Útil para cruzar atrasos y no entregas.</div>';
    renderTable(body.querySelector('#tOp'), { id: 'mod_op', app, title: 'Operadores logísticos', exportName: 'operadores', rows: rep.operador, key: (r) => r.key, sku: null, sort: { key: 'u', dir: 'desc' },
      columns: [{ key: 'op', label: 'Operador', type: 'text', v: (r) => r.op }, { key: 'mod', label: 'Modelo', type: 'text', v: (r) => r.mod }, ...metricCols('', () => '').slice(1)] });
  }
  el.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => { vs.tab = b.dataset.tab; if (b.dataset.tab !== 'skus') vs.combo = ''; app.render(); }));
}

function renderCambios(app, body, rows) {
  body.innerHTML = `
    <div class="notice">SKU que empezaron a vender por FBF después de al menos 7 días vendiendo sólo por Dropshipping: se comparan los 7 días previos y los 7 posteriores al primer día con venta FBF (sólo días válidos). <b>Asociación, no causalidad</b>: la comparación es razonable sólo si el precio se mantuvo y no hubo días atípicos.</div>
    <div id="tCam"></div>`;
  renderTable(body.querySelector('#tCam'), {
    id: 'log_cambios', app, title: 'Antes y después del cambio a FBF', exportName: 'cambios_fbf', rows, sort: { key: 'varU', dir: 'desc' }, onRow: (r) => app.open(r.sku),
    empty: 'Ningún SKU empezó a vender por FBF con 7 días de historia antes y después dentro del archivo.',
    columns: [
      cSku(), cProd(), cCat(),
      { key: 'inicio', label: 'Primera venta FBF', type: 'date', v: (r) => r.inicio },
      { key: 'antes', label: 'Venta diaria antes', type: 'dec', digits: 2, v: (r) => r.antes.rate, html: (r) => `${fmtDec(r.antes.rate, 2)}<span class="sub">${fmtInt(r.antes.u)} u. en ${r.antes.dias} días</span>` },
      { key: 'despues', label: 'Venta diaria después', type: 'dec', digits: 2, v: (r) => r.despues.rate, html: (r) => `${fmtDec(r.despues.rate, 2)}<span class="sub">${fmtInt(r.despues.u)} u. en ${r.despues.dias} días</span>` },
      { key: 'varU', label: 'Var. unidades', type: 'var', v: (r) => r.varU },
      { key: 'varP', label: 'Var. precio', type: 'var', v: (r) => r.varP, sm: false },
      { key: 'comp', label: 'Comparable', type: 'text', v: (r) => (r.comparable ? 'Sí' : 'Con reservas'), html: (r) => (r.comparable ? '<span class="tag conf">Sí</span>' : '<span class="tag hip">Con reservas</span>') },
      { key: 'nota', label: 'Nota', type: 'text', v: (r) => r.nota, cls: 'wrap', hidden: true },
    ],
  });
  void varHtml; void dayLabel;
}
