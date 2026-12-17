import * as inicio from './inicio.js';
import * as productos from './productos.js';
import * as fbf from './fbf.js';
import * as recuperacion from './recuperacion.js';
import * as canales from './canales.js';
import * as categorias from './categorias.js';
import * as modalidades from './modalidades.js';
import * as cancelaciones from './cancelaciones.js';
import * as carga from './carga.js';

export const VIEWS = { inicio, productos, fbf, recuperacion, canales, categorias, modalidades, cancelaciones, carga };
export const NAV = [
  { key: 'inicio', label: 'Oportunidades comerciales' },
  { key: 'productos', label: 'Análisis de productos' },
  { key: 'fbf', label: 'Fulfillment by Falabella' },
  { key: 'recuperacion', label: 'Recuperación de ventas' },
  { key: 'canales', label: 'Falabella vs. Sodimac' },
  { key: 'categorias', label: 'Categorías' },
  { key: 'modalidades', label: 'Modalidades de entrega' },
  { key: 'cancelaciones', label: 'Cancelaciones y devoluciones' },
  '-',
  { key: 'carga', label: 'Carga de datos' },
];
