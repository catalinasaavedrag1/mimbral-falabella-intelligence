// 6. Categorías: desempeño por categoría y los SKU que lo explican. Categoría inferida, editable o del maestro.
import { esc, fmtInt, fmtMoney, fmtPct, fmtDec, kpi, info, tabs, varHtml, moneyDiffHtml, toast } from '../ui/dom.js';
import { paretoChart, chartWidth } from '../ui/chart.js';
import { renderTable, tableState } from '../ui/table.js';
import { categoryReport, abcXyzMatrix, ABCXYZ_ESTRATEGIA, pareto, basket } from '../../engine/index.js';
import { cSku, cSkuF, cProd, cCat, cVentas, cU, cM, cVar, cWin, cPrio, cDiasSin, cFbfShare, cTend, cSpark, periodLine, periodNotices, sumFooter } from './common.js';

export function render(app, el) {
  const c = app.ctx;
  const vs = (app.vs.categorias ||= { cat: '', tab: 'resumen', mtx: '' });
  vs.tab ||= 'resumen';
  const rep = categoryReport(c);
  if (vs.cat && !rep.some((r) => r.cat === vs.cat)) vs.cat = '';
  const sel = rep.find((r) => r.cat === vs.cat);
  const inferidas = c.list.filter((s) => s.catSrc === 'Inferida').length;
  const maestro = !!c.ex.cargados.catalogo;
  const top = rep[0];
  const crece = rep.filter((r) => r.crecimiento !== null && r.prev > 0).sort((a, b) => b.crecimiento - a.crecimiento)[0];

  el.innerHTML = `
    <div class="head"><h1>Categorías</h1><span class="per">${periodLine(c)}</span></div>
    <div class="kpis k4">
      ${kpi('Categorías', fmtInt(rep.length), maestro ? 'maestro cargado' : 'inferidas desde el nombre')}
      ${kpi('Mayor venta', esc(top?.cat || '—'), top ? `${fmtMoney(top.m)} · ${fmtPct(top.participacion, 1)}` : '')}
      ${kpi('Mayor crecimiento', esc(crece?.cat || '—'), crece ? `${varHtml(crece.crecimiento)} en ${c.W.custom ? 'el período' : c.W.n + ' días'}` : 'sin período comparable')}
      ${kpi('SKU con categoría inferida', fmtInt(inferidas), `de ${fmtInt(c.list.length)}; editables`)}
    </div>
    ${maestro ? '' : '<div class="notice">El Excel no trae categorías: se infieren por palabras clave del nombre del producto y se marcan como «inferida». Corrígelas en la ficha del producto, en bloque desde esta pantalla, o carga un catálogo maestro (SKU + categoría) en <a href="#/carga">Carga de datos</a>.</div>'}
    ${periodNotices(c)}
    ${tabs([{ key: 'resumen', label: 'Desempeño' }, { key: 'abcxyz', label: 'Matriz ABC-XYZ' }, { key: 'pareto', label: 'Pareto' }, { key: 'cesta', label: 'Venta cruzada' }], vs.tab, 'data-ctab')}
    <div id="ctab"></div>
    <div id="resumen"${vs.tab === 'resumen' ? '' : ' hidden'}>
    ${info('Definiciones', '<ul><li><b>Crecimiento</b>: variación de la venta $ entre el período actual y el anterior.</li><li><b>Participación FBF</b>: unidades FBF / unidades (FBF + Dropshipping).</li><li><b>Dejaron de vender</b>: SKU con ventas en el período anterior y ninguna en el actual.</li><li><b>Mayor crecimiento</b>: SKU con la mayor alza en $ entre períodos.</li><li>Haz clic en una categoría para ver los SKU que explican sus resultados.</li></ul>')}
    <div id="tblCat"></div>
    <div id="detalle"></div></div>`;
  el.querySelectorAll('[data-ctab]').forEach((b) => b.addEventListener('click', () => { vs.tab = b.dataset.ctab; app.render(); }));
  if (vs.tab !== 'resumen') return renderTab(app, el.querySelector('#ctab'), vs);

  renderTable(el.querySelector('#tblCat'), {
    id: 'categorias', app, title: 'Desempeño por categoría', exportName: 'categorias', sheet: 'Categorías', rows: rep, key: (r) => r.cat, sku: null, openKey: vs.cat,
    sort: { key: 'm', dir: 'desc' }, onRow: (r) => { vs.cat = vs.cat === r.cat ? '' : r.cat; app.render(); setTimeout(() => document.getElementById('detalle')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 30); },
    columns: [
      { key: 'cat', label: 'Categoría', type: 'text', v: (r) => r.cat, html: (r) => `<b>${esc(r.cat)}</b>${r.fuente !== 'Maestro/manual' ? `<span class="sub">${r.fuente.toLowerCase()}</span>` : ''}` },
      { key: 'm', label: 'Ventas', type: 'money', v: (r) => r.m },
      { key: 'u', label: 'Unidades', type: 'int', v: (r) => r.u },
      { key: 'crec', label: 'Crecimiento', type: 'var', v: (r) => r.crecimiento },
      { key: 'part', label: 'Part.', type: 'pct', digits: 1, v: (r) => r.participacion },
      { key: 'skus', label: 'SKU vendidos', type: 'int', v: (r) => r.skus },
      { key: 'fbf', label: 'Part. FBF', type: 'pct', v: (r) => r.fbfShare },
      { key: 'canc', label: 'Cancelado', type: 'money', v: (r) => r.cancM, html: (r) => `${fmtMoney(r.cancM)}<span class="sub">${fmtInt(r.cancU)} u.</span>` },
      { key: 'cancU', label: 'Cancelado u.', type: 'int', v: (r) => r.cancU, hidden: true },
      { key: 'dejaron', label: 'Dejaron de vender', type: 'int', v: (r) => r.dejaron },
      { key: 'top', label: 'Mayor crecimiento', type: 'text', v: (r) => (r.topSku ? `${r.topSku} ${r.topProd}` : ''), cls: 'wrap', html: (r) => (r.topSku ? `<span class="sku">${esc(r.topSku)}</span> ${esc(r.topProd.slice(0, 40))}<span class="sub">${moneyDiffHtml(r.topDif)}</span>` : '<span class="muted">—</span>') },
      { key: 'opp', label: 'Oportunidades', type: 'int', v: (r) => r.oportunidades, title: 'SKU con al menos una oportunidad' },
    ],
    footer: sumFooter([['m', (r) => r.m, fmtMoney], ['u', (r) => r.u], ['skus', (r) => r.skus], ['dejaron', (r) => r.dejaron], ['opp', (r) => r.oportunidades]]),
  });

  const det = el.querySelector('#detalle');
  if (sel) {
    det.innerHTML = `
      <div class="sec-t"><h2>SKU de ${esc(sel.cat)}</h2><span class="muted small">${fmtInt(sel.lista.length)} SKU · ${fmtMoney(sel.m)} · clic en «Desempeño por categoría» para cerrar</span></div>
      <div class="chips"><span class="lbl">Asignar categoría a los seleccionados</span>
        <input class="ctl" id="bulkCat" list="bulkCatList" placeholder="Categoría" style="width:200px"><datalist id="bulkCatList">${c.categorias.map((x) => `<option value="${esc(x)}"></option>`).join('')}</datalist>
        <button class="btn sm" id="bulkApply">Aplicar</button>
        ${Object.keys(app.manualCats).length ? `<button class="btn link sm" id="bulkReset" title="Borra todas las correcciones manuales">Quitar correcciones manuales (${Object.keys(app.manualCats).length})</button>` : ''}
      </div>
      <div id="tblSku"></div>`;
    renderTable(det.querySelector('#tblSku'), {
      id: 'categoria_skus', app, title: `SKU de ${sel.cat}`, exportName: `categoria_${sel.cat}`, sheet: 'SKU categoría', rows: sel.lista,
      sort: { key: 'ventas', dir: 'desc' }, onRow: (s) => app.open(s.sku),
      columns: [
        cSku(), cSkuF(), cProd(), { key: 'src', label: 'Fuente', type: 'text', v: (s) => s.catSrc }, cVentas(), cU(), cM(), cVar(), ...cWin(),
        { key: 'dif', label: 'Diferencia $', type: 'money', v: (s) => s.dif, html: (s) => moneyDiffHtml(s.dif) },
        cFbfShare(), { key: 'canc', label: 'Cancel. u.', type: 'int', v: (s) => s.canc.u, sm: false }, cDiasSin(), cTend(),
        { key: 'opp', label: 'Recomendación principal', type: 'text', v: (s) => (s.principal ? `${s.principal.label} → ${s.principal.accion}` : ''), cls: 'wrap' }, cPrio(c.reglas),
      ],
    });
    det.querySelector('#bulkApply').addEventListener('click', () => {
      const cat = det.querySelector('#bulkCat').value.trim();
      const skus = [...tableState('categoria_skus').sel];
      if (!cat) return toast('Escribe o elige una categoría');
      if (!skus.length) return toast('Selecciona SKU en la tabla');
      tableState('categoria_skus').sel.clear();
      app.setManualCats(skus, cat);
    });
    det.querySelector('#bulkReset')?.addEventListener('click', () => { app.clearManualCats(); toast('Correcciones manuales borradas'); });
  }
}

