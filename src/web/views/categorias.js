// 6. Categorías: desempeño por categoría y los SKU que lo explican. Categoría inferida, editable o del maestro.
import { esc, fmtInt, fmtMoney, fmtPct, kpi, info, varHtml, moneyDiffHtml, toast } from '../ui/dom.js';
import { renderTable, tableState } from '../ui/table.js';
import { categoryReport } from '../../engine/index.js';
import { cSku, cSkuF, cProd, cVentas, cU, cM, cVar, cWin, cPrio, cDiasSin, cFbfShare, periodLine, periodNotices, sumFooter } from './common.js';

export function render(app, el) {
  const c = app.ctx;
  const vs = (app.vs.categorias ||= { cat: '' });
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
    ${info('Definiciones', '<ul><li><b>Crecimiento</b>: variación de la venta $ entre el período actual y el anterior.</li><li><b>Participación FBF</b>: unidades FBF / unidades (FBF + Dropshipping).</li><li><b>Dejaron de vender</b>: SKU con ventas en el período anterior y ninguna en el actual.</li><li><b>Mayor crecimiento</b>: SKU con la mayor alza en $ entre períodos.</li><li>Haz clic en una categoría para ver los SKU que explican sus resultados.</li></ul>')}
    <div id="tblCat"></div>
    <div id="detalle"></div>`;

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
        cFbfShare(), { key: 'canc', label: 'Cancel. u.', type: 'int', v: (s) => s.canc.u }, cDiasSin(),
        { key: 'opp', label: 'Oportunidad principal', type: 'text', v: (s) => (s.principal ? `${s.principal.label} → ${s.principal.accion}` : ''), cls: 'wrap' }, cPrio(),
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
