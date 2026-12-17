// 4. Recuperación de ventas: comparación de períodos equivalentes por SKU.
import { esc, fmtInt, fmtMoney, kpi, tabs, info, varHtml, moneyDiffHtml, dayLabel, recsHtml } from '../ui/dom.js';
import { renderTable } from '../ui/table.js';
import { dailyChart, chartWidth } from '../ui/chart.js';
import { REC_SEGMENTOS } from '../../engine/index.js';
import { cSku, cSkuF, cProd, cCat, cPrio, cTend, cSpark, periodNotices, sumFooter, serieOf } from './common.js';

export function render(app, el) {
  const c = app.ctx;
  const vs = (app.vs.recuperacion ||= { seg: 'dejo' });
  const segs = Object.keys(REC_SEGMENTOS);
  const n = Object.fromEntries(segs.map((k) => [k, c.list.filter((s) => s.rec?.includes(k)).length]));
  const all = c.list.filter((s) => s.rec?.length);
  const rows = vs.seg ? c.list.filter((s) => s.rec?.includes(vs.seg)) : all;
  const caen = c.list.filter((s) => s.rec?.includes('dejo') || s.rec?.includes('cayo'));
  const perdida = caen.reduce((a, s) => a + Math.min(0, s.dif), 0);
  const suben = c.list.filter((s) => s.rec?.includes('subio') || s.rec?.includes('emergente'));
  const ganancia = suben.reduce((a, s) => a + Math.max(0, s.dif), 0);
  const positivo = vs.seg === 'subio' || vs.seg === 'emergente';
  const P = c.reglas.recuperacion;
  const W = c.W;

  el.innerHTML = `
    <div class="head"><h1>Recuperación de ventas</h1>
      <span class="per">Actual ${dayLabel(W.cur.a)}–${dayLabel(W.cur.b)} vs anterior ${dayLabel(W.prev.a)}–${dayLabel(W.prev.b)}</span>
      <span class="seg" id="rWin">${[7, 14, 20, 30].map((d) => `<button data-w="${d}" class="${app.ui.ventana === d ? 'on' : ''}">${d} días</button>`).join('')}<button data-w="custom" class="${app.ui.ventana === 'custom' ? 'on' : ''}">Personalizado</button></span>
    </div>
    <div class="kpis">
      ${kpi('Venta período actual', fmtMoney(c.T.cur.m), `${fmtInt(c.T.cur.u)} u.`)}
      ${kpi('Venta período anterior', fmtMoney(c.T.prev.m), `${fmtInt(c.T.prev.u)} u. · datos en ${W.prevConDatos}/${W.prevDias} días`)}
      ${kpi('Variación', varHtml(c.T.var, { digits: 1 }), `${moneyDiffHtml(c.T.cur.m - c.T.prev.m)}`)}
      ${kpi('Caída de SKU que bajan', moneyDiffHtml(perdida), `${fmtInt(caen.length)} SKU dejaron de vender o bajaron`, 'data-s="cayo"')}
      ${kpi('Alza de SKU que suben', moneyDiffHtml(ganancia), `${fmtInt(suben.length)} SKU subieron o emergen`, 'data-s="subio"')}
      ${kpi('Dejaron de vender', fmtInt(n.dejo), 'sin ventas en el período actual', 'data-s="dejo"')}
    </div>
    ${periodNotices(c)}
    <div id="serie">${dailyChart(serieOf(c), { W, width: chartWidth(), height: 130, atipicos: c.atipicos })}</div>
    ${tabs([...segs.map((k) => ({ key: k, label: REC_SEGMENTOS[k], count: n[k] })), { key: '', label: 'Todos', count: all.length }], vs.seg, 'data-seg')}
    ${info('Definiciones y límites', `<ul>
      <li><b>Dejaron de vender</b>: ≥ ${P.minPrevias} u. en el período anterior y 0 en el actual. <b>Disminuyeron</b>: variación de unidades ≤ ${Math.round(P.caida * 100)} %.</li>
      <li><b>Caída en FBF / Dropshipping</b>: la misma regla aplicada sólo a ese modelo logístico.</li>
      <li><b>Aumentaron</b>: variación ≥ +${Math.round(P.alza * 100)} % y al menos ${P.minAlzaUnidades} u. más. <b>Demanda emergente</b>: 0 u. antes y ≥ ${P.minEmergente} u. ahora (puede ser reactivación).</li>
      <li><b>Días sin ventas</b> = días desde la última venta hasta ${dayLabel(c.hasta)}. No equivale a días sin stock.</li>
      <li>La acción no atribuye la caída a precio, publicidad o inventario sin evidencia. <b>Causa confirmada</b>: está en los datos (cancelaciones por falta de stock, publicación inactiva según el archivo de publicaciones). <b>Hipótesis</b>: coincidencias (cambio de precio, otro canal sigue vendiendo) o causa no determinada; se valida antes de actuar.</li>
      <li>Los períodos son equivalentes (mismo número de días) y el actual termina en la fecha «hasta» del filtro.</li></ul>`)}
    <div id="tbl"></div>`;

  renderTable(el.querySelector('#tbl'), {
    id: 'recuperacion', app, title: vs.seg ? REC_SEGMENTOS[vs.seg] : 'Todos los cambios', exportName: `recuperacion_${vs.seg || 'todos'}`, sheet: 'Recuperación', rows,
    sort: { key: 'dif', dir: positivo ? 'desc' : 'asc' }, onRow: (s) => app.open(s.sku), expand: (s) => recsHtml(s.opps),
    columns: [
      cSku(), cSkuF(), cProd(), cCat(),
      { key: 'prev', label: 'Venta anterior', type: 'money', v: (s) => s.prev.m, html: (s) => `${fmtMoney(s.prev.m)}<span class="sub">${fmtInt(s.prev.u)} u.</span>`, expLabel: 'Venta anterior $' },
      { key: 'prevU', label: 'Unid. anterior', type: 'int', v: (s) => s.prev.u, hidden: true },
      { key: 'cur', label: 'Venta actual', type: 'money', v: (s) => s.cur.m, html: (s) => `${fmtMoney(s.cur.m)}<span class="sub">${fmtInt(s.cur.u)} u.</span>`, expLabel: 'Venta actual $' },
      { key: 'curU', label: 'Unid. actual', type: 'int', v: (s) => s.cur.u, hidden: true },
      { key: 'var', label: 'Variación', type: 'var', v: (s) => s.var, title: 'Variación de unidades' },
      { key: 'fbf', label: 'FBF ant. → act.', type: 'text', sm: false, v: (s) => `${s.fbfPrev} → ${s.fbfCur}`, sv: (s) => s.fbfCur - s.fbfPrev },
      { key: 'ds', label: 'Drop. ant. → act.', type: 'text', sm: false, v: (s) => `${s.dsPrev} → ${s.dsCur}`, sv: (s) => s.dsCur - s.dsPrev },
      { key: 'dias', label: 'Días sin ventas', type: 'int', v: (s) => s.diasSinVenta },
      { key: 'dif', label: 'Diferencia $', type: 'money', v: (s) => s.dif, html: (s) => moneyDiffHtml(s.dif) },
      { key: 'precio', label: 'Precio ant. → act.', type: 'var', v: (s) => s.cambioPrecio, hidden: true, expLabel: 'Cambio de precio promedio' },
      { key: 'accion', label: 'Acción', type: 'text', v: (s) => s.recAct?.accion || '', cls: 'wrap', html: (s) => `${esc(s.recAct?.accion || '')}<span class="sub">${esc(s.recAct?.evidencia || '')}</span>` },
      { key: 'causa', label: 'Causa', type: 'text', v: (s) => (s.recAct?.confirmada ? 'Confirmada en los datos' : 'Hipótesis por validar'), html: (s) => (positivo ? '<span class="muted">—</span>' : s.recAct?.confirmada ? '<span class="tag conf" title="La causa está en los datos (p. ej. cancelaciones por falta de stock o publicación inactiva)">Confirmada</span>' : '<span class="tag hip" title="Causa no demostrada: validar stock, publicación, precio y competencia">Hipótesis</span>'), sm: false },
      cTend(), cSpark(),
      { key: 'evid', label: 'Evidencia', type: 'text', v: (s) => s.recAct?.evidencia || '', hidden: true },
      { key: 'segs', label: 'Segmentos', type: 'text', v: (s) => (s.rec || []).map((k) => REC_SEGMENTOS[k]).join(', '), hidden: true },
      cPrio(c.reglas),
    ],
    footer: sumFooter([['prev', (s) => s.prev.m, fmtMoney], ['cur', (s) => s.cur.m, fmtMoney], ['dif', (s) => s.dif, fmtMoney]]),
  });

  el.querySelector('#rWin').addEventListener('click', (e) => { const b = e.target.closest('[data-w]'); if (b) app.setUi({ ventana: b.dataset.w === 'custom' ? 'custom' : +b.dataset.w }); });
  el.querySelectorAll('[data-seg]').forEach((b) => b.addEventListener('click', () => { vs.seg = b.dataset.seg; app.render(); }));
  el.querySelector('.kpis').addEventListener('click', (e) => { const k = e.target.closest('[data-s]')?.dataset.s; if (k) { vs.seg = k; app.render(); } });
}
