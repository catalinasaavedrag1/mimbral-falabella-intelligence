// Fuentes complementarias (opcionales). Se cruzan con los pedidos por SKU del vendedor o, si no viene,
// por SKU de Falabella. Cada tipo declara sus columnas con alias; los encabezados se normalizan. Si no se
// reconocen, la interfaz permite mapear columnas a mano y guarda ese mapeo para las próximas cargas.

import { normHeader, norm, parseNumber, isBlank, parseDateTime } from './util.js';

const SKU = ['sku', 'sku del vendedor', 'sku vendedor', 'seller sku', 'codigo', 'codigo sku', 'material', 'articulo', 'cod articulo', 'codigo articulo'];
const SKUF = ['sku de falabella', 'sku falabella', 'falabella sku', 'sku marketplace'];
const NUM = new Set(['stock', 'reservado', 'transito', 'total', 'precio', 'precioLista', 'precioOferta', 'costo', 'margen', 'preparacion', 'visitas', 'impresiones', 'clics', 'conversion',
  'inversion', 'ingresos', 'roas', 'acos', 'cpc', 'largo', 'ancho', 'alto', 'peso', 'comision', 'costoLogistico', 'unidad', 'almacenamiento', 'retiro', 'cantidad', 'factor', 'posicion']);
const DATE = new Set(['fecha', 'desde', 'hasta']);

