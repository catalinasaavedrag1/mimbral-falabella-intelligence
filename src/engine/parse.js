// Lectura del export de pedidos de Falabella Seller Center (Falabella y Sodimac).
// Recibe la hoja como dos matrices (valores crudos y textos con formato) para no depender de SheetJS:
// así el mismo código corre en Node (pruebas) y en el navegador.
//
// Privacidad: sólo se leen las columnas de la lista blanca COLS. Nombres, RUT, direcciones, teléfonos,
// correos y códigos de seguimiento nunca se copian; el informe de carga sólo nombra esas columnas.

import { normHeader, norm, isBlank, parseNumber, parseDateTime, dayKey } from './util.js';

export const COLS = {
  itemId: ['item id', 'id item', 'id del item'],
  sku: ['sku del vendedor', 'sku vendedor', 'seller sku', 'sellersku'],
  skuFala: ['sku de falabella', 'sku falabella', 'falabella sku'],
  fecha: ['fecha de creacion', 'fecha creacion', 'fecha de la orden', 'created at'],
  orden: ['n orden', 'no orden', 'numero de orden', 'nro orden', 'order number'],
  ordenId: ['orden id', 'order id', 'id orden'],
  origen: ['origen del pedido', 'origen', 'canal de venta'],
  moneda: ['moneda'],
  documento: ['documento requerido'],
  ciudad: ['provincia/municipio/ciudad de envio'],
  comuna: ['comuna/distrito/localidad de envio'],
  region: ['region/departamento de envio'],
  precioPagado: ['precio pagado'],
  precioUnitario: ['precio unitario'],
  costoEnvio: ['costo de envio'],
  descuento: ['cupon/descuentos', 'cupon / descuentos', 'descuentos'],
  producto: ['producto', 'nombre del producto', 'nombre producto'],
  variacion: ['variacion'],
  operador: ['operador logistico'],
  modelo: ['tipo de envio'],
  modalidad: ['tipo de proveedor de envio'],
  fechaLimite: ['fecha limite de despacho'],
  estado: ['estado', 'estado de la orden'],
  tipoFulfillment: ['tipo de fulfillment'],
  motivo: ['motivo de cancelacion'],
  cantidad: ['cantidad', 'unidades'],
};

export const CAMPO_LABEL = {
  itemId: 'Item id', sku: 'SKU del vendedor', skuFala: 'SKU de Falabella', fecha: 'Fecha de creacion',
  orden: 'N° orden', ordenId: 'Orden id', origen: 'Origen del pedido', moneda: 'Moneda', documento: 'Documento requerido',
  ciudad: 'Provincia de envío', comuna: 'Comuna de envío', region: 'Región de envío', precioPagado: 'Precio pagado',
  precioUnitario: 'Precio unitario', costoEnvio: 'Costo de envio', descuento: 'Cupon/Descuentos', producto: 'Producto',
  variacion: 'Variacion', operador: 'Operador Logistico', modelo: 'Tipo de envio', modalidad: 'Tipo de proveedor de envio',
  fechaLimite: 'Fecha limite de despacho', estado: 'Estado', tipoFulfillment: 'Tipo de Fulfillment',
  motivo: 'Motivo de cancelacion', cantidad: 'Cantidad',
};

const REQUIRED = ['sku', 'fecha', 'estado', 'producto'];
const TEXT_FIELDS = new Set(['itemId', 'sku', 'skuFala', 'orden', 'ordenId']);

const PERSONAL = /nombre|email|correo|telefono|direccion|documento del cliente|n documento|rut|digito verificador|codigo postal|actividad economica|seguimiento|nombre legal/;

// ---------- Clasificaciones ----------

export function canalDe(origen) {
  const n = norm(origen);
  if (!n) return 'Sin información';
  if (n.includes('sodimac')) return 'Sodimac';
  if (n.includes('tottus')) return 'Tottus';
  if (n.includes('linio')) return 'Linio';
  if (n.includes('falabella')) return 'Falabella';
  return String(origen).trim();
}

