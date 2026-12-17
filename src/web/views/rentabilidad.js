// 14. Rentabilidad: sólo con costos cargados. Sin ellos no se calcula nada (no se inventan márgenes).
import { esc, fmtInt, fmtMoney, fmtPct, kpi, tabs, info, reqBlock } from '../ui/dom.js';
import { renderTable } from '../ui/table.js';
import { profitReport } from '../../engine/index.js';
import { cSku, cProd, cCat, cTend, periodLine } from './common.js';

const aggCols = (label) => [
  { key: 'key', label, type: 'text', v: (r) => r.key || r.cat, fixed: true },
  { key: 'ing', label: 'Ingresos', type: 'money', v: (r) => r.ingresos },
  { key: 'costo', label: 'Costo', type: 'money', v: (r) => r.costo, sm: false },
  { key: 'bruto', label: 'Margen bruto', type: 'money', v: (r) => r.bruto, html: (r) => `${fmtMoney(r.bruto)}<span class="sub">${fmtPct(r.margenBruto, 1)}</span>` },
  { key: 'com', label: 'Comisión', type: 'money', v: (r) => r.comision, sm: false },
  { key: 'log', label: 'Logística', type: 'money', v: (r) => r.logistica, sm: false },
  { key: 'pub', label: 'Publicidad', type: 'money', v: (r) => r.publicidad, hidden: true },
  { key: 'contrib', label: 'Contribución', type: 'money', v: (r) => r.contrib, html: (r) => `<span class="${r.contrib < 0 ? 'down' : ''}">${fmtMoney(r.contrib)}</span><span class="sub">${fmtPct(r.margenContrib, 1)}</span>` },
];

export function render(app, el) {
  const c = app.ctx;
  const vs = (app.vs.rentabilidad ||= { tab: 'sku' });
  const rep = profitReport(c);
  el.innerHTML = `<div class="head"><h1>Rentabilidad</h1><span class="per">${periodLine(c)}</span></div><div id="body"></div>`;
  const body = el.querySelector('#body');
  if (!rep.disponible) {
    body.innerHTML = reqBlock('Este módulo requiere costos', [
      '<b>Costos (SAP)</b> por SKU: costo unitario y, si existe, costo de preparación. Es obligatorio: sin costos no se calcula ningún margen.',
      '<b>Comisiones y costo de despacho</b>: comisión del marketplace y costo logístico propio (Dropshipping).',
      '<b>Tarifas FBF</b> (por SKU o categoría): tarifa por unidad, almacenamiento diario y retiro, para comparar FBF contra Dropshipping.',
      '<b>Publicidad</b> (opcional): se descuenta de la contribución del SKU.',
    ]) + '<div class="small muted">Con esos archivos se calcula margen bruto y de contribución por SKU, canal, modelo logístico y categoría, el mejor modelo logístico por unidad y el costo de mantener inventario en FBF.</div>';
    return;
  }
  const t = rep.total;
  const neg = rep.rows.filter((r) => r.contrib < 0);
  body.innerHTML = `
    <div class="kpis">
      ${kpi('Ingresos con costo', fmtMoney(t.ingresos), `${fmtInt(rep.rows.length)} SKU${rep.sinCosto ? ` · ${rep.sinCosto} sin costo, excluidos` : ''}`)}
      ${kpi('Margen bruto', fmtMoney(t.bruto), fmtPct(t.margenBruto, 1))}
      ${kpi('Contribución', fmtMoney(t.contrib), fmtPct(t.margenContrib, 1))}
      ${kpi('Comisiones + logística', fmtMoney(t.comision + t.logistica), `${fmtPct(t.ingresos ? (t.comision + t.logistica) / t.ingresos : null, 1)} de los ingresos`)}
      ${kpi('SKU con contribución negativa', fmtInt(neg.length), fmtMoney(neg.reduce((a, r) => a + r.contrib, 0)))}
      ${kpi('Mejor en FBF', fmtInt(rep.rows.filter((r) => r.mejorModelo === 'FBF').length), `Dropshipping: ${fmtInt(rep.rows.filter((r) => r.mejorModelo === 'Dropshipping').length)}`)}
    </div>
    ${rep.faltan.length ? `<div class="notice">Faltan ${esc(rep.faltan.join(', '))}: la contribución no los descuenta y puede estar sobreestimada.</div>` : ''}
    ${tabs([{ key: 'sku', label: 'Por SKU', count: rep.rows.length }, { key: 'canal', label: 'Por canal' }, { key: 'modelo', label: 'Por modelo logístico' }, { key: 'cat', label: 'Por categoría', count: rep.porCategoria.length }], vs.tab, 'data-tab')}
    ${info('Fórmulas', `<ul><li>Margen bruto = ingresos (precio pagado) − costo × unidades.</li><li>Contribución = margen bruto − comisión − costo logístico − preparación − publicidad.</li><li>Por unidad: FBF descuenta la tarifa FBF y el almacenamiento de media cobertura objetivo; Dropshipping descuenta el costo de despacho propio. «Mejor modelo» compara ambos (requiere tarifas o costo de despacho).</li><li>Costo de mantener en FBF (30 días) = valor del stock FBF × costo de capital ${fmtPct(c.reglas.rentabilidad.costoCapitalMensual, 1)} + almacenamiento.</li></ul>`)}
    <div id="tbl"></div>`;
  body.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => { vs.tab = b.dataset.tab; app.render(); }));
  const tbl = body.querySelector('#tbl');
  if (vs.tab === 'canal') return renderTable(tbl, { id: 'rent_canal', app, title: 'Rentabilidad por canal', exportName: 'rentabilidad_canal', rows: rep.porCanal, key: (r) => r.key, sku: null, columns: aggCols('Canal') });
  if (vs.tab === 'modelo') return renderTable(tbl, { id: 'rent_modelo', app, title: 'Rentabilidad por modelo logístico', exportName: 'rentabilidad_modelo', rows: rep.porModelo, key: (r) => r.key, sku: null, columns: aggCols('Modelo') });
  if (vs.tab === 'cat') return renderTable(tbl, { id: 'rent_cat', app, title: 'Rentabilidad por categoría', exportName: 'rentabilidad_categoria', rows: rep.porCategoria, key: (r) => r.cat, sku: null, sort: { key: 'contrib', dir: 'desc' }, columns: aggCols('Categoría') });
  renderTable(tbl, {
    id: 'rent_sku', app, title: 'Rentabilidad por SKU', exportName: 'rentabilidad_sku', sheet: 'Rentabilidad', rows: rep.rows, sort: { key: 'contrib', dir: 'asc' }, onRow: (r) => app.open(r.sku),
    columns: [
      cSku(), cProd(), cCat(), ...aggCols('').slice(1),
      { key: 'unit', label: 'Contribución por unidad', type: 'money', v: (r) => r.porUnidad, sm: false },
      { key: 'uDs', label: 'Por unidad Dropshipping', type: 'money', v: (r) => r.unitDs, hidden: true },
      { key: 'uFbf', label: 'Por unidad FBF', type: 'money', v: (r) => r.unitFbf, hidden: true },
      { key: 'mejor', label: 'Mejor modelo', type: 'text', v: (r) => r.mejorModelo || '', sm: false },
      { key: 'vinv', label: 'Valor stock FBF', type: 'money', v: (r) => r.valorInv, hidden: true },
      { key: 'mant', label: 'Costo de mantener 30 d', type: 'money', v: (r) => r.mantener, hidden: true },
      cTend(),
    ],
  });
}
