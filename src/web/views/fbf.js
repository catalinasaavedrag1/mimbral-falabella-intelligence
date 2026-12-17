// 3. Fulfillment by Falabella: qué evaluar enviar, aumentar, reponer, revisar o mantener.
import { esc, fmtInt, fmtMoney, fmtPct, fmtDec, kpi, chips, info } from '../ui/dom.js';
import { renderTable } from '../ui/table.js';
import { FBF_CLASES } from '../../engine/index.js';
import { cSku, cSkuF, cProd, cCat, cPrio, periodLine, periodNotices, sumFooter } from './common.js';

const ORDEN = ['comenzar', 'aumentar', 'reponer', 'baja_rotacion', 'mantener_ds', 'mantener_fbf'];

export function render(app, el) {
  const c = app.ctx;
  const vs = (app.vs.fbf ||= { cls: 'cand' });
  const base = c.list.filter((s) => s.fbf);
  const n = Object.fromEntries(ORDEN.map((k) => [k, base.filter((s) => s.fbf.cls === k).length]));
  const inv = !!c.ex.cargados.inv_fbf;
  let rows = base;
  if (vs.cls === 'cand') rows = base.filter((s) => ['comenzar', 'aumentar', 'reponer'].includes(s.fbf.cls));
  else if (vs.cls) rows = base.filter((s) => s.fbf.cls === vs.cls);
  const fbfU = c.T.modelo.FBF?.u || 0, dsU = c.T.modelo.Dropshipping?.u || 0;

  el.innerHTML = `
    <div class="head"><h1>Fulfillment by Falabella</h1><span class="per">${periodLine(c)}</span></div>
    <div class="kpis">
      ${kpi('Participación FBF', fmtPct(fbfU + dsU ? fbfU / (fbfU + dsU) : null, 1), `${fmtInt(fbfU)} u. FBF · ${fmtInt(dsU)} u. Dropshipping`)}
      ${kpi('Comenzar a enviar', fmtInt(n.comenzar), 'demanda sin ventas FBF', 'data-c="comenzar"')}
      ${kpi('Aumentar participación', fmtInt(n.aumentar), 'concentración en Dropshipping', 'data-c="aumentar"')}
      ${kpi('Evaluar reposición', fmtInt(n.reponer), 'caída o pausa de ventas FBF', 'data-c="reponer"')}
      ${kpi('Baja rotación FBF', fmtInt(n.baja_rotacion), `< ${c.reglas.fbf.rotacionBaja} u./día en FBF`, 'data-c="baja_rotacion"')}
      ${kpi('Mantener Dropshipping', fmtInt(n.mantener_ds), `< ${c.reglas.fbf.minUnidadesDs} u. en el rango`, 'data-c="mantener_ds"')}
    </div>
    ${inv ? `<div class="notice info">Inventario FBF cargado (${esc(c.ex.cargados.inv_fbf.archivo)}): se calculan cobertura y cantidad sugerida para ${c.reglas.fbf.diasObjetivo} días.</div>` : `<div class="notice">Sin inventario FBF, dimensiones ni costos: todas las recomendaciones requieren validación. Que un SKU no venda por FBF no significa que no tenga stock en FBF. <a href="#/carga">Cargar inventario FBF</a></div>`}
    ${periodNotices(c)}
    ${chips([{ key: 'cand', label: 'Para actuar', count: n.comenzar + n.aumentar + n.reponer }, ...ORDEN.map((k) => ({ key: k, label: FBF_CLASES[k], count: n[k] })), { key: '', label: 'Todos', count: base.length }], vs.cls, { label: 'Clasificación', attr: 'data-c' })}
    ${info('Reglas de clasificación', `<ul>
      <li><b>Comenzar a enviar</b>: 0 u. por FBF y ≥ ${c.reglas.fbf.minUnidadesDs} u. por Dropshipping en el rango.</li>
      <li><b>Evaluar reposición</b>: las unidades FBF cayeron ${fmtPct(-c.reglas.fbf.caidaFbf)} o más entre períodos (con ≥ ${c.reglas.fbf.minPrevFbf} u. antes), o lleva ≥ ${c.reglas.fbf.diasSinFbf} días sin ventas FBF mientras Dropshipping sigue vendiendo.</li>
      <li><b>Aumentar participación</b>: vende por FBF, pero FBF es menos del ${fmtPct(c.reglas.fbf.participacionBaja)} de sus unidades y Dropshipping tiene ≥ ${c.reglas.fbf.minUnidadesDs} u.</li>
      <li><b>Baja rotación</b>: vende por FBF a menos de ${c.reglas.fbf.rotacionBaja} u./día.</li>
      <li><b>Mantener en Dropshipping</b>: sin ventas FBF y demanda bajo el umbral. <b>Mantener en FBF</b>: el resto.</li>
      <li>Con inventario FBF: cobertura = stock FBF / venta diaria; sugerido = venta diaria × ${c.reglas.fbf.diasObjetivo} días − stock FBF (tope: stock SAP si se cargó).</li></ul>`)}
    <div id="tbl"></div>`;

  const cols = [
    cSku(), cSkuF(), cProd(), cCat(),
    { key: 'ds', label: 'Dropshipping', type: 'int', v: (s) => s.dsU, html: (s) => `${fmtInt(s.dsU)}<span class="sub">${fmtMoney(s.dsM)}</span>`, expLabel: 'Dropshipping u.' },
    { key: 'dsM', label: 'Dropshipping $', type: 'money', v: (s) => s.dsM, hidden: true },
    { key: 'fbfU', label: 'FBF', type: 'int', v: (s) => s.fbfU, html: (s) => `${fmtInt(s.fbfU)}<span class="sub">${fmtMoney(s.fbfM)}</span>`, expLabel: 'FBF u.' },
    { key: 'fbfM', label: 'FBF $', type: 'money', v: (s) => s.fbfM, hidden: true },
    { key: 'rate', label: 'Venta diaria', type: 'dec', digits: 2, v: (s) => s.rate, title: 'Unidades por día en el rango (todas las modalidades)' },
    { key: 'share', label: 'Part. FBF', type: 'pct', v: (s) => s.fbfShare },
    { key: 'trend', label: 'FBF ant. → act.', type: 'text', v: (s) => `${s.fbfPrev} → ${s.fbfCur}`, sv: (s) => s.fbfCur - s.fbfPrev, title: 'Unidades FBF en el período anterior y actual' },
    { key: 'rec', label: 'Recomendación', type: 'text', v: (s) => s.fbf.label, sv: (s) => ORDEN.indexOf(s.fbf.cls) * 1e6 - s.dsU },
    { key: 'razon', label: 'Razón', type: 'text', v: (s) => s.fbf.razon, cls: 'wrap', html: (s) => `${esc(s.fbf.razon)}<span class="sub">${esc(s.fbf.validacion)}</span>` },
    { key: 'valid', label: 'Validación', type: 'text', v: (s) => s.fbf.validacion, hidden: true },
    { key: 'diasSinFbf', label: 'Días sin venta FBF', type: 'int', v: (s) => s.diasSinFbf, hidden: true },
  ];
  if (inv) cols.push(
    { key: 'stock', label: 'Stock FBF', type: 'int', v: (s) => s.fbf.stockFbf },
    { key: 'cob', label: 'Cobertura (días)', type: 'int', v: (s) => s.fbf.cobertura },
    { key: 'sug', label: 'Sugerido', type: 'int', v: (s) => s.fbf.sugerido },
    { key: 'sap', label: 'Stock SAP', type: 'int', v: (s) => s.fbf.stockSap },
  );
  cols.push(cPrio());
  renderTable(el.querySelector('#tbl'), {
    id: 'fbf', app, title: vs.cls === 'cand' ? 'Productos para actuar en FBF' : FBF_CLASES[vs.cls] || 'Todos', exportName: 'fbf', sheet: 'FBF', rows,
    sort: { key: 'rec', dir: 'asc' }, onRow: (s) => app.open(s.sku), columns: cols,
    footer: sumFooter([['ds', (s) => s.dsU], ['fbfU', (s) => s.fbfU]]),
  });
  el.querySelectorAll('[data-c]').forEach((b) => b.addEventListener('click', () => { vs.cls = b.dataset.c; app.render(); }));
}
