// Publicidad y posicionamiento. Clasifica los SKU según los datos que existan:
//   · con «Publicidad»: ROAS bajo el mínimo (revisar) o rentable con demanda (escalar);
//   · con «Visitas»: muchas visitas y poca conversión, o buena conversión y pocas visitas (medianas del archivo);
//   · con «Publicaciones» (columna posición): posicionamiento bajo;
//   · sin datos publicitarios: sólo «candidato para auditoría» (crece y no se sabe si está pautado).
// Nunca se afirma que un producto necesite publicidad ni que la publicidad causó una venta.

import { TEND_CRECE } from './trends.js';
import { percentile } from './util.js';

export const ADS_CLASES = {
  revisar_roas: 'ROAS bajo el mínimo',
  escalar: 'Rentable y con demanda',
  sin_conversion: 'Muchas visitas, baja conversión',
  pocas_visitas: 'Buena conversión, pocas visitas',
  posicion: 'Posicionamiento bajo',
  sin_pauta: 'Crece sin publicidad registrada',
  auditar: 'Candidato para auditoría',
};
export const ADS_ACCION = {
  revisar_roas: 'Revisar pauta: bajar puja o pausar',
  escalar: 'Evaluar aumentar inversión',
  sin_conversion: 'Revisar ficha, precio y fotos',
  pocas_visitas: 'Evaluar publicidad o mejorar posicionamiento',
  posicion: 'Mejorar título, atributos y precio',
  sin_pauta: 'Evaluar campaña',
  auditar: 'Auditar visibilidad antes de invertir',
};

const frac = (x) => (Number.isFinite(x) ? (x > 1 ? x / 100 : x) : null);

export function adsReport(ctx) {
  const ex = ctx.ex, R = ctx.reglas;
  const hayAds = !!ex.cargados.publicidad, hayVis = !!ex.cargados.visitas, hayPos = [...ex.pubs.values()].some((p) => Number.isFinite(p.posicion));
  const convOf = (s, v) => (v && v.visitas > 0 ? s.u / v.visitas : frac(v?.conversion));
  const convs = [], visits = [];
  for (const s of ctx.list) {
    const v = ex.visitas.get(s.sku);
    if (v && v.visitas > 0) { visits.push(v.visitas); convs.push(s.u / v.visitas); }
  }
  const convMed = convs.length >= 5 ? percentile(convs, 0.5) : null;
  const visMed = visits.length >= 5 ? percentile(visits, 0.5) : null;
  const rows = [];
  for (const s of ctx.list) {
    const a = ex.ads.get(s.sku), v = ex.visitas.get(s.sku), p = ex.pubs.get(s.sku);
    const tr = s.tr;
    const crece = !!tr && TEND_CRECE.includes(tr.cls);
    const conv = convOf(s, v);
    const clases = [];
    if (a && Number.isFinite(a.roas)) {
      if (a.roas < R.publicidad.roasMin) clases.push('revisar_roas');
      else if (crece || s.abc === 'A') clases.push('escalar');
    }
    if (v && v.visitas > 0 && convMed !== null && visMed !== null) {
      if (v.visitas >= visMed * 2 && conv < convMed / 2) clases.push('sin_conversion');
      else if (v.visitas <= visMed && conv >= convMed * 2 && s.u >= 2) clases.push('pocas_visitas');
    }
    if (p && Number.isFinite(p.posicion) && p.posicion > 20 && s.u > 0) clases.push('posicion');
    if (hayAds && !a && crece) clases.push('sin_pauta');
    if (!hayAds && !hayVis && crece && ['acelerado', 'sostenido', 'emergente'].includes(tr.cls)) clases.push('auditar');
    if (!clases.length) continue;
    const nivel = clases[0] === 'auditar' ? 'candidato' : 'respaldada';
    rows.push({
      s, sku: s.sku, prod: s.prod, cat: s.cat, clases, clase: clases[0], label: ADS_CLASES[clases[0]], accion: ADS_ACCION[clases[0]], nivel,
      inversion: a?.inversion ?? null, ingresos: a?.ingresos ?? null, roas: a?.roas ?? null, acos: a?.acos ?? null, cpc: a?.cpc ?? null, ctr: a?.ctr ?? null,
      visitas: v?.visitas ?? null, impresiones: v?.impresiones ?? a?.impresiones ?? null, conversion: conv, posicion: p?.posicion ?? null,
      tendencia: tr?.label || '', u: s.u, m: s.m,
    });
  }
  return { rows, hayAds, hayVis, hayPos, convMed, visMed };
}
