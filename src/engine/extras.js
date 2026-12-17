// Archivos complementarios (opcionales). Se cruzan con los pedidos por SKU del vendedor o, si no viene,
// por SKU de Falabella. Cada tipo declara sus columnas con alias; los encabezados se normalizan.

import { normHeader, norm, parseNumber, isBlank } from './util.js';

const SKU = ['sku', 'sku del vendedor', 'sku vendedor', 'seller sku', 'codigo', 'codigo sku', 'material', 'articulo', 'cod articulo'];
const SKUF = ['sku de falabella', 'sku falabella', 'falabella sku', 'sku marketplace'];

export const EXTRA_TYPES = {
  inv_fbf: {
    label: 'Inventario FBF', uso: 'Cobertura, cantidad sugerida y reposición en FBF',
    cols: { sku: SKU, skuF: SKUF, stock: ['stock', 'stock disponible', 'disponible', 'cantidad', 'unidades', 'unidades disponibles', 'inventario'] },
    req: ['stock'], suma: ['stock'],
  },
  inv_sap: {
    label: 'Inventario SAP', uso: 'Tope de la cantidad sugerida para FBF (stock en bodega propia)',
    cols: { sku: SKU, skuF: SKUF, stock: ['stock', 'libre utilizacion', 'stock disponible', 'disponible', 'cantidad', 'inventario'] },
    req: ['stock'], suma: ['stock'],
  },
  catalogo: {
    label: 'Catálogo maestro', uso: 'Categoría oficial, marca e imagen del producto',
    cols: { sku: SKU, skuF: SKUF, categoria: ['categoria', 'familia', 'linea', 'departamento', 'subcategoria'], marca: ['marca'], imagen: ['imagen', 'url imagen', 'image', 'foto', 'url foto'], nombre: ['nombre', 'descripcion', 'producto'] },
    req: [],
  },
  publicaciones: {
    label: 'Publicaciones activas e inactivas', uso: 'Confirma si una caída se explica por una publicación inactiva',
    cols: { sku: SKU, skuF: SKUF, estado: ['estado', 'status', 'estado publicacion', 'activo', 'active'], canal: ['canal', 'sitio', 'tienda'], publicacion: ['id publicacion', 'publicacion', 'id'] },
    req: ['estado'],
  },
  competencia: {
    label: 'Precios de competencia', uso: 'Detecta precios sobre la competencia',
    cols: { sku: SKU, skuF: SKUF, precio: ['precio competencia', 'precio competidor', 'precio'], competidor: ['competidor', 'tienda', 'retailer'] },
    req: ['precio'], min: ['precio'],
  },
  costos: {
    label: 'Costos y márgenes', uso: 'Margen por producto y rentabilidad de FBF',
    cols: { sku: SKU, skuF: SKUF, costo: ['costo', 'costo unitario', 'costo neto', 'cpp'], margen: ['margen', 'margen %'] },
    req: [],
  },
  visitas: {
    label: 'Visitas y conversión', uso: 'Conversión = unidades / visitas',
    cols: { sku: SKU, skuF: SKUF, visitas: ['visitas', 'sesiones', 'vistas', 'visitas unicas'], conversion: ['conversion', 'tasa de conversion'] },
    req: [], suma: ['visitas'],
  },
  publicidad: {
    label: 'Publicidad y ROAS', uso: 'ROAS por producto; alerta bajo 3',
    cols: { sku: SKU, skuF: SKUF, inversion: ['inversion', 'gasto', 'costo publicidad', 'spend'], ingresos: ['ingresos', 'ventas atribuidas', 'ventas', 'revenue'], roas: ['roas'] },
    req: [], suma: ['inversion', 'ingresos'],
  },
  dimensiones: {
    label: 'Dimensiones y peso', uso: 'Valida si un candidato a FBF es voluminoso o pesado',
    cols: { sku: SKU, skuF: SKUF, largo: ['largo', 'largo cm', 'profundidad'], ancho: ['ancho', 'ancho cm'], alto: ['alto', 'alto cm', 'altura'], peso: ['peso', 'peso kg', 'kg'] },
    req: [],
  },
  comisiones: {
    label: 'Comisiones y costos logísticos', uso: 'Margen neto de comisión y costo logístico',
    cols: { sku: SKU, skuF: SKUF, comision: ['comision', 'comision %', '% comision'], costoLogistico: ['costo logistico', 'tarifa fbf', 'costo fulfillment', 'costo envio'] },
    req: [],
  },
};

// Encabezados de la plantilla descargable de cada tipo.
export function templateHeaders(tipo) {
  const t = EXTRA_TYPES[tipo];
  return Object.entries(t.cols).map(([k, alias]) => (k === 'sku' ? 'SKU del vendedor' : k === 'skuF' ? 'SKU de Falabella' : alias[0].replace(/^\w/, (c) => c.toUpperCase())));
}

