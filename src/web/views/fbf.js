// 4. Optimización FBF: estrategia logística por SKU (A–I) y simulador de envíos. Sin inventario FBF todo es
// candidato: no se afirma sobrestock ni se calculan cantidades. Sin ventas FBF no significa sin stock FBF.
import { esc, fmtInt, fmtMoney, fmtPct, fmtDec, kpi, chips, tabs, info, reqBlock, nivelTag, confBadge, dayLabel } from '../ui/dom.js';
import { renderTable } from '../ui/table.js';
import { FBF_CLASES, FBF_LETRA, FBF_ORDEN, NIVELES, ESCENARIOS, simulate } from '../../engine/index.js';
import { cSku, cSkuF, cProd, cCat, cPrio, cTend, cSpark, periodLine, periodNotices, sumFooter } from './common.js';

const ACTUAR = ['comenzar', 'aumentar', 'reponer'];
const REVISAR = ['reducir', 'suspender', 'retiro', 'migrar'];
const clsTag = (k) => `<span class="tag ${ACTUAR.includes(k) ? 't-up' : REVISAR.includes(k) ? 't-down' : 't-neu'}">${FBF_LETRA[k] !== '—' ? FBF_LETRA[k] + ' · ' : ''}${esc(FBF_CLASES[k])}</span>`;

