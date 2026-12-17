// Umbrales de las reglas. Todos son editables en «Carga de datos › Parámetros» y se guardan en el navegador.
// Ningún umbral inventa datos: sólo deciden cuándo un hecho observado en el Excel se marca como oportunidad.

export const DEFAULTS = {
  base: 'neta',           // neta = entregadas + en proceso; entregadas; bruta = todas las líneas
  ventana: 7,             // días de cada período en las comparaciones (7, 14, 20, 30 o 'custom')
  fbf: {
    minUnidadesDs: 8,     // demanda mínima en Dropshipping (unidades en el rango) para proponer FBF
    participacionBaja: 0.4, // participación FBF bajo la cual se propone aumentarla
    caidaFbf: -0.5,       // caída de unidades FBF entre períodos que sugiere evaluar reposición
    minPrevFbf: 2,        // unidades FBF mínimas en el período anterior para medir la caída
    diasSinFbf: 7,        // días sin ventas FBF (con Dropshipping vendiendo) que sugieren revisar reposición
    rotacionBaja: 0.1,    // unidades FBF por día bajo las cuales la rotación es baja
    diasObjetivo: 30,     // cobertura objetivo para la cantidad sugerida (sólo con inventario cargado)
    coberturaMin: 14,     // cobertura (días) bajo la cual se recomienda reponer (sólo con inventario cargado)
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
  },
  prioridad: { alta: 45, media: 25 },
  atipico: 2,             // un día es atípico si sus unidades superan este múltiplo de la mediana diaria
};

export function mergeRules(saved) {
  const out = JSON.parse(JSON.stringify(DEFAULTS));
  if (!saved || typeof saved !== 'object') return out;
  for (const [k, v] of Object.entries(saved)) {
    if (v && typeof v === 'object' && out[k] && typeof out[k] === 'object') {
      for (const [k2, v2] of Object.entries(v)) if (k2 in out[k] && Number.isFinite(+v2)) out[k][k2] = +v2;
    } else if (k in out && typeof out[k] !== 'object') out[k] = v;
  }
  return out;
}