/**
 * Lee un archivo complementario (matriz de filas) y devuelve registros por SKU.
 * @returns {{tipo, registros: Record<string, object>, filas:number, sinSku:number, columnas:string[], faltan:string[]}}
 */
export function parseExtra(tipo, aoaRaw, aoaText) {
  const t = EXTRA_TYPES[tipo];
  if (!t) throw new Error(`Tipo de archivo desconocido: ${tipo}`);
  let h = -1, idx = {};
  for (let i = 0; i < Math.min(aoaRaw.length, 20); i++) {
    const row = (aoaRaw[i] || []).map((c) => normHeader(c));
    const found = {};
    for (const [campo, alias] of Object.entries(t.cols)) {
      const c = row.findIndex((x) => alias.includes(x));
      if (c >= 0) found[campo] = c;
    }
    if ((found.sku !== undefined || found.skuF !== undefined) && Object.keys(found).length >= 2) { h = i; idx = found; break; }
  }
  if (h < 0) throw new Error(`No se encontró una fila de encabezados con «SKU del vendedor» (o «SKU de Falabella») y al menos otra columna de ${t.label}.`);
  const faltan = t.req.filter((c) => idx[c] === undefined);
  if (faltan.length) throw new Error(`Falta la columna obligatoria: ${faltan.join(', ')}.`);
  const registros = {};
  let filas = 0, sinSku = 0;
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
    const key = sku || (skuF ? `F:${skuF}` : '');
    if (!key) { sinSku++; continue; }
    const rec = registros[key] || (registros[key] = { sku, skuF });
    for (const campo of Object.keys(idx)) {
      if (campo === 'sku' || campo === 'skuF') continue;
      const raw = r[idx[campo]];
      const n = parseNumber(raw);
      const isNum = ['stock', 'precio', 'costo', 'margen', 'visitas', 'conversion', 'inversion', 'ingresos', 'roas', 'largo', 'ancho', 'alto', 'peso', 'comision', 'costoLogistico'].includes(campo);
      if (isNum) {
        if (n === null) continue;
        if (t.suma?.includes(campo)) rec[campo] = (rec[campo] || 0) + n;
        else if (t.min?.includes(campo)) rec[campo] = rec[campo] === undefined ? n : Math.min(rec[campo], n);
        else rec[campo] = n;
      } else if (!isBlank(raw)) rec[campo] = String(raw).trim();
    }
  }
  return { tipo, registros, filas, sinSku, columnas: Object.keys(idx), faltan: Object.keys(t.cols).filter((c) => idx[c] === undefined) };
}

// Construye índices por SKU del vendedor a partir de los archivos cargados.
// skuFtoSku: Map de SKU de Falabella → SKU del vendedor (sale de los pedidos).
export function buildExtrasIndex(extras, skuFtoSku) {
  const idx = { invFbf: new Map(), invSap: new Map(), catalogo: new Map(), pubs: new Map(), comp: new Map(), costos: new Map(), visitas: new Map(), ads: new Map(), dims: new Map(), comisiones: new Map(), cargados: {} };
  const resolve = (key, rec) => (key.startsWith('F:') ? skuFtoSku.get(key.slice(2)) || null : rec.sku);
  const put = (map, tipo, fn) => {
    const e = extras?.[tipo];
    if (!e) return;
    idx.cargados[tipo] = { archivo: e.archivo, fecha: e.fecha, n: Object.keys(e.registros).length };
    let cruzados = 0;
    for (const [key, rec] of Object.entries(e.registros)) {
      const sku = resolve(key, rec);
      if (!sku) continue;
      cruzados++;
      map.set(sku, fn(rec));
    }
    idx.cargados[tipo].cruzados = cruzados;
  };
  put(idx.invFbf, 'inv_fbf', (r) => ({ stock: r.stock ?? 0 }));
  put(idx.invSap, 'inv_sap', (r) => ({ stock: r.stock ?? 0 }));
  put(idx.catalogo, 'catalogo', (r) => r);
  put(idx.pubs, 'publicaciones', (r) => {
    const e = norm(r.estado);
    const inactiva = /inactiv|pausad|desactiv|bloque|no activ|^no$|^0$|false|rechaz|eliminad/.test(e);
    return { ...r, inactiva };
  });
  put(idx.comp, 'competencia', (r) => r);
  put(idx.costos, 'costos', (r) => r);
  put(idx.visitas, 'visitas', (r) => r);
  put(idx.ads, 'publicidad', (r) => ({ ...r, roas: Number.isFinite(r.roas) ? r.roas : r.inversion > 0 && Number.isFinite(r.ingresos) ? r.ingresos / r.inversion : null }));
  put(idx.dims, 'dimensiones', (r) => {
    const vol = r.largo && r.ancho && r.alto ? (r.largo * r.ancho * r.alto) / 1000 : null; // litros (cm³/1000)
    return { ...r, volumenL: vol, voluminoso: (vol !== null && vol > 150) || (r.peso && r.peso > 25) };
  });
  put(idx.comisiones, 'comisiones', (r) => r);
  return idx;
}