export function render(app, el) {
  const c = app.ctx;
  const vs = (app.vs.fbf ||= { tab: 'estrategias', cls: 'cand' });
  vs.tab ||= 'estrategias';
  const F = c.reglas.fbf;
  const base = c.list.filter((s) => s.fbf);
  const n = Object.fromEntries(FBF_ORDEN.map((k) => [k, base.filter((s) => s.fbf.cls === k).length]));
  const inv = !!c.ex.cargados.inv_fbf, sap = !!c.ex.cargados.inv_sap;
  const fbfU = c.T.modelo.FBF?.u || 0, dsU = c.T.modelo.Dropshipping?.u || 0;

  el.innerHTML = `
    <div class="head"><h1>Optimización FBF</h1><span class="per">${periodLine(c)}</span></div>
    <div class="kpis">
      ${kpi('Participación FBF', fmtPct(fbfU + dsU ? fbfU / (fbfU + dsU) : null, 1), `${fmtInt(fbfU)} u. FBF · ${fmtInt(dsU)} u. Dropshipping`)}
      ${kpi('A · Comenzar a enviar', fmtInt(n.comenzar), 'demanda en Dropshipping sin FBF', 'data-c="comenzar"')}
      ${kpi('B · Aumentar inventario', fmtInt(n.aumentar), 'crece con poca participación FBF', 'data-c="aumentar"')}
      ${kpi('C · Reponer', fmtInt(n.reponer), inv ? 'cobertura bajo el mínimo' : 'ventas FBF caen o se detienen', 'data-c="reponer"')}
      ${kpi('E–F · Reducir o suspender', fmtInt(n.reducir + n.suspender), 'demanda a la baja', 'data-c="bajar"')}
      ${kpi('G–H · Retiro o migración', fmtInt(n.retiro + n.migrar), 'evaluar con costos', 'data-c="salir"')}
    </div>
    ${inv ? `<div class="notice info">Inventario FBF cargado (${esc(c.ex.cargados.inv_fbf.archivo)}): se calculan cobertura, objetivo y fechas.${sap ? ' Con stock SAP se calcula lo asignable sin desabastecer Dropshipping.' : ' Falta stock SAP para saber cuánto se puede enviar.'}</div>` : '<div class="notice">Sin inventario FBF: las estrategias son <b>candidatos</b>. No se calcula cobertura, sobrestock ni cantidades, y que un SKU no venda por FBF no significa que no tenga stock allá. <a href="#/carga" data-tab-go="extras">Cargar inventario FBF</a></div>'}
    ${periodNotices(c)}
    ${tabs([{ key: 'estrategias', label: 'Estrategias por SKU' }, { key: 'simulador', label: 'Simulador y propuesta de envío' }], vs.tab, 'data-tab')}
    <div id="body"></div>`;
  el.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => { vs.tab = b.dataset.tab; app.render(); }));
  el.querySelector('.kpis').addEventListener('click', (e) => { const k = e.target.closest('[data-c]')?.dataset.c; if (k) { vs.cls = k; vs.tab = 'estrategias'; app.render(); } });
  const body = el.querySelector('#body');
  if (vs.tab === 'simulador') return renderSim(app, body);

  let rows = base;
  if (vs.cls === 'cand') rows = base.filter((s) => ACTUAR.includes(s.fbf.cls));
  else if (vs.cls === 'bajar') rows = base.filter((s) => ['reducir', 'suspender'].includes(s.fbf.cls));
  else if (vs.cls === 'salir') rows = base.filter((s) => ['retiro', 'migrar'].includes(s.fbf.cls));
  else if (vs.cls) rows = base.filter((s) => s.fbf.cls === vs.cls);

  body.innerHTML = `
    ${chips([{ key: 'cand', label: 'Para enviar o reponer', count: n.comenzar + n.aumentar + n.reponer }, ...FBF_ORDEN.map((k) => ({ key: k, label: `${FBF_LETRA[k] !== '—' ? FBF_LETRA[k] + ' · ' : ''}${FBF_CLASES[k]}`, count: n[k] })), { key: '', label: 'Todos', count: base.length }], vs.cls, { label: 'Estrategia', attr: 'data-c' })}
    ${info('Reglas y cálculos', `<ul>
      <li><b>A · Comenzar</b>: 0 u. FBF y ≥ ${F.minUnidadesDs} u. por Dropshipping, venta en ≥ ${fmtPct(F.minFrecuencia)} de los días (o tendencia al alza) y sin caída. <b>B · Aumentar</b>: crece y FBF &lt; ${fmtPct(F.participacionBaja)} de las unidades (o cobertura &lt; ${F.diasObjetivo} días). <b>C · Reponer</b>: cobertura &lt; ${F.coberturaMin} días, o ventas FBF que caen ≥ ${fmtPct(-F.caidaFbf)} / ${F.diasSinFbf}+ días sin venta FBF mientras Dropshipping vende.</li>
      <li><b>D · Mantener</b>: cobertura entre ${F.coberturaMin} y ${F.diasMax} días o sin señales. <b>E · Reducir</b>: desaceleración o cobertura &gt; ${F.diasMax} días. <b>F · Suspender</b>: caída persistente y cobertura alta. <b>G · Retiro</b>: caída persistente, rotación &lt; ${F.rotacionBaja} u./día y stock muy alto (nunca por una sola semana). <b>H · Migrar</b>: rotación baja sin crecimiento o voluminoso. <b>I · Híbrida</b>: FBF entre ${fmtPct(F.hibridaMin)} y ${fmtPct(F.hibridaMax)}.</li>
      <li>Demanda FBF proyectada = máx.(venta diaria FBF, pronóstico × participación FBF); sin ventas FBF se usa el pronóstico × ${fmtPct(F.participacionObjetivo)}.</li>
      <li>Con inventario: posición = disponible − reservado + en tránsito; cobertura = posición / demanda FBF; objetivo = demanda × (reposición ${F.leadTime} + frecuencia de envío ${F.frecuenciaEnvio} + seguridad ${F.diasSeguridad} días); necesidad = objetivo − posición; sugerido = mín.(necesidad, stock SAP − reserva de ${F.diasReservaMimbral} días de Dropshipping).</li>
      <li>Parámetros por categoría en Carga de datos › Reglas por categoría.</li></ul>`)}
    <div id="tbl"></div>`;

  const invCol = (o) => ({ ...o, hidden: !inv });
  renderTable(body.querySelector('#tbl'), {
    id: 'fbf', app, title: vs.cls === 'cand' ? 'Para enviar o reponer en FBF' : FBF_CLASES[vs.cls] || 'Estrategias FBF', exportName: 'fbf_estrategias', sheet: 'FBF', rows,
    sort: { key: 'cls', dir: 'asc' }, onRow: (s) => app.open(s.sku),
    expand: (s) => { const f = s.fbf; return `<div class="opp"><div class="h">${clsTag(f.cls)} ${nivelTag(f.nivel)} ${confBadge(f.confianza)}</div><div class="e">${esc(f.razon)}</div><div class="m">Regla: ${esc(f.regla)}${f.faltan.length ? ` · <b>Falta</b>: ${esc(f.faltan.join(', '))}` : ''} · Validar: ${esc(f.validar)}</div></div>`; },
    columns: [
      { key: 'cls', label: 'Estrategia', type: 'text', v: (s) => `${s.fbf.letra !== '—' ? s.fbf.letra + ' · ' : ''}${s.fbf.label}`, sv: (s) => FBF_ORDEN.indexOf(s.fbf.cls) * 1e6 - s.u, html: (s) => clsTag(s.fbf.cls) },
      cSku(), cSkuF(), cProd(), cCat(),
      { key: 'ds', label: 'Dropshipping', type: 'int', v: (s) => s.dsU, html: (s) => `${fmtInt(s.dsU)}<span class="sub">${fmtDec(s.fbf.dsRate, 2)} u./día</span>`, expLabel: 'Dropshipping u.' },
      { key: 'fbfU', label: 'FBF', type: 'int', v: (s) => s.fbfU, html: (s) => `${fmtInt(s.fbfU)}<span class="sub">${fmtDec(s.fbf.fbfRate, 2)} u./día</span>`, expLabel: 'FBF u.' },
      { key: 'share', label: 'Part. FBF', type: 'pct', v: (s) => s.fbfShare, sm: false },
      { key: 'trend', label: 'FBF ant. → act.', type: 'text', v: (s) => `${s.fbfPrev} → ${s.fbfCur}`, sv: (s) => s.fbfCur - s.fbfPrev, hidden: true },
      cTend(),
      { key: 'dF', label: 'Demanda FBF/día', expLabel: 'Demanda FBF proyectada (u./día)', type: 'dec', digits: 2, v: (s) => s.fbf.dF, title: 'Unidades por día que se esperan por FBF', sm: false },
      invCol({ key: 'stock', label: 'Stock FBF', type: 'int', v: (s) => s.fbf.stockFbf }),
      invCol({ key: 'pos', label: 'Posición', type: 'int', v: (s) => s.fbf.inv?.posicion ?? null, title: 'Disponible + en tránsito', hidden: true }),
      invCol({ key: 'cob', label: 'Cobertura (días)', type: 'int', v: (s) => s.fbf.cobertura, html: (s) => (s.fbf.sinDemanda ? '<span class="down">sin demanda</span>' : s.fbf.cobertura === null ? '<span class="muted">—</span>' : fmtInt(s.fbf.cobertura)) }),
      invCol({ key: 'obj', label: 'Objetivo', type: 'int', v: (s) => s.fbf.objetivo }),
      invCol({ key: 'nec', label: 'Necesidad', type: 'int', v: (s) => s.fbf.necesidad }),
      invCol({ key: 'sug', label: 'Sugerido', type: 'int', v: (s) => s.fbf.sugerido, title: 'Sólo con stock SAP' }),
      invCol({ key: 'exc', label: 'Exceso', type: 'int', v: (s) => s.fbf.exceso }),
      invCol({ key: 'quiebre', label: 'Quiebre estimado', type: 'date', v: (s) => s.fbf.quiebre }),
      invCol({ key: 'envio', label: 'Enviar antes de', type: 'date', v: (s) => s.fbf.envio }),
      { key: 'sap', label: 'Stock SAP', type: 'int', v: (s) => s.fbf.stockSap, hidden: !sap },
      { key: 'asig', label: 'Asignable', type: 'int', v: (s) => s.fbf.asignable, hidden: true, title: 'Stock SAP menos la reserva para Dropshipping' },
      { key: 'razon', label: 'Razón', type: 'text', v: (s) => s.fbf.razon, cls: 'wrap', hidden: true, html: (s) => `${esc(s.fbf.razon)}<span class="sub">Validar: ${esc(s.fbf.validar)}</span>` },
      { key: 'nivel', label: 'Nivel', type: 'text', v: (s) => NIVELES[s.fbf.nivel], html: (s) => nivelTag(s.fbf.nivel), hidden: true },
      { key: 'conf', label: 'Confianza', type: 'text', v: (s) => s.fbf.confianza, html: (s) => confBadge(s.fbf.confianza), hidden: true },
      { key: 'faltan', label: 'Datos faltantes', type: 'text', v: (s) => s.fbf.faltan.join(', '), hidden: true },
      { key: 'regla', label: 'Regla', type: 'text', v: (s) => s.fbf.regla, hidden: true },
      { key: 'diasSinFbf', label: 'Días sin venta FBF', type: 'int', v: (s) => s.diasSinFbf, hidden: true },
      cSpark(), cPrio(c.reglas),
    ],
    footer: sumFooter([['ds', (s) => s.dsU], ['fbfU', (s) => s.fbfU], ...(inv ? [['stock', (s) => s.fbf.stockFbf], ['sug', (s) => s.fbf.sugerido], ['exc', (s) => s.fbf.exceso]] : [])]),
  });
  body.querySelectorAll('[data-c]').forEach((b) => b.addEventListener('click', () => { vs.cls = b.dataset.c; app.render(); }));
}

