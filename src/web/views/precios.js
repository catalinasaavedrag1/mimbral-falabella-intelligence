// 9. Precios y competitividad: precios registrados en los pedidos (promedio, rango, cambios, diferencias entre
// canales y modelos) y, con costos y competencia, margen, precio mínimo rentable y precio sugerido.
// Nunca se sugiere un precio bajo el mínimo rentable.
import { esc, fmtInt, fmtMoney, fmtPct, kpi, chips, info, reqBlock, varHtml, recsHtml } from '../ui/dom.js';
import { renderTable } from '../ui/table.js';
import { cSku, cSkuF, cProd, cCat, cVentas, cTend, cPrio, periodLine } from './common.js';

const TIPOS = { margen_negativo: 'Margen negativo', margen_bajo: 'Margen bajo', precio_competencia: 'Más caro que la competencia', precio_subir: 'Más barato que la competencia', precio_canal: 'Precio distinto entre canales', precio_cambio: 'Subió el precio y bajó la venta', cancel_precio: 'Cancelaciones por precio' };

export function render(app, el) {
  const c = app.ctx, P = c.reglas.precios, ex = c.ex.cargados;
  const vs = (app.vs.precios ||= { tipo: 'todos' });
  const base = c.list.filter((s) => s.u > 0 && s.precio);
  const tiene = (s, t) => s.opps.some((o) => o.tipo === t);
  const n = Object.fromEntries(Object.keys(TIPOS).map((k) => [k, base.filter((s) => tiene(s, k)).length]));
  const conRec = base.filter((s) => s.opps.some((o) => TIPOS[o.tipo]));
  let rows = base;
  if (vs.tipo === 'todos') rows = conRec;
  else if (vs.tipo === 'cambio') rows = base.filter((s) => s.tr?.cambioPrecio7 !== null && s.tr?.cambioPrecio7 !== undefined && Math.abs(s.tr.cambioPrecio7) >= 0.05);
  else if (vs.tipo) rows = base.filter((s) => tiene(s, vs.tipo));
  const conMargen = base.filter((s) => s.precio.margen !== null);
  const margenProm = conMargen.length ? conMargen.reduce((a, s) => a + s.precio.margen * s.m, 0) / conMargen.reduce((a, s) => a + s.m, 0) : null;
  const cambian = base.filter((s) => s.tr?.cambioPrecio7 !== null && s.tr?.cambioPrecio7 !== undefined && Math.abs(s.tr.cambioPrecio7) >= 0.05).length;

  el.innerHTML = `
    <div class="head"><h1>Precios y competitividad</h1><span class="per">${periodLine(c)}</span></div>
    <div class="kpis">
      ${kpi('Diferencias entre canales', fmtInt(n.precio_canal), `≥ ${fmtPct(c.reglas.canales.difPrecio)} entre Falabella y Sodimac`, 'data-t="precio_canal"')}
      ${kpi('Cambiaron de precio', fmtInt(cambian), '≥ 5 % en la última semana', 'data-t="cambio"')}
      ${kpi('Cancelaciones por precio', fmtInt(n.cancel_precio), 'precio, descuento o cuotas', 'data-t="cancel_precio"')}
      ${kpi('Margen ponderado', ex.costos ? fmtPct(margenProm, 1) : '—', ex.costos ? `${fmtInt(conMargen.length)} SKU con costo` : 'requiere costos')}
      ${kpi('Margen bajo o negativo', ex.costos ? fmtInt(n.margen_bajo + n.margen_negativo) : '—', ex.costos ? `alerta bajo ${fmtPct(P.margenAlerta)}` : 'requiere costos', 'data-t="margen_bajo"')}
      ${kpi('Frente a la competencia', ex.competencia ? `${fmtInt(n.precio_competencia)} / ${fmtInt(n.precio_subir)}` : '—', ex.competencia ? 'más caros / más baratos' : 'requiere precios de competencia', 'data-t="precio_competencia"')}
    </div>
    ${!ex.costos || !ex.competencia ? reqBlock('Para completar este módulo', [
      !ex.costos ? '<b>Costos (SAP)</b>: margen, alerta de margen bajo y precio mínimo rentable. Con <b>Comisiones</b> y <b>Tarifas FBF</b> el margen es de contribución.' : '',
      !ex.competencia ? '<b>Precios de competencia</b>: más caro o más barato, precio sugerido e impacto a volumen constante.' : '',
      'Sin ellos se muestran sólo los precios registrados en los pedidos.',
    ].filter(Boolean)) : ''}
    ${chips([{ key: 'todos', label: 'Con recomendación de precio', count: conRec.length }, ...Object.entries(TIPOS).map(([k, l]) => ({ key: k, label: l, count: n[k] })), { key: 'cambio', label: 'Cambio de precio reciente', count: cambian }, { key: '', label: 'Todos los SKU con venta', count: base.length }], vs.tipo, { label: 'Ver', attr: 'data-t' })}
    ${info('Fórmulas y resguardos', `<ul>
      <li>Precio unitario = precio de lista del pedido; precio pagado = unitario − cupón. Promedios ponderados por unidades.</li>
      <li>Margen de contribución = (precio pagado − costo − comisión − costo logístico − preparación) / precio pagado. Alerta bajo ${fmtPct(P.margenAlerta)} (configurable).</li>
      <li>Precio mínimo rentable = (costo + logística + preparación) / (1 − comisión − margen mínimo ${fmtPct(P.margenMin)}). <b>Nunca se recomienda bajar bajo ese precio</b> aunque la competencia esté más barata.</li>
      <li>Con competencia: diferencia ≥ ${fmtPct(P.difCompetencia)} se informa; el impacto se calcula a volumen constante con el pronóstico a 30 días (la elasticidad no se conoce).</li>
      <li>La relación entre cambios de precio y de volumen es una <b>asociación observada</b>, no prueba causalidad.</li></ul>`)}
    <div id="tbl"></div>`;

  renderTable(el.querySelector('#tbl'), {
    id: 'precios', app, title: TIPOS[vs.tipo] || 'Precios por SKU', exportName: 'precios', sheet: 'Precios', rows,
    sort: { key: 'ventas', dir: 'desc' }, onRow: (s) => app.open(s.sku),
    expand: (s) => `${s.precio.asociacion ? `<div class="small" style="margin-bottom:4px">${esc(s.precio.asociacion)}</div>` : ''}${recsHtml(s.opps.filter((o) => TIPOS[o.tipo]))}`,
    columns: [
      cSku(), cSkuF(), cProd(), cCat(), cVentas(),
      { key: 'pu', label: 'Precio prom.', type: 'money', v: (s) => s.puProm, html: (s) => `${fmtMoney(s.puProm)}<span class="sub">${fmtMoney(s.minPu)}–${fmtMoney(s.maxPu)}</span>` },
      { key: 'pp', label: 'Precio pagado', type: 'money', v: (s) => s.ppProm, hidden: true },
      { key: 'var', label: 'Var. precio', type: 'var', v: (s) => s.varPrecio, title: 'Primer vs último precio registrado en el rango', sm: false },
      { key: 'c7', label: 'Cambio 7 d', type: 'var', v: (s) => s.tr?.cambioPrecio7 ?? null, hidden: true },
      { key: 'fal', label: 'Falabella', type: 'money', v: (s) => s.falPu, hidden: true },
      { key: 'sod', label: 'Sodimac', type: 'money', v: (s) => s.sodPu, hidden: true },
      { key: 'difC', label: 'Dif. canales', type: 'pct', v: (s) => s.ch?.difPrecio ?? null, html: (s) => (s.ch?.difPrecio == null ? '<span class="muted">—</span>' : fmtPct(s.ch.difPrecio, 0, true)), title: '(Falabella − Sodimac) / menor precio', sm: false },
      { key: 'difM', label: 'Dif. FBF vs Drop.', type: 'pct', v: (s) => s.precio.difModelos, hidden: true },
      { key: 'comp', label: 'Competencia', type: 'money', v: (s) => s.precio.compPrecio, hidden: !ex.competencia, html: (s) => (s.precio.compPrecio ? `${fmtMoney(s.precio.compPrecio)}<span class="sub">${varHtml(s.precio.difComp)}${s.precio.competidor ? ' · ' + esc(s.precio.competidor) : ''}</span>` : '<span class="muted">—</span>') },
      { key: 'margen', label: 'Margen', type: 'pct', digits: 1, v: (s) => s.precio.margen, hidden: !ex.costos, html: (s) => (s.precio.margen === null ? '<span class="muted">—</span>' : `<span class="${s.precio.margen < 0 ? 'down' : ''}">${fmtPct(s.precio.margen, 1)}</span>`) },
      { key: 'minR', label: 'Mínimo rentable', type: 'money', v: (s) => s.precio.minRentable, hidden: !ex.costos },
      { key: 'sug', label: 'Precio sugerido', type: 'money', v: (s) => s.precio.sugerido, hidden: !ex.competencia, html: (s) => (s.precio.sugerido ? `${fmtMoney(s.precio.sugerido)}${s.precio.margenDespues !== null ? `<span class="sub">margen ${fmtPct(s.precio.margenDespues, 1)}</span>` : ''}` : '<span class="muted">—</span>') },
      { key: 'rec', label: 'Recomendación', type: 'text', v: (s) => s.opps.filter((o) => TIPOS[o.tipo]).map((o) => o.label).join(' · '), cls: 'wrap', html: (s) => { const o = s.opps.find((x) => TIPOS[x.tipo]); return o ? `${esc(o.label)}<span class="sub">→ ${esc(o.accion)}</span>` : '<span class="muted">—</span>'; } },
      { key: 'asoc', label: 'Precio y volumen', type: 'text', v: (s) => s.precio.asociacion || '', hidden: true },
      cTend(), cPrio(c.reglas),
    ],
  });
  el.querySelectorAll('[data-t]').forEach((b) => b.addEventListener('click', () => { vs.tipo = b.dataset.t; app.render(); }));
}
