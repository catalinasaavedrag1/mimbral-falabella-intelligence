// Recomendaciones por SKU para el Centro de decisiones y el Plan de acción.
// Cada recomendación declara qué información usó, qué regla aplicó, qué falta y qué debe validar quien la use:
//   · nivel «respaldada»: el hecho está en los datos cargados (p. ej. cancelaciones por falta de stock);
//   · «candidato»: la acción depende de datos que no están (inventario, publicación, costos, visitas);
//   · «insuficiente»: el volumen o el histórico no alcanzan para concluir.
// La confianza (Alta/Media/Baja) se informa aparte de la prioridad.

import { fmtInt, fmtPct, fmtMoney, dayLabel } from './util.js';
import { fbfStrategy } from './fbf.js';
import { TEND_CRECE, TEND_CAE } from './trends.js';
import { priceInfo } from './prices.js';
import { scoreAll } from './priority.js';

// Preguntas del Centro de decisiones (filtros rápidos).
export const PREGUNTAS = {
  hoy: 'Trabajar hoy',
  enviar_fbf: 'Enviar a FBF',
  reponer_fbf: 'Reponer FBF',
  dejar_enviar: 'Dejar de enviar a FBF',
  retirar_fbf: 'Evaluar retiro de FBF',
  creciendo: 'Creciendo',
  decreciendo: 'Decreciendo',
  dejaron: 'Dejaron de vender',
  perdiendo: 'Perdiendo oportunidades',
  potenciar_falabella: 'Potenciar en Falabella',
  potenciar_sodimac: 'Potenciar en Sodimac',
  revisar_precio: 'Revisar precio',
  publicidad: 'Requieren publicidad',
  operacional: 'Problemas operacionales',
};
export const FILTROS = PREGUNTAS;

// Tipos de acción del Plan de acción comercial.
export const PLAN_TIPOS = {
  envios_fbf: 'Envíos FBF', reposicion: 'Reposición', reduccion: 'Reducción', retiro: 'Retiro', precios: 'Precios',
  publicidad: 'Publicidad', publicaciones: 'Publicaciones', inventario: 'Inventario', logistica: 'Logística', recuperacion: 'Recuperación de ventas',
};
export const EJES = { comercial: 'Oportunidad comercial', fbf: 'Oportunidad FBF', inventario: 'Riesgo de inventario', recuperacion: 'Recuperación de ventas', operacional: 'Riesgo operacional' };
export const NIVELES = { respaldada: 'Acción respaldada por datos', candidato: 'Candidato para evaluación', insuficiente: 'Información insuficiente' };

// ---------------- Recuperación ----------------
export const REC_SEGMENTOS = {
  dejo: 'Dejaron de vender',
  cayo: 'Disminuyeron',
  cayo_fbf: 'Caída en FBF',
  cayo_ds: 'Caída en Dropshipping',
  subio: 'Aumentaron',
  emergente: 'Demanda emergente',
};

export function recSegments(s, R) {
  const P = R.recuperacion;
  const seg = [];
  if (s.prev.u >= P.minPrevias && s.cur.u === 0) seg.push('dejo');
  if (s.prev.u >= P.minPrevias && s.cur.u > 0 && s.var !== null && s.var <= P.caida) seg.push('cayo');
  if (s.fbfPrev >= P.minPrevias && s.fbfVar !== null && s.fbfVar <= P.caida) seg.push('cayo_fbf');
  if (s.dsPrev >= P.minPrevias && s.dsVar !== null && s.dsVar <= P.caida) seg.push('cayo_ds');
  if (s.prev.u >= 1 && s.var !== null && s.var >= P.alza && s.difU >= P.minAlzaUnidades) seg.push('subio');
  if (s.prev.u === 0 && s.cur.u >= P.minEmergente) seg.push('emergente');
  return seg;
}

