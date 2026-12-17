// Motor de Fulfillment by Falabella: estrategia logística por SKU (A–I) y simulador de inventario.
// Sin inventario FBF cargado todo es «candidato»: no se afirma sobrestock, no se calcula cobertura ni
// cantidades. Ausencia de ventas FBF no significa ausencia de inventario FBF.

import { skuValid } from './series.js';
import { TEND_CRECE } from './trends.js';
import { scenarioRate } from './forecast.js';
import { fmtInt, fmtPct, fmtDec, dayLabel } from './util.js';

export const FBF_CLASES = {
  comenzar: 'Comenzar a enviar a FBF',
  aumentar: 'Aumentar inventario FBF',
  reponer: 'Reponer FBF',
  mantener: 'Mantener inventario FBF',
  reducir: 'Reducir próximos envíos',
  suspender: 'Suspender reposición',
  retiro: 'Evaluar retiro de FBF',
  migrar: 'Migrar a Dropshipping',
  hibrida: 'Mantener estrategia híbrida',
  dropshipping: 'Mantener en Dropshipping',
};
export const FBF_LETRA = { comenzar: 'A', aumentar: 'B', reponer: 'C', mantener: 'D', reducir: 'E', suspender: 'F', retiro: 'G', migrar: 'H', hibrida: 'I', dropshipping: '—' };
export const FBF_ORDEN = Object.keys(FBF_CLASES);

const VALIDAR = {
  comenzar: 'dimensiones, peso, tarifas FBF, margen y stock disponible en Mimbral',
  aumentar: 'cobertura actual en FBF, stock en Mimbral y margen',
  reponer: 'inventario FBF real, recepciones en tránsito y stock en Mimbral',
  mantener: 'que la cobertura siga en el rango objetivo',
  reducir: 'cobertura real en FBF y estacionalidad próxima',
  suspender: 'inventario FBF suficiente para la demanda futura y rentabilidad',
  retiro: 'persistencia de la caída, estacionalidad, costos de retiro y rentabilidad esperada',
  migrar: 'costos FBF (almacenamiento, tarifas) frente a despacho propio y dimensiones',
  hibrida: 'distribución del stock entre FBF y Mimbral sin desabastecer otros canales',
  dropshipping: 'nada por ahora',
};

// Reglas con las excepciones por categoría (Carga de datos › Reglas por categoría).
export function ruleFor(R, cat) {
  const o = R.porCategoria?.[cat];
  if (!o) return R;
  return { ...R, fbf: { ...R.fbf, ...pick(o, ['diasObjetivo', 'diasMax', 'coberturaMin', 'leadTime', 'diasSeguridad', 'frecuenciaEnvio']) }, precios: { ...R.precios, ...pick(o, ['margenMin']) } };
}
const pick = (o, keys) => Object.fromEntries(keys.filter((k) => Number.isFinite(o[k])).map((k) => [k, o[k]]));

export function invPosition(inv) {
  if (!inv) return null;
  const reservado = Number.isFinite(inv.reservado) ? inv.reservado : 0;
  const disp = Number.isFinite(inv.stock) ? inv.stock : Number.isFinite(inv.total) ? Math.max(0, inv.total - reservado) : 0;
  const transito = Number.isFinite(inv.transito) ? inv.transito : 0;
  return { disp, reservado, transito, posicion: disp + transito };
}

