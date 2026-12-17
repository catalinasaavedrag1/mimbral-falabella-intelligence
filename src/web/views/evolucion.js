// 2. Evolución de ventas: venta diaria, comparación por horizonte (3 a 90 días, sólo los que el archivo
// permite) y evolución por categoría, canal y modelo logístico. Tasas diarias sobre días válidos.
import { esc, fmtInt, fmtMoney, fmtPct, fmtDec, kpi, info, varHtml, moneyDiffHtml, dayLabel, tendTag } from '../ui/dom.js';
import { renderTable } from '../ui/table.js';
import { dailyChart, sparkline, chartWidth } from '../ui/chart.js';
import { groupTrend, winSum, classifyTrend } from '../../engine/index.js';
import { periodLine, excludedDays, serieOf, sumSeries } from './common.js';

export function render(app, el) {
  const c = app.ctx, ser = c.ser, H = c.H, T = c.trTotal;
  const vs = (app.vs.evolucion ||= { met: 'u', desg: 'modelo', dim: 'cat' });
  const serie = serieOf(c);
  const validos = ser.valid.reduce((a, x) => a + x, 0);
  const tasa = T.rateTotal;
  const disp = H.filter((h) => h.disponible);

  // Evolución por grupo: categorías (suma de sus SKU), canal y modelo (unidades).
  let grupos;
  if (vs.dim === 'cat') {
    const by = new Map();
    for (const s of c.list) { if (!by.has(s.cat)) by.set(s.cat, []); by.get(s.cat).push(s.sku); }
    grupos = [...by].map(([cat, skus]) => {
      const t = groupTrend(ser, skus, H);
      const x = sumSeries(c, skus);
      const cls = classifyTrend(t, c.reglas, null, null);
      return { key: cat, t, cls, spark: Array.from(x.u.slice(Math.max(0, ser.n - 42))), m: c.list.filter((s) => s.cat === cat).reduce((a, s) => a + s.m, 0) };
    });
  } else {
    const defs = vs.dim === 'canal' ? [['Falabella', 'fal'], ['Sodimac', 'sod']] : [['FBF', 'fbf'], ['Dropshipping', 'ds']];
    grupos = defs.map(([label, k]) => {
      const arr = ser.tot[k];
      const t = { h: {} };
      for (const hz of H) {
        if (!hz.comparable) continue;
        const a = winSum(ser, arr, hz.cur.a, hz.cur.b, ser.valid), b = winSum(ser, arr, hz.prev.a, hz.prev.b, ser.valid);
        const r = a.d ? a.s / a.d : null, rp = b.d ? b.s / b.d : null;
        t.h[hz.h] = { u: winSum(ser, arr, hz.cur.a, hz.cur.b).s, prevU: winSum(ser, arr, hz.prev.a, hz.prev.b).s, var: r !== null && rp > 0 ? (r - rp) / rp : null };
      }
      return { key: label, t, cls: null, spark: Array.from(arr.slice(Math.max(0, ser.n - 42))), m: null };
    });
  }

  el.innerHTML = `
    <div class="head"><h1>Evolución de ventas</h1><span class="per">${periodLine(c)}</span></div>
    <div class="kpis">
      ${kpi('Ventas del período', fmtMoney(c.T.m), `${fmtInt(c.T.u)} u. · ${fmtInt(c.T.ordenes)} órdenes`)}
      ${kpi('Ticket promedio', fmtMoney(c.T.ordenes ? c.T.m / c.T.ordenes : null), 'venta / órdenes')}
      ${kpi('Venta diaria', `${fmtDec(tasa, 1)} u.`, `${validos} días válidos de ${ser.n}`)}
      ${kpi('Variación 7 días', varHtml(T.corto, { digits: 1 }), T.h[7] ? `${fmtInt(T.h[7].prevU)} → ${fmtInt(T.h[7].u)} u.` : 'no comparable')}
      ${kpi('Variación 14 días', varHtml(T.medio, { digits: 1 }), T.h[14] ? `${fmtInt(T.h[14].prevU ?? 0)} → ${fmtInt(T.h[14].u)} u.` : 'no comparable')}
      ${kpi('Aceleración', varHtml(T.aceleracion, { digits: 1 }), 'tendencia de la última semana vs la previa')}
    </div>
    <div class="chips">
      <span class="lbl">Medir</span>${[['u', 'Unidades'], ['m', 'Venta $']].map(([k, l]) => `<button class="chip${vs.met === k ? ' on' : ''}" data-met="${k}">${l}</button>`).join('')}
      <span class="gap"></span><span class="lbl">Desglose</span>${[['', 'Total'], ['modelo', 'FBF / Dropshipping'], ['canal', 'Falabella / Sodimac']].map(([k, l]) => `<button class="chip${vs.desg === k ? ' on' : ''}" data-desg="${k}">${l}</button>`).join('')}
    </div>
    ${dailyChart(serie, { stacked: vs.desg || false, metric: vs.met, W: c.W, width: chartWidth(), height: 170, atipicos: c.atipicos, excluidos: excludedDays(c).filter((d) => !c.atipicos.includes(d)) })}
    <div class="sec-t"><h2>Comparación por horizonte</h2><span class="small muted">Tasa diaria en días válidos (sin días parciales, atípicos ni eventos) · el período actual termina el ${dayLabel(ser.b)}</span></div>
    <div class="tbl-wrap"><div class="tbl-scroll"><table class="t">
      <thead><tr><th class="nosort">Horizonte</th><th class="num nosort">Unidades actual</th><th class="num nosort">Unidades anterior</th><th class="num nosort hsm">Venta actual</th><th class="num nosort">Variación</th><th class="num nosort hsm">Diferencia equivalente</th><th class="nosort">Nota</th></tr></thead>
      <tbody>${H.map((hz) => { const x = T.h[hz.h]; return `<tr><td><b>${hz.h} días</b>${hz.disponible ? `<span class="sub">${dayLabel(hz.cur.a)}–${dayLabel(hz.cur.b)}</span>` : ''}</td>
        <td class="num">${x ? fmtInt(x.u) : '—'}</td><td class="num">${x && x.prevU !== null ? fmtInt(x.prevU) : '—'}</td><td class="num hsm">${x ? fmtMoney(x.m) : '—'}</td>
        <td class="num">${x ? varHtml(x.var, { digits: 1 }) : '<span class="muted">—</span>'}</td><td class="num hsm">${x && x.difM !== null ? moneyDiffHtml(x.difM) : '—'}</td>
        <td class="small ${hz.comparable && !hz.incompleto ? 'muted' : ''}">${esc(hz.nota || (hz.comparable ? `${hz.curV} y ${hz.prevV} días válidos` : ''))}</td></tr>`; }).join('')}</tbody>
    </table></div></div>
    <div class="sec-t"><h2>Evolución por grupo</h2>
      <span class="seg" id="dim">${[['cat', 'Categoría'], ['canal', 'Canal'], ['modelo', 'Modelo logístico']].map(([k, l]) => `<button data-dim="${k}" class="${vs.dim === k ? 'on' : ''}">${l}</button>`).join('')}</span></div>
    <div id="tbl"></div>
    ${info('Cómo se calcula', `<ul>
      <li>Cada horizonte compara los últimos N días con los N previos (${disp.map((h) => h.h).join(', ')} días disponibles con este archivo). Los horizontes sin período anterior completo se muestran sin variación.</li>
      <li>La variación usa la <b>venta diaria promedio en días válidos</b> de cada período, así un día parcial o un peak atípico no distorsiona la comparación. La diferencia equivalente lleva esa diferencia de tasa a N días.</li>
      <li>Aceleración = variación de la última semana menos la de la semana previa (bloques de 7 días válidos).</li>
      <li>Las categorías se clasifican con las mismas reglas de tendencia que los SKU (Demanda y tendencias).</li></ul>`)}`;

  const hzCols = disp.filter((h) => h.comparable).map((hz) => ({ key: `v${hz.h}`, label: `Var. ${hz.h} d`, type: 'var', v: (g) => g.t.h[hz.h]?.var ?? null, sm: hz.h <= 7 }));
  renderTable(el.querySelector('#tbl'), {
    id: `evol_${vs.dim}`, app, title: vs.dim === 'cat' ? 'Categorías' : vs.dim === 'canal' ? 'Canales (unidades)' : 'Modelo logístico (unidades)', exportName: `evolucion_${vs.dim}`, rows: grupos, key: (g) => g.key, sku: null,
    sort: { key: vs.dim === 'cat' ? 'm' : 'u7', dir: 'desc' },
    onRow: (g) => { if (vs.dim === 'cat') app.setFilter({ categoria: g.key }); else if (vs.dim === 'canal') app.setFilter({ canal: g.key }); else app.setFilter({ modelo: g.key }); },
    columns: [
      { key: 'key', label: vs.dim === 'cat' ? 'Categoría' : vs.dim === 'canal' ? 'Canal' : 'Modelo', type: 'text', v: (g) => g.key, fixed: true },
      ...(vs.dim === 'cat' ? [{ key: 'm', label: 'Ventas', type: 'money', v: (g) => g.m }] : []),
      { key: 'u7', label: 'Unid. 7 d', type: 'int', v: (g) => g.t.h[7]?.u ?? null },
      ...hzCols,
      ...(vs.dim === 'cat' ? [{ key: 'tend', label: 'Tendencia', type: 'text', v: (g) => g.cls?.label || '', html: (g) => tendTag(g.cls ? { ...g.cls, razon: g.cls.razon } : null) }] : []),
      { key: 'spark', label: 'Últimos días', type: 'spark', v: (g) => g.spark, nosort: true, sm: false },
    ],
  });
  el.querySelectorAll('[data-met]').forEach((b) => b.addEventListener('click', () => { vs.met = b.dataset.met; app.render(); }));
  el.querySelectorAll('[data-desg]').forEach((b) => b.addEventListener('click', () => { vs.desg = b.dataset.desg; app.render(); }));
  el.querySelectorAll('[data-dim]').forEach((b) => b.addEventListener('click', () => { vs.dim = b.dataset.dim; app.render(); }));
  void sparkline; void fmtPct;
}