// Acción de recuperación según la evidencia disponible; nunca atribuye la causa sin datos.
export function recAction(s, seg, R, ex) {
  const P = R.recuperacion;
  const ev = [];
  const stockCanc = s.canc.grupo.stock?.u || 0;
  const pub = ex?.pubs?.get(s.sku);
  if (seg.includes('dejo') || seg.includes('cayo') || seg.includes('cayo_fbf') || seg.includes('cayo_ds')) {
    if (pub && pub.inactiva) return { accion: 'Reactivar publicación', evidencia: 'Publicación inactiva según el archivo de publicaciones', confirmada: true };
    if (stockCanc > 0) ev.push(`${stockCanc} u. canceladas por falta de stock en el rango analizado`);
    if (s.cambioPrecio !== null && s.cambioPrecio >= P.cambioPrecio) ev.push(`precio promedio subió ${fmtPct(s.cambioPrecio, 1)} entre períodos (relación no confirmada)`);
    if (stockCanc > 0) return { accion: 'Revisar stock', evidencia: ev.join('; '), confirmada: true };
    if (seg.includes('cayo_fbf') && s.dsCur > 0 && !seg.includes('cayo_ds')) return { accion: 'Evaluar reposición FBF', evidencia: [`FBF ${s.fbfPrev} → ${s.fbfCur} u. mientras Dropshipping sigue vendiendo (${s.dsCur} u.)`, ...ev].join('; '), confirmada: false };
    if (s.cambioPrecio !== null && s.cambioPrecio >= P.cambioPrecio) return { accion: 'Revisar precio', evidencia: ev.join('; '), confirmada: false };
    if (seg.includes('dejo')) {
      const otro = s.falCur > 0 && s.sodPrev > 0 && s.sodCur === 0 ? 'Sodimac' : s.sodCur > 0 && s.falPrev > 0 && s.falCur === 0 ? 'Falabella' : null;
      if (otro) return { accion: `Revisar publicación en ${otro}`, evidencia: `Sin ventas en ${otro} en el período actual; el otro canal sí vende`, confirmada: false };
      return { accion: 'Revisar publicación y stock', evidencia: 'Causa no determinada con estos datos', confirmada: false };
    }
    return { accion: 'Revisar publicación, precio y stock', evidencia: 'Causa no determinada con estos datos', confirmada: false };
  }
  if (seg.includes('subio') || seg.includes('emergente')) {
    if (s.fbfU === 0 && s.cur.u >= R.recuperacion.minEmergente) return { accion: 'Asegurar stock y evaluar FBF', evidencia: `Unidades ${s.prev.u} → ${s.cur.u}; sin ventas FBF`, confirmada: true };
    return { accion: 'Asegurar disponibilidad', evidencia: `Unidades ${s.prev.u} → ${s.cur.u}`, confirmada: true };
  }
  return { accion: 'Sin acción', evidencia: '', confirmada: true };
}

// ---------------- Canales ----------------
export const CANAL_CLASES = {
  sodimac_mayor: 'Mayor demanda en Sodimac',
  falabella_mayor: 'Mayor demanda en Falabella',
  solo_sodimac: 'Ventas sólo en Sodimac',
  solo_falabella: 'Ventas sólo en Falabella',
  dif_precio: 'Diferencia de precio',
  divergencia: 'Crece en un canal y cae en otro',
  equilibrado: 'Equilibrado',
};

export function channelInfo(s, R) {
  const C = R.canales;
  const tot = s.falU + s.sodU;
  const tags = [];
  if (tot <= 0) return { tags, principal: null };
  if (s.falU === 0 && s.sodU >= C.minExclusivo) tags.push('solo_sodimac');
  else if (s.sodU === 0 && s.falU >= C.minExclusivo) tags.push('solo_falabella');
  else if (tot >= C.minUnidades && s.sodU / tot >= C.dominio) tags.push('sodimac_mayor');
  else if (tot >= C.minUnidades && s.falU / tot >= C.dominio) tags.push('falabella_mayor');
  let difPrecio = null;
  if (s.falPu && s.sodPu) {
    difPrecio = (s.falPu - s.sodPu) / Math.min(s.falPu, s.sodPu);
    if (Math.abs(difPrecio) >= C.difPrecio) tags.push('dif_precio');
  }
  const vF = s.falPrev >= 2 ? (s.falCur - s.falPrev) / s.falPrev : null;
  const vS = s.sodPrev >= 2 ? (s.sodCur - s.sodPrev) / s.sodPrev : null;
  let divergencia = null;
  if (vF !== null && vS !== null && ((vF >= C.divergencia && vS <= -C.divergencia) || (vS >= C.divergencia && vF <= -C.divergencia))) {
    tags.push('divergencia');
    divergencia = vF > vS ? `Falabella ${fmtPct(vF, 0, true)}, Sodimac ${fmtPct(vS, 0, true)}` : `Sodimac ${fmtPct(vS, 0, true)}, Falabella ${fmtPct(vF, 0, true)}`;
  }
  if (!tags.length) tags.push('equilibrado');
  return { tags, principal: tags[0], difPrecio, vF, vS, divergencia, gap: Math.abs(s.sodU - s.falU) };
}