export function modeloDe(tipoEnvio, tipoFulfillment) {
  const n = norm(tipoEnvio), f = norm(tipoFulfillment);
  if (n.includes('fulfillment by falabella') || n === 'fbf' || f.includes('by falabella')) return 'FBF';
  if (n.includes('dropship') || f.includes('by seller')) return 'Dropshipping';
  if (!n) return 'Sin información';
  return String(tipoEnvio).trim();
}

export const MODALIDADES = ['Regular', 'Click & Collect', 'Next Day', 'Same Day'];
export function modalidadDe(v) {
  const n = norm(v);
  if (!n) return 'Sin información';
  if (n.includes('click') || n.includes('retiro')) return 'Click & Collect';
  if (n.includes('next')) return 'Next Day';
  if (n.includes('same')) return 'Same Day';
  if (n.includes('regular')) return 'Regular';
  return String(v).trim();
}

// Grupos de estado: entregada (venta concretada), en_proceso (pagada, aún no entregada),
// cancelada, devolucion, otro (estado desconocido: se informa y no se suma a la venta neta).
export function estadoGrupo(v) {
  const n = norm(v);
  if (n.startsWith('entregad') || n === 'delivered') return 'entregada';
  if (n.startsWith('cancel') || n === 'canceled' || n.startsWith('fallid') || n === 'failed') return 'cancelada';
  if (n.startsWith('devol') || n.startsWith('return')) return 'devolucion';
  if (n.startsWith('enviad') || n === 'shipped' || n.startsWith('pendient') || n === 'pending' || n.startsWith('listo') || n.startsWith('ready') || n.includes('despach')) return 'en_proceso';
  return 'otro';
}
export const ESTADO_GRUPO_LABEL = { entregada: 'Entregada', en_proceso: 'En proceso', cancelada: 'Cancelada', devolucion: 'Devolución', otro: 'Otro estado' };

export const MOTIVO_GRUPOS = {
  stock: 'Falta de stock',
  atraso: 'Atrasos',
  precio: 'Problemas de precio',
  cliente: 'Cancelación del cliente',
  logistica: 'Problemas de entrega',
  devolucion: 'Devoluciones',
  otros: 'Otros / sin motivo',
};

const MOTIVOS = {
  'out of stock': ['Sin stock', 'stock'],
  'delayed delivery': ['Entrega atrasada', 'atraso'],
  'delayed dropoff': ['Despacho atrasado al operador', 'atraso'],
  'order information change': ['Cambio en datos del pedido', 'cliente'],
  'customer regret': ['Arrepentimiento del cliente', 'cliente'],
  'cancelled by customer': ['Cancelado por el cliente', 'cliente'],
  'customer refused delivery': ['Cliente rechazó la entrega', 'cliente'],
  'no show (automated)': ['Cliente no retiró (automático)', 'cliente'],
  'undelivered': ['No entregado', 'logistica'],
  'returned to origin': ['Devuelto a origen', 'logistica'],
  'returning to origin': ['En retorno a origen', 'logistica'],
  'lost': ['Extraviado', 'logistica'],
  'fulfillment issue': ['Problema de fulfillment', 'logistica'],
  'price issue': ['Problema de precio', 'precio'],
  'discount not applied': ['Descuento no aplicado', 'precio'],
  'installments issues': ['Problema con cuotas', 'precio'],
};

export function motivoInfo(v) {
  const n = norm(v);
  if (!n) return { label: 'Sin motivo informado', grupo: 'otros' };
  if (MOTIVOS[n]) return { label: MOTIVOS[n][0], grupo: MOTIVOS[n][1] };
  let grupo = 'otros';
  if (/stock|quiebre/.test(n)) grupo = 'stock';
  else if (/atras|delay|demora/.test(n)) grupo = 'atraso';
  else if (/precio|price|descuento|discount|cuota|installment/.test(n)) grupo = 'precio';
  else if (/client|customer|arrepent|regret|no show|rechaz/.test(n)) grupo = 'cliente';
  else if (/entreg|deliver|origen|origin|lost|extravi|fulfil|transport|despach/.test(n)) grupo = 'logistica';
  return { label: String(v).trim(), grupo };
}