function renderTab(app, el, vs) {
  const c = app.ctx, R = c.reglas;
  const conVenta = c.list.filter((s) => s.u > 0);
  if (vs.tab === 'abcxyz') {
    const m = abcXyzMatrix(conVenta);
    const tot = conVenta.reduce((a, s) => a + s.m, 0) || 1;
    const sel = vs.mtx && m[vs.mtx] ? m[vs.mtx] : null;
    const sinXyz = conVenta.filter((s) => !s.xyz || s.xyz === '—');
    el.innerHTML = `
      <div class="notice">ABC por venta acumulada (A hasta 80 %, B hasta 95 %); XYZ por variabilidad diaria en días válidos (X ≤ 1, Y ≤ 2, Z > 2 de coeficiente de variación). Con datos diarios casi todo es Z: la matriz sirve para separar lo estable de lo errático, no para planificar stock por sí sola.</div>
      ${sinXyz.length ? `<div class="notice">${fmtInt(sinXyz.length)} SKU con ventas no tienen XYZ (menos de 14 días válidos o sin variabilidad medible).</div>` : ''}
      <div class="tbl-scroll"><table class="mtx"><thead><tr><th></th>${['X', 'Y', 'Z'].map((x) => `<th>${x} · ${x === 'X' ? 'estable' : x === 'Y' ? 'variable' : 'errática'}</th>`).join('')}</tr></thead><tbody>
        ${['A', 'B', 'C'].map((a) => `<tr><th>${a}</th>${['X', 'Y', 'Z'].map((x) => { const k = a + x, v = m[k]; return `<td class="${vs.mtx === k ? 'on' : ''}" data-mtx="${k}" title="${esc(ABCXYZ_ESTRATEGIA[k])}"><b>${fmtInt(v.n)}</b><span>SKU · ${fmtPct(v.m / tot, 0)} venta</span></td>`; }).join('')}</tr>`).join('')}
      </tbody></table></div>
      ${sel ? `<div class="sec-t"><h2>${vs.mtx}</h2><span class="small">${esc(ABCXYZ_ESTRATEGIA[vs.mtx])}</span></div><div id="mtxTbl"></div>` : '<div class="small muted" style="margin-top:6px">Haz clic en una celda para ver sus SKU y la estrategia sugerida.</div>'}`;
    el.querySelectorAll('[data-mtx]').forEach((td) => td.addEventListener('click', () => { vs.mtx = vs.mtx === td.dataset.mtx ? '' : td.dataset.mtx; app.render(); }));
    if (sel) renderTable(el.querySelector('#mtxTbl'), {
      id: 'cat_mtx', app, title: `SKU ${vs.mtx}`, exportName: `abcxyz_${vs.mtx}`, rows: sel.skus, sort: { key: 'ventas', dir: 'desc' }, onRow: (s) => app.open(s.sku),
      columns: [cSku(), cProd(), cCat(), cVentas(), { key: 'cv', label: 'Variabilidad', type: 'dec', digits: 1, v: (s) => s.tr?.cv ?? null }, { key: 'freq', label: 'Frecuencia', type: 'pct', v: (s) => s.tr?.frecuencia ?? null }, cTend(), cSpark(), cPrio(R)],
    });
    return;
  }
  if (vs.tab === 'pareto') {
    const p = pareto(conVenta);
    const byCat = new Map();
    for (const s of conVenta) byCat.set(s.cat, (byCat.get(s.cat) || 0) + s.m);
    const cats = [...byCat].sort((a, b) => b[1] - a[1]);
    const totM = cats.reduce((a, x) => a + x[1], 0) || 1;
    let acc = 0;
    el.innerHTML = `
      <div class="kpis k4">
        ${kpi('SKU para el 80 % de la venta', fmtInt(p.n80), `${fmtPct(p.n80 / (p.n || 1), 0)} de ${fmtInt(p.n)} SKU con venta`)}
        ${kpi('Top 10 SKU', fmtPct(p.top10, 0), 'de la venta')}
        ${kpi('Top 20 % de los SKU', fmtPct(p.top20, 0), 'de la venta')}
        ${kpi('SKU principal', fmtPct(p.top1, 1), 'de la venta')}
      </div>
      ${paretoChart(p, { width: chartWidth(), height: 180 })}
      <div class="sec-t"><h2>Concentración por categoría</h2></div>
      <div class="tbl-wrap"><div class="tbl-scroll"><table class="t"><thead><tr><th class="nosort">Categoría</th><th class="num nosort">Venta</th><th class="num nosort">Part.</th><th class="num nosort">Acumulado</th></tr></thead><tbody>
        ${cats.map(([k, v]) => { acc += v; return `<tr><td>${esc(k)}</td><td class="num">${fmtMoney(v)}</td><td class="num">${fmtPct(v / totM, 1)}</td><td class="num">${fmtPct(acc / totM, 0)}</td></tr>`; }).join('')}
      </tbody></table></div></div>`;
    return;
  }
  // Venta cruzada
  const b = basket(c, 2);
  el.innerHTML = `
    <div class="kpis k3">
      ${kpi('Órdenes', fmtInt(b.ordenes), 'en el rango y base elegidos')}
      ${kpi('Órdenes con más de un SKU', fmtInt(b.multi), fmtPct(b.ordenes ? b.multi / b.ordenes : null, 1))}
      ${kpi('Pares repetidos', fmtInt(b.pares.length), 'comprados juntos en ≥ 2 órdenes')}
    </div>
    ${info('Cómo leerlo', '<ul><li><b>Soporte</b>: órdenes con ambos / órdenes. <b>Confianza A→B</b>: de las órdenes con A, cuántas traen B. <b>Lift</b> &gt; 1: se compran juntos más de lo esperado por azar.</li><li>A es el producto de mayor precio; «accesorio» marca un B que cuesta ≤ 35 % de A: candidato a venta complementaria o pack.</li><li>Es asociación observada en pocas órdenes, no causalidad.</li></ul>')}
    <div id="bTbl"></div>`;
  renderTable(el.querySelector('#bTbl'), {
    id: 'cat_cesta', app, title: 'Productos comprados juntos', exportName: 'venta_cruzada', rows: b.pares, key: (r) => r.key, sku: (r) => r.a, sort: { key: 'n', dir: 'desc' }, onRow: (r) => app.open(r.a),
    empty: 'No hay pares de productos repetidos en las órdenes del rango.',
    columns: [
      { key: 'a', label: 'Producto A', type: 'text', v: (r) => `${r.a} ${r.prodA}`, cls: 'wrap', html: (r) => `<span class="sku">${esc(r.a)}</span> ${esc(r.prodA)}<span class="sub">${esc(r.catA || '')}</span>` },
      { key: 'b', label: 'Producto B', type: 'text', v: (r) => `${r.b} ${r.prodB}`, cls: 'wrap', html: (r) => `<span class="sku">${esc(r.b)}</span> ${esc(r.prodB)}<span class="sub">${esc(r.catB || '')}${r.accesorio ? ' · accesorio' : ''}</span>` },
      { key: 'n', label: 'Órdenes juntas', type: 'int', v: (r) => r.n },
      { key: 'conf', label: 'Confianza A→B', type: 'pct', v: (r) => r.confAB, sm: false },
      { key: 'confBA', label: 'Confianza B→A', type: 'pct', v: (r) => r.confBA, hidden: true },
      { key: 'lift', label: 'Lift', type: 'dec', digits: 1, v: (r) => r.lift },
      { key: 'sop', label: 'Soporte', type: 'pct', digits: 2, v: (r) => r.soporte, hidden: true },
      { key: 'acc', label: 'Accesorio', type: 'text', v: (r) => (r.accesorio ? 'Sí' : ''), hidden: true },
    ],
  });
  void fmtDec;
}
