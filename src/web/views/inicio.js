// 1. Oportunidades comerciales (pantalla principal): una fila por SKU con su oportunidad principal.
import { esc, fmtInt, fmtMoney, fmtPct, kpi, chips, varHtml, confTag, info } from '../ui/dom.js';
import { renderTable } from '../ui/table.js';
import { FILTROS } from '../../engine/index.js';
import { cSku, cSkuF, cProd, cCat, cCatSrc, cVentas, cU, cM, cVar, cWin, cPrio, cScore, cScoreDesc, cDiasSin, cFbfShare, periodLine, periodNotices } from './common.js';

export function render(app, el) {
  const c = app.ctx;
  const vs = (app.vs.inicio ||= { filtro: '', estado: '', prio: '' });
  const conOpp = c.list.filter((s) => s.opps?.length);
  const fbfCand = c.list.filter((s) => s.fbf && ['comenzar', 'aumentar'].includes(s.fbf.cls));
  const dejaron = c.list.filter((s) => s.rec?.includes('dejo'));
  const dejaronM = dejaron.reduce((a, s) => a + s.prev.m, 0);
  const prio = { Alta: 0, Media: 0, Baja: 0 };
  for (const s of conOpp) prio[s.prioridad]++;

  let rows = conOpp;
  if (vs.filtro) rows = rows.filter((s) => s.filtros?.has(vs.filtro));
  if (vs.estado) rows = rows.filter((s) => (vs.estado === 'conf' ? s.opps.some((o) => o.confirmada && (!vs.filtro || o.filtro === vs.filtro)) : s.opps.some((o) => !o.confirmada && (!vs.filtro || o.filtro === vs.filtro))));
  if (vs.prio) rows = rows.filter((s) => s.prioridad === vs.prio);
  const countF = (k) => conOpp.filter((s) => s.filtros?.has(k)).length;

  // La oportunidad mostrada es la principal, o la del filtro elegido.
  const shown = (s) => (vs.filtro ? s.opps.find((o) => o.filtro === vs.filtro) || s.principal : s.principal);

  el.innerHTML = `
    <div class="head"><h1>Oportunidades comerciales</h1><span class="per">${periodLine(c)}</span></div>
    <div class="kpis">
      ${kpi('Ventas del período', fmtMoney(c.T.m), `${fmtInt(c.T.u)} u. · ${fmtInt(c.T.ordenes)} órdenes`)}
      ${kpi(`Variación ${c.W.custom ? 'personalizada' : c.W.n + ' días'}`, varHtml(c.T.var, { digits: 1 }), `${fmtMoney(c.T.cur.m)} vs ${fmtMoney(c.T.prev.m)}`)}
      ${kpi('SKU con oportunidades', fmtInt(conOpp.length), `Alta ${prio.Alta} · Media ${prio.Media} · Baja ${prio.Baja}`, 'data-k="todas" title="Ver todas"')}
      ${kpi('Candidatos para FBF', fmtInt(fbfCand.length), 'comenzar o aumentar FBF', 'data-k="fbf" title="Ir a Fulfillment by Falabella"')}
      ${kpi('Dejaron de vender', fmtInt(dejaron.length), `${fmtMoney(dejaronM)} en el período anterior`, 'data-k="dejo" title="Ir a Recuperación de ventas"')}
      ${kpi('Valor cancelado', fmtMoney(c.T.canc.m), `${fmtInt(c.T.canc.u)} u. en pedidos cancelados · no es pérdida contable`, 'data-k="canc" title="Ir a Cancelaciones"')}
    </div>
    ${periodNotices(c)}
    ${chips([{ key: '', label: 'Todas', count: conOpp.length }, ...Object.entries(FILTROS).map(([k, l]) => ({ key: k, label: l, count: countF(k) }))], vs.filtro, { label: 'Acción', attr: 'data-f' })}
    <div class="chips">
      <span class="lbl">Validación</span>
      ${[['', 'Todas'], ['conf', 'Confirmadas'], ['hip', 'Por validar']].map(([k, l]) => `<button class="chip${vs.estado === k ? ' on' : ''}" data-e="${k}">${l}</button>`).join('')}
      <span class="gap"></span><span class="lbl">Prioridad</span>
      ${[['', 'Todas'], ['Alta', 'Alta'], ['Media', 'Media'], ['Baja', 'Baja']].map(([k, l]) => `<button class="chip${vs.prio === k ? ' on' : ''}" data-p="${k}">${l}${k ? `<span class="c">${prio[k]}</span>` : ''}</button>`).join('')}
    </div>
    ${info('Cómo se prioriza y qué significa «por validar»', `<ul>
      <li><b>Confirmada</b>: el hecho está en el Excel (p. ej. cancelaciones por falta de stock, diferencia de precio entre canales, alza de ventas).</li>
      <li><b>Por validar</b>: la acción depende de datos que el Excel no trae (inventario, publicación, dimensiones, costos). Ej.: «Dejó de vender» no prueba falta de stock.</li>
      <li><b>Puntaje 0–100</b> = caída de venta en $ (hasta 30) + demanda histórica (20, percentil de venta) + tendencia (10) + valor cancelado (15) + brecha entre canales o de precio (10) + oportunidad FBF (10), multiplicado por la calidad del dato (1,0 con ≥10 u. y ≥3 días con venta; 0,85 con 5–9 u.; 0,7 con menos; ×0,85 si el período anterior está incompleto). Las referencias (P90) salen del propio archivo.</li>
      <li>Prioridad alta ≥ ${c.reglas.prioridad.alta}; media ≥ ${c.reglas.prioridad.media}. Umbrales editables en Carga de datos › Parámetros.</li>
      <li>Cada SKU aparece una sola vez; la columna «Oportunidad» muestra la principal y «+n» las demás (detalle en la ficha).</li></ul>`)}
    <div id="tbl"></div>`;

  renderTable(el.querySelector('#tbl'), {
    id: 'inicio', app, title: vs.filtro ? FILTROS[vs.filtro] : 'Oportunidades por SKU', exportName: 'oportunidades', sheet: 'Oportunidades',
    rows, sort: { key: 'prio', dir: 'desc' }, onRow: (s) => app.open(s.sku),
    columns: [
      cPrio(), cSku(), cSkuF(), cProd(), cCat(), cCatSrc(), cVentas(), cU(), cM(), cVar(), ...cWin(),
      {
        key: 'opp', label: 'Oportunidad', type: 'text', v: (s) => shown(s).label, cls: 'wrap',
        html: (s) => { const o = shown(s); const otras = s.opps.filter((x) => x !== o); return `${esc(o.label)}${otras.length ? `<span class="more" title="${esc(otras.map((x) => x.label).join(' · '))}">+${otras.length}</span>` : ''}<span class="sub">${esc(o.evidencia.length > 110 ? o.evidencia.slice(0, 108) + '…' : o.evidencia)}</span>`; },
      },
      { key: 'accion', label: 'Acción sugerida', type: 'text', v: (s) => shown(s).accion },
      { key: 'conf', label: 'Validación', type: 'text', v: (s) => (shown(s).confirmada ? 'Confirmada' : 'Por validar'), html: (s) => confTag(shown(s).confirmada) },
      cScore(),
      { key: 'evid', label: 'Evidencia', type: 'text', v: (s) => shown(s).evidencia, hidden: true },
      { key: 'otras', label: 'Todas las oportunidades', type: 'text', v: (s) => s.opps.map((o) => `${o.label} → ${o.accion} (${o.confirmada ? 'confirmada' : 'por validar'})`).join(' | '), hidden: true },
      cScoreDesc(), { ...cDiasSin(), hidden: true }, { ...cFbfShare(), hidden: true },
    ],
  });

  el.querySelector('.kpis').addEventListener('click', (e) => {
    const k = e.target.closest('[data-k]')?.dataset.k;
    if (k === 'todas') { app.vs.inicio = { filtro: '', estado: '', prio: '' }; app.render(); }
    if (k === 'fbf') app.go('fbf', { cls: 'cand' });
    if (k === 'dejo') app.go('recuperacion', { seg: 'dejo' });
    if (k === 'canc') app.go('cancelaciones');
  });
  el.querySelectorAll('[data-f]').forEach((b) => b.addEventListener('click', () => { vs.filtro = b.dataset.f; app.render(); }));
  el.querySelectorAll('[data-e]').forEach((b) => b.addEventListener('click', () => { vs.estado = b.dataset.e; app.render(); }));
  el.querySelectorAll('[data-p]').forEach((b) => b.addEventListener('click', () => { vs.prio = b.dataset.p; app.render(); }));
}
