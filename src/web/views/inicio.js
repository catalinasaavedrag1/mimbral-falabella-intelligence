// 1. Centro de decisiones comerciales: preguntas de negocio → SKU priorizados con su recomendación,
// respaldo (datos, regla, faltantes), nivel y confianza. Cada SKU aparece una vez.
import { esc, fmtInt, fmtMoney, kpi, chips, info, varHtml, recsHtml, nivelTag } from '../ui/dom.js';
import { renderTable } from '../ui/table.js';
import { PREGUNTAS, EJES, NIVELES, COMPONENTES } from '../../engine/index.js';
import { cSku, cSkuF, cProd, cCat, cCatSrc, cVentas, cU, cM, cVar, cWin, cPrio, cScore, cScoreDesc, cDiasSin, cFbfShare, cTend, cSpark, cConf, cNivel, cImpacto, cFc, periodLine, periodNotices } from './common.js';

export function render(app, el) {
  const c = app.ctx, R = c.reglas;
  const vs = (app.vs.inicio ||= { q: '', nivel: '', prio: '', eje: '' });
  const conOpp = c.list.filter((s) => s.opps?.length);
  const prio = { Alta: 0, Media: 0, Baja: 0 };
  for (const s of conOpp) prio[s.prioridad]++;
  const impacto = conOpp.reduce((a, s) => a + (s.impacto || 0), 0);
  const tt = c.trTotal || {};
  const countQ = (k) => conOpp.filter((s) => s.filtros?.has(k)).length;
  const shown = (s) => (vs.q && vs.q !== 'hoy' ? s.opps.find((o) => o.filtros.includes(vs.q)) || s.principal : s.principal);

  let rows = conOpp;
  if (vs.q) rows = rows.filter((s) => s.filtros?.has(vs.q));
  if (vs.nivel) rows = rows.filter((s) => shown(s).nivel === vs.nivel);
  if (vs.prio) rows = rows.filter((s) => s.prioridad === vs.prio);
  if (vs.eje) rows = rows.filter((s) => s.eje === vs.eje);
  const nNivel = (k) => conOpp.filter((s) => (!vs.q || s.filtros?.has(vs.q)) && shown(s).nivel === k).length;

  el.innerHTML = `
    <div class="head"><h1>Centro de decisiones comerciales</h1><span class="per">${periodLine(c)}</span></div>
    <div class="kpis">
      ${kpi('Ventas del período', fmtMoney(c.T.m), `${fmtInt(c.T.u)} u. · ${fmtInt(c.T.ordenes)} órdenes`)}
      ${kpi(`Variación ${c.W.custom ? 'personalizada' : c.W.n + ' días'}`, varHtml(c.T.var, { digits: 1 }), `${fmtMoney(c.T.cur.m)} vs ${fmtMoney(c.T.prev.m)}`)}
      ${kpi('Tendencia de la cartera', varHtml(tt.corto, { digits: 1 }), `7 días · 14 días: ${tt.medio === null || tt.medio === undefined ? '—' : varHtml(tt.medio, { digits: 1 })}`)}
      ${kpi('SKU con acciones', fmtInt(conOpp.length), `Alta ${prio.Alta} · Media ${prio.Media} · Baja ${prio.Baja}`, 'data-k="todas" title="Ver todas"')}
      ${kpi('Impacto estimado', fmtMoney(impacto), 'máximo por SKU, sin duplicar', 'data-k="plan" title="Ir al Plan de acción"')}
      ${kpi('Valor cancelado', fmtMoney(c.T.canc.m), `${fmtInt(c.T.canc.u)} u. · no es pérdida`, 'data-k="canc" title="Ir a Cancelaciones"')}
    </div>
    ${periodNotices(c)}
    <div class="questions" role="group" aria-label="Preguntas">
      <button class="q-btn${!vs.q ? ' on' : ''}" data-q=""><span>Todas las acciones</span><b>${fmtInt(conOpp.length)}</b></button>
      ${Object.entries(PREGUNTAS).map(([k, l]) => { const n = countQ(k); return `<button class="q-btn${vs.q === k ? ' on' : ''}${n ? '' : ' zero'}" data-q="${k}"><span>${esc(l)}</span><b>${fmtInt(n)}</b></button>`; }).join('')}
    </div>
    ${chips([{ key: '', label: 'Todos' }, ...Object.entries(NIVELES).map(([k, l]) => ({ key: k, label: l, count: nNivel(k) }))], vs.nivel, { label: 'Nivel', attr: 'data-n' })}
    <div class="chips">
      <span class="lbl">Prioridad</span>
      ${[['', 'Todas'], ['Alta', 'Alta'], ['Media', 'Media'], ['Baja', 'Baja']].map(([k, l]) => `<button class="chip${vs.prio === k ? ' on' : ''}" data-p="${k}">${l}${k ? `<span class="c">${prio[k]}</span>` : ''}</button>`).join('')}
      <span class="gap"></span><span class="lbl">Eje</span>
      <select class="ctl" id="fEje" aria-label="Eje de prioridad"><option value="">Todos</option>${Object.entries(EJES).map(([k, l]) => `<option value="${k}" ${vs.eje === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>
    </div>
    ${info('Cómo se prioriza, nivel y confianza', `<ul>
      <li>Cada SKU recibe <b>cinco puntajes independientes</b> (0–100): ${Object.values(EJES).join(', ')}. Cada uno pondera componentes (${Object.values(COMPONENTES).slice(0, 8).join(', ')}…) con pesos editables en Carga de datos › Reglas.</li>
      <li><b>Un dato faltante no vale cero</b>: el puntaje se reparte entre los componentes con datos y se modera por la raíz de la fracción de peso que tuvo datos. El desglose está en la ficha.</li>
      <li>La <b>prioridad</b> es el mayor puntaje entre los ejes donde el SKU tiene recomendaciones (alta ≥ ${R.prioridad.alta}, media ≥ ${R.prioridad.media}). El impacto de un SKU es el mayor de sus recomendaciones: no se suma dos veces.</li>
      <li><b>Nivel</b>: «Acción respaldada por datos» (el hecho está en los archivos), «Candidato para evaluación» (depende de datos no cargados) o «Información insuficiente».</li>
      <li>La <b>confianza</b> (alta, media, baja) se informa aparte: depende del volumen, del histórico y de los datos disponibles, no de la urgencia.</li>
      <li>Despliega una fila (▸) para ver todas sus recomendaciones con datos usados, regla, faltantes y qué validar.</li></ul>`)}
    <div id="tbl"></div>`;

  renderTable(el.querySelector('#tbl'), {
    id: 'inicio', app, title: vs.q ? PREGUNTAS[vs.q] : 'Acciones por SKU', exportName: 'centro_decisiones', sheet: 'Decisiones',
    rows, sort: { key: 'prio', dir: 'desc' }, onRow: (s) => app.open(s.sku), expand: (s) => recsHtml(s.opps),
    columns: [
      cPrio(R), cSku(), cSkuF(), cProd(), cCat(), cCatSrc(), cVentas(), cU(), cM(), { ...cVar(), hidden: true }, ...cWin(), cTend(), cSpark(),
      {
        key: 'opp', label: 'Recomendación', type: 'text', v: (s) => shown(s).label, cls: 'wrap',
        html: (s) => { const o = shown(s); const n = s.opps.length - 1; return `${esc(o.label)}${n ? `<span class="more" title="${esc(s.opps.filter((x) => x !== o).map((x) => x.label).join(' · '))}">+${n}</span>` : ''}<span class="sub">→ ${esc(o.accion)}</span>`; },
      },
      { key: 'accion', label: 'Acción sugerida', type: 'text', v: (s) => shown(s).accion, hidden: true },
      { key: 'resp', label: 'Respaldo', type: 'text', v: (s) => `${NIVELES[shown(s).nivel]} · confianza ${(shown(s).confianza || '').toLowerCase()}`, sv: (s) => ['insuficiente', 'candidato', 'respaldada'].indexOf(shown(s).nivel) * 10 + ['Baja', 'Media', 'Alta'].indexOf(shown(s).confianza), exp: false, html: (s) => `${nivelTag(shown(s).nivel)}<span class="sub">confianza ${esc((shown(s).confianza || '—').toLowerCase())}</span>` },
      { ...cNivel((s) => shown(s).nivel), hidden: true }, { ...cConf(), v: (s) => shown(s).confianza || '', hidden: true }, cImpacto(), { ...cScore(), hidden: true },
      { key: 'eje', label: 'Eje', type: 'text', v: (s) => EJES[s.eje] || '', hidden: true },
      { key: 'evid', label: 'Evidencia', type: 'text', v: (s) => shown(s).evidencia, hidden: true },
      { key: 'faltan', label: 'Datos faltantes', type: 'text', v: (s) => shown(s).faltan.join(', '), hidden: true },
      { key: 'otras', label: 'Todas las recomendaciones', type: 'text', v: (s) => s.opps.map((o) => `${o.label} → ${o.accion} (${NIVELES[o.nivel]}, confianza ${o.confianza})`).join(' | '), hidden: true },
      cScoreDesc(R), { ...cDiasSin(), hidden: true }, { ...cFbfShare(), hidden: true }, { ...cFc(30), hidden: true },
    ],
  });

  el.querySelector('.kpis').addEventListener('click', (e) => {
    const k = e.target.closest('[data-k]')?.dataset.k;
    if (k === 'todas') { app.vs.inicio = { q: '', nivel: '', prio: '', eje: '' }; app.render(); }
    if (k === 'plan') app.go('plan');
    if (k === 'canc') app.go('cancelaciones');
  });
  el.querySelectorAll('[data-q]').forEach((b) => b.addEventListener('click', () => { vs.q = b.dataset.q; app.render(); }));
  el.querySelectorAll('[data-n]').forEach((b) => b.addEventListener('click', () => { vs.nivel = b.dataset.n; app.render(); }));
  el.querySelectorAll('[data-p]').forEach((b) => b.addEventListener('click', () => { vs.prio = b.dataset.p; app.render(); }));
  el.querySelector('#fEje').addEventListener('change', (e) => { vs.eje = e.target.value; app.render(); });
}