const REGIONES = [
  [/arica/, 'Arica y Parinacota'], [/tarapaca/, 'Tarapacá'], [/antofagasta/, 'Antofagasta'], [/atacama/, 'Atacama'],
  [/coquimbo/, 'Coquimbo'], [/valparaiso/, 'Valparaíso'], [/higgins|libertador/, "O'Higgins"], [/maule/, 'Maule'],
  [/nuble/, 'Ñuble'], [/bio ?bio/, 'Biobío'], [/araucania/, 'Araucanía'], [/los rios/, 'Los Ríos'],
  [/los lagos/, 'Los Lagos'], [/aysen|aisen/, 'Aysén'], [/magallanes/, 'Magallanes'],
  [/metropolitana|santiago|^rm$/, 'Metropolitana'],
];
export function regionDe(v) {
  const n = norm(v).replace(/'/g, '');
  if (!n) return 'Sin información';
  for (const [re, name] of REGIONES) if (re.test(n)) return name;
  return String(v).trim();
}

const titleCase = (s) => String(s).toLowerCase().replace(/(^|[\s-])([a-záéíóúñü])/g, (m, a, b) => a + b.toUpperCase());
export function comunaDe(v) {
  const s = String(v ?? '').trim();
  return s ? titleCase(s.replace(/\s+/g, ' ')) : 'Sin información';
}

// ---------- Lectura ----------

function findHeader(aoa) {
  const known = new Map();
  for (const [campo, alias] of Object.entries(COLS)) for (const a of alias) known.set(a, campo);
  let best = { idx: -1, hits: 0 };
  for (let i = 0; i < Math.min(aoa.length, 25); i++) {
    const row = aoa[i] || [];
    let hits = 0;
    for (const c of row) if (known.has(normHeader(c))) hits++;
    if (hits > best.hits) best = { idx: i, hits };
  }
  return best.hits >= 3 ? best.idx : -1;
}

function asText(raw, txt) {
  if (raw === null || raw === undefined) return '';
  if (typeof raw === 'number') {
    // El texto con formato conserva ceros iniciales (formato "000000000").
    if (txt !== null && txt !== undefined && String(txt).trim() !== '' && !/e\+/i.test(String(txt))) return String(txt).trim().replace(/,/g, '');
    return Number.isInteger(raw) ? raw.toFixed(0) : String(raw);
  }
  return String(raw).trim();
}

/**
 * @param {any[][]} aoaRaw   filas con valores crudos (SheetJS raw:true)
 * @param {any[][]} aoaText  filas con texto con formato (SheetJS raw:false); puede ser null
 * @param {{archivo?:string, hoja?:string}} meta
 * @returns {{rows: object[], audit: object}}
 */
export function parseOrders(aoaRaw, aoaText, meta = {}) {
  const h = findHeader(aoaRaw);
  if (h < 0) {
    throw new Error('No se reconoce el formato: no hay una fila de encabezados con columnas del export de pedidos de Falabella Seller Center (por ejemplo «SKU del vendedor», «Fecha de creacion», «Estado»).');
  }
  const header = aoaRaw[h].map((x) => (x === null || x === undefined ? '' : String(x)));
  const idx = {};
  const reconocidas = [];
  const usados = new Set();
  for (const [campo, alias] of Object.entries(COLS)) {
    for (let c = 0; c < header.length; c++) {
      if (usados.has(c)) continue;
      if (alias.includes(normHeader(header[c]))) { idx[campo] = c; usados.add(c); reconocidas.push({ campo, columna: header[c] }); break; }
    }
  }
  const faltan = REQUIRED.filter((c) => idx[c] === undefined);
  if (idx.precioPagado === undefined && idx.precioUnitario === undefined) faltan.push('precioPagado');
  if (faltan.length) {
    throw new Error(`Al archivo le faltan columnas obligatorias: ${faltan.map((c) => CAMPO_LABEL[c] || c).join(', ')}.`);
  }
  const noUsadas = [], personales = [];
  header.forEach((name, c) => {
    if (usados.has(c) || !name.trim() || name === '[object Object]') return;
    (PERSONAL.test(normHeader(name)) ? personales : noUsadas).push(name);
  });

  const audit = {
    archivo: meta.archivo || '', hoja: meta.hoja || '', filaEncabezado: h + 1,
    filasLeidas: 0, filasValidas: 0, filasVacias: 0,
    columnas: { total: header.filter((x) => x.trim()).length, reconocidas, faltantesOpcionales: Object.keys(COLS).filter((c) => idx[c] === undefined && !REQUIRED.includes(c)).map((c) => CAMPO_LABEL[c]), noUsadas, personales },
    descartadas: { sinSku: 0, sinFecha: 0, sinPrecio: 0 },
    duplicadosItemId: 0, itemIdsDuplicados: [],
    advertencias: [],
  };

  const rows = [];
  const seen = new Set();
  const get = (r, rt, campo) => (idx[campo] === undefined ? null : r[idx[campo]]);
  for (let i = h + 1; i < aoaRaw.length; i++) {
    const r = aoaRaw[i] || [];
    const rt = (aoaText && aoaText[i]) || [];
    if (!r.some((x) => !isBlank(x))) { audit.filasVacias++; continue; }
    audit.filasLeidas++;
    const txt = (campo) => (idx[campo] === undefined ? '' : asText(r[idx[campo]], rt[idx[campo]]));
    const sku = txt('sku');
    if (!sku) { audit.descartadas.sinSku++; continue; }
    const f = parseDateTime(get(r, rt, 'fecha'));
    if (!f) { audit.descartadas.sinFecha++; continue; }
    const pu = parseNumber(get(r, rt, 'precioUnitario'));
    let pp = parseNumber(get(r, rt, 'precioPagado'));
    const desc = parseNumber(get(r, rt, 'descuento')) || 0;
    if (pp === null && pu !== null) pp = pu - desc;
    if (pp === null) { audit.descartadas.sinPrecio++; continue; }
    const itemId = txt('itemId');
    if (itemId) {
      if (seen.has(itemId)) { audit.duplicadosItemId++; if (audit.itemIdsDuplicados.length < 50) audit.itemIdsDuplicados.push(itemId); continue; }
      seen.add(itemId);
    }
    const estadoRaw = String(get(r, rt, 'estado') ?? '').trim();
    const motivoRaw = String(get(r, rt, 'motivo') ?? '').trim();
    const mi = motivoRaw ? motivoInfo(motivoRaw) : null;
    const lim = parseDateTime(get(r, rt, 'fechaLimite'));
    const qty = parseNumber(get(r, rt, 'cantidad'));
    rows.push({
      id: itemId || `${meta.archivo || 'f'}#${i + 1}`,
      sku,
      skuF: txt('skuFala'),
      prod: String(get(r, rt, 'producto') ?? '').trim() || 'Sin nombre',
      vari: String(get(r, rt, 'variacion') ?? '').trim(),
      dn: f.dn, hr: f.hour, mi: f.minute,
      ord: txt('ordenId') || txt('orden'),
      nord: txt('orden'),
      canal: canalDe(get(r, rt, 'origen')),
      mod: modeloDe(get(r, rt, 'modelo'), get(r, rt, 'tipoFulfillment')),
      mda: modalidadDe(get(r, rt, 'modalidad')),
      est: estadoRaw || 'Sin estado',
      eg: estadoGrupo(estadoRaw),
      mot: motivoRaw,
      motL: mi ? mi.label : '',
      mg: mi ? mi.grupo : '',
      pu: pu ?? pp,
      pp,
      desc,
      env: parseNumber(get(r, rt, 'costoEnvio')) || 0,
      op: String(get(r, rt, 'operador') ?? '').trim(),
      reg: regionDe(get(r, rt, 'region')),
      com: comunaDe(get(r, rt, 'comuna')),
      doc: String(get(r, rt, 'documento') ?? '').trim(),
      mon: String(get(r, rt, 'moneda') ?? '').trim(),
      lim: lim ? lim.dn : null,
      q: qty && qty > 0 ? qty : 1,
    });
  }
  audit.filasValidas = rows.length;
  Object.assign(audit, summarize(rows));
  if (audit.duplicadosItemId) audit.advertencias.push(`${audit.duplicadosItemId} líneas repetidas (mismo Item id) se omitieron.`);
  const desc = audit.descartadas;
  if (desc.sinSku + desc.sinFecha + desc.sinPrecio) audit.advertencias.push(`Se descartaron ${desc.sinSku} filas sin SKU, ${desc.sinFecha} sin fecha legible y ${desc.sinPrecio} sin precio.`);
  if (audit.monedas.length > 1) audit.advertencias.push(`El archivo mezcla monedas (${audit.monedas.join(', ')}); los montos se suman sin convertir.`);
  if (audit.estadosOtros.length) audit.advertencias.push(`Estados no reconocidos (no se suman a la venta neta): ${audit.estadosOtros.join(', ')}.`);
  if (idx.cantidad === undefined) audit.notaUnidades = 'El archivo no trae columna de cantidad: cada línea (Item id) es una unidad.';
  return { rows, audit };
}

// Resumen reutilizable (también tras combinar archivos).
export function summarize(rows) {
  const count = (f) => { const m = {}; for (const r of rows) { const k = f(r); m[k] = (m[k] || 0) + 1; } return m; };
  const money = (f) => { const m = {}; for (const r of rows) { const k = f(r); m[k] = (m[k] || 0) + r.pp; } return m; };
  let min = Infinity, max = -Infinity;
  for (const r of rows) { if (r.dn < min) min = r.dn; if (r.dn > max) max = r.dn; }
  const firstDay = rows.filter((r) => r.dn === min);
  const lastDay = rows.filter((r) => r.dn === max);
  const minHr = firstDay.length ? Math.min(...firstDay.map((r) => r.hr * 60 + r.mi)) : 0;
  const maxHr = lastDay.length ? Math.max(...lastDay.map((r) => r.hr * 60 + r.mi)) : 0;
  const skus = new Set(rows.map((r) => r.sku));
  const ords = new Map();
  for (const r of rows) ords.set(r.ord, (ords.get(r.ord) || 0) + 1);
  const estadosOtros = [...new Set(rows.filter((r) => r.eg === 'otro').map((r) => r.est))];
  return {
    rango: rows.length ? { desde: min, hasta: max, desdeKey: dayKey(min), hastaKey: dayKey(max), dias: max - min + 1, primeraHora: minHr, ultimaHora: maxHr } : null,
    skus: skus.size,
    skuConCero: [...skus].filter((s) => /^0/.test(s)).length,
    ordenes: ords.size,
    ordenesMultilinea: [...ords.values()].filter((n) => n > 1).length,
    conteos: {
      estado: count((r) => r.est), grupoEstado: count((r) => r.eg), canal: count((r) => r.canal), modelo: count((r) => r.mod),
      modalidad: count((r) => r.mda), motivo: count((r) => r.mot || '(vacío)'), operador: count((r) => r.op || '(vacío)'),
    },
    montos: { estado: money((r) => r.est), canal: money((r) => r.canal) },
    totales: {
      lineas: rows.length,
      unidades: rows.reduce((a, r) => a + r.q, 0),
      precioPagado: rows.reduce((a, r) => a + r.pp, 0),
      precioUnitario: rows.reduce((a, r) => a + r.pu, 0),
      descuento: rows.reduce((a, r) => a + r.desc, 0),
      costoEnvio: rows.reduce((a, r) => a + r.env, 0),
    },
    monedas: [...new Set(rows.map((r) => r.mon).filter(Boolean))],
    estadosOtros,
  };
}

// Combina archivos: por Item id gana la versión del archivo cargado después (estado más reciente).
export function mergeRows(prev, next) {
  const byId = new Map();
  for (const r of prev) byId.set(r.id, r);
  let reemplazadas = 0;
  for (const r of next) { if (byId.has(r.id)) reemplazadas++; byId.set(r.id, r); }
  return { rows: [...byId.values()], reemplazadas };
}

// Resumen compacto de la auditoría de un archivo (se guarda uno por archivo cargado).
export function fileSummary(nombre, a) {
  return {
    nombre, hoja: a.hoja || '', filaEncabezado: a.filaEncabezado ?? null,
    filasLeidas: a.filasLeidas || 0, filasValidas: a.filasValidas || 0, filasVacias: a.filasVacias || 0, duplicadosItemId: a.duplicadosItemId || 0,
    descartadas: { sinSku: a.descartadas?.sinSku || 0, sinFecha: a.descartadas?.sinFecha || 0, sinPrecio: a.descartadas?.sinPrecio || 0 },
    rango: a.rango ? { desde: a.rango.desde, hasta: a.rango.hasta, primeraHora: a.rango.primeraHora, ultimaHora: a.rango.ultimaHora } : null,
    lineas: a.totales?.lineas ?? a.filasValidas ?? 0, precioPagado: a.totales?.precioPagado ?? null,
    advertencias: a.advertencias || [],
  };
}

/**
 * Auditoría de varios archivos combinados: totales y conteos sobre las líneas finales (cada Item id una vez),
 * controles de lectura sumados por archivo y cuántas líneas se repetían entre archivos.
 * @param {ReturnType<typeof fileSummary>[]} porArchivo  en el orden en que se combinaron (el último gana)
 * @param {object[]} rows  líneas combinadas
 * @param {object} ultima  auditoría completa del último archivo leído (columnas y notas)
 */
export function combinedAudit(porArchivo, rows, ultima = {}) {
  const sum = (f) => porArchivo.reduce((a, x) => a + (f(x) || 0), 0);
  const s = summarize(rows);
  const lineasArchivos = sum((x) => x.filasValidas);
  const advertencias = porArchivo.flatMap((x) => (x.advertencias || []).map((w) => `${x.nombre}: ${w}`));
  if (s.monedas.length > 1) advertencias.push(`Los archivos mezclan monedas (${s.monedas.join(', ')}); los montos se suman sin convertir.`);
  return {
    ...s,
    archivo: porArchivo.map((x) => x.nombre).join(' + '),
    hoja: [...new Set(porArchivo.map((x) => x.hoja).filter(Boolean))].join(', '),
    filaEncabezado: [...new Set(porArchivo.map((x) => x.filaEncabezado).filter((x) => x !== null))].join(', '),
    filasLeidas: sum((x) => x.filasLeidas), filasValidas: lineasArchivos, filasVacias: sum((x) => x.filasVacias),
    duplicadosItemId: sum((x) => x.duplicadosItemId),
    descartadas: { sinSku: sum((x) => x.descartadas.sinSku), sinFecha: sum((x) => x.descartadas.sinFecha), sinPrecio: sum((x) => x.descartadas.sinPrecio) },
    columnas: ultima.columnas || { total: 0, reconocidas: [], faltantesOpcionales: [], noUsadas: [], personales: [] },
    notaUnidades: ultima.notaUnidades,
    advertencias,
    porArchivo,
    combinacion: { archivos: porArchivo.length, lineasArchivos, repetidas: lineasArchivos - rows.length, total: rows.length },
  };
}

// Lector de hojas con SheetJS (se pasa la librería para no acoplar el motor a ella).
export function sheetToMatrices(XLSX, wb, preferName) {
  const name = preferName && wb.SheetNames.includes(preferName) ? preferName : pickSheet(XLSX, wb);
  const ws = wb.Sheets[name];
  const raw = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null, blankrows: false });
  const text = XLSX.utils.sheet_to_json(ws, { header: 1, raw: false, defval: null, blankrows: false });
  return { name, raw, text };
}

function pickSheet(XLSX, wb) {
  // La hoja con más columnas reconocidas en sus primeras filas.
  let best = wb.SheetNames[0], bestHits = -1;
  for (const n of wb.SheetNames) {
    const aoa = XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: null, sheetRows: 25 });
    let hits = 0;
    for (const row of aoa) for (const c of row || []) for (const alias of Object.values(COLS)) if (alias.includes(normHeader(c))) hits++;
    if (hits > bestHits) { best = n; bestHits = hits; }
  }
  return best;
}
