// 12. Análisis geográfico: venta, crecimiento, modalidades y cancelaciones por región de envío; al elegir una
// región se ven sus SKU. La región se normaliza desde el export (sin direcciones ni datos personales).
import { esc, fmtInt, fmtMoney, fmtPct, kpi, info, varHtml, moneyDiffHtml } from '../ui/dom.js';
import { renderTable } from '../ui/table.js';
import { geoReport, regionSkus } from '../../engine/index.js';
import { cSku, cProd, cCat, cTend, periodLine, periodNotices, sumFooter } from './common.js';

export function render(app, el) {
  const c = app.ctx;
  const vs = (app.vs.geografia ||= { reg: '' });
  const g = geoReport(c);
  if (vs.reg && !g.rows.some((r) => r.region === vs.reg)) vs.reg = '';
  const top = g.rows[0];
  const crece = g.rows.filter((r) => r.prev > 0 && r.u >= 10).sort((a, b) => (b.var ?? -9) - (a.var ?? -9))[0];
  const cae = g.rows.filter((r) => r.prev > 0 && r.u >= 10).sort((a, b) => (a.var ?? 9) - (b.var ?? 9))[0];
  const canc = g.rows.filter((r) => r.u + r.cancU >= 20).sort((a, b) => (b.cancRate ?? 0) - (a.cancRate ?? 0))[0];

  el.innerHTML = `
    <div class="head"><h1>Análisis geográfico</h1><span class="per">${periodLine(c)}</span></div>
    <div class="kpis">
      ${kpi('Regiones con venta', fmtInt(g.rows.filter((r) => r.u > 0).length), `${fmtInt(g.rows.reduce((a, r) => a + r.nComunas, 0))} comunas`)}
      ${kpi('Región principal', esc(top?.region || '—'), top ? `${fmtPct(top.part, 1)} de la venta` : '')}
      ${kpi('Concentración top 3', fmtPct(g.top3, 0), `índice HHI ${Math.round(g.hhi * 10000)}`)}
      ${kpi('Mayor crecimiento', esc(crece?.region || '—'), crece ? `${varHtml(crece.var)} en venta` : 'sin base comparable')}
      ${kpi('Mayor caída', esc(cae?.region || '—'), cae ? `${varHtml(cae.var)} en venta` : '')}
      ${kpi('Mayor tasa de cancelación', esc(canc?.region || '—'), canc ? `${fmtPct(canc.cancRate, 1)} · ${fmtInt(canc.logU)} u. por atraso o entrega` : '')}
    </div>
    ${periodNotices(c)}
    ${info('Cómo leerlo', '<ul><li>Región de envío normalizada desde el export; no se usan direcciones, nombres ni datos personales.</li><li>Variación = venta $ período actual vs anterior. Participación = venta de la región / venta total.</li><li>«Rápidas» = Next Day + Same Day; C&amp;C = Click &amp; Collect. Tasa de cancelación = canceladas / (vendidas + canceladas).</li><li>HHI (Herfindahl): suma de participaciones al cuadrado × 10.000; sobre 2.500 es una venta muy concentrada.</li><li>Haz clic en una región para ver sus SKU.</li></ul>')}
    <div id="tReg"></div>
    <div id="det"></div>`;

  renderTable(el.querySelector('#tReg'), {
    id: 'geo_reg', app, title: 'Regiones', exportName: 'regiones', rows: g.rows, key: (r) => r.region, sku: null, openKey: vs.reg,
    sort: { key: 'm', dir: 'desc' }, onRow: (r) => { vs.reg = vs.reg === r.region ? '' : r.region; app.render(); setTimeout(() => document.getElementById('det')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 30); },
    columns: [
      { key: 'region', label: 'Región', type: 'text', v: (r) => r.region, fixed: true, html: (r) => `<b>${esc(r.region)}</b>` },
      { key: 'm', label: 'Ventas', type: 'money', v: (r) => r.m, html: (r) => `${fmtMoney(r.m)}<span class="sub">${fmtInt(r.u)} u.</span>` },
      { key: 'u', label: 'Unidades', type: 'int', v: (r) => r.u, hidden: true },
      { key: 'part', label: 'Part.', type: 'pct', digits: 1, v: (r) => r.part },
      { key: 'var', label: 'Var.', type: 'var', v: (r) => r.var, html: (r) => `${varHtml(r.var)}<span class="sub">${moneyDiffHtml(r.cur - r.prev)}</span>` },
      { key: 'ord', label: 'Órdenes', type: 'int', v: (r) => r.ordenes, sm: false },
      { key: 'skus', label: 'SKU', type: 'int', v: (r) => r.nSkus, sm: false },
      { key: 'cat', label: 'Categoría principal', type: 'text', v: (r) => r.topCat, html: (r) => `${esc(r.topCat)}<span class="sub">${fmtPct(r.topCatPart)} de la región</span>`, sm: false },
      { key: 'mda', label: 'Modalidad principal', type: 'text', v: (r) => r.topMda, html: (r) => `${esc(r.topMda)}<span class="sub">${fmtPct(r.topMdaPart)}</span>`, hidden: true },
      { key: 'fbf', label: '% FBF', type: 'pct', v: (r) => r.fbfShare, hidden: true },
      { key: 'rap', label: '% rápidas', type: 'pct', v: (r) => r.rapShare, sm: false },
      { key: 'cc', label: '% C&C', type: 'pct', v: (r) => r.ccShare, hidden: true },
      { key: 'cancR', label: 'Tasa cancel.', type: 'pct', digits: 1, v: (r) => r.cancRate },
      { key: 'cancM', label: 'Valor cancelado', type: 'money', v: (r) => r.cancM, hidden: true },
      { key: 'logU', label: 'Cancel. por atraso/entrega', type: 'int', v: (r) => r.logU, hidden: true },
    ],
    footer: sumFooter([['m', (r) => r.m, fmtMoney], ['ord', (r) => r.ordenes]]),
  });

  if (vs.reg) {
    const rows = regionSkus(c, vs.reg);
    const det = el.querySelector('#det');
    det.innerHTML = `<div class="sec-t"><h2>SKU vendidos en ${esc(vs.reg)}</h2><span class="small muted">${fmtInt(rows.length)} SKU · clic en la región para cerrar</span></div><div id="tSku"></div>`;
    renderTable(det.querySelector('#tSku'), {
      id: 'geo_skus', app, title: `SKU en ${vs.reg}`, exportName: `region_${vs.reg}`, rows, sort: { key: 'm', dir: 'desc' }, onRow: (r) => app.open(r.sku),
      columns: [
        cSku(), cProd(), cCat(),
        { key: 'm', label: 'Ventas en la región', type: 'money', v: (r) => r.m, html: (r) => `${fmtMoney(r.m)}<span class="sub">${fmtInt(r.u)} u.</span>` },
        { key: 'part', label: 'Part. del SKU', type: 'pct', v: (r) => (r.s?.m ? r.m / r.s.m : null), title: 'Qué parte de la venta del SKU ocurre en esta región' },
        { key: 'var', label: 'Var. unidades', type: 'var', v: (r) => r.var, html: (r) => `${varHtml(r.var)}<span class="sub">${r.prevU} → ${r.curU} u.</span>` },
        { key: 'dif', label: 'Diferencia $', type: 'money', v: (r) => r.dif, html: (r) => moneyDiffHtml(r.dif), sm: false },
        { ...cTend(), v: (r) => r.s?.tr?.label || '', html: (r) => cTend().html({ tr: r.s?.tr }) },
      ],
    });
  }
}
