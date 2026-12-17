// Reglas comerciales: valores iniciales editables en «Carga de datos › Reglas». Son parámetros de partida,
// no políticas definitivas. Ningún umbral inventa datos: sólo decide cuándo un hecho observado se convierte
// en recomendación, cuánto pesa cada variable y qué cantidades se proponen cuando hay inventario cargado.

export const DEFAULTS = {
  base: 'neta',           // neta = entregadas + en proceso; entregadas; bruta = todas las líneas
  ventana: 7,             // días de cada período en las comparaciones (7, 14, 20, 30 o 'custom')
  tendencias: {
    crecimiento: 0.25,    // variación mínima (venta diaria) para hablar de crecimiento
    aceleracion: 0.6,     // variación de 7 días para «crecimiento acelerado» (con volumen suficiente)
    decrecimiento: -0.25, // variación máxima para decrecimiento
    abrupta: -0.6,        // caída de 7 días que se considera abrupta
    minUnidades: 5,       // demanda mínima en el histórico para clasificar
    minDias: 3,           // días con venta mínimos para clasificar
    minVolumen: 4,        // unidades mínimas en alguno de los dos períodos comparados
    minDifUnidades: 3,    // diferencia mínima de unidades entre períodos (evita 1 → 2 = +100 %)
    minEmergente: 3,      // unidades en la última semana para «demanda emergente»
    diasSinVenta: 7,      // días sin ventas para «sin ventas recientes»
    irregular: 1.5,       // coeficiente de variación diario desde el cual la demanda es irregular
    excluirAtipicos: 1,   // 1 = las tendencias y el pronóstico no usan los días atípicos (peak)
    coberturaMin: 0.4,    // fracción mínima de días válidos para calcular un período
  },
  pronostico: {
    minUnidades: 3,       // unidades mínimas en el histórico para validar métodos
  },
  fbf: {
    minUnidadesDs: 8,     // A: demanda mínima por Dropshipping en el rango
    minFrecuencia: 0.2,   // A: fracción mínima de días con venta (o tendencia al alza)
    participacionBaja: 0.4, // B: participación FBF bajo la cual aumentar
    participacionObjetivo: 0.5, // supuesto: parte de la demanda total que atendería FBF al enviar stock
    caidaFbf: -0.5,       // C (sin inventario): caída de unidades FBF entre períodos
    minPrevFbf: 2,        // C: unidades FBF mínimas en el período anterior
    diasSinFbf: 7,        // C: días sin ventas FBF mientras Dropshipping vende
    rotacionBaja: 0.1,    // G/H: unidades FBF por día bajo las cuales la rotación es baja
    hibridaMin: 0.3,      // I: participación FBF mínima para estrategia híbrida
    hibridaMax: 0.7,      // I: participación FBF máxima para estrategia híbrida
    diasObjetivo: 30,     // cobertura objetivo
    diasMax: 60,          // cobertura máxima antes de reducir envíos
    coberturaMin: 14,     // cobertura bajo la cual reponer
    leadTime: 5,          // días entre el envío y la disponibilidad en FBF
    frecuenciaEnvio: 7,   // cada cuántos días se envía a FBF
    diasSeguridad: 7,     // stock de seguridad en días de demanda
    diasReservaMimbral: 14, // días de demanda de Dropshipping que se reservan en Mimbral
  },
  recuperacion: {
    minPrevias: 3,        // unidades mínimas en el período anterior para hablar de caída o de «dejó de vender»
    caida: -0.3,          // variación de unidades que se considera disminución
    alza: 0.3,            // variación de unidades que se considera aumento
    minAlzaUnidades: 2,   // diferencia mínima de unidades para un aumento
    minEmergente: 3,      // unidades en el período actual, sin ventas en el anterior, para «demanda emergente»
    cambioPrecio: 0.05,   // cambio del precio promedio entre períodos que se informa
  },
  canales: {
    minUnidades: 6,       // unidades (Falabella + Sodimac) para comparar canales
    dominio: 0.75,        // participación de un canal desde la cual el otro tiene espacio para crecer
    minExclusivo: 4,      // unidades para marcar ventas sólo en un canal
    difPrecio: 0.05,      // diferencia de precio promedio entre canales que se informa
    divergencia: 0.3,     // crece en un canal y cae en otro al menos este porcentaje
  },
  cancelaciones: {
    minCliente: 3,        // cancelaciones del cliente (unidades) que sugieren revisar la ficha
    recurrente: 3,        // pedidos cancelados para hablar de cancelación recurrente
  },
  precios: {
    margenAlerta: 0.2,    // margen de contribución bajo el cual se alerta
    margenMin: 0,         // margen mínimo para el «precio mínimo rentable» (0 = punto de equilibrio)
    margenObjetivo: 0.3,  // margen sobre el cual no se propone subir precio
    difCompetencia: 0.05, // diferencia con la competencia que se informa
  },
  publicidad: {
    roasMin: 3,           // ROAS bajo el cual la publicidad es poco rentable
  },
  rentabilidad: {
    costoCapitalMensual: 0.015, // costo de capital mensual del inventario (sobre el costo)
  },
  pesos: {
    comercial: { impacto: 30, demanda: 20, crecimiento: 20, aceleracion: 10, rentabilidad: 20 },
    fbf: { demanda: 25, crecimiento: 20, dsShare: 20, frecuencia: 15, quiebre: 10, rentabilidad: 10 },
    inventario: { quiebre: 40, sobrestock: 35, decrecimiento: 15, impacto: 10 },
    recuperacion: { recuperable: 40, decrecimiento: 20, urgencia: 15, demanda: 25 },
    operacional: { cancelaciones: 45, tasaCanc: 30, devoluciones: 25 },
  },
  prioridad: { alta: 65, media: 40 },
  atipico: 2,             // un día es atípico si sus unidades superan este múltiplo de la mediana diaria
  porCategoria: {},       // excepciones por categoría: { 'Piscinas y playa': { diasObjetivo: 21, leadTime: 3, margenMin: 0.1 } }
};

export const CAT_RULE_KEYS = {
  diasObjetivo: 'Cobertura objetivo (días)', diasMax: 'Cobertura máxima (días)', coberturaMin: 'Cobertura mínima (días)',
  leadTime: 'Tiempo de reposición (días)', diasSeguridad: 'Stock de seguridad (días)', frecuenciaEnvio: 'Frecuencia de envío (días)', margenMin: 'Margen mínimo (0-1)',
};

const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);

export function mergeRules(saved) {
  const out = JSON.parse(JSON.stringify(DEFAULTS));
  if (!isObj(saved)) return out;
  const merge = (dst, src) => {
    for (const [k, v] of Object.entries(src)) {
      if (!(k in dst)) continue;
      if (isObj(dst[k]) && isObj(v)) merge(dst[k], v);
      else if (!isObj(dst[k]) && (typeof v === 'string' || Number.isFinite(+v))) dst[k] = typeof dst[k] === 'number' ? +v : v;
    }
  };
  merge(out, saved);
  if (isObj(saved.porCategoria)) {
    out.porCategoria = {};
    for (const [cat, o] of Object.entries(saved.porCategoria)) {
      if (!isObj(o)) continue;
      const r = {};
      for (const k of Object.keys(CAT_RULE_KEYS)) if (Number.isFinite(+o[k]) && o[k] !== '' && o[k] !== null) r[k] = +o[k];
      if (Object.keys(r).length) out.porCategoria[cat] = r;
    }
  }
  return out;
}