export const EXTRA_TYPES = {
  catalogo: {
    label: 'Maestro de productos', grupo: 'Producto', vigencia: 90, uso: 'Nombre, marca, imagen y categoría oficial',
    cols: { sku: SKU, skuF: SKUF, nombre: ['nombre', 'descripcion', 'producto'], marca: ['marca'], imagen: ['imagen', 'url imagen', 'image', 'foto', 'url foto'], categoria: ['categoria', 'familia', 'linea', 'departamento'], subcategoria: ['subcategoria', 'sub categoria', 'subfamilia'] },
    req: [],
  },
  categorias: {
    label: 'Categorías', grupo: 'Producto', vigencia: 180, uso: 'Categoría oficial por SKU (reemplaza la inferida)',
    cols: { sku: SKU, skuF: SKUF, categoria: ['categoria', 'familia', 'linea', 'departamento'], subcategoria: ['subcategoria', 'sub categoria', 'subfamilia'] },
    req: ['categoria'],
  },
  inv_sap: {
    label: 'Stock SAP (Mimbral)', grupo: 'Inventario', vigencia: 2, uso: 'Stock disponible para asignar a FBF sin desabastecer otros canales',
    cols: { sku: SKU, skuF: SKUF, stock: ['stock', 'libre utilizacion', 'stock disponible', 'disponible', 'cantidad', 'inventario'] },
    req: ['stock'], suma: ['stock'],
  },
  inv_fbf: {
    label: 'Stock FBF', grupo: 'Inventario', vigencia: 2, uso: 'Cobertura, reposición, reducción y retiro en FBF',
    cols: { sku: SKU, skuF: SKUF, stock: ['stock disponible', 'disponible', 'stock', 'unidades disponibles', 'vendible', 'sellable', 'cantidad', 'unidades', 'inventario'], reservado: ['reservado', 'stock reservado', 'reservas'], transito: ['transito', 'en transito', 'stock en transito', 'inbound'], total: ['stock total', 'total', 'existencias'] },
    reqAny: [['stock', 'total']], suma: ['stock', 'reservado', 'transito', 'total'],
  },
  transito: {
    label: 'Inventario en tránsito a FBF', grupo: 'Inventario', vigencia: 7, uso: 'Recepciones confirmadas que suman a la posición de inventario FBF',
    cols: { sku: SKU, skuF: SKUF, cantidad: ['cantidad', 'unidades', 'en transito', 'transito'], fecha: ['fecha llegada', 'fecha', 'eta', 'llegada'] },
    req: ['cantidad'], suma: ['cantidad'],
  },
  hist_inv: {
    label: 'Histórico de inventario', grupo: 'Inventario', vigencia: 30, uso: 'Días con stock 0: no se leen como falta de demanda en el pronóstico', filas: true,
    cols: { sku: SKU, skuF: SKUF, fecha: ['fecha', 'dia', 'date'], stock: ['stock', 'disponible', 'stock disponible', 'inventario'] },
    req: ['fecha', 'stock'],
  },
  compras: {
    label: 'Compras e ingresos futuros', grupo: 'Inventario', vigencia: 14, uso: 'Ingresos esperados a Mimbral (informativo para la asignación)', filas: true,
    cols: { sku: SKU, skuF: SKUF, fecha: ['fecha', 'fecha llegada', 'fecha ingreso', 'eta'], cantidad: ['cantidad', 'unidades'] },
    req: ['cantidad'],
  },
  costos: {
    label: 'Costos (SAP)', grupo: 'Rentabilidad', vigencia: 30, uso: 'Margen bruto y de contribución, precio mínimo rentable',
    cols: { sku: SKU, skuF: SKUF, costo: ['costo', 'costo unitario', 'costo neto', 'cpp', 'costo sap'], margen: ['margen', 'margen %'], preparacion: ['costo preparacion', 'preparacion', 'picking'] },
    req: [],
  },
  comisiones: {
    label: 'Comisiones y costo de despacho', grupo: 'Rentabilidad', vigencia: 90, uso: 'Comisión del marketplace y costo logístico propio (Dropshipping)',
    cols: { sku: SKU, skuF: SKUF, comision: ['comision', 'comision %', '% comision'], costoLogistico: ['costo logistico', 'costo despacho', 'costo envio', 'costo dropshipping'] },
    req: [],
  },
  tarifas: {
    label: 'Tarifas FBF', grupo: 'Rentabilidad', vigencia: 90, uso: 'Tarifa por unidad, almacenamiento diario y retiro (por SKU o por categoría)', clave: 'categoria',
    cols: { sku: SKU, skuF: SKUF, categoria: ['categoria', 'familia'], unidad: ['tarifa', 'tarifa fbf', 'tarifa por unidad', 'fulfillment'], almacenamiento: ['almacenamiento', 'almacenamiento diario', 'costo almacenamiento'], retiro: ['retiro', 'costo retiro', 'devolucion a vendedor'] },
    req: [],
  },
  precios: {
    label: 'Precios propios', grupo: 'Precios', vigencia: 7, uso: 'Precio lista y oferta vigentes',
    cols: { sku: SKU, skuF: SKUF, precioLista: ['precio lista', 'precio normal', 'precio'], precioOferta: ['precio oferta', 'oferta', 'precio internet'] },
    req: [],
  },
  competencia: {
    label: 'Precios de competencia', grupo: 'Precios', vigencia: 7, uso: 'Más caro o más barato que la competencia; precio sugerido',
    cols: { sku: SKU, skuF: SKUF, precio: ['precio competencia', 'precio competidor', 'precio'], competidor: ['competidor', 'tienda', 'retailer'] },
    req: ['precio'], min: ['precio'],
  },
  publicaciones: {
    label: 'Publicaciones', grupo: 'Marketing', vigencia: 7, uso: 'Confirma publicaciones inactivas y su posicionamiento',
    cols: { sku: SKU, skuF: SKUF, estado: ['estado', 'status', 'estado publicacion', 'activo', 'active'], canal: ['canal', 'sitio', 'tienda'], publicacion: ['id publicacion', 'publicacion', 'id'], posicion: ['posicion', 'ranking', 'posicionamiento'] },
    req: ['estado'],
  },
  visitas: {
    label: 'Visitas y conversión', grupo: 'Marketing', vigencia: 7, uso: 'Conversión, visitas e impresiones por SKU',
    cols: { sku: SKU, skuF: SKUF, visitas: ['visitas', 'sesiones', 'vistas', 'visitas unicas'], impresiones: ['impresiones', 'impressions'], clics: ['clics', 'clicks'], conversion: ['conversion', 'tasa de conversion'] },
    req: [], suma: ['visitas', 'impresiones', 'clics'],
  },
  publicidad: {
    label: 'Publicidad', grupo: 'Marketing', vigencia: 7, uso: 'Inversión, ventas atribuidas, ROAS, ACOS, CPC y CTR',
    cols: { sku: SKU, skuF: SKUF, inversion: ['inversion', 'gasto', 'costo publicidad', 'spend'], ingresos: ['ingresos', 'ventas atribuidas', 'ventas', 'revenue'], clics: ['clics', 'clicks'], impresiones: ['impresiones', 'impressions'], roas: ['roas'], acos: ['acos'] },
    req: [], suma: ['inversion', 'ingresos', 'clics', 'impresiones'],
  },
  dimensiones: {
    label: 'Dimensiones y peso', grupo: 'Producto', vigencia: 365, uso: 'Valida si un candidato a FBF es voluminoso o pesado',
    cols: { sku: SKU, skuF: SKUF, largo: ['largo', 'largo cm', 'profundidad'], ancho: ['ancho', 'ancho cm'], alto: ['alto', 'alto cm', 'altura'], peso: ['peso', 'peso kg', 'kg'] },
    req: [],
  },
  calendario: {
    label: 'Calendario comercial', grupo: 'Demanda', vigencia: 365, uso: 'Eventos (CyberDay, Navidad…): se excluyen del ajuste y, con factor, se aplican al pronóstico', filas: true, sinSku: true,
    cols: { desde: ['desde', 'fecha inicio', 'inicio', 'fecha'], hasta: ['hasta', 'fecha fin', 'fin', 'termino'], evento: ['evento', 'nombre', 'descripcion'], factor: ['factor', 'factor esperado', 'multiplicador'] },
    req: ['desde'],
  },
};
export const EXTRA_GRUPOS = ['Producto', 'Inventario', 'Rentabilidad', 'Precios', 'Marketing', 'Demanda'];

