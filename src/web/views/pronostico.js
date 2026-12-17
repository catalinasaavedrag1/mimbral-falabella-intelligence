// 15. Pronóstico de demanda a 7, 14 y 30 días por SKU. El método se elige por familia de demanda con un
// backtest (últimos 7 días válidos fuera de la muestra). Los días con quiebre no se leen como falta de demanda.
import { esc, fmtInt, fmtPct, fmtDec, kpi, chips, info, confBadge } from '../ui/dom.js';
import { renderTable } from '../ui/table.js';
import { METODOS, PATRONES } from '../../engine/index.js';
import { cSku, cSkuF, cProd, cCat, cVentas, cTend, cSpark, cPrio } from './common.js';

const FAM = { regular: 'Regular o errática', intermitente: 'Intermitente' };

export function render(app, el) {
  const c = app.ctx, R = c.reglas, F = c.fcResumen;
  const vs = (app.vs.pronostico ||= { conf: 'util' });
  const base = c.list.filter((s) => s.fc);
  const nConf = { Alta: 0, Media: 0, Baja: 0, Insuficiente: 0 };
  for (const s of base) nConf[s.fc.confianza]++;
  let rows = base;
  if (vs.conf === 'util') rows = base.filter((s) => s.fc.confianza !== 'Insuficiente');
  else if (vs.conf) rows = base.filter((s) => s.fc.confianza === vs.conf);
  const sum = (h, k = 'esp') => base.filter((s) => s.fc.confianza !== 'Insuficiente').reduce((a, s) => a + s.fc.h[h][k], 0);
  const best = Object.entries(F.mejor);

  el.innerHTML = `
    <div class="head"><h1>Pronóstico de demanda</h1><span class="per">${F.diasValidos} días válidos de historia · validación con los últimos 7 días</span></div>
    <div class="kpis">
      ${kpi('Demanda esperada 7 días', `${fmtInt(sum(7))} u.`, `rango ${fmtInt(sum(7, 'cons'))}–${fmtInt(sum(7, 'opt'))} · SKU con confianza suficiente`)}
      ${kpi('14 días', `${fmtInt(sum(14))} u.`, `rango ${fmtInt(sum(14, 'cons'))}–${fmtInt(sum(14, 'opt'))}`)}
      ${kpi('30 días', `${fmtInt(sum(30))} u.`, `rango ${fmtInt(sum(30, 'cons'))}–${fmtInt(sum(30, 'opt'))}${c.ser.n < 30 ? ' · horizonte mayor que la historia' : ''}`)}
      ${kpi('Confianza alta o media', fmtInt(nConf.Alta + nConf.Media), `alta ${nConf.Alta} · media ${nConf.Media} · baja ${nConf.Baja}`)}
      ${kpi('Sin pronóstico confiable', fmtInt(nConf.Insuficiente), `menos de ${R.pronostico.minUnidades} u. o de 7 días válidos`)}
      ${kpi('Mejor método', esc(best.map(([f, b]) => METODOS[b.metodo] || b.metodo).join(' / ')), best.map(([f, b]) => `${FAM[f] || f}: error ${b.wape === null ? 'sin validar' : fmtPct(b.wape, 0)}`).join(' · '))}
    </div>
    ${F.notas.map((t) => `<div class="notice">${esc(t)}</div>`).join('')}
    <div class="sec-t"><h2>Validación de métodos</h2><span class="small muted">Error ponderado (WAPE) = Σ|pronóstico − real| / Σ real en los últimos 7 días válidos; sesgo positivo = sobreestima</span></div>
    <div class="tbl-wrap"><div class="tbl-scroll"><table class="t"><thead><tr><th class="nosort">Familia</th><th class="nosort">Método</th><th class="num nosort">Error (WAPE)</th><th class="num nosort">Sesgo</th><th class="num nosort">SKU evaluados</th></tr></thead><tbody>
      ${F.tabla.map((r) => `<tr><td>${esc(FAM[r.familia] || r.familia)}</td><td>${esc(r.label)}${F.mejor[r.familia]?.metodo === r.metodo ? ' <span class="tag conf">elegido</span>' : ''}</td><td class="num">${r.wape === null ? '—' : fmtPct(r.wape, 0)}</td><td class="num">${r.sesgo === null ? '—' : fmtPct(r.sesgo, 0, true)}</td><td class="num">${fmtInt(r.n)}</td></tr>`).join('')}
    </tbody></table></div></div>
    ${chips([{ key: 'util', label: 'Con confianza suficiente', count: base.length - nConf.Insuficiente }, ...['Alta', 'Media', 'Baja', 'Insuficiente'].map((k) => ({ key: k, label: k, count: nConf[k] })), { key: '', label: 'Todos', count: base.length }], vs.conf, { label: 'Confianza', attr: 'data-c' })}
    ${info('Métodos y supuestos', `<ul>
      <li>Métodos: ${Object.values(METODOS).join(', ')}. Para demanda intermitente se usa Croston (corrección SBA); el método de cada familia es el de menor error en la validación (con al menos 5 SKU evaluados).</li>
      <li>Patrones: ${Object.values(PATRONES).join(', ')} (intervalo medio entre ventas ≥ 1,32 días = intermitente; variabilidad del tamaño CV² ≥ 0,49 = errática).</li>
      <li>Se usan sólo días válidos: no los días parciales, atípicos, de eventos, ni los días con cancelaciones por falta de stock sin ventas (o stock 0 en el histórico de inventario). <b>Una venta baja durante un quiebre no se interpreta como falta de demanda.</b></li>
      <li>Rango: conservador y optimista = pronóstico × (1 ∓ error), con mínimo ±15 % y máximo ±90 %. Confianza alta: error ≤ 30 % y ≥ 20 u.; media: error ≤ 60 % y ≥ 8 u.</li>
      <li>Con un calendario comercial cargado, los eventos futuros con factor se aplican al pronóstico; sin factor sólo se advierten.</li>
      <li>No se modelan cambios de precio, publicidad ni quiebres futuros.</li></ul>`)}
    <div id="tbl"></div>`;

  const hcol = (h) => ({ key: `h${h}`, label: `${h} días`, type: 'dec', digits: 0, v: (s) => s.fc.h[h].esp, sm: h !== 14, html: (s) => `${fmtDec(s.fc.h[h].esp, h === 7 ? 1 : 0)}<span class="sub">${fmtDec(s.fc.h[h].cons, 0)}–${fmtDec(s.fc.h[h].opt, 0)}</span>` });
  renderTable(el.querySelector('#tbl'), {
    id: 'pronostico', app, title: 'Pronóstico por SKU (unidades)', exportName: 'pronostico', sheet: 'Pronóstico', rows,
    sort: { key: 'h30', dir: 'desc' }, onRow: (s) => app.open(s.sku),
    expand: (s) => `<div class="small">${s.fc.notas.length ? `<ul>${s.fc.notas.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : 'Sin observaciones.'}${s.fc.backtest ? '' : ''}</div>`,
    columns: [
      cSku(), cSkuF(), cProd(), cCat(), { ...cVentas(), hidden: true }, cTend(),
      { key: 'pat', label: 'Patrón', type: 'text', v: (s) => s.fc.patronLabel, sm: false },
      { key: 'met', label: 'Método', type: 'text', v: (s) => s.fc.metodoLabel, hidden: true },
      { key: 'rate', label: 'Venta diaria', type: 'dec', digits: 2, v: (s) => s.fc.rate, title: 'Unidades por día del método elegido' },
      hcol(7), hcol(14), hcol(30),
      { key: 'esp7', label: '7 d esperado', type: 'dec', digits: 1, v: (s) => s.fc.h[7].esp, hidden: true, exp: true },
      { key: 'cons30', label: '30 d conservador', type: 'dec', digits: 0, v: (s) => s.fc.h[30].cons, hidden: true },
      { key: 'opt30', label: '30 d optimista', type: 'dec', digits: 0, v: (s) => s.fc.h[30].opt, hidden: true },
      { key: 'conf', label: 'Confianza', type: 'text', v: (s) => s.fc.confianza, sv: (s) => ['Insuficiente', 'Baja', 'Media', 'Alta'].indexOf(s.fc.confianza), html: (s) => confBadge(s.fc.confianza) },
      { key: 'err', label: 'Error validación', type: 'pct', v: (s) => s.fc.error, hidden: true },
      { key: 'cens', label: 'Días con quiebre excluidos', type: 'int', v: (s) => s.fc.censurados, hidden: true },
      { key: 'dv', label: 'Días válidos', type: 'int', v: (s) => s.fc.diasValidos, hidden: true },
      { key: 'notas', label: 'Notas', type: 'text', v: (s) => s.fc.notas.join(' '), hidden: true },
      cSpark(), { ...cPrio(R), hidden: true },
    ],
  });
  el.querySelectorAll('[data-c]').forEach((b) => b.addEventListener('click', () => { vs.conf = b.dataset.c; app.render(); }));
}