export function fbfStrategy(s, ctx, R0, ex) {
  if (!(s.u > 0 || s.prev.u > 0 || ex?.invFbf?.get(s.sku))) return null;
  const R = ruleFor(R0, s.cat);
  const F = R.fbf;
  const ser = ctx.ser;
  const tr = s.tr || {};
  const x = ser?.per.get(s.sku);
  let fbfRate = 0, dsRate = 0;
  if (x) {
    const mask = skuValid(ser, s.sku);
    let d = 0, f = 0, ds = 0;
    for (let i = 0; i < ser.n; i++) if (mask[i]) { d++; f += x.fbf[i]; ds += x.ds[i]; }
    fbfRate = d ? f / d : 0; dsRate = d ? ds / d : 0;
  }
  const fcRate = s.fc?.rate ?? tr.rateTotal ?? s.rate ?? 0;
  const share = s.fbfShare;
  const cls = tr.cls;
  const crece = TEND_CRECE.includes(cls);
  const persistente = cls === 'decrecimiento' || cls === 'sin_ventas' || (cls === 'abrupta' && tr.medio !== null && tr.medio !== undefined && tr.medio <= R.tendencias.decrecimiento);
  // Para retirar sin inventario cargado se exige una caída más larga: nunca por una sola semana.
  const persisteLargo = cls === 'decrecimiento' || (cls === 'sin_ventas' && s.diasSinVenta >= 2 * R.tendencias.diasSinVenta);
  const cae = persistente || cls === 'abrupta';
  const desacel = cls === 'desaceleracion';
  const inv = invPosition(ex?.invFbf?.get(s.sku));
  const sap = ex?.invSap?.get(s.sku);
  const dim = ex?.dims?.get(s.sku);
  const r = [];
  let k;
  const fbfCae = s.fbfPrev >= F.minPrevFbf && s.fbfCur <= s.fbfPrev * (1 + F.caidaFbf);
  const fbfQuieto = s.fbfU > 0 && s.diasSinFbf !== null && s.diasSinFbf >= F.diasSinFbf && s.dsCur > 0;
  const rotBaja = s.fbfU > 0 && fbfRate < F.rotacionBaja;
  const hibrida = share !== null && share >= F.hibridaMin && share <= F.hibridaMax && s.dsU >= F.minUnidadesDs / 2 && s.fbfU >= F.minUnidadesDs / 2;
  // Demanda diaria proyectada para FBF.
  const dF = s.fbfU > 0 ? Math.max(fbfRate, fcRate * (share ?? 0)) : fcRate * F.participacionObjetivo;
  let cob = null;
  if (inv) cob = dF > 0 ? inv.posicion / dF : inv.posicion > 0 ? Infinity : null;
  const cobTxt = cob === null ? '' : cob === Infinity ? 'stock sin demanda FBF proyectada' : `cobertura ${fmtInt(cob)} días`;

  if (s.fbfU === 0 && !(inv && inv.posicion > 0)) {
    const freqOk = tr.frecuencia === undefined || tr.frecuencia === null || tr.frecuencia >= F.minFrecuencia || crece;
    if (s.dsU >= F.minUnidadesDs && freqOk && !cae) {
      k = 'comenzar';
      r.push(`${fmtInt(s.dsU)} u. por Dropshipping y ninguna por FBF`);
      if (tr.frecuencia !== null && tr.frecuencia !== undefined) r.push(`vende en ${fmtPct(tr.frecuencia)} de los días`);
      if (crece) r.push(`tendencia: ${tr.label.toLowerCase()}`);
      if (inv) r.push('inventario FBF en 0 (archivo cargado)');
    } else {
      k = 'dropshipping';
      r.push(cae ? `Demanda en baja (${tr.label?.toLowerCase()})` : `Demanda baja o poco frecuente para FBF (${fmtInt(s.dsU)} u. en el rango)`);
    }
  } else if (s.fbfU === 0 && inv && inv.posicion > 0) {
    k = 'retiro';
    r.push(`${fmtInt(inv.posicion)} u. en FBF sin ventas FBF en el rango`);
    if (s.dsU > 0) r.push(`Dropshipping sí vende (${fmtInt(s.dsU)} u.): revisar que la oferta FBF esté activa antes de retirar`);
  } else if (inv) {
    if ((cob !== null && cob < F.coberturaMin) && !persistente) { k = 'reponer'; r.push(`${cobTxt}, bajo el mínimo de ${F.coberturaMin} días`); }
    else if (persistente && cob !== null && cob > F.diasMax * 2) { k = 'retiro'; r.push(`${cobTxt} y ${tr.label.toLowerCase()}`); }
    else if (cae && cob !== null && cob > F.diasMax) { k = 'suspender'; r.push(`${cobTxt} sobre el máximo de ${F.diasMax} y ${tr.label.toLowerCase()}`); }
    else if (cob !== null && (cob > F.diasMax || (desacel && cob > F.diasObjetivo))) { k = 'reducir'; r.push(`${cobTxt}${desacel ? ' y demanda desacelerando' : ` sobre el máximo de ${F.diasMax}`}`); }
    else if (crece && cob !== null && cob < F.diasObjetivo) { k = 'aumentar'; r.push(`${cobTxt} bajo el objetivo de ${F.diasObjetivo} y ${tr.label.toLowerCase()}`); }
    else if (hibrida) { k = 'hibrida'; r.push(`FBF ${fmtPct(share)} y Dropshipping ${fmtPct(1 - share)} de las unidades; ${cobTxt}`); }
    else if (rotBaja && dim?.voluminoso) { k = 'migrar'; r.push(`rotación FBF ${fmtDec(fbfRate, 2)} u./día y producto voluminoso o pesado`); }
    else { k = 'mantener'; r.push(cobTxt || 'cobertura dentro del rango'); }
  } else {
    if ((fbfCae || fbfQuieto) && s.dsCur > 0 && !persistente) {
      k = 'reponer';
      if (fbfCae) r.push(`ventas FBF ${fmtInt(s.fbfPrev)} → ${fmtInt(s.fbfCur)} u. entre períodos`);
      if (fbfQuieto) r.push(`${s.diasSinFbf} días sin ventas FBF mientras Dropshipping vende`);
      r.push('sin ventas no implica sin stock: confirmar inventario FBF');
    } else if (persisteLargo && rotBaja) { k = 'retiro'; r.push(`${tr.label} y rotación FBF ${fmtDec(fbfRate, 2)} u./día: candidato a revisión, sin datos de stock no se afirma sobrestock`); }
    else if (persistente) { k = 'suspender'; r.push(`${tr.label}: candidato a suspender la próxima reposición (validar cobertura)`); }
    else if (desacel) { k = 'reducir'; r.push('Demanda desacelerando: candidato a reducir el próximo envío (validar cobertura)'); }
    else if (crece && share !== null && share < F.participacionBaja && s.dsU >= F.minUnidadesDs) { k = 'aumentar'; r.push(`${tr.label}; FBF sólo ${fmtPct(share)} de las unidades`); }
    else if (hibrida) { k = 'hibrida'; r.push(`FBF ${fmtPct(share)} y Dropshipping ${fmtPct(1 - share)} de las unidades`); }
    else if (rotBaja && !crece) { k = 'migrar'; r.push(`rotación FBF ${fmtDec(fbfRate, 2)} u./día${s.dsU >= s.fbfU ? '; Dropshipping atiende la mayor parte de la demanda' : ''}${dim?.voluminoso ? '; producto voluminoso o pesado' : ''}`); }
    else { k = 'mantener'; r.push(`FBF ${fmtPct(share)} de las unidades; rotación ${fmtDec(fbfRate, 2)} u./día`); }
  }
  if (dim?.voluminoso && ['comenzar', 'aumentar'].includes(k)) r.push('producto voluminoso o pesado: validar con FBF');

  // Cantidades (sólo con inventario FBF).
  const proteccion = F.leadTime + F.frecuenciaEnvio;
  let objetivo = null, necesidad = null, sugerido = null, exceso = null, asignable = null, reserva = null, quiebre = null, envio = null;
  if (inv) {
    objetivo = Math.ceil(dF * (proteccion + F.diasSeguridad));
    necesidad = Math.max(0, objetivo - inv.posicion);
    exceso = Math.max(0, Math.floor(inv.posicion - Math.max(objetivo, dF * F.diasObjetivo)));
    if (dF > 0) {
      quiebre = ctx.hasta + Math.floor(inv.posicion / dF);
      envio = Math.max(ctx.hasta, quiebre - F.leadTime - F.diasSeguridad);
    }
    if (sap && Number.isFinite(sap.stock)) {
      const dsFutura = Math.max(dsRate, fcRate - dF);
      reserva = Math.ceil(dsFutura * F.diasReservaMimbral);
      asignable = Math.max(0, Math.floor(sap.stock - reserva));
      if (['comenzar', 'aumentar', 'reponer', 'mantener', 'hibrida'].includes(k)) sugerido = Math.min(necesidad, asignable);
    }
  }
  const faltan = [];
  if (!inv) faltan.push('inventario FBF');
  if (!sap) faltan.push('stock Mimbral (SAP)');
  if (['comenzar', 'aumentar', 'migrar'].includes(k) && !dim) faltan.push('dimensiones y peso');
  if (!ex?.costos?.get(s.sku)) faltan.push('costos');
  if (['comenzar', 'aumentar', 'migrar', 'retiro'].includes(k) && !ex?.tarifas?.get(s.sku)) faltan.push('tarifas FBF');
  const insuf = cls === 'insuficiente' && !inv;
  const nivel = insuf ? 'insuficiente' : inv && ['reponer', 'reducir', 'suspender', 'mantener', 'aumentar'].includes(k) ? 'respaldada' : inv && k === 'comenzar' ? 'respaldada' : 'candidato';
  const fcConf = s.fc?.confianza;
  const confianza = insuf ? 'Baja' : inv && sap && fcConf === 'Alta' ? 'Alta' : inv || fcConf === 'Alta' || fcConf === 'Media' ? 'Media' : 'Baja';
  const regla = REGLA[k](F);
  return {
    cls: k, label: FBF_CLASES[k], letra: FBF_LETRA[k], razon: r.join('; '), regla, nivel, confianza,
    faltan, validar: VALIDAR[k],
    validacion: faltan.length ? `Validar: ${VALIDAR[k]}. Falta: ${faltan.join(', ')}` : `Validar: ${VALIDAR[k]}`,
    fbfRate, dsRate, fcRate, dF, share,
    inv, stockFbf: inv ? inv.disp : null, stockSap: sap ? sap.stock : null,
    cobertura: cob === Infinity ? null : cob, sinDemanda: cob === Infinity,
    objetivo, necesidad, sugerido, exceso, asignable, reserva, quiebre, envio, proteccion,
  };
}

