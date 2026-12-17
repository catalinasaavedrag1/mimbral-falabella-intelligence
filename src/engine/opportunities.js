// Oportunidades comerciales por SKU, clasificaciones de cada módulo y priorización transparente.
// Regla general: un hecho observado en el Excel es «confirmado»; una causa o una acción que depende de datos
// que el archivo no trae (inventario, publicación, costos, dimensiones, visitas) es «por validar».

import { clamp01, percentile, fmtInt, fmtPct, fmtMoney, dayLabel } from './util.js';

// Filtros rápidos de la pantalla de inicio (acción a ejecutar).
export const FILTROS = {
  enviar_fbf: 'Enviar a FBF',
  reponer_fbf: 'Reponer FBF',
  recuperar: 'Recuperar ventas',
  potenciar_falabella: 'Potenciar Falabella',
  potenciar_sodimac: 'Potenciar Sodimac',
  revisar_stock: 'Revisar stock',
  revisar_precio: 'Revisar precio',
  revisar_publicacion: 'Revisar publicación',
  revisar_logistica: 'Revisar problemas logísticos',
  crecimiento: 'Aprovechar crecimiento',
};

// Orden de severidad para desempatar la oportunidad principal.
const SEVERIDAD = ['cancel_stock', 'dejo', 'fbf_reponer', 'cayo', 'cancel_logistica', 'cancel_precio', 'fbf_comenzar', 'fbf_aumentar',
  'canal_sodimac', 'canal_falabella', 'precio_canal', 'pub_inactiva', 'precio_competencia', 'emergente', 'subio', 'devoluciones', 'cancel_cliente', 'precio_cambio', 'roas_bajo'];

// ---------------- FBF ----------------
export const FBF_CLASES = {
  comenzar: 'Comenzar a enviar a FBF',
  aumentar: 'Aumentar participación FBF',
  reponer: 'Evaluar reposición FBF',
  baja_rotacion: 'Baja rotación: revisar',
  mantener_ds: 'Mantener en Dropshipping',
  mantener_fbf: 'Mantener en FBF',
};

