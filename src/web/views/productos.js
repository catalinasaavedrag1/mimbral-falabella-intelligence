// 2. Análisis de productos: todos los SKU con su desempeño, clase ABC y señales.
import { fmtInt, fmtMoney, fmtPct, kpi, chips, info, esc } from '../ui/dom.js';
import { renderTable } from '../ui/table.js';
import { cSku, cSkuF, cProd, cCat, cCatSrc, cVentas, cU, cM, cVar, cWin, cPrio, cDiasSin, cFbfShare, periodLine, periodNotices, sumFooter } from './common.js';

export function render(app, el) {
  const c = app.ctx;
  const vs = (app.vs.productos ||= { abc: '', ver: 'venta' });
  const base = c.list.filter((s) => s.u > 0 || s.prev.u > 0 || s.canc.u > 0);
  const cnt = { A: 0, B: 0, C: 0 };
  const mABC = { A: 0, B: 0, C: 0 };
  for (const s of base) if (cnt[s.abc] !== undefined) { cnt[s.abc]++; mABC[s.abc] += s.m; }
  let rows = base;
  if (vs.abc === 'sinventa') rows = rows.filter((s) => s.u === 0);
  else if (vs.abc === 'opp') rows = rows.filter((s) => s.opps?.length);
  else if (vs.abc) rows = rows.filter((s) => s.abc === vs.abc);
  const tot = c.T.m || 1;

  el.innerHTML = `
    <div class="head"><h1>Análisis de productos</h1><span class="per">${periodLine(c)}</span></div>
    <div class="kpis k5">
      ${kpi('SKU vendidos', fmtInt(c.T.skusConVenta), `de ${fmtInt(base.length)} con movimiento`)}
      ${kpi('Clase A', fmtInt(cnt.A), `${fmtPct(mABC.A / tot)} de la venta`)}
      ${kpi('Clase B', fmtInt(cnt.B), `${fmtPct(mABC.B / tot)} de la venta`)}
      ${kpi('Clase C', fmtInt(cnt.C), `${fmtPct(mABC.C / tot)} de la venta`)}
      ${kpi('Precio pagado promedio', fmtMoney(c.T.u ? c.T.m / c.T.u : null), `ticket ${fmtMoney(c.T.ordenes ? c.T.m / c.T.ordenes : null)} por orden`)}
    </div>
    ${periodNotices(c)}
    ${chips([{ key: '', label: 'Todos', count: base.length }, { key: 'A', label: 'Clase A', count: cnt.A }, { key: 'B', label: 'Clase B', count: cnt.B }, { key: 'C', label: 'Clase C', count: cnt.C }, { key: 'opp', label: 'Con oportunidades', count: base.filter((s) => s.opps?.length).length }, { key: 'sinventa', label: 'Sin venta en el rango', count: base.filter((s) => s.u === 0).length }], vs.abc, { label: 'Ver', attr: 'data-abc' })}
    ${info('Definiciones', `<ul><li><b>ABC</b>: A = SKU que suman el primer 80 % de la venta del rango; B = hasta 95 %; C = resto.</li><li><b>Venta diaria</b> = unidades del rango / días del rango (${c.diasRango}).</li><li><b>Precio unitario promedio</b> = promedio del «Precio unitario» ponderado por unidades (antes de cupones).</li><li><b>Tasa de cancelación</b> = unidades canceladas / (unidades vendidas + canceladas).</li><li>Los SKU «sin venta en el rango» tienen ventas sólo en el período anterior o sólo cancelaciones.</li></ul>`)}
    <div id="tbl"></div>`;

  renderTable(el.querySelector('#tbl'), {
    id: 'productos', app, title: 'Productos', exportName: 'productos', sheet: 'Productos', rows, sort: { key: 'ventas', dir: 'desc' }, onRow: (s) => app.open(s.sku),
    columns: [
      cSku(), cSkuF(), cProd(), cCat(), cCatSrc(),
      { key: 'abc', label: 'ABC', type: 'text', v: (s) => s.abc },
      cVentas(), cU(), cM(),
      { key: 'part', label: 'Part.', type: 'pct', digits: 1, v: (s) => s.partVenta },
      cVar(), ...cWin(),
      { key: 'rate', label: 'Venta diaria', type: 'dec', digits: 2, v: (s) => s.rate },
      { key: 'pu', label: 'Precio prom.', type: 'money', v: (s) => s.puProm },
      { key: 'falU', label: 'Falabella u.', type: 'int', v: (s) => s.falU },
      { key: 'sodU', label: 'Sodimac u.', type: 'int', v: (s) => s.sodU },
      cFbfShare(),
      { key: 'canc', label: 'Cancel. u.', type: 'int', v: (s) => s.canc.u },
      { key: 'cancM', label: 'Valor cancelado', type: 'money', v: (s) => s.canc.m, hidden: true },
      { key: 'cancRate', label: 'Tasa cancel.', type: 'pct', digits: 1, v: (s) => s.cancRate, hidden: true },
      { key: 'dev', label: 'Devoluciones u.', type: 'int', v: (s) => s.dev.u, hidden: true },
      cDiasSin(),
      { key: 'ord', label: 'Órdenes', type: 'int', v: (s) => s.ordenes, hidden: true },
      { key: 'minPu', label: 'Precio mínimo', type: 'money', v: (s) => s.minPu, hidden: true },
      { key: 'maxPu', label: 'Precio máximo', type: 'money', v: (s) => s.maxPu, hidden: true },
      cPrio(),
    ],
    footer: sumFooter([['ventas', (s) => s.m, fmtMoney], ['falU', (s) => s.falU], ['sodU', (s) => s.sodU], ['canc', (s) => s.canc.u]]),
  });
  el.querySelectorAll('[data-abc]').forEach((b) => b.addEventListener('click', () => { vs.abc = b.dataset.abc; app.render(); }));
}
