// 3. Inteligencia por producto: todos los SKU con sus métricas, tendencia, pronóstico, clase ABC-XYZ,
// portafolio y estrategia FBF. Columnas configurables; el detalle completo está en la ficha.
import { esc, fmtInt, fmtMoney, fmtPct, kpi, chips, info, recsHtml } from '../ui/dom.js';
import { renderTable } from '../ui/table.js';
import { portfolioClass, PORTAFOLIO, FBF_CLASES, FBF_LETRA, NIVELES } from '../../engine/index.js';
import { cSku, cSkuF, cProd, cCat, cCatSrc, cVentas, cU, cM, cVar, cWin, cPrio, cScore, cScoreDesc, cDiasSin, cFbfShare, cTend, cSpark, cConf, cFc, periodLine, periodNotices } from './common.js';

export function render(app, el) {
  const c = app.ctx, R = c.reglas;
  const vs = (app.vs.productos ||= { port: '', abc: '', ventas: 'con' });
  for (const s of c.list) s._port ||= portfolioClass(s, c);
  let base = c.list;
  if (vs.ventas === 'con') base = base.filter((s) => s.u > 0);
  else if (vs.ventas === 'sin') base = base.filter((s) => s.u === 0);
  const nPort = Object.fromEntries(Object.keys(PORTAFOLIO).map((k) => [k, base.filter((s) => s._port.includes(k)).length]));
  let rows = base;
  if (vs.port) rows = rows.filter((s) => s._port.includes(vs.port));
  if (vs.abc) rows = rows.filter((s) => (s.abc || '') + (s.xyz || '') === vs.abc || s.abc === vs.abc);
  const conVenta = c.list.filter((s) => s.u > 0);
  const nA = conVenta.filter((s) => s.abc === 'A').length;

  el.innerHTML = `
    <div class="head"><h1>Inteligencia por producto</h1><span class="per">${periodLine(c)}</span></div>
    <div class="kpis">
      ${kpi('SKU con ventas', fmtInt(conVenta.length), `de ${fmtInt(c.list.length)} en el archivo`)}
      ${kpi('Clase A', fmtInt(nA), `${fmtPct(nA / (conVenta.length || 1), 0)} de los SKU explican el 80 % de la venta`)}
      ${kpi('Con tendencia clasificable', fmtInt(conVenta.filter((s) => s.tr && s.tr.cls !== 'insuficiente').length), 'el resto tiene poco volumen')}
      ${kpi('Creciendo', fmtInt(c.list.filter((s) => s.filtros?.has('creciendo')).length), 'acelerado, sostenido, emergente o recuperación')}
      ${kpi('Decreciendo', fmtInt(c.list.filter((s) => s.filtros?.has('decreciendo')).length), 'caída sostenida, abrupta o desaceleración')}
      ${kpi('Sin ventas recientes', fmtInt(c.list.filter((s) => s.tr?.cls === 'sin_ventas').length), `≥ ${R.tendencias.diasSinVenta} días sin venta`)}
    </div>
    ${periodNotices(c)}
    <div class="chips"><span class="lbl">Mostrar</span>${[['con', 'Con ventas'], ['sin', 'Sin ventas en el rango'], ['', 'Todos']].map(([k, l]) => `<button class="chip${vs.ventas === k ? ' on' : ''}" data-v="${k}">${l}</button>`).join('')}
      <span class="gap"></span><span class="lbl">ABC</span>${['', 'A', 'B', 'C'].map((k) => `<button class="chip${vs.abc === k ? ' on' : ''}" data-abc="${k}">${k || 'Todas'}</button>`).join('')}</div>
    ${chips([{ key: '', label: 'Todo el portafolio', count: base.length }, ...Object.entries(PORTAFOLIO).map(([k, l]) => ({ key: k, label: l, count: nPort[k] }))], vs.port, { label: 'Portafolio', attr: 'data-port' })}
    ${info('Columnas y clases', `<ul>
      <li>Usa «Columnas» para elegir qué ver (se recuerda en este navegador). La exportación incluye todas.</li>
      <li><b>ABC</b>: A hasta 80 % acumulado de la venta, B hasta 95 %, C el resto. <b>XYZ</b>: variabilidad de la venta diaria en días válidos (X ≤ 1, Y ≤ 2, Z > 2 de coeficiente de variación; requiere 14 días).</li>
      <li><b>Portafolio</b> (no excluyente): ${Object.values(PORTAFOLIO).join(', ')}.</li>
      <li>El pronóstico muestra unidades esperadas a 30 días y su rango (conservador–optimista).</li></ul>`)}
    <div id="tbl"></div>`;

  renderTable(el.querySelector('#tbl'), {
    id: 'productos', app, title: vs.port ? PORTAFOLIO[vs.port] : 'Productos', exportName: 'productos', sheet: 'Productos', rows,
    sort: { key: 'ventas', dir: 'desc' }, onRow: (s) => app.open(s.sku), expand: (s) => recsHtml(s.opps),
    columns: [
      cSku(), cSkuF(), cProd(), cCat(), cCatSrc(), cVentas(), cU(), cM(), cVar(), ...cWin(), cTend(), cSpark(),
      { key: 'abc', label: 'ABC-XYZ', type: 'text', v: (s) => `${s.abc || ''}${s.xyz && s.xyz !== '—' ? s.xyz : ''}`, sm: false },
      { key: 'port', label: 'Portafolio', type: 'text', v: (s) => s._port.map((k) => PORTAFOLIO[k]).join(', '), hidden: true },
      cFc(30), { ...cFc(7), hidden: true }, { key: 'fcConf', label: 'Confianza pronóstico', type: 'text', v: (s) => s.fc?.confianza || '', hidden: true },
      { key: 'fbf', label: 'Estrategia FBF', type: 'text', v: (s) => (s.fbf ? `${FBF_LETRA[s.fbf.cls] !== '—' ? FBF_LETRA[s.fbf.cls] + ' · ' : ''}${FBF_CLASES[s.fbf.cls]}` : ''), sm: false, hidden: false },
      cFbfShare(),
      { key: 'canal', label: 'Canal principal', type: 'text', v: (s) => (s.falU + s.sodU ? (s.falU >= s.sodU ? `Falabella ${fmtPct(s.falU / (s.falU + s.sodU))}` : `Sodimac ${fmtPct(s.sodU / (s.falU + s.sodU))}`) : ''), hidden: true },
      { key: 'pu', label: 'Precio prom.', type: 'money', v: (s) => s.puProm, hidden: true },
      { key: 'varP', label: 'Var. precio', type: 'var', v: (s) => s.varPrecio, hidden: true },
      { key: 'freq', label: 'Frecuencia', type: 'pct', v: (s) => s.tr?.frecuencia ?? null, hidden: true, title: 'Días con venta / días válidos' },
      { key: 'cv', label: 'Variabilidad (CV)', type: 'dec', digits: 2, v: (s) => s.tr?.cv ?? null, hidden: true },
      { ...cDiasSin(), hidden: true },
      { key: 'cancR', label: 'Tasa cancel.', type: 'pct', digits: 1, v: (s) => s.cancRate, hidden: true },
      { key: 'opp', label: 'Recomendación', type: 'text', v: (s) => s.principal?.label || '', cls: 'wrap', html: (s) => (s.principal ? `${esc(s.principal.label)}<span class="sub">→ ${esc(s.principal.accion)}</span>` : '<span class="muted">—</span>') },
      { key: 'nivel', label: 'Nivel', type: 'text', v: (s) => NIVELES[s.principal?.nivel] || '', hidden: true },
      { ...cConf(), hidden: true }, cPrio(R), { ...cScore(), hidden: true }, cScoreDesc(R),
    ],
  });
  el.querySelectorAll('[data-v]').forEach((b) => b.addEventListener('click', () => { vs.ventas = b.dataset.v; app.render(); }));
  el.querySelectorAll('[data-abc]').forEach((b) => b.addEventListener('click', () => { vs.abc = b.dataset.abc; app.render(); }));
  el.querySelectorAll('[data-port]').forEach((b) => b.addEventListener('click', () => { vs.port = b.dataset.port; app.render(); }));
  void fmtMoney;
}
