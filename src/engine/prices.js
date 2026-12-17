// Precios y rentabilidad por SKU.
// Con el Excel de pedidos: precios efectivamente registrados (promedio, mínimo, máximo, variación, diferencias
// entre canales y modelos, y la asociación entre cambios de precio y de volumen; no se afirma elasticidad).
// Con costos, comisiones, tarifas FBF y competencia: margen, precio mínimo rentable y precio sugerido.
// Nunca se sugiere un precio que deje margen negativo.

import { fmtMoney, fmtPct } from './util.js';
import { ruleFor } from './fbf.js';

const frac = (x) => (x === null || x === undefined || !Number.isFinite(x) ? null : x > 1 ? x / 100 : x);

// Costo unitario total (sin comisión) y comisión según los archivos cargados.
export function unitCosts(s, ex) {
  const c = ex?.costos?.get(s.sku), com = ex?.comisiones?.get(s.sku), tar = ex?.tarifas?.get(s.sku);
  const costo = c && Number.isFinite(c.costo) ? c.costo : null;
  const prep = c && Number.isFinite(c.preparacion) ? c.preparacion : 0;
  const comision = frac(com?.comision);
  const share = s.fbfShare ?? 0;
  const logDs = com && Number.isFinite(com.costoLogistico) ? com.costoLogistico : null;
  const logFbf = tar && Number.isFinite(tar.unidad) ? tar.unidad : null;
  const log = logDs === null && logFbf === null ? null : (logFbf ?? logDs ?? 0) * share + (logDs ?? logFbf ?? 0) * (1 - share);
  return { costo, prep, comision, log, logDs, logFbf, almacenamiento: tar && Number.isFinite(tar.almacenamiento) ? tar.almacenamiento : null, retiro: tar && Number.isFinite(tar.retiro) ? tar.retiro : null, margenDado: frac(c?.margen) };
}

export function marginAt(precio, k) {
  if (!precio || k.costo === null) return null;
  return (precio - k.costo - (k.comision || 0) * precio - (k.log || 0) - (k.prep || 0)) / precio;
}