// Encabezados de la plantilla descargable de cada tipo.
export function templateHeaders(tipo) {
  const t = EXTRA_TYPES[tipo];
  return Object.entries(t.cols).map(([k, alias]) => (k === 'sku' ? 'SKU del vendedor' : k === 'skuF' ? 'SKU de Falabella' : alias[0].replace(/^\w/, (c) => c.toUpperCase())));
}
export const fieldLabel = (tipo, campo) => (campo === 'sku' ? 'SKU del vendedor' : campo === 'skuF' ? 'SKU de Falabella' : EXTRA_TYPES[tipo].cols[campo][0].replace(/^\w/, (c) => c.toUpperCase()));

// Primera fila con al menos dos celdas de texto: encabezados candidatos para el mapeo manual.
export function headerCandidates(aoaRaw) {
  for (let i = 0; i < Math.min(aoaRaw.length, 20); i++) {
    const row = (aoaRaw[i] || []).map((c) => String(c ?? '').trim());
    if (row.filter((c) => c && Number.isNaN(Number(c))).length >= 2) return { fila: i, headers: row };
  }
  return { fila: 0, headers: (aoaRaw[0] || []).map((c) => String(c ?? '').trim()) };
}

function mapError(msg, aoaRaw) {
  const e = new Error(msg);
  e.mapeable = true;
  e.headers = headerCandidates(aoaRaw).headers.filter(Boolean);
  return e;
}

/**
 * Lee un archivo complementario (matriz de filas).
 * @param {string} tipo
 * @param {any[][]} aoaRaw
 * @param {any[][]} aoaText
 * @param {Record<string,string>} [mapeo]  campo → encabezado elegido por la persona
 */