const SIM_CAMPOS = [
  ['crecimiento', 'Crecimiento adicional (%)', 'pct'],
  ['leadTime', 'Tiempo de reposición (días)'], ['frecuenciaEnvio', 'Frecuencia de envío (días)'], ['diasSeguridad', 'Stock de seguridad (días)'],
  ['diasReservaMimbral', 'Reserva para Dropshipping (días)'], ['capacidad', 'Capacidad del envío (u.)'], ['presupuesto', 'Presupuesto a costo ($)'],
  ['costoAlmacenamiento', 'Almacenamiento FBF ($/u./día)'], ['costoRetiro', 'Costo de retiro ($/u.)'],
];

function renderSim(app, body) {
  const c = app.ctx, F = c.reglas.fbf;
  const p = { escenario: 'base', ...app.simul };
  const sim = simulate(c, { ...p, crecimiento: (p.crecimiento || 0) / 100 });
  const filas = sim.filas.filter((f) => f.cls !== 'dropshipping');
  const t = sim.totales;
  const ph = { leadTime: F.leadTime, frecuenciaEnvio: F.frecuenciaEnvio, diasSeguridad: F.diasSeguridad, diasReservaMimbral: F.diasReservaMimbral, crecimiento: 0 };
  body.innerHTML = `
    ${sim.requiereInventario || sim.requiereSap ? reqBlock('Para calcular cantidades de envío faltan datos', [
      sim.requiereInventario ? '<b>Stock FBF</b> (disponible, reservado y en tránsito): sin él no hay posición, necesidad ni exceso.' : '',
      sim.requiereSap ? '<b>Stock SAP (Mimbral)</b>: sin él no se sabe cuánto se puede enviar sin desabastecer Dropshipping.' : '',
      'Opcional: <b>Costos</b> (valor del envío y presupuesto) y <b>Tarifas FBF</b> (almacenamiento y retiro).',
      'Mientras tanto se muestra la demanda proyectada y el objetivo por escenario.',
    ].filter(Boolean)) : ''}
    <form id="simForm" class="form-row" onsubmit="return false">
      <label>Escenario<select class="ctl" name="escenario">${Object.entries(ESCENARIOS).map(([k, l]) => `<option value="${k}" ${p.escenario === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      ${SIM_CAMPOS.map(([k, l]) => `<label>${esc(l)}<input class="ctl" name="${k}" inputmode="decimal" value="${p[k] ?? ''}" placeholder="${ph[k] ?? 'sin límite'}"></label>`).join('')}
      <button class="btn primary" id="simRun">Simular</button><button class="btn link" id="simReset">Restablecer</button>
    </form>
    <div class="kpis">
      ${kpi('SKU a enviar', fmtInt(t.skus), sim.requiereInventario || sim.requiereSap ? 'requiere stock FBF y SAP' : `de ${fmtInt(filas.length)} con estrategia FBF`)}
      ${kpi('Unidades', fmtInt(t.unidades), t.recortes ? `${t.recortes} SKU recortados por capacidad o presupuesto` : 'propuesta de envío')}
      ${kpi('Valor a costo', t.valor ? fmtMoney(t.valor) : '—', t.sinCosto ? `${t.sinCosto} SKU sin costo cargado` : '')}
      ${kpi('Almacenamiento 30 días', t.almacenamiento ? fmtMoney(t.almacenamiento) : '—', 'con tarifa FBF o el costo ingresado')}
      ${kpi('Exceso sobre objetivo', fmtInt(t.exceso), 'unidades en FBF por sobre la cobertura objetivo')}
      ${kpi('Escenario', esc(ESCENARIOS[p.escenario]), `demanda × ${p.escenario === 'conservador' ? '(1 − error)' : p.escenario === 'alta' ? '(1 + error)' : p.escenario === 'crecimiento' ? '(1 + error/2)' : '1'}${p.crecimiento ? ` × ${1 + p.crecimiento / 100}` : ''}`)}
    </div>
    ${info('Cómo simula', `<ul><li>Demanda diaria del escenario = pronóstico del SKU (con su rango de error) × participación FBF proyectada.</li><li>Objetivo = demanda × (reposición + frecuencia de envío + seguridad). Necesidad = objetivo − posición FBF. Envío sugerido = mín.(necesidad, stock SAP − reserva para Dropshipping).</li><li>Con capacidad o presupuesto, las unidades se asignan por puntaje de prioridad hasta agotarlos; lo que no alcanza queda como «recorte».</li><li>Retiro conveniente: mantener el exceso 60 días cuesta más que retirarlo (requiere tarifas o costos ingresados).</li><li>Es una propuesta para revisar, no una orden: exporta la tabla para preparar el envío.</li></ul>`)}
    <div id="simTbl"></div>`;
  const readForm = () => {
    const out = {};
    for (const inp of body.querySelectorAll('#simForm [name]')) {
      if (inp.name === 'escenario') { out.escenario = inp.value; continue; }
      const v = String(inp.value).trim().replace(',', '.');
      if (v === '') continue;
      const num = Number(v);
      if (Number.isFinite(num)) out[inp.name] = num;
    }
    return out;
  };
  body.querySelector('#simRun').addEventListener('click', () => { app.saveSimul(readForm()); app.render(); });
  body.querySelector('#simReset').addEventListener('click', () => { app.saveSimul({}); app.render(); });
  body.querySelector('[name=escenario]').addEventListener('change', () => { app.saveSimul(readForm()); app.render(); });

  renderTable(body.querySelector('#simTbl'), {
    id: 'fbf_sim', app, title: 'Propuesta de envío a FBF', exportName: 'propuesta_envio_fbf', sheet: 'Propuesta envío', rows: filas,
    sort: { key: 'sug', dir: 'desc' }, onRow: (f) => app.open(f.sku),
    columns: [
      cSku(), cProd(),
      { key: 'cls', label: 'Estrategia', type: 'text', v: (f) => f.label, html: (f) => clsTag(f.cls), sv: (f) => FBF_ORDEN.indexOf(f.cls) },
      { key: 'd', label: 'Demanda diaria', type: 'dec', digits: 2, v: (f) => f.d },
      { key: 'obj', label: 'Objetivo', type: 'int', v: (f) => f.objetivo },
      { key: 'pos', label: 'Posición FBF', type: 'int', v: (f) => f.posicion },
      { key: 'nec', label: 'Necesidad', type: 'int', v: (f) => f.necesidad },
      { key: 'res', label: 'Reserva Dropshipping', type: 'int', v: (f) => f.reserva, sm: false },
      { key: 'asig', label: 'Asignable', type: 'int', v: (f) => f.asignable, sm: false },
      { key: 'sug', label: 'Enviar', type: 'int', v: (f) => f.sugerido },
      { key: 'rec', label: 'Recorte', type: 'int', v: (f) => f.recorte, hidden: true },
      { key: 'exc', label: 'Exceso', type: 'int', v: (f) => f.exceso, sm: false },
      { key: 'ret', label: 'Retiro conveniente', type: 'text', v: (f) => (f.retiroConv === null ? '' : f.retiroConv ? 'Sí' : 'No'), hidden: true },
      { key: 'costo', label: 'Costo unitario', type: 'money', v: (f) => f.costoU, hidden: true },
      { key: 'just', label: 'Justificación', type: 'text', v: (f) => f.justificacion, cls: 'wrap', hidden: true },
      { key: 'prio', label: 'Prioridad', type: 'text', v: (f) => f.prioridad || '', sv: (f) => f.score },
    ],
    footer: sumFooter([['obj', (f) => f.objetivo], ['nec', (f) => f.necesidad], ['sug', (f) => f.sugerido], ['exc', (f) => f.exceso]]),
  });
  void dayLabel; void cPrio;
}