export function fbfClass(s, ctx, R, ex) {
  if (s.u <= 0) return null;
  const F = R.fbf;
  const dias = ctx.diasRango;
  const fbfRate = s.fbfU / dias;
  const inv = ex?.invFbf?.get(s.sku);
  const sap = ex?.invSap?.get(s.sku);
  const razones = [];
  let cls;
  const creciendo = s.prev.u > 0 && s.cur.u > s.prev.u;
  const fbfCae = s.fbfPrev >= F.minPrevFbf && s.fbfCur <= s.fbfPrev * (1 + F.caidaFbf);
  const fbfQuieto = s.fbfU > 0 && s.diasSinFbf !== null && s.diasSinFbf >= F.diasSinFbf && s.dsCur > 0;
  if (s.fbfU === 0 && s.dsU >= F.minUnidadesDs) {
    cls = 'comenzar';
    razones.push(`Alta demanda y ninguna venta mediante FBF (${fmtInt(s.dsU)} u. en Dropshipping)`);
    if (creciendo) razones.push(`demanda creciente (${fmtInt(s.prev.u)} → ${fmtInt(s.cur.u)} u.)`);
  } else if (s.fbfU > 0 && (fbfCae || fbfQuieto)) {
    cls = 'reponer';
    if (fbfCae) razones.push(`Disminución de ventas mediante FBF (${fmtInt(s.fbfPrev)} → ${fmtInt(s.fbfCur)} u.)`);
    if (fbfQuieto) razones.push(`${s.diasSinFbf} días sin ventas FBF mientras Dropshipping sigue vendiendo`);
  } else if (s.fbfU > 0 && s.fbfShare < F.participacionBaja && s.dsU >= F.minUnidadesDs) {
    cls = 'aumentar';
    razones.push(`Alta concentración de ventas en Dropshipping (${fmtPct(1 - s.fbfShare)} de las unidades)`);
    if (creciendo) razones.push('demanda creciente');
  } else if (s.fbfU > 0 && fbfRate < F.rotacionBaja) {
    cls = 'baja_rotacion';
    razones.push(`Baja rotación histórica en FBF (${fmtInt(s.fbfU)} u. en ${dias} días)`);
  } else if (s.fbfU === 0) {
    cls = 'mantener_ds';
    razones.push(`Demanda baja para FBF (${fmtInt(s.dsU)} u. en ${dias} días)`);
  } else {
    cls = 'mantener_fbf';
    razones.push(`FBF concentra ${fmtPct(s.fbfShare)} de las unidades`);
  }
  // Inventario (si se cargó): cobertura y cantidad sugerida.
  let cobertura = null, sugerido = null, validado = false;
  const rateRef = cls === 'comenzar' || cls === 'aumentar' ? s.rate : Math.max(fbfRate, 0);
  if (inv) {
    validado = true;
    cobertura = rateRef > 0 ? inv.stock / rateRef : null;
    if (['comenzar', 'aumentar', 'reponer'].includes(cls)) {
      sugerido = Math.max(0, Math.ceil(rateRef * F.diasObjetivo - inv.stock));
      if (sap && Number.isFinite(sap.stock)) sugerido = Math.min(sugerido, Math.max(0, Math.floor(sap.stock)));
      if (cls === 'reponer') {
        if (inv.stock <= 0) razones.push('inventario FBF en 0 (archivo cargado)');
        else if (cobertura !== null && cobertura >= F.coberturaMin) razones.push(`cobertura FBF de ${Math.round(cobertura)} días: no urge reponer`);
      }
    }
  }
  const faltan = [];
  if (!inv) faltan.push('inventario FBF');
  if (!ex?.dims?.get(s.sku)) faltan.push('dimensiones');
  if (!ex?.costos?.get(s.sku)) faltan.push('costos');
  const dim = ex?.dims?.get(s.sku);
  if (dim && dim.voluminoso && ['comenzar', 'aumentar'].includes(cls)) razones.push('producto voluminoso o pesado: validar con FBF');
  return {
    cls, label: FBF_CLASES[cls], razon: razones.join('; '), fbfRate, cobertura, sugerido,
    stockFbf: inv ? inv.stock : null, stockSap: sap ? sap.stock : null,
    validacion: faltan.length ? `Requiere validación: sin ${faltan.join(', ')}` : 'Datos de validación cargados',
    validado: validado && !faltan.length,
  };
}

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

// ---------------- Oportunidades consolidadas ----------------

function opp(tipo, label, accion, filtro, confirmada, evidencia) {
  return { tipo, label, accion, filtro, confirmada, evidencia, peso: 0 };
}