export function parseExtra(tipo, aoaRaw, aoaText, mapeo) {
  const t = EXTRA_TYPES[tipo];
  if (!t) throw new Error(`Tipo de archivo desconocido: ${tipo}`);
  let h = -1, idx = {};
  const hasKey = (f) => t.sinSku || f.sku !== undefined || f.skuF !== undefined || (t.clave && f[t.clave] !== undefined);
  if (mapeo && Object.keys(mapeo).length) {
    const hc = headerCandidates(aoaRaw);
    const row = hc.headers.map((c) => normHeader(c));
    for (const [campo, col] of Object.entries(mapeo)) {
      if (!col) continue;
      const c = row.indexOf(normHeader(col));
      if (c >= 0) idx[campo] = c;
    }
    if (hasKey(idx)) h = hc.fila;
  } else {
    for (let i = 0; i < Math.min(aoaRaw.length, 20); i++) {
      const row = (aoaRaw[i] || []).map((c) => normHeader(c));
      const found = {};
      for (const [campo, alias] of Object.entries(t.cols)) {
        const c = row.findIndex((x, j) => alias.includes(x) && !Object.values(found).includes(j));
        if (c >= 0) found[campo] = c;
      }
      if (hasKey(found) && Object.keys(found).length >= (t.sinSku ? 1 : 2)) { h = i; idx = found; break; }
    }
  }
  if (h < 0) throw mapError(t.sinSku ? `No se reconocen las columnas de ${t.label}.` : `No se encontró una fila de encabezados con «SKU del vendedor» (o «SKU de Falabella») y al menos otra columna de ${t.label}.`, aoaRaw);
  const faltan = (t.req || []).filter((c) => idx[c] === undefined);
  for (const any of t.reqAny || []) if (!any.some((c) => idx[c] !== undefined)) faltan.push(any.join(' o '));
  if (faltan.length) throw mapError(`Falta la columna obligatoria: ${faltan.join(', ')}.`, aoaRaw);
  const registros = {}, filasOut = [];
  let filas = 0, sinSku = 0, malas = 0;
  for (let i = h + 1; i < aoaRaw.length; i++) {
    const r = aoaRaw[i] || [], rt = (aoaText && aoaText[i]) || [];
    if (!r.some((x) => !isBlank(x))) continue;
    filas++;
    const txt = (c) => {
      if (c === undefined) return '';
      const v = r[c], w = rt[c];
      if (typeof v === 'number') return w && !/e\+/i.test(String(w)) ? String(w).trim().replace(/,/g, '') : v.toFixed(0);
      return String(v ?? '').trim();
    };
    const sku = txt(idx.sku), skuF = txt(idx.skuF);
    const cat = t.clave ? txt(idx[t.clave]) : '';
    const key = sku || (skuF ? `F:${skuF}` : cat ? `C:${cat}` : '');
    if (!key && !t.sinSku) { sinSku++; continue; }
    const rec = {};
    for (const campo of Object.keys(idx)) {
      if (campo === 'sku' || campo === 'skuF') continue;
      const raw = r[idx[campo]];
      if (NUM.has(campo)) { const n = parseNumber(raw); if (n !== null) rec[campo] = n; }
      else if (DATE.has(campo)) { const d = parseDateTime(raw); if (d) rec[campo] = d.dn; }
      else if (!isBlank(raw)) rec[campo] = String(raw).trim();
    }
    if (t.filas) {
      if (t.req.some((c) => rec[c] === undefined)) { malas++; continue; }
      filasOut.push({ key, sku, skuF, ...rec });
      continue;
    }
    const acc = registros[key] || (registros[key] = { sku, skuF });
    for (const [campo, v] of Object.entries(rec)) {
      if (typeof v === 'number' && t.suma?.includes(campo)) acc[campo] = (acc[campo] || 0) + v;
      else if (typeof v === 'number' && t.min?.includes(campo)) acc[campo] = acc[campo] === undefined ? v : Math.min(acc[campo], v);
      else acc[campo] = v;
    }
  }
  const mapUsado = {};
  const hdr = (aoaRaw[h] || []).map((c) => String(c ?? '').trim());
  for (const [campo, c] of Object.entries(idx)) mapUsado[campo] = hdr[c];
  return { tipo, registros: t.filas ? {} : registros, filas: t.filas ? filasOut : undefined, nFilas: filas, sinSku, malas, columnas: Object.keys(idx), mapeo: mapUsado, faltan: Object.keys(t.cols).filter((c) => idx[c] === undefined) };
}

// Antigüedad de cada fuente (días desde la carga) y advertencia si supera su vigencia.
export function staleness(extras, hoy = Date.now()) {
  const out = {};
  for (const [k, e] of Object.entries(extras || {})) {
    const t = EXTRA_TYPES[k];
    if (!t || !e?.fecha) continue;
    const dias = Math.floor((hoy - new Date(e.fecha).getTime()) / 86400000);
    out[k] = { dias, vigencia: t.vigencia, vencida: dias > t.vigencia };
  }
  return out;
}

