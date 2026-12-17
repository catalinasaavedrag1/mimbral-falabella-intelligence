// 5. Falabella vs. Sodimac: oportunidades cruzadas entre canales.
import { esc, fmtInt, fmtMoney, fmtPct, kpi, chips, info, varHtml, recsHtml } from '../ui/dom.js';
import { renderTable } from '../ui/table.js';
import { runAll, CANAL_CLASES, channelTotals } from '../../engine/index.js';
import { cSku, cSkuF, cProd, cCat, cPrio, periodLine, periodNotices, sumFooter } from './common.js';

export function render(app, el) {
  let c = app.ctx;
  const ignorado = !!app.ui.filtros.canal;
  if (ignorado) c = runAll(app.rows, { filtros: { ...app.ui.filtros, canal: '' }, base: app.ui.base, ventana: app.ui.ventana, custom: app.ui.custom, reglas: app.reglas, manualCats: app.manualCats, extras: app.extras });
  const vs = (app.vs.canales ||= { cls: 'opp', med: 'u' });
  const base = c.list.filter((s) => s.falU + s.sodU > 0);
  const tot = channelTotals(c);
  const F = tot.canal.Falabella || { u: 0, m: 0, part: 0, partU: 0 }, S = tot.canal.Sodimac || { u: 0, m: 0, part: 0, partU: 0 };
  const has = (s, t) => s.ch?.tags.includes(t);
  const n = Object.fromEntries(Object.keys(CANAL_CLASES).map((k) => [k, base.filter((s) => has(s, k)).length]));
  const isOpp = (s) => s.ch?.tags.some((t) => t !== 'equilibrado');
  let rows = base;
  if (vs.cls === 'opp') rows = base.filter(isOpp);
  else if (vs.cls) rows = base.filter((s) => has(s, vs.cls));
  const med = vs.med;
  const val = (s, canal) => (med === 'm' ? (canal === 'F' ? s.falM : s.sodM) : med === 'p' ? (s.falU + s.sodU ? (canal === 'F' ? s.falU : s.sodU) / (s.falU + s.sodU) : null) : canal === 'F' ? s.falU : s.sodU);
  const fmtV = (x) => (med === 'm' ? fmtMoney(x) : med === 'p' ? fmtPct(x) : fmtInt(x));
  const diff = (s) => (med === 'p' ? (val(s, 'S') ?? 0) - (val(s, 'F') ?? 0) : val(s, 'S') - val(s, 'F'));
  const C = c.reglas.canales;

  el.innerHTML = `
    <div class="head"><h1>Falabella vs. Sodimac</h1><span class="per">${periodLine(c)}</span></div>
    ${ignorado ? '<div class="notice info">Este módulo compara ambos canales: el filtro de canal se ignora aquí (los demás filtros se aplican).</div>' : ''}
    <div class="kpis">
      ${kpi('Falabella', fmtMoney(F.m), `${fmtInt(F.u)} u. · ${fmtPct(F.part, 1)} de la venta`)}
      ${kpi('Sodimac', fmtMoney(S.m), `${fmtInt(S.u)} u. · ${fmtPct(S.part, 1)} de la venta`)}
      ${kpi('SKU en ambos canales', fmtInt(tot.soloEn.ambos), 'con ventas en los dos')}
      ${kpi('Sólo Falabella', fmtInt(tot.soloEn.Falabella), `${fmtInt(n.solo_falabella)} con ≥ ${C.minExclusivo} u.`, 'data-c="solo_falabella"')}
      ${kpi('Sólo Sodimac', fmtInt(tot.soloEn.Sodimac), `${fmtInt(n.solo_sodimac)} con ≥ ${C.minExclusivo} u.`, 'data-c="solo_sodimac"')}
      ${kpi('Diferencias de precio', fmtInt(n.dif_precio), `≥ ${fmtPct(C.difPrecio)} entre canales`, 'data-c="dif_precio"')}
    </div>
    ${periodNotices(c)}
    ${chips([{ key: 'opp', label: 'Con oportunidad', count: base.filter(isOpp).length }, ...['sodimac_mayor', 'falabella_mayor', 'solo_sodimac', 'solo_falabella', 'dif_precio', 'divergencia'].map((k) => ({ key: k, label: CANAL_CLASES[k], count: n[k] })), { key: '', label: 'Todos', count: base.length }], vs.cls, { label: 'Ver', attr: 'data-c' })}
    <div class="chips"><span class="lbl">Medir en</span>${[['u', 'Unidades'], ['m', 'Ingresos'], ['p', 'Participación']].map(([k, l]) => `<button class="chip${med === k ? ' on' : ''}" data-m="${k}">${l}</button>`).join('')}</div>
    ${info('Reglas y límites', `<ul>
      <li><b>Mayor demanda en un canal</b>: el canal concentra ≥ ${fmtPct(C.dominio)} de las unidades (con ≥ ${C.minUnidades} u. entre ambos). Oportunidad: potenciar el otro canal.</li>
      <li><b>Ventas sólo en un canal</b>: ≥ ${C.minExclusivo} u. en un canal y 0 en el otro. <b>No implica que el producto no esté publicado</b> en el otro canal: verificar publicación, precio y visibilidad.</li>
      <li><b>Diferencia de precio</b>: precio unitario promedio de cada canal difiere ≥ ${fmtPct(C.difPrecio)} (sobre el menor).</li>
      <li><b>Crece en un canal y cae en otro</b>: entre períodos, uno sube ≥ ${fmtPct(C.divergencia)} y el otro baja ≥ ${fmtPct(C.divergencia)} (con ≥ 2 u. antes en cada canal).</li>
      <li>Diferencia = Sodimac − Falabella en la medida elegida.</li></ul>`)}
    <div id="tbl"></div>`;

  renderTable(el.querySelector('#tbl'), {
    id: 'canales', app, title: vs.cls === 'opp' ? 'Oportunidades entre canales' : CANAL_CLASES[vs.cls] || 'Todos', exportName: 'falabella_vs_sodimac', sheet: 'Canales', rows,
    sort: { key: 'diff', dir: 'desc' }, onRow: (s) => app.open(s.sku), expand: (s) => recsHtml(s.opps.filter((o) => ['canal_sodimac', 'canal_falabella', 'precio_canal'].includes(o.tipo)).concat(s.opps.filter((o) => !['canal_sodimac', 'canal_falabella', 'precio_canal'].includes(o.tipo)))),
    columns: [
      cSku(), cSkuF(), cProd(), cCat(),
      { key: 'fal', label: 'Falabella', type: med === 'm' ? 'money' : med === 'p' ? 'pct' : 'int', v: (s) => val(s, 'F'), html: (s) => `${fmtV(val(s, 'F'))}${med !== 'm' ? `<span class="sub">${fmtMoney(s.falM)}</span>` : `<span class="sub">${fmtInt(s.falU)} u.</span>`}` },
      { key: 'sod', label: 'Sodimac', type: med === 'm' ? 'money' : med === 'p' ? 'pct' : 'int', v: (s) => val(s, 'S'), html: (s) => `${fmtV(val(s, 'S'))}${med !== 'm' ? `<span class="sub">${fmtMoney(s.sodM)}</span>` : `<span class="sub">${fmtInt(s.sodU)} u.</span>`}` },
      { key: 'diff', label: 'Diferencia', type: med === 'm' ? 'money' : med === 'p' ? 'pct' : 'int', v: diff, sv: (s) => Math.abs(diff(s)), html: (s) => fmtV(diff(s)), title: 'Sodimac − Falabella (se ordena por magnitud)' },
      { key: 'falU', label: 'Falabella u.', type: 'int', v: (s) => s.falU, hidden: true },
      { key: 'sodU', label: 'Sodimac u.', type: 'int', v: (s) => s.sodU, hidden: true },
      { key: 'falM', label: 'Falabella $', type: 'money', v: (s) => s.falM, hidden: true },
      { key: 'sodM', label: 'Sodimac $', type: 'money', v: (s) => s.sodM, hidden: true },
      { key: 'falPu', label: 'Precio Falabella', type: 'money', v: (s) => s.falPu, sm: false },
      { key: 'sodPu', label: 'Precio Sodimac', type: 'money', v: (s) => s.sodPu, sm: false },
      { key: 'difP', label: 'Dif. precio', type: 'pct', v: (s) => s.ch?.difPrecio ?? null, html: (s) => (s.ch?.difPrecio == null ? '<span class="muted">—</span>' : fmtPct(s.ch.difPrecio, 0, true)), title: '(Falabella − Sodimac) / menor precio. Positivo: más caro en Falabella' },
      { key: 'vF', label: 'Var. Falabella', type: 'var', v: (s) => s.ch?.vF ?? null, hidden: true },
      { key: 'vS', label: 'Var. Sodimac', type: 'var', v: (s) => s.ch?.vS ?? null, hidden: true },
      { key: 'opp', label: 'Oportunidad', type: 'text', v: (s) => s.ch.tags.filter((t) => t !== 'equilibrado').map((t) => CANAL_CLASES[t]).join(' · ') || 'Equilibrado', cls: 'wrap',
        html: (s) => { const t = s.ch.tags.filter((x) => x !== 'equilibrado'); const acc = t.includes('sodimac_mayor') || t.includes('solo_sodimac') ? 'Potenciar Falabella' : t.includes('falabella_mayor') || t.includes('solo_falabella') ? 'Potenciar Sodimac' : t.includes('dif_precio') ? 'Revisar precio' : ''; return `${esc(t.map((x) => CANAL_CLASES[x]).join(' · ') || 'Equilibrado')}${acc ? `<span class="sub">→ ${acc}${s.ch.divergencia ? ` · ${esc(s.ch.divergencia)}` : ''}</span>` : s.ch.divergencia ? `<span class="sub">${esc(s.ch.divergencia)}</span>` : ''}`; } },
      cPrio(c.reglas),
    ],
    footer: med === 'p' ? null : sumFooter([['fal', (s) => val(s, 'F'), fmtV], ['sod', (s) => val(s, 'S'), fmtV]]),
  });
  el.querySelectorAll('[data-c]').forEach((b) => b.addEventListener('click', () => { vs.cls = b.dataset.c; app.render(); }));
  el.querySelectorAll('[data-m]').forEach((b) => b.addEventListener('click', () => { vs.med = b.dataset.m; app.render(); }));
}