// ---------------- Recomendaciones consolidadas ----------------

const CONF = ['Baja', 'Media', 'Alta'];
function confFor(s, ctx, { tendencia = false, faltan = [] } = {}) {
  let c = s.u >= 10 && s.diasConVenta >= 5 ? 2 : s.u >= 5 ? 1 : 0;
  if (tendencia && ctx.W.prevConDatos < ctx.W.prevDias) c = Math.max(0, c - 1);
  if (faltan.length) c = Math.min(c, 1);
  return CONF[c];
}

function rec(tipo, o) {
  const nivel = o.nivel || 'candidato';
  return {
    tipo, label: o.label, accion: o.accion, filtro: o.filtro || null, filtros: o.filtros || (o.filtro ? [o.filtro] : []), eje: o.eje, plan: o.plan,
    nivel, confirmada: nivel === 'respaldada', confianza: o.confianza || 'Media', evidencia: o.evidencia || '', regla: o.regla || '',
    datos: o.datos || 'Pedidos (Excel)', faltan: o.faltan || [], validar: o.validar || '', impacto: Number.isFinite(o.impacto) ? Math.max(0, o.impacto) : null,
    impactoTxt: o.impactoTxt || '', peso: 0,
  };
}

const FBF_REC = {
  comenzar: { accion: 'Evaluar envío a FBF', filtro: 'enviar_fbf', eje: 'fbf', plan: 'envios_fbf' },
  aumentar: { accion: 'Evaluar aumentar inventario FBF', filtro: 'enviar_fbf', eje: 'fbf', plan: 'envios_fbf' },
  reponer: { accion: 'Reponer FBF', filtro: 'reponer_fbf', eje: 'inventario', plan: 'reposicion' },
  reducir: { accion: 'Reducir próximo envío a FBF', filtro: 'dejar_enviar', eje: 'inventario', plan: 'reduccion' },
  suspender: { accion: 'Suspender reposición FBF', filtro: 'dejar_enviar', eje: 'inventario', plan: 'reduccion' },
  retiro: { accion: 'Evaluar retiro de FBF', filtro: 'retirar_fbf', eje: 'inventario', plan: 'retiro' },
  migrar: { accion: 'Evaluar migrar a Dropshipping', filtro: 'retirar_fbf', eje: 'inventario', plan: 'retiro' },
};

