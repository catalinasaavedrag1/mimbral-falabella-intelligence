import * as inicio from './inicio.js';
import * as plan from './plan.js';
import * as evolucion from './evolucion.js';
import * as productos from './productos.js';
import * as demanda from './demanda.js';
import * as pronostico from './pronostico.js';
import * as recuperacion from './recuperacion.js';
import * as categorias from './categorias.js';
import * as canales from './canales.js';
import * as geografia from './geografia.js';
import * as fbf from './fbf.js';
import * as logistica from './logistica.js';
import * as cancelaciones from './cancelaciones.js';
import * as precios from './precios.js';
import * as publicidad from './publicidad.js';
import * as rentabilidad from './rentabilidad.js';
import * as carga from './carga.js';

export const VIEWS = { inicio, plan, evolucion, productos, demanda, pronostico, recuperacion, categorias, canales, geografia, fbf, logistica, cancelaciones, precios, publicidad, rentabilidad, carga };
export const ALIAS = { modalidades: 'logistica', oportunidades: 'inicio' };

// Navegación agrupada (17 módulos).
export const NAV = [
  { g: 'Decisiones' },
  { key: 'inicio', label: 'Centro de decisiones' },
  { key: 'plan', label: 'Plan de acción' },
  { g: 'Ventas y demanda' },
  { key: 'evolucion', label: 'Evolución de ventas' },
  { key: 'productos', label: 'Inteligencia por producto' },
  { key: 'demanda', label: 'Demanda y tendencias' },
  { key: 'pronostico', label: 'Pronóstico de demanda' },
  { key: 'recuperacion', label: 'Recuperación de ventas' },
  { g: 'Surtido y canales' },
  { key: 'categorias', label: 'Categorías' },
  { key: 'canales', label: 'Falabella vs. Sodimac' },
  { key: 'geografia', label: 'Análisis geográfico' },
  { g: 'Operación' },
  { key: 'fbf', label: 'Optimización FBF' },
  { key: 'logistica', label: 'Logística y modalidades' },
  { key: 'cancelaciones', label: 'Cancelaciones y devoluciones' },
  { g: 'Precio y rentabilidad' },
  { key: 'precios', label: 'Precios y competitividad' },
  { key: 'publicidad', label: 'Publicidad y posicionamiento' },
  { key: 'rentabilidad', label: 'Rentabilidad' },
  { g: 'Datos' },
  { key: 'carga', label: 'Carga de datos y configuración' },
];
