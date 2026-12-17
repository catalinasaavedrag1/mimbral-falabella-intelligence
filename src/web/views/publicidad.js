// 10. Publicidad y posicionamiento. Sin archivos de publicidad, visitas o posicionamiento sólo se listan
// candidatos para auditoría: no se afirma que un producto necesite publicidad.
import { esc, fmtInt, fmtMoney, fmtPct, fmtDec, kpi, chips, info, reqBlock, nivelTag } from '../ui/dom.js';
import { renderTable } from '../ui/table.js';
import { adsReport, ADS_CLASES } from '../../engine/index.js';
import { cSku, cProd, cCat, cTend, cSpark, cPrio, periodLine } from './common.js';

export function render(app, el) {
  const c = app.ctx, R = c.reglas;
  const vs = (app.vs.publicidad ||= { cls: '' });
  const rep = adsReport(c);
  const n = Object.fromEntries(Object.keys(ADS_CLASES).map((k) => [k, rep.rows.filter((r) => r.clases.includes(k)).length]));
  const rows = vs.cls ? rep.rows.filter((r) => r.clases.includes(vs.cls)) : rep.rows;
  const ads = [...c.ex.ads.values()];
  const inv = ads.reduce((a, x) => a + (x.inversion || 0), 0), ing = ads.reduce((a, x) => a + (x.ingresos || 0), 0);
  const sinDatos = !rep.hayAds && !rep.hayVis && !rep.hayPos;

  el.innerHTML = `
    <div class="head"><h1>Publicidad y posicionamiento</h1><span class="per">${periodLine(c)}</span></div>
    ${sinDatos ? reqBlock('Sin datos de publicidad, visitas ni posicionamiento', [
      'Sólo se listan <b>candidatos para auditoría</b>: SKU que crecen (acelerado, sostenido o emergente) y de los que no se sabe si están pautados.',
      'Carga <b>Publicidad</b> (inversión, ventas atribuidas, clics, impresiones) para ROAS, ACOS, CPC y CTR; <b>Visitas y conversión</b> para detectar fichas con muchas visitas y poca venta; <b>Publicaciones</b> con la columna posición para el posicionamiento.',
    ]) : `<div class="kpis">
      ${kpi('Inversión', rep.hayAds ? fmtMoney(inv) : '—', rep.hayAds ? `${fmtInt(ads.length)} SKU con publicidad` : 'sin archivo de publicidad')}
      ${kpi('Ventas atribuidas', rep.hayAds ? fmtMoney(ing) : '—', 'según la plataforma')}
      ${kpi('ROAS total', rep.hayAds && inv ? fmtDec(ing / inv, 1) : '—', `mínimo ${R.publicidad.roasMin}`)}
      ${kpi('ROAS bajo el mínimo', fmtInt(n.revisar_roas), 'revisar pauta', 'data-c="revisar_roas"')}
      ${kpi('Conversión mediana', rep.convMed !== null ? fmtPct(rep.convMed, 2) : '—', rep.hayVis ? 'unidades / visitas' : 'sin visitas')}
      ${kpi('Muchas visitas, poca venta', fmtInt(n.sin_conversion), 'revisar ficha y precio', 'data-c="sin_conversion"')}
    </div>`}
    ${chips([{ key: '', label: 'Todos', count: rep.rows.length }, ...Object.entries(ADS_CLASES).map(([k, l]) => ({ key: k, label: l, count: n[k] }))], vs.cls, { label: 'Clase', attr: 'data-c' })}
    ${info('Clases y fórmulas', `<ul>
      <li><b>ROAS</b> = ventas atribuidas / inversión; <b>ACOS</b> = inversión / ventas atribuidas; <b>CPC</b> = inversión / clics; <b>CTR</b> = clics / impresiones.</li>
      <li><b>ROAS bajo el mínimo</b>: ROAS &lt; ${R.publicidad.roasMin} (configurable). <b>Rentable y con demanda</b>: ROAS sobre el mínimo y el SKU crece o es clase A.</li>
      <li><b>Muchas visitas, baja conversión</b>: visitas ≥ 2× la mediana y conversión ≤ ½ de la mediana. <b>Buena conversión, pocas visitas</b>: visitas ≤ mediana y conversión ≥ 2× la mediana.</li>
      <li><b>Posicionamiento bajo</b>: posición &gt; 20 en el archivo de publicaciones. <b>Crece sin publicidad</b>: hay archivo de publicidad y el SKU crece sin aparecer en él.</li>
      <li>La venta atribuida es la que informa la plataforma; esta app no prueba que la publicidad la haya causado.</li></ul>`)}
    <div id="tbl"></div>`;

  renderTable(el.querySelector('#tbl'), {
    id: 'publicidad', app, title: vs.cls ? ADS_CLASES[vs.cls] : 'Publicidad y posicionamiento', exportName: 'publicidad', sheet: 'Publicidad', rows,
    sort: { key: 'm', dir: 'desc' }, onRow: (r) => app.open(r.sku),
    empty: 'Ningún SKU cumple las reglas con los datos cargados.',
    columns: [
      cSku(), cProd(), cCat(),
      { key: 'm', label: 'Ventas', type: 'money', v: (r) => r.m, html: (r) => `${fmtMoney(r.m)}<span class="sub">${fmtInt(r.u)} u.</span>` },
      { key: 'cls', label: 'Clase', type: 'text', v: (r) => r.clases.map((k) => ADS_CLASES[k]).join(' · '), cls: 'wrap', html: (r) => `${esc(r.label)} ${nivelTag(r.nivel)}${r.clases.length > 1 ? `<span class="sub">${esc(r.clases.slice(1).map((k) => ADS_CLASES[k]).join(' · '))}</span>` : ''}` },
      { key: 'acc', label: 'Acción', type: 'text', v: (r) => r.accion, cls: 'wrap', sm: false },
      { key: 'inv', label: 'Inversión', type: 'money', v: (r) => r.inversion, hidden: !rep.hayAds },
      { key: 'roas', label: 'ROAS', type: 'dec', digits: 1, v: (r) => r.roas, hidden: !rep.hayAds },
      { key: 'acos', label: 'ACOS', type: 'pct', v: (r) => r.acos, hidden: true },
      { key: 'cpc', label: 'CPC', type: 'money', v: (r) => r.cpc, hidden: true },
      { key: 'ctr', label: 'CTR', type: 'pct', digits: 2, v: (r) => r.ctr, hidden: true },
      { key: 'vis', label: 'Visitas', type: 'int', v: (r) => r.visitas, hidden: !rep.hayVis },
      { key: 'conv', label: 'Conversión', type: 'pct', digits: 2, v: (r) => r.conversion, hidden: !rep.hayVis },
      { key: 'pos', label: 'Posición', type: 'int', v: (r) => r.posicion, hidden: !rep.hayPos },
      cTend(), { ...cSpark(), v: (r) => r.s.tr?.spark }, { ...cPrio(R), v: (r) => r.s.prioridad || '', sv: (r) => r.s.score ?? -1, html: (r) => cPrio(R).html(r.s) },
    ],
  });
  el.querySelectorAll('[data-c]').forEach((b) => b.addEventListener('click', () => { vs.cls = b.dataset.c; app.render(); }));
}
