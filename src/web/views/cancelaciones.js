// 8. Cancelaciones y devoluciones: cuánto no se concretó, por qué (motivos reales del Excel) y qué SKU lo explican.
import { esc, fmtInt, fmtMoney, fmtPct, kpi, chips, info } from '../ui/dom.js';
import { renderTable } from '../ui/table.js';
import { cancelReport, MOTIVO_GRUPOS } from '../../engine/index.js';
import { cSku, periodLine, sumFooter } from './common.js';

export function render(app, el) {
  const c = app.ctx;
  const vs = (app.vs.cancelaciones ||= { grupo: '', vista: 'sku' });
  const rep = cancelReport(c);
  const g = Object.fromEntries(rep.porGrupo.map((x) => [x.grupo, x]));
  let rows = rep.filas;
  if (vs.grupo === 'canceladas') rows = rows.filter((r) => r.grupo !== 'devolucion');
  else if (vs.grupo) rows = rows.filter((r) => r.grupo === vs.grupo);
  const top = rep.porMotivo.filter((m) => m.grupo !== 'devolucion')[0];
  const skuInfo = (sku) => c.S.get(sku);

  el.innerHTML = `
    <div class="head"><h1>Cancelaciones y devoluciones</h1><span class="per">${periodLine(c)}</span></div>
    <div class="kpis">
      ${kpi('Valor de pedidos cancelados', fmtMoney(rep.m), `${fmtInt(rep.u)} u. · venta no concretada`, 'data-g="canceladas"')}
      ${kpi('Tasa de cancelación', fmtPct(rep.tasa, 1), 'canceladas / (vendidas + canceladas)')}
      ${kpi('Falta de stock', fmtMoney(g.stock?.m || 0), `${fmtInt(g.stock?.u || 0)} u. · ${fmtInt(g.stock?.nSkus || 0)} SKU`, 'data-g="stock"')}
      ${kpi('Atrasos', fmtMoney(g.atraso?.m || 0), `${fmtInt(g.atraso?.u || 0)} u. · entrega: ${fmtMoney(g.logistica?.m || 0)}`, 'data-g="atraso"')}
      ${kpi('Devoluciones', fmtMoney(rep.dm), `${fmtInt(rep.du)} u. · motivo no informado`, 'data-g="devolucion"')}
      ${kpi('Motivo principal', esc(top?.motivo || '—'), top ? `${fmtMoney(top.m)} · ${fmtPct(top.part)} del valor cancelado` : '')}
    </div>
    <div class="notice">El valor cancelado es la suma del precio pagado de las líneas canceladas: es venta que no se concretó, <b>no una pérdida contable</b> (no considera costos, reposición del stock ni recuperación de la venta).</div>
    ${chips([{ key: '', label: 'Todo', count: rep.filas.length }, { key: 'canceladas', label: 'Sólo cancelaciones', count: rep.filas.filter((r) => r.grupo !== 'devolucion').length }, ...Object.keys(MOTIVO_GRUPOS).map((k) => ({ key: k, label: MOTIVO_GRUPOS[k], count: rep.filas.filter((r) => r.grupo === k).length }))], vs.grupo, { label: 'Motivo', attr: 'data-g' })}
    <div class="chips"><span class="lbl">Ver por</span>${[['sku', 'Producto'], ['motivo', 'Motivo registrado']].map(([k, l]) => `<button class="chip${vs.vista === k ? ' on' : ''}" data-v="${k}">${l}</button>`).join('')}</div>
    ${info('Agrupación de motivos', `<ul>
      <li>Se usan los motivos tal como vienen en «Motivo de cancelacion» (traducidos) y se agrupan: <b>Falta de stock</b> (Out of stock); <b>Atrasos</b> (Delayed delivery, Delayed dropoff); <b>Problemas de precio</b> (Price issue, Discount not applied, Installments issues); <b>Cancelación del cliente</b> (Customer regret, Cancelled by customer, Order information change, Customer refused delivery, No Show); <b>Problemas de entrega</b> (Undelivered, Returned/Returning to origin, Lost, Fulfillment issue); <b>Otros</b>: sin motivo o no reconocido.</li>
      <li>Una línea cuenta como cancelación por su <b>estado</b> («Canceladas»). Algunas líneas entregadas o enviadas traen un motivo residual: no se cuentan como canceladas.</li>
      <li>Las devoluciones son el estado «Devoluciones»; el export no informa su motivo.</li></ul>`)}
    <div id="tbl"></div>`;

  if (vs.vista === 'sku') {
    renderTable(el.querySelector('#tbl'), {
      id: 'cancelaciones', app, title: 'Productos con cancelaciones o devoluciones', exportName: 'cancelaciones', sheet: 'Cancelaciones', rows, key: (r) => `${r.sku}|${r.grupo}`,
      sort: { key: 'm', dir: 'desc' }, onRow: (r) => app.open(r.sku),
      columns: [
        cSku(),
        { key: 'prod', label: 'Producto', type: 'text', v: (r) => r.prod, cls: 'wrap', html: (r) => `<div class="prod">${esc(r.prod)}<span class="sub">${esc(skuInfo(r.sku)?.cat || '')}</span></div>` },
        { key: 'u', label: 'Unidades afectadas', type: 'int', v: (r) => r.u },
        { key: 'm', label: 'Valor cancelado', type: 'money', v: (r) => r.m, expLabel: 'Valor (precio pagado)' },
        { key: 'grupo', label: 'Grupo', type: 'text', v: (r) => r.grupoLabel },
        { key: 'motivo', label: 'Motivo', type: 'text', v: (r) => r.motivo, cls: 'wrap' },
        { key: 'canal', label: 'Canal', type: 'text', v: (r) => Object.entries(r.canal).map(([k, v]) => `${k} ${v}`).join(', ') },
        { key: 'modelo', label: 'Modelo', type: 'text', v: (r) => Object.entries(r.modelo).map(([k, v]) => `${k} ${v}`).join(', ') },
        { key: 'accion', label: 'Acción', type: 'text', v: (r) => r.accion, cls: 'wrap' },
        { key: 'vendidas', label: 'Unid. vendidas del SKU', type: 'int', v: (r) => skuInfo(r.sku)?.u ?? null, hidden: true },
      ],
      footer: sumFooter([['u', (r) => r.u], ['m', (r) => r.m, fmtMoney]]),
    });
  } else {
    let mot = rep.porMotivo;
    if (vs.grupo === 'canceladas') mot = mot.filter((m) => m.grupo !== 'devolucion');
    else if (vs.grupo) mot = mot.filter((m) => m.grupo === vs.grupo);
    renderTable(el.querySelector('#tbl'), {
      id: 'cancel_motivos', app, title: 'Motivos registrados en el Excel', exportName: 'motivos_cancelacion', sheet: 'Motivos', rows: mot, key: (r) => r.original, sku: null, sort: { key: 'm', dir: 'desc' },
      onRow: (r) => { vs.grupo = r.grupo; vs.vista = 'sku'; app.render(); },
      columns: [
        { key: 'original', label: 'Motivo en el Excel', type: 'text', v: (r) => r.original },
        { key: 'motivo', label: 'Traducción', type: 'text', v: (r) => r.motivo },
        { key: 'grupo', label: 'Grupo', type: 'text', v: (r) => r.grupoLabel },
        { key: 'u', label: 'Unidades', type: 'int', v: (r) => r.u },
        { key: 'm', label: 'Valor', type: 'money', v: (r) => r.m },
        { key: 'part', label: 'Part. del valor', type: 'pct', digits: 1, v: (r) => r.part, title: 'Sobre el total cancelado (o devuelto, para devoluciones)' },
        { key: 'skus', label: 'SKU', type: 'int', v: (r) => r.nSkus },
        { key: 'fbf', label: 'FBF u.', type: 'int', v: (r) => r.fbf },
        { key: 'ds', label: 'Drop. u.', type: 'int', v: (r) => r.ds },
      ],
      footer: sumFooter([['u', (r) => r.u], ['m', (r) => r.m, fmtMoney]]),
    });
  }
  el.querySelectorAll('[data-g]').forEach((b) => b.addEventListener('click', () => { vs.grupo = b.dataset.g; app.render(); }));
  el.querySelectorAll('[data-v]').forEach((b) => b.addEventListener('click', () => { vs.vista = b.dataset.v; app.render(); }));
}