export function detect(s, ctx, R, ex) {
  const out = [];
  const W = ctx.W;
  const per = `${dayLabel(W.prev.a)}–${dayLabel(W.prev.b)} vs ${dayLabel(W.cur.a)}–${dayLabel(W.cur.b)}`;
  const fb = fbfClass(s, ctx, R, ex);
  s.fbf = fb;
  if (fb) {
    if (fb.cls === 'comenzar') out.push(opp('fbf_comenzar', 'Demanda sólo en Dropshipping', 'Evaluar envío a FBF', 'enviar_fbf', false, `${fb.razon}. ${fb.validacion}.`));
    if (fb.cls === 'aumentar') out.push(opp('fbf_aumentar', 'Concentración en Dropshipping', 'Evaluar aumentar stock en FBF', 'enviar_fbf', false, `${fb.razon}. ${fb.validacion}.`));
    if (fb.cls === 'reponer') {
      const conf = fb.stockFbf !== null && (fb.stockFbf <= 0 || (fb.cobertura !== null && fb.cobertura < R.fbf.coberturaMin));
      out.push(opp('fbf_reponer', 'Caída de ventas en FBF', conf ? 'Reponer FBF' : 'Evaluar reposición FBF', 'reponer_fbf', conf, `${fb.razon}.${conf ? '' : ' Sin ventas no implica sin stock: confirmar inventario FBF.'}`));
    }
  }
  const seg = recSegments(s, R);
  s.rec = seg;
  s.recAct = recAction(s, seg, R, ex);
  if (seg.includes('dejo')) out.push(opp('dejo', 'Dejó de vender', s.recAct.accion, s.recAct.accion.startsWith('Revisar stock') ? 'revisar_stock' : 'revisar_publicacion', s.recAct.confirmada, `${s.prev.u} → 0 u. (${per}); ${s.diasSinVenta ?? '—'} días sin ventas. ${s.recAct.evidencia}.`));
  else if (seg.includes('cayo')) out.push(opp('cayo', 'Caída de ventas', s.recAct.accion, 'recuperar', s.recAct.confirmada, `${s.prev.u} → ${s.cur.u} u. (${fmtPct(s.var, 0, true)}), ${fmtMoney(s.dif)} (${per}). ${s.recAct.evidencia}.`));
  else if (seg.includes('cayo_ds') && s.dif < 0 && !out.some((o) => o.tipo === 'fbf_reponer')) out.push(opp('cayo', 'Caída en Dropshipping', s.recAct.accion, 'recuperar', s.recAct.confirmada, `Dropshipping ${s.dsPrev} → ${s.dsCur} u. (${per}). ${s.recAct.evidencia}.`));
  if (seg.includes('emergente')) out.push(opp('emergente', 'Demanda emergente', s.recAct.accion, 'crecimiento', true, `0 → ${s.cur.u} u. (${per}). Puede ser reactivación; no implica publicación nueva.`));
  else if (seg.includes('subio')) out.push(opp('subio', 'Ventas en aumento', s.recAct.accion, 'crecimiento', true, `${s.prev.u} → ${s.cur.u} u. (${fmtPct(s.var, 0, true)}) (${per}).`));
  if (s.cambioPrecio !== null && s.cambioPrecio >= R.recuperacion.cambioPrecio && (seg.includes('cayo') || seg.includes('dejo'))) {
    out.push(opp('precio_cambio', 'Subió el precio y bajó la venta', 'Revisar precio', 'revisar_precio', false, `Precio unitario promedio ${fmtMoney(s.prevPu)} → ${fmtMoney(s.curPu)} (${fmtPct(s.cambioPrecio, 1, true)}). Coincidencia, no causa demostrada.`));
  }
  const ch = channelInfo(s, R);
  s.ch = ch;
  if (ch.tags.includes('sodimac_mayor') || ch.tags.includes('solo_sodimac')) {
    const solo = ch.tags.includes('solo_sodimac');
    out.push(opp('canal_sodimac', solo ? 'Ventas sólo en Sodimac' : 'Mayor demanda en Sodimac', 'Potenciar Falabella', 'potenciar_falabella', false,
      `Sodimac ${s.sodU} u. vs Falabella ${s.falU} u. ${solo ? 'Sin ventas en Falabella no implica que no esté publicado: verificar publicación y visibilidad.' : 'Verificar publicación, precio y visibilidad en Falabella.'}`));
  }
  if (ch.tags.includes('falabella_mayor') || ch.tags.includes('solo_falabella')) {
    const solo = ch.tags.includes('solo_falabella');
    out.push(opp('canal_falabella', solo ? 'Ventas sólo en Falabella' : 'Mayor demanda en Falabella', 'Potenciar Sodimac', 'potenciar_sodimac', false,
      `Falabella ${s.falU} u. vs Sodimac ${s.sodU} u. ${solo ? 'Sin ventas en Sodimac no implica que no esté publicado: verificar publicación y visibilidad.' : 'Verificar publicación, precio y visibilidad en Sodimac.'}`));
  }
  if (ch.tags.includes('dif_precio')) {
    const caro = ch.difPrecio > 0 ? 'Falabella' : 'Sodimac';
    out.push(opp('precio_canal', `Precio distinto entre canales (${fmtPct(Math.abs(ch.difPrecio), 0)})`, 'Revisar precio', 'revisar_precio', true,
      `Precio unitario promedio Falabella ${fmtMoney(s.falPu)} y Sodimac ${fmtMoney(s.sodPu)}; más caro en ${caro}.`));
  }
  const g = s.canc.grupo;
  if (g.stock?.u) out.push(opp('cancel_stock', 'Cancelaciones por falta de stock', 'Revisar stock', 'revisar_stock', true, `${g.stock.u} u. canceladas por «Out of stock» (${fmtMoney(g.stock.m)}).`));
  if (g.precio?.u) out.push(opp('cancel_precio', 'Cancelaciones por precio', 'Revisar precio', 'revisar_precio', true, `${g.precio.u} u. canceladas por precio, descuento o cuotas (${fmtMoney(g.precio.m)}).`));
  const logU = (g.atraso?.u || 0) + (g.logistica?.u || 0), logM = (g.atraso?.m || 0) + (g.logistica?.m || 0);
  if (logU) out.push(opp('cancel_logistica', 'Cancelaciones por atraso o entrega', 'Revisar problemas logísticos', 'revisar_logistica', true, `${logU} u. canceladas por atraso, no entrega o retorno a origen (${fmtMoney(logM)}).`));
  if ((g.cliente?.u || 0) >= R.cancelaciones.minCliente) out.push(opp('cancel_cliente', 'Cancelaciones del cliente', 'Revisar ficha del producto', 'revisar_publicacion', false, `${g.cliente.u} u. canceladas por el cliente (arrepentimiento, cambio de datos, no retiro). Revisar si la ficha genera expectativas erróneas.`));
  if (s.dev.u) out.push(opp('devoluciones', 'Devoluciones', 'Revisar causa de devoluciones', 'revisar_logistica', true, `${s.dev.u} u. devueltas (${fmtMoney(s.dev.m)}). El archivo no informa el motivo.`));
  // Datos complementarios
  const pub = ex?.pubs?.get(s.sku);
  if (pub && pub.inactiva && !seg.includes('dejo')) out.push(opp('pub_inactiva', 'Publicación inactiva', 'Reactivar publicación', 'revisar_publicacion', true, `Estado «${pub.estado}» en el archivo de publicaciones.`));
  const comp = ex?.comp?.get(s.sku);
  if (comp && s.puProm && comp.precio > 0 && (s.puProm - comp.precio) / comp.precio >= R.recuperacion.cambioPrecio) {
    out.push(opp('precio_competencia', 'Precio sobre la competencia', 'Revisar precio', 'revisar_precio', true, `Precio promedio ${fmtMoney(s.puProm)} vs competencia ${fmtMoney(comp.precio)} (${fmtPct((s.puProm - comp.precio) / comp.precio, 0, true)}).`));
  }
  const ads = ex?.ads?.get(s.sku);
  if (ads && Number.isFinite(ads.roas) && ads.roas < 3) out.push(opp('roas_bajo', 'Publicidad con ROAS bajo', 'Revisar publicidad', 'revisar_publicacion', true, `ROAS ${ads.roas.toFixed(1)} según el archivo de publicidad.`));
  return out;
}