export function priceInfo(s, ctx, R0, ex) {
  const R = ruleFor(R0, s.cat);
  const P = R.precios;
  const k = unitCosts(s, ex);
  const precio = s.ppProm;
  const margenBruto = precio && k.costo !== null ? (precio - k.costo) / precio : k.margenDado;
  const margen = k.costo !== null ? marginAt(precio, k) : k.margenDado;
  const den = 1 - (k.comision || 0) - P.margenMin;
  const minRentable = k.costo !== null && den > 0 ? (k.costo + (k.log || 0) + (k.prep || 0)) / den : null;
  const comp = ex?.comp?.get(s.sku);
  const compPrecio = comp && comp.precio > 0 ? comp.precio : null;
  const difComp = compPrecio && s.puProm ? (s.puProm - compPrecio) / compPrecio : null;
  const u30 = s.fc ? s.fc.h[30].esp : s.rate * 30;
  const recs = [];
  let sugerido = null, margenDespues = null, impacto = null;
  const faltaCostos = k.costo === null ? ['costos'] : [];
  if (margen !== null && margen < 0) {
    recs.push({ tipo: 'margen_negativo', label: 'Margen negativo', accion: 'Revisar costo o precio', nivel: 'respaldada', confianza: 'Alta', datos: 'Pedidos, Costos',
      evidencia: `Margen de contribución ${fmtPct(margen, 1)} al precio pagado promedio ${fmtMoney(precio)}${minRentable ? `; precio mínimo rentable ${fmtMoney(minRentable)}` : ''}.`,
      regla: 'Margen de contribución < 0', validar: 'costo vigente, comisión y costo logístico', impacto: s.m, impactoTxt: 'venta con margen negativo' });
  } else if (margen !== null && margen < P.margenAlerta) {
    recs.push({ tipo: 'margen_bajo', label: `Margen bajo ${fmtPct(P.margenAlerta)}`, accion: 'Revisar precio o costos', nivel: 'respaldada', confianza: 'Alta', datos: 'Pedidos, Costos',
      evidencia: `Margen de contribución ${fmtPct(margen, 1)} (alerta bajo ${fmtPct(P.margenAlerta)}).`, regla: `Margen < ${fmtPct(P.margenAlerta)} (configurable)`, validar: 'costo y comisión', impacto: s.m, impactoTxt: 'venta del SKU' });
  }
  if (difComp !== null && difComp >= P.difCompetencia) {
    const objetivo = compPrecio;
    if (minRentable !== null && objetivo < minRentable) {
      recs.push({ tipo: 'precio_competencia', label: 'Más caro que la competencia', accion: 'No bajar: el precio de la competencia deja margen bajo el mínimo', nivel: 'respaldada', confianza: 'Media', datos: 'Pedidos, Competencia, Costos',
        evidencia: `Precio ${fmtMoney(s.puProm)} vs competencia ${fmtMoney(compPrecio)} (${fmtPct(difComp, 0, true)}); precio mínimo rentable ${fmtMoney(minRentable)}.`,
        regla: `Precio ≥ ${fmtPct(P.difCompetencia)} sobre la competencia; bloqueo bajo el mínimo rentable`, validar: 'costos y si la competencia es comparable', impacto: null });
    } else {
      sugerido = Math.round(objetivo);
      const kk = { ...k };
      margenDespues = k.costo !== null ? marginAt(sugerido * (precio / s.puProm || 1), kk) : null;
      impacto = (sugerido - s.puProm) * u30;
      recs.push({ tipo: 'precio_competencia', label: 'Más caro que la competencia', accion: `Evaluar precio ${fmtMoney(sugerido)}`, nivel: k.costo !== null ? 'respaldada' : 'candidato', confianza: k.costo !== null ? 'Media' : 'Baja', datos: ['Pedidos', 'Competencia', k.costo !== null ? 'Costos' : null].filter(Boolean).join(', '),
        evidencia: `Precio ${fmtMoney(s.puProm)} vs competencia ${fmtMoney(compPrecio)} (${fmtPct(difComp, 0, true)}).${margenDespues !== null ? ` Margen ${fmtPct(margen, 1)} → ${fmtPct(margenDespues, 1)}.` : ''} Impacto a volumen constante: ${fmtMoney(impacto)} en 30 días (la elasticidad no se conoce).`,
        regla: `Precio ≥ ${fmtPct(P.difCompetencia)} sobre la competencia`, validar: 'que el producto de la competencia sea equivalente', faltan: faltaCostos, impacto: Math.abs(impacto), impactoTxt: 'cambio de ingreso a volumen constante (30 días)' });
    }
  } else if (difComp !== null && difComp <= -P.difCompetencia && (margen === null || margen < P.margenObjetivo)) {
    sugerido = Math.round(compPrecio * 0.99);
    impacto = (sugerido - s.puProm) * u30;
    margenDespues = k.costo !== null ? marginAt(sugerido * (precio / s.puProm || 1), k) : null;
    recs.push({ tipo: 'precio_subir', label: 'Más barato que la competencia', accion: `Evaluar subir a ${fmtMoney(sugerido)}`, nivel: 'candidato', confianza: 'Baja', datos: ['Pedidos', 'Competencia', k.costo !== null ? 'Costos' : null].filter(Boolean).join(', '),
      evidencia: `Precio ${fmtMoney(s.puProm)} vs competencia ${fmtMoney(compPrecio)} (${fmtPct(difComp, 0, true)}).${margenDespues !== null ? ` Margen ${fmtPct(margen, 1)} → ${fmtPct(margenDespues, 1)}.` : ''} A volumen constante: +${fmtMoney(impacto)} en 30 días (la demanda podría bajar).`,
      regla: `Precio ≥ ${fmtPct(P.difCompetencia)} bajo la competencia y margen bajo el objetivo (${fmtPct(P.margenObjetivo)})`, validar: 'sensibilidad de la demanda y posición en el buscador', faltan: faltaCostos, impacto: Math.abs(impacto), impactoTxt: 'cambio de ingreso a volumen constante (30 días)' });
  }
  // Asociación precio-volumen (sólo descriptiva).
  const tr = s.tr;
  let asociacion = null;
  if (tr?.cambioPrecio7 !== null && tr?.cambioPrecio7 !== undefined && Math.abs(tr.cambioPrecio7) >= 0.05 && tr.corto !== null) {
    asociacion = `Precio ${fmtPct(tr.cambioPrecio7, 0, true)} y unidades ${fmtPct(tr.corto, 0, true)} en la última semana (asociación observada, no causalidad).`;
  }
  return {
    precio, puProm: s.puProm, min: s.minPu, max: s.maxPu, variacion: s.varPrecio, falPu: s.falPu, sodPu: s.sodPu,
    fbfPu: s.fbfPu ?? null, dsPu: s.dsPu ?? null, difModelos: s.fbfPu && s.dsPu ? (s.fbfPu - s.dsPu) / Math.min(s.fbfPu, s.dsPu) : null,
    costos: k, margenBruto, margen, minRentable, compPrecio, competidor: comp?.competidor || null, difComp, sugerido, margenDespues, impacto, asociacion, recs,
  };
}