export function detect(s, ctx, R, ex) {
  const out = [];
  const W = ctx.W;
  const per = `${dayLabel(W.prev.a)}–${dayLabel(W.prev.b)} vs ${dayLabel(W.cur.a)}–${dayLabel(W.cur.b)}`;
  const pp = s.ppProm || (s.prev.u ? s.prev.m / s.prev.u : 0);
  const tr = s.tr;
  // FBF
  const fb = fbfStrategy(s, ctx, R, ex);
  s.fbf = fb;
  if (fb && FBF_REC[fb.cls]) {
    const m = FBF_REC[fb.cls];
    const v30 = fb.dF * 30 * pp;
    out.push(rec(`fbf_${fb.cls}`, {
      ...m, label: fb.label, nivel: fb.nivel, confianza: fb.confianza,
      evidencia: `${fb.razon}.${fb.sugerido !== null ? ` Cantidad sugerida: ${fmtInt(fb.sugerido)} u.` : ''}`,
      regla: fb.regla, datos: ['Pedidos (Excel)', fb.inv ? 'Inventario FBF' : null, fb.stockSap !== null ? 'Stock Mimbral' : null].filter(Boolean).join(', '),
      faltan: fb.faltan, validar: fb.validar,
      impacto: ['retiro', 'reducir', 'suspender', 'migrar'].includes(fb.cls) ? (fb.exceso && s.ppProm ? fb.exceso * s.ppProm : null) : v30,
      impactoTxt: ['retiro', 'reducir', 'suspender', 'migrar'].includes(fb.cls) ? (fb.exceso ? 'valor de venta del inventario sobre el objetivo' : 'sin inventario cargado no se estima') : 'venta proyectada a 30 días por FBF (no es venta incremental)',
    }));
  }
  // Recuperación (período de comparación elegido)
  const seg = recSegments(s, R);
  s.rec = seg;
  s.recAct = recAction(s, seg, R, ex);
  const recBase = { eje: 'recuperacion', plan: 'recuperacion', nivel: s.recAct.confirmada ? 'respaldada' : 'candidato', regla: `≥ ${R.recuperacion.minPrevias} u. en el período anterior y caída ≥ ${fmtPct(-R.recuperacion.caida)} (o 0 u.) en el actual`,
    validar: 'stock, estado de la publicación y precio en ambos canales', faltan: [!ex.cargados.publicaciones && 'estado de publicaciones', !ex.cargados.inv_fbf && !ex.cargados.inv_sap && 'inventario'].filter(Boolean) };
  if (seg.includes('dejo')) out.push(rec('dejo', { ...recBase, label: 'Dejó de vender', accion: s.recAct.accion, filtros: ['dejaron', s.recAct.accion.startsWith('Revisar stock') ? 'perdiendo' : null].filter(Boolean),
    confianza: confFor(s, ctx, { tendencia: true, faltan: recBase.faltan }),
    evidencia: `${s.prev.u} → 0 u. (${per}); ${s.diasSinVenta ?? '—'} días sin ventas. ${s.recAct.evidencia}.`, impacto: -s.dif, impactoTxt: 'venta del período anterior que no se repitió' }));
  else if (seg.includes('cayo')) out.push(rec('cayo', { ...recBase, label: 'Caída de ventas', accion: s.recAct.accion, filtros: ['decreciendo'],
    confianza: confFor(s, ctx, { tendencia: true, faltan: recBase.faltan }),
    evidencia: `${s.prev.u} → ${s.cur.u} u. (${fmtPct(s.var, 0, true)}), ${fmtMoney(s.dif)} (${per}). ${s.recAct.evidencia}.`, impacto: -s.dif, impactoTxt: 'diferencia de venta entre períodos' }));
  else if (seg.includes('cayo_ds') && s.dif < 0 && !['reponer'].includes(fb?.cls)) out.push(rec('cayo', { ...recBase, label: 'Caída en Dropshipping', accion: s.recAct.accion, filtros: ['decreciendo'],
    confianza: confFor(s, ctx, { tendencia: true, faltan: recBase.faltan }),
    evidencia: `Dropshipping ${s.dsPrev} → ${s.dsCur} u. (${per}). ${s.recAct.evidencia}.`, impacto: -s.dif, impactoTxt: 'diferencia de venta entre períodos' }));
  // Tendencia (motor multi-horizonte)
  if (tr) {
    const difM = tr.h[14]?.difM ?? tr.h[7]?.difM ?? null;
    if (TEND_CRECE.includes(tr.cls)) {
      const sinFbf = s.fbfU === 0;
      out.push(rec('crecimiento', { label: tr.label, accion: sinFbf ? 'Asegurar stock y evaluar FBF' : 'Asegurar stock y visibilidad', filtros: ['creciendo'], eje: 'comercial', plan: 'inventario',
        nivel: 'respaldada', confianza: confFor(s, ctx, { tendencia: true }), evidencia: tr.razon, regla: `Clasificación de tendencia (umbrales en Parámetros › Tendencias)`,
        validar: 'que el stock disponible cubra el alza', faltan: ex.cargados.inv_sap || ex.cargados.inv_fbf ? [] : ['inventario'],
        impacto: difM !== null ? Math.max(0, difM) : null, impactoTxt: 'alza de venta equivalente entre períodos' }));
      if (['acelerado', 'sostenido'].includes(tr.cls) && !ex.ads?.get(s.sku)) out.push(rec('ads_candidato', { label: 'Candidato a publicidad', accion: 'Auditar visibilidad y evaluar publicidad', filtros: ['publicidad'], eje: 'comercial', plan: 'publicidad',
        nivel: 'candidato', confianza: 'Baja', evidencia: `${tr.label}: ${tr.razon}. Sin datos de visitas ni publicidad no se puede afirmar que la necesite.`, regla: 'Crecimiento acelerado o sostenido sin datos publicitarios cargados',
        validar: 'visitas, conversión, inventario y margen antes de invertir', faltan: ['visitas y conversión', 'publicidad'], impacto: null }));
    } else if (TEND_CAE.includes(tr.cls) && !seg.includes('dejo') && !seg.includes('cayo')) {
      out.push(rec('decrecimiento', { label: tr.label, accion: tr.cls === 'sin_ventas' ? 'Revisar publicación y stock' : 'Revisar precio, stock y publicación', filtros: [tr.cls === 'sin_ventas' ? 'dejaron' : 'decreciendo'], eje: 'recuperacion', plan: 'recuperacion',
        nivel: 'candidato', confianza: confFor(s, ctx, { tendencia: true, faltan: ['causa'] }), evidencia: `${tr.razon}. Causa no determinada con estos datos.`, regla: 'Clasificación de tendencia (umbrales en Parámetros › Tendencias)',
        validar: 'stock, publicación, precio y competencia', faltan: recBase.faltan, impacto: difM !== null ? Math.max(0, -difM) : null, impactoTxt: 'caída de venta equivalente entre períodos' }));
    }
  }
  if (s.cambioPrecio !== null && s.cambioPrecio >= R.recuperacion.cambioPrecio && (seg.includes('cayo') || seg.includes('dejo'))) {
    out.push(rec('precio_cambio', { label: 'Subió el precio y bajó la venta', accion: 'Revisar precio', filtros: ['revisar_precio'], eje: 'comercial', plan: 'precios', nivel: 'candidato', confianza: 'Media',
      evidencia: `Precio unitario promedio ${fmtMoney(s.prevPu)} → ${fmtMoney(s.curPu)} (${fmtPct(s.cambioPrecio, 1, true)}). Coincidencia, no causa demostrada.`, regla: `Cambio de precio ≥ ${fmtPct(R.recuperacion.cambioPrecio)} con caída de ventas`,
      validar: 'precio de la competencia y elasticidad', faltan: ex.cargados.competencia ? [] : ['precios de competencia'], impacto: -s.dif, impactoTxt: 'diferencia de venta entre períodos' }));
  }
  // Canales
  const ch = channelInfo(s, R);
  s.ch = ch;
  const canalBase = { eje: 'comercial', plan: 'publicaciones', nivel: 'candidato', validar: 'publicación, precio y visibilidad en el otro canal', faltan: ex.cargados.publicaciones ? [] : ['estado de publicaciones'] };
  if (ch.tags.includes('sodimac_mayor') || ch.tags.includes('solo_sodimac')) {
    const solo = ch.tags.includes('solo_sodimac');
    out.push(rec('canal_sodimac', { ...canalBase, label: solo ? 'Ventas sólo en Sodimac' : 'Mayor demanda en Sodimac', accion: 'Potenciar Falabella', filtros: ['potenciar_falabella'], confianza: confFor(s, ctx, { faltan: canalBase.faltan }),
      evidencia: `Sodimac ${s.sodU} u. vs Falabella ${s.falU} u. ${solo ? 'Sin ventas en Falabella no implica que no esté publicado.' : ''}`.trim(), regla: solo ? `≥ ${R.canales.minExclusivo} u. sólo en Sodimac` : `Sodimac ≥ ${fmtPct(R.canales.dominio)} de las unidades`,
      impacto: s.sodM, impactoTxt: 'venta del SKU en Sodimac (referencia)' }));
  }
  if (ch.tags.includes('falabella_mayor') || ch.tags.includes('solo_falabella')) {
    const solo = ch.tags.includes('solo_falabella');
    out.push(rec('canal_falabella', { ...canalBase, label: solo ? 'Ventas sólo en Falabella' : 'Mayor demanda en Falabella', accion: 'Potenciar Sodimac', filtros: ['potenciar_sodimac'], confianza: confFor(s, ctx, { faltan: canalBase.faltan }),
      evidencia: `Falabella ${s.falU} u. vs Sodimac ${s.sodU} u. ${solo ? 'Sin ventas en Sodimac no implica que no esté publicado.' : ''}`.trim(), regla: solo ? `≥ ${R.canales.minExclusivo} u. sólo en Falabella` : `Falabella ≥ ${fmtPct(R.canales.dominio)} de las unidades`,
      impacto: s.falM, impactoTxt: 'venta del SKU en Falabella (referencia)' }));
  }
  if (ch.tags.includes('dif_precio')) {
    const caro = ch.difPrecio > 0 ? 'Falabella' : 'Sodimac';
    out.push(rec('precio_canal', { label: `Precio distinto entre canales (${fmtPct(Math.abs(ch.difPrecio), 0)})`, accion: 'Revisar precio', filtros: ['revisar_precio'], eje: 'comercial', plan: 'precios', nivel: 'respaldada', confianza: confFor(s, ctx),
      evidencia: `Precio unitario promedio Falabella ${fmtMoney(s.falPu)} y Sodimac ${fmtMoney(s.sodPu)}; más caro en ${caro}.`, regla: `Diferencia ≥ ${fmtPct(R.canales.difPrecio)} entre canales`, validar: 'si la diferencia es una decisión comercial',
      impacto: Math.min(s.falM, s.sodM), impactoTxt: 'venta en el canal de menor venta' }));
  }
  // Cancelaciones y devoluciones
  const g = s.canc.grupo;
  if (g.stock?.u) out.push(rec('cancel_stock', { label: 'Cancelaciones por falta de stock', accion: 'Revisar stock', filtros: ['perdiendo'], eje: 'inventario', plan: 'inventario', nivel: 'respaldada', confianza: confFor(s, ctx),
    evidencia: `${g.stock.u} u. canceladas por «Out of stock» (${fmtMoney(g.stock.m)}).`, regla: 'Motivo de cancelación «Out of stock» en el Excel', validar: 'sincronización de stock entre Mimbral y el marketplace', impacto: g.stock.m, impactoTxt: 'valor cancelado por falta de stock (no es pérdida contable)' }));
  if (g.precio?.u) out.push(rec('cancel_precio', { label: 'Cancelaciones por precio', accion: 'Revisar precio', filtros: ['revisar_precio', 'perdiendo'], eje: 'comercial', plan: 'precios', nivel: 'respaldada', confianza: confFor(s, ctx),
    evidencia: `${g.precio.u} u. canceladas por precio, descuento o cuotas (${fmtMoney(g.precio.m)}).`, regla: 'Motivos de cancelación de precio en el Excel', validar: 'precio publicado y condiciones de pago', impacto: g.precio.m, impactoTxt: 'valor cancelado' }));
  const logU = (g.atraso?.u || 0) + (g.logistica?.u || 0), logM = (g.atraso?.m || 0) + (g.logistica?.m || 0);
  if (logU) out.push(rec('cancel_logistica', { label: 'Cancelaciones por atraso o entrega', accion: 'Revisar problemas logísticos', filtros: logU >= 2 ? ['operacional'] : [], eje: 'operacional', plan: 'logistica', nivel: 'respaldada', confianza: confFor(s, ctx),
    evidencia: `${logU} u. canceladas por atraso, no entrega o retorno a origen (${fmtMoney(logM)}).`, regla: 'Motivos de atraso y logística en el Excel', validar: 'tiempos de preparación y operador', impacto: logM, impactoTxt: 'valor cancelado' }));
  if ((g.cliente?.u || 0) >= R.cancelaciones.minCliente) out.push(rec('cancel_cliente', { label: 'Cancelaciones del cliente', accion: 'Revisar ficha del producto', filtros: [], eje: 'operacional', plan: 'publicaciones', nivel: 'candidato', confianza: confFor(s, ctx),
    evidencia: `${g.cliente.u} u. canceladas por el cliente (arrepentimiento, cambio de datos, no retiro).`, regla: `≥ ${R.cancelaciones.minCliente} u. canceladas por el cliente`, validar: 'si la ficha genera expectativas erróneas', impacto: g.cliente.m, impactoTxt: 'valor cancelado' }));
  if (s.dev.u) out.push(rec('devoluciones', { label: 'Devoluciones', accion: 'Revisar causa de devoluciones', filtros: s.dev.u >= 2 ? ['operacional'] : [], eje: 'operacional', plan: 'logistica', nivel: 'respaldada', confianza: confFor(s, ctx),
    evidencia: `${s.dev.u} u. devueltas (${fmtMoney(s.dev.m)}). El archivo no informa el motivo.`, regla: 'Estado «Devoluciones» en el Excel', validar: 'motivo de la devolución', faltan: ['motivo de devolución'], impacto: s.dev.m, impactoTxt: 'valor devuelto' }));
  // Datos complementarios
  const pub = ex?.pubs?.get(s.sku);
  if (pub && pub.inactiva && !seg.includes('dejo')) out.push(rec('pub_inactiva', { label: 'Publicación inactiva', accion: 'Reactivar publicación', filtros: ['perdiendo'], eje: 'comercial', plan: 'publicaciones', nivel: 'respaldada', confianza: 'Alta',
    evidencia: `Estado «${pub.estado}» en el archivo de publicaciones.`, datos: 'Publicaciones', regla: 'Estado inactivo en el archivo de publicaciones', validar: 'motivo de la inactivación', impacto: s.prev.m || s.m, impactoTxt: 'venta de referencia del SKU' }));
  const pi = priceInfo(s, ctx, R, ex);
  s.precio = pi;
  for (const p of pi.recs) out.push(rec(p.tipo, { ...p, filtros: ['revisar_precio'], eje: 'comercial', plan: 'precios' }));
  const ads = ex?.ads?.get(s.sku);
  if (ads && Number.isFinite(ads.roas) && ads.roas < R.publicidad.roasMin) out.push(rec('roas_bajo', { label: 'Publicidad poco rentable', accion: 'Revisar publicidad', filtros: ['publicidad'], eje: 'comercial', plan: 'publicidad', nivel: 'respaldada', confianza: 'Alta',
    evidencia: `ROAS ${ads.roas.toFixed(1)} según el archivo de publicidad (mínimo ${R.publicidad.roasMin}).`, datos: 'Publicidad', regla: `ROAS < ${R.publicidad.roasMin}`, validar: 'atribución y margen', impacto: ads.inversion, impactoTxt: 'inversión publicitaria' }));
  return out;
}

// Ejecuta todo: recomendaciones por SKU, puntajes y filtros del Centro de decisiones.
export function runOpportunities(ctx, R, ex) {
  for (const s of ctx.list) s.opps = s.u > 0 || s.prev.u > 0 || s.canc.u > 0 || s.dev.u > 0 || ex.invFbf.get(s.sku) ? detect(s, ctx, R, ex) : [];
  const meta = scoreAll(ctx.list, ctx, R);
  ctx.ref = meta.ref;
  for (const s of ctx.list) {
    const f = new Set();
    for (const o of s.opps) for (const k of o.filtros) f.add(k);
    if (s.prioridad === 'Alta') f.add('hoy');
    if (s.tr && TEND_CAE.includes(s.tr.cls) && s.tr.cls !== 'sin_ventas') f.add('decreciendo');
    if (s.tr && TEND_CRECE.includes(s.tr.cls)) f.add('creciendo');
    if (s.tr?.cls === 'sin_ventas') f.add('dejaron');
    s.filtros = f;
  }
  return ctx;
}