// Puntaje transparente 0-100 y prioridad. Las referencias (P90) salen del propio archivo.
export function scoreAll(list, ctx, R) {
  const withOpp = list.filter((s) => s.opps.length);
  const drops = list.filter((s) => s.dif < 0).map((s) => -s.dif);
  const cancels = list.filter((s) => s.canc.m > 0).map((s) => s.canc.m);
  const gaps = list.filter((s) => s.ch?.gap > 0).map((s) => s.ch.gap);
  const dsU = list.filter((s) => s.dsU > 0).map((s) => s.dsU);
  const fbfPrev = list.filter((s) => s.fbfPrev > 0).map((s) => s.fbfPrev);
  const ref = {
    caida: Math.max(1, percentile(drops, 0.9)), cancel: Math.max(1, percentile(cancels, 0.9)), gap: Math.max(1, percentile(gaps, 0.9)),
    ds: Math.max(1, percentile(dsU, 0.9)), fbfPrev: Math.max(1, percentile(fbfPrev, 0.9)),
  };
  const ventas = list.filter((s) => s.m > 0).map((s) => s.m).sort((a, b) => a - b);
  const rank = (m) => {
    if (!ventas.length || m <= 0) return 0;
    let lo = 0, hi = ventas.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (ventas[mid] <= m) lo = mid + 1; else hi = mid; }
    return lo / ventas.length;
  };
  for (const s of list) {
    const t = new Set(s.opps.map((o) => o.tipo));
    const c = { caida: 0, demanda: 0, tendencia: 0, cancelado: 0, canales: 0, fbf: 0 };
    if (!s.opps.length) { s.score = 0; s.componentes = c; s.calidad = 1; s.prioridad = null; continue; }
    const tieneCaida = t.has('dejo') || t.has('cayo') || t.has('fbf_reponer');
    if (tieneCaida && s.dif < 0) c.caida = 30 * clamp01(-s.dif / ref.caida);
    c.demanda = 20 * rank(s.m);
    if (t.has('dejo') || t.has('cayo')) c.tendencia = 10 * clamp01(Math.abs(s.var ?? 1));
    else if (t.has('subio')) c.tendencia = 10 * clamp01(s.var ?? 0);
    else if (t.has('emergente')) c.tendencia = 10 * clamp01(s.cur.u / (3 * R.recuperacion.minEmergente));
    if (t.has('cancel_stock') || t.has('cancel_precio') || t.has('cancel_logistica') || t.has('cancel_cliente')) c.cancelado = 15 * clamp01(s.canc.m / ref.cancel);
    if (t.has('canal_sodimac') || t.has('canal_falabella')) c.canales = 10 * clamp01((s.ch?.gap || 0) / ref.gap);
    if (t.has('precio_canal')) c.canales = Math.max(c.canales, 10 * clamp01(Math.abs(s.ch.difPrecio) / 0.3));
    if (t.has('fbf_comenzar') || t.has('fbf_aumentar')) c.fbf = 10 * (1 - (s.fbfShare || 0)) * clamp01(s.dsU / ref.ds);
    if (t.has('fbf_reponer')) c.fbf = Math.max(c.fbf, 10 * clamp01(s.fbfPrev / ref.fbfPrev));
    let calidad = s.u >= 10 && s.diasConVenta >= 3 ? 1 : s.u >= 5 ? 0.85 : 0.7;
    const porTendencia = t.has('dejo') || t.has('cayo') || t.has('subio') || t.has('emergente');
    if (porTendencia && ctx.W.prevConDatos < ctx.W.prevDias) calidad *= 0.85;
    const bruto = c.caida + c.demanda + c.tendencia + c.cancelado + c.canales + c.fbf;
    s.componentes = c;
    s.calidad = calidad;
    s.score = Math.round(bruto * calidad);
    s.prioridad = s.score >= R.prioridad.alta ? 'Alta' : s.score >= R.prioridad.media ? 'Media' : 'Baja';
    // Peso de cada oportunidad = componente que la origina; desempata la severidad.
    for (const o of s.opps) {
      o.peso = { dejo: c.caida + c.tendencia, cayo: c.caida + c.tendencia, fbf_reponer: c.fbf + c.caida, fbf_comenzar: c.fbf, fbf_aumentar: c.fbf,
        canal_sodimac: c.canales, canal_falabella: c.canales, precio_canal: c.canales, cancel_stock: c.cancelado, cancel_precio: c.cancelado,
        cancel_logistica: c.cancelado, cancel_cliente: c.cancelado * 0.6, subio: c.tendencia, emergente: c.tendencia }[o.tipo] ?? 1;
    }
    s.opps.sort((a, b) => b.peso - a.peso || SEVERIDAD.indexOf(a.tipo) - SEVERIDAD.indexOf(b.tipo));
    s.principal = s.opps[0];
    s.confirmada = s.principal.confirmada;
    s.filtros = new Set(s.opps.map((o) => o.filtro));
    if (s.rec?.includes('dejo') || s.rec?.includes('cayo')) s.filtros.add('recuperar');
  }
  return { ref, conOportunidad: withOpp.length };
}

export function explainScore(s) {
  if (!s.componentes) return '';
  const c = s.componentes;
  const partes = [['caída', c.caida], ['demanda', c.demanda], ['tendencia', c.tendencia], ['cancelado', c.cancelado], ['canales', c.canales], ['FBF', c.fbf]]
    .filter(([, v]) => v > 0.05).map(([k, v]) => `${k} ${v.toFixed(1)}`);
  return `${s.score} = (${partes.join(' + ') || '0'}) × calidad ${s.calidad.toFixed(2)}`;
}

// Ejecuta todo: oportunidades por SKU y puntaje.
export function runOpportunities(ctx, R, ex) {
  for (const s of ctx.list) s.opps = s.u > 0 || s.prev.u > 0 || s.canc.u > 0 || s.dev.u > 0 ? detect(s, ctx, R, ex) : [];
  const meta = scoreAll(ctx.list, ctx, R);
  ctx.ref = meta.ref;
  return ctx;
}