const REGLA = {
  comenzar: (F) => `0 u. FBF, ≥ ${F.minUnidadesDs} u. por Dropshipping, venta en ≥ ${fmtPct(F.minFrecuencia)} de los días (o tendencia al alza) y sin caída`,
  aumentar: (F) => `Tendencia al alza y participación FBF < ${fmtPct(F.participacionBaja)} (o cobertura < ${F.diasObjetivo} días con inventario)`,
  reponer: (F) => `Cobertura < ${F.coberturaMin} días (con inventario) o ventas FBF que caen ≥ ${fmtPct(-F.caidaFbf)} / ${F.diasSinFbf}+ días sin venta FBF mientras Dropshipping vende`,
  mantener: (F) => `Demanda estable y cobertura entre ${F.coberturaMin} y ${F.diasMax} días (o sin señales de cambio)`,
  reducir: (F) => `Desaceleración o cobertura > ${F.diasMax} días`,
  suspender: (F) => `Caída persistente (dos semanas o más) y cobertura > ${F.diasMax} días; sin inventario: candidato`,
  retiro: (F) => `Caída persistente, rotación < ${F.rotacionBaja} u./día y cobertura > ${F.diasMax * 2} días o stock sin ventas; nunca por una sola semana`,
  migrar: (F) => `Rotación FBF < ${F.rotacionBaja} u./día sin crecimiento (o voluminoso)`,
  hibrida: (F) => `Participación FBF entre ${fmtPct(F.hibridaMin)} y ${fmtPct(F.hibridaMax)} con volumen en ambos modelos`,
  dropshipping: (F) => `Sin ventas FBF y < ${F.minUnidadesDs} u. por Dropshipping o demanda en baja`,
};

