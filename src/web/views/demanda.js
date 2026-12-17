// 5. Demanda y tendencias: clasificación de cada SKU en 11 tendencias según magnitud, volumen, frecuencia y
// persistencia, en los horizontes que el archivo permite.
import { esc, fmtInt, fmtPct, fmtDec, kpi, chips, info, varHtml, recsHtml } from '../ui/dom.js';
import { renderTable } from '../ui/table.js';
import { TENDENCIAS, TEND_CRECE, TEND_CAE, percentile } from '../../engine/index.js';
import { cSku, cSkuF, cProd, cCat, cVentas, cPrio, cTend, cSpark, periodNotices } from './common.js';

export function render(app, el) {
  const c = app.ctx, R = c.reglas, T = R.tendencias;
  const vs = (app.vs.demanda ||= { cls: 'crece' });
  const base = c.list.filter((s) => s.tr && (s.u > 0 || s.tr.uTotal > 0));
  const n = Object.fromEntries(Object.keys(TENDENCIAS).map((k) => [k, base.filter((s) => s.tr.cls === k).length]));
  const crece = base.filter((s) => TEND_CRECE.includes(s.tr.cls)), cae = base.filter((s) => TEND_CAE.includes(s.tr.cls));
  let rows = base;
  if (vs.cls === 'crece') rows = crece;
  else if (vs.cls === 'cae') rows = cae;
  else if (vs.cls) rows = base.filter((s) => s.tr.cls === vs.cls);
  const comp = c.H.filter((h) => h.comparable);
  const tt = c.trTotal;
  const medU = percentile(base.filter((s) => s.u > 0).map((s) => s.u), 0.5);

  el.innerHTML = `
    <div class="head"><h1>Demanda y tendencias</h1><span class="per">${c.ser.n} días de historia · ${c.ser.valid.reduce((a, x) => a + x, 0)} válidos · horizontes comparables: ${comp.map((h) => h.h).join(', ') || 'ninguno'} días</span></div>
    <div class="kpis">
      ${kpi('En crecimiento', fmtInt(crece.length), `acelerado ${n.acelerado} · sostenido ${n.sostenido} · emergente ${n.emergente} · recuperación ${n.recuperacion}`, 'data-c="crece"')}
      ${kpi('En caída', fmtInt(cae.length), `abrupta ${n.abrupta} · sostenida ${n.decrecimiento} · desaceleración ${n.desaceleracion} · sin ventas ${n.sin_ventas}`, 'data-c="cae"')}
      ${kpi('Estables', fmtInt(n.estable), 'sin cambios relevantes', 'data-c="estable"')}
      ${kpi('Demanda irregular', fmtInt(n.irregular), 'venta esporádica y variable', 'data-c="irregular"')}
      ${kpi('Volumen insuficiente', fmtInt(n.insuficiente), `menos de ${T.minUnidades} u. o ${T.minDias} días con venta`, 'data-c="insuficiente"')}
      ${kpi('Cartera total', varHtml(tt.corto, { digits: 1 }), `7 días · 14 días ${tt.medio === null ? '—' : fmtPct(tt.medio, 1, true)}`)}
    </div>
    ${periodNotices(c)}
    ${chips([{ key: 'crece', label: 'Crecen', count: crece.length }, { key: 'cae', label: 'Caen', count: cae.length }, ...Object.entries(TENDENCIAS).map(([k, l]) => ({ key: k, label: l, count: n[k] })), { key: '', label: 'Todos', count: base.length }], vs.cls, { label: 'Tendencia', attr: 'data-c' })}
    ${info('Reglas de clasificación (editables en Carga de datos › Reglas)', `<ul>
      <li>Se mide la <b>venta diaria promedio en días válidos</b> (sin días parciales, atípicos, eventos ni días con quiebre) y se compara entre períodos equivalentes. Un cambio sólo cuenta si es <b>material</b>: al menos ${T.minVolumen} u. en alguna de las dos semanas y ${T.minDifUnidades} u. de diferencia.</li>
      <li><b>Crecimiento acelerado</b>: 7 días ≥ ${fmtPct(T.aceleracion, 0, true)} con ≥ ${2 * T.minVolumen} u. en la última semana y acelerando. <b>Sostenido</b>: ≥ ${fmtPct(T.crecimiento, 0, true)} sin caída en 14 días, o dos semanas sobre el nivel previo. <b>Recuperación</b>: sube después de caer.</li>
      <li><b>Demanda emergente</b>: ≥ ${T.minEmergente} u. en la última semana y ≤ 1 u. antes.</li>
      <li><b>Caída abrupta</b>: 7 días ≤ ${fmtPct(T.abrupta, 0, true)}. <b>Decrecimiento sostenido</b>: ≤ ${fmtPct(T.decrecimiento, 0, true)} y persistente (dos semanas bajo el nivel previo). <b>Desaceleración</b>: baja moderada o el crecimiento se frena.</li>
      <li><b>Sin ventas recientes</b>: ≥ ${T.diasSinVenta} días sin venta habiendo vendido ≥ ${T.minEmergente} u. en días normales. <b>Irregular</b>: venta en menos del 35 % de los días y variabilidad ≥ ${T.irregular}.</li>
      <li><b>Insuficiente</b>: menos de ${T.minUnidades} u. o de ${T.minDias} días con venta en todo el histórico. Con ${fmtInt(base.length)} SKU y una mediana de ${fmtInt(medU)} u. por SKU, muchos caen aquí: no se fuerzan conclusiones.</li>
      <li>Patrón de demanda (Syntetos-Boylan): regular, errática, intermitente o intermitente y errática, según el intervalo medio entre ventas y la variabilidad del tamaño.</li></ul>`)}
    <div id="tbl"></div>`;

  const hzCols = comp.map((hz) => ({ key: `v${hz.h}`, label: `Var. ${hz.h} d`, type: 'var', v: (s) => s.tr.h[hz.h]?.var ?? null, title: `Venta diaria: últimos ${hz.h} días válidos vs los ${hz.h} previos`, html: (s) => { const x = s.tr.h[hz.h]; return x ? `${varHtml(x.var)}<span class="sub">${fmtInt(x.prevU ?? 0)} → ${fmtInt(x.u)} u.</span>` : '<span class="muted">—</span>'; }, sm: hz.h === 7 }));
  renderTable(el.querySelector('#tbl'), {
    id: 'demanda', app, title: vs.cls === 'crece' ? 'SKU que crecen' : vs.cls === 'cae' ? 'SKU que caen' : TENDENCIAS[vs.cls] || 'Todos', exportName: 'tendencias', sheet: 'Tendencias', rows,
    sort: { key: vs.cls === 'cae' ? 'v7' : 'ventas', dir: vs.cls === 'cae' ? 'asc' : 'desc' }, onRow: (s) => app.open(s.sku), expand: (s) => recsHtml(s.opps),
    columns: [
      cSku(), cSkuF(), cProd(), cCat(), cVentas(), cTend(),
      { key: 'razon', label: 'Evidencia', type: 'text', v: (s) => s.tr.razon, cls: 'wrap', sm: false },
      ...hzCols,
      { key: 'acel', label: 'Aceleración', type: 'var', v: (s) => s.tr.aceleracion, hidden: true },
      { key: 'rate', label: 'Venta diaria', type: 'dec', digits: 2, v: (s) => s.tr.rateTotal, hidden: true, title: 'Unidades por día válido' },
      { key: 'freq', label: 'Frecuencia', type: 'pct', v: (s) => s.tr.frecuencia, title: 'Días con venta / días válidos', hidden: true },
      { key: 'cv', label: 'Variabilidad', type: 'dec', digits: 1, v: (s) => s.tr.cv, hidden: true, title: 'Coeficiente de variación de la venta diaria' },
      { key: 'pat', label: 'Patrón', type: 'text', v: (s) => s.fc?.patronLabel || '', hidden: true },
      { key: 'partCat', label: 'Part. en su categoría', type: 'pct', digits: 1, v: (s) => s.tr.partCat, hidden: true },
      { key: 'dias', label: 'Días sin venta', type: 'int', v: (s) => s.diasSinVenta, hidden: true },
      { key: 'canal7', label: 'Var. Falabella / Sodimac 7 d', type: 'text', v: (s) => `${s.tr.falVar7 === null ? '—' : fmtPct(s.tr.falVar7, 0, true)} / ${s.tr.sodVar7 === null ? '—' : fmtPct(s.tr.sodVar7, 0, true)}`, hidden: true },
      { key: 'precio7', label: 'Cambio de precio 7 d', type: 'var', v: (s) => s.tr.cambioPrecio7, hidden: true },
      cSpark(), cPrio(R),
    ],
  });
  el.querySelectorAll('[data-c]').forEach((b) => b.addEventListener('click', () => { vs.cls = b.dataset.c; app.render(); }));
  void esc; void fmtDec;
}