// Índices por SKU del vendedor a partir de los archivos cargados.
// skuFtoSku: Map de SKU de Falabella → SKU del vendedor (sale de los pedidos).
export function buildExtrasIndex(extras, skuFtoSku) {
  const idx = {
    invFbf: new Map(), invSap: new Map(), catalogo: new Map(), categorias: new Map(), pubs: new Map(), comp: new Map(), costos: new Map(), precios: new Map(),
    visitas: new Map(), ads: new Map(), dims: new Map(), comisiones: new Map(), tarifas: new Map(), tarifasCat: new Map(), transito: new Map(),
    histInv: new Map(), compras: new Map(), calendario: [], cargados: {},
  };
  const resolve = (key, rec) => (key.startsWith('F:') ? skuFtoSku.get(key.slice(2)) || null : key.startsWith('C:') ? null : rec.sku || null);
  const put = (map, tipo, fn) => {
    const e = extras?.[tipo];
    if (!e) return;
    const regs = e.registros || {};
    idx.cargados[tipo] = { archivo: e.archivo, fecha: e.fecha, n: Object.keys(regs).length || (e.filas?.length ?? 0) };
    let cruzados = 0;
    for (const [key, rec] of Object.entries(regs)) {
      if (tipo === 'tarifas' && key.startsWith('C:')) { idx.tarifasCat.set(norm(key.slice(2)), rec); cruzados++; continue; }
      const sku = resolve(key, rec);
      if (!sku) continue;
      cruzados++;
      map.set(sku, fn(rec));
    }
    idx.cargados[tipo].cruzados = cruzados;
  };
  put(idx.invFbf, 'inv_fbf', (r) => ({ stock: r.stock, reservado: r.reservado, transito: r.transito, total: r.total }));
  put(idx.invSap, 'inv_sap', (r) => ({ stock: r.stock ?? 0 }));
  put(idx.catalogo, 'catalogo', (r) => r);
  put(idx.categorias, 'categorias', (r) => r);
  put(idx.pubs, 'publicaciones', (r) => {
    const e = norm(r.estado);
    const inactiva = /inactiv|pausad|desactiv|bloque|no activ|^no$|^0$|false|rechaz|eliminad/.test(e);
    return { ...r, inactiva };
  });
  put(idx.comp, 'competencia', (r) => r);
  put(idx.costos, 'costos', (r) => r);
  put(idx.precios, 'precios', (r) => r);
  put(idx.visitas, 'visitas', (r) => r);
  put(idx.ads, 'publicidad', (r) => {
    const roas = Number.isFinite(r.roas) ? r.roas : r.inversion > 0 && Number.isFinite(r.ingresos) ? r.ingresos / r.inversion : null;
    const acos = Number.isFinite(r.acos) ? (r.acos > 1 ? r.acos / 100 : r.acos) : r.ingresos > 0 && Number.isFinite(r.inversion) ? r.inversion / r.ingresos : null;
    return { ...r, roas, acos, cpc: r.clics > 0 && Number.isFinite(r.inversion) ? r.inversion / r.clics : null, ctr: r.impresiones > 0 && Number.isFinite(r.clics) ? r.clics / r.impresiones : null };
  });
  put(idx.dims, 'dimensiones', (r) => {
    const vol = r.largo && r.ancho && r.alto ? (r.largo * r.ancho * r.alto) / 1000 : null; // litros (cm³/1000)
    return { ...r, volumenL: vol, voluminoso: (vol !== null && vol > 150) || (r.peso && r.peso > 25) };
  });
  put(idx.comisiones, 'comisiones', (r) => r);
  put(idx.tarifas, 'tarifas', (r) => r);
  put(idx.transito, 'transito', (r) => r);
  // Fuentes por filas.
  const rowsOf = (tipo, fn) => {
    const e = extras?.[tipo];
    if (!e) return;
    let cruzados = 0;
    for (const f of e.filas || []) {
      const sku = tipo === 'calendario' ? '' : resolve(f.key, f);
      if (tipo !== 'calendario' && !sku) continue;
      cruzados++;
      fn(sku, f);
    }
    idx.cargados[tipo] = { archivo: e.archivo, fecha: e.fecha, n: (e.filas || []).length, cruzados };
  };
  rowsOf('hist_inv', (sku, f) => { let m = idx.histInv.get(sku); if (!m) idx.histInv.set(sku, (m = new Map())); m.set(f.fecha, f.stock); });
  rowsOf('compras', (sku, f) => { let a = idx.compras.get(sku); if (!a) idx.compras.set(sku, (a = [])); a.push({ fecha: f.fecha ?? null, cantidad: f.cantidad }); });
  rowsOf('calendario', (_, f) => idx.calendario.push({ desde: f.desde, hasta: f.hasta ?? f.desde, evento: f.evento || 'Evento', factor: Number.isFinite(f.factor) && f.factor > 0 ? f.factor : null }));
  // El tránsito suma a la posición FBF si el archivo de stock FBF no lo trae.
  for (const [sku, t] of idx.transito) {
    const inv = idx.invFbf.get(sku);
    if (inv && !Number.isFinite(inv.transito)) inv.transito = t.cantidad;
  }
  return idx;
}