// ---------------- Simulador ----------------
/**
 * @param {object} ctx
 * @param {object} p  { diasSeguridad, leadTime, frecuenciaEnvio, crecimiento, capacidad, presupuesto, diasReservaMimbral, costoAlmacenamiento, costoRetiro, escenario }
 * @returns {{filas, totales, requiereInventario, requiereSap}}
 */
export function simulate(ctx, p) {
  const ex = ctx.ex;
  const filas = [];
  const requiereInventario = !ex.cargados.inv_fbf, requiereSap = !ex.cargados.inv_sap;
  for (const s of ctx.list) {
    const fb = s.fbf;
    if (!fb || fb.cls === 'dropshipping') continue;
    const F = ruleFor(ctx.reglas, s.cat).fbf;
    const lead = p.leadTime ?? F.leadTime, frec = p.frecuenciaEnvio ?? F.frecuenciaEnvio, segD = p.diasSeguridad ?? F.diasSeguridad;
    const shareProy = fb.fcRate > 0 ? Math.min(1, fb.dF / fb.fcRate) : 0;
    const d = scenarioRate(s.fc, p.escenario || 'base', p.crecimiento || 0) * shareProy;
    const proteccion = lead + frec;
    const objetivo = Math.ceil(d * proteccion + d * segD);
    const inv = fb.inv;
    const posicion = inv ? inv.posicion : null;
    const necesidad = inv ? Math.max(0, objetivo - posicion) : null;
    const sap = ex.invSap.get(s.sku);
    const reservaD = p.diasReservaMimbral ?? F.diasReservaMimbral;
    const reserva = sap ? Math.ceil(Math.max(fb.dsRate, fb.fcRate - fb.dF) * reservaD) : null;
    const asignable = sap ? Math.max(0, Math.floor(sap.stock - reserva)) : null;
    const envia = ['comenzar', 'aumentar', 'reponer', 'mantener', 'hibrida'].includes(fb.cls);
    let sugerido = inv && sap && envia ? Math.min(necesidad, asignable) : null;
    const exceso = inv ? Math.max(0, Math.floor(posicion - Math.max(objetivo, d * (F.diasObjetivo)))) : null;
    const costo = ex.costos.get(s.sku)?.costo;
    const almDia = p.costoAlmacenamiento ?? ex.tarifas?.get(s.sku)?.almacenamiento ?? null;
    const retiroU = p.costoRetiro ?? ex.tarifas?.get(s.sku)?.retiro ?? null;
    // Retiro conveniente si mantener el exceso 60 días cuesta más que retirarlo.
    const retiroConv = exceso > 0 && Number.isFinite(almDia) && Number.isFinite(retiroU) ? exceso * almDia * 60 > exceso * retiroU : null;
    filas.push({
      s, sku: s.sku, prod: s.prod, cat: s.cat, cls: fb.cls, label: fb.label, prioridad: s.prioridad, score: s.score ?? 0,
      d, objetivo, posicion, necesidad, reserva, asignable, sugerido, recorte: null, exceso, retiroConv,
      costoU: Number.isFinite(costo) ? costo : null, almDia: Number.isFinite(almDia) ? almDia : null,
      justificacion: `${fb.label}: ${fb.razon}`,
    });
  }
  // Restricciones de capacidad y presupuesto: se asigna por prioridad (puntaje) hasta agotarlas.
  filas.sort((a, b) => b.score - a.score);
  let cap = Number.isFinite(p.capacidad) && p.capacidad > 0 ? p.capacidad : Infinity;
  let pres = Number.isFinite(p.presupuesto) && p.presupuesto > 0 ? p.presupuesto : Infinity;
  for (const f of filas) {
    if (f.sugerido === null || f.sugerido <= 0) continue;
    let q = Math.min(f.sugerido, Math.floor(cap));
    if (pres !== Infinity) q = f.costoU ? Math.min(q, Math.floor(pres / f.costoU)) : q;
    if (q < f.sugerido) f.recorte = f.sugerido - q;
    f.sugerido = q;
    cap -= q;
    if (f.costoU && pres !== Infinity) pres -= q * f.costoU;
  }
  const tot = { skus: 0, unidades: 0, valor: 0, sinCosto: 0, almacenamiento: 0, exceso: 0, recortes: 0 };
  for (const f of filas) {
    if (f.sugerido > 0) {
      tot.skus++; tot.unidades += f.sugerido;
      if (f.costoU) tot.valor += f.sugerido * f.costoU; else tot.sinCosto++;
      if (f.almDia) tot.almacenamiento += f.sugerido * f.almDia * 30;
    }
    if (f.exceso > 0) tot.exceso += f.exceso;
    if (f.recorte) tot.recortes++;
  }
  return { filas, totales: tot, requiereInventario, requiereSap };
}

export function fbfDateLabel(dn) { return dn === null || dn === undefined ? '—' : dayLabel(dn); }
