// Datos sintéticos con el mismo formato del export de pedidos de Falabella Seller Center.
// No contienen datos reales de clientes: nombres, RUT y direcciones son ficticios.
export const HEADER = ['Item id', 'SKU del vendedor', 'SKU de Falabella', 'Fecha de creacion', 'N° orden', 'Orden id', 'Origen del pedido', 'Moneda', 'Documento requerido',
  'Nombre del cliente', 'Email del cliente', 'N° Documento del cliente', 'Direccion de envio', 'Telefono de envio', 'Provincia/Municipio/Ciudad de envio', 'Comuna/Distrito/Localidad de envio',
  'Region/Departamento de envio', 'Metodo de pago', 'Precio pagado', 'Precio unitario', 'Costo de envio', 'Cupon/Descuentos', 'Impuesto', 'Producto', 'Variacion', 'Operador Logistico',
  'Tipo de envio', 'Tipo de proveedor de envio', 'Codigo de seguimiento', 'Fecha limite de despacho', 'Estado', 'Tipo de Fulfillment', 'Motivo de cancelacion'];

const MES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const fecha = (d, h = 12) => { const x = new Date(Date.UTC(2026, 10, 1 + d)); return `${MES[x.getUTCMonth()]} ${x.getUTCDate()}, ${x.getUTCFullYear()} ${String(h).padStart(2, '0')}:15`; };
const money = (n) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

let item = 1000, orden = 5000;
function line({ sku, skuF, prod, d, canal = 'F', fbf = false, mda = 'Regular', estado = 'Entregadas', pu = 10000, cup = 0, motivo = '', ord }) {
  return [String(item++), sku, skuF, fecha(d), String(ord ?? orden++), String(ord ?? orden), canal === 'S' ? 'marketplace.sodimac.falabella.com' : 'marketplace.falabella.com', 'CLP', 'BOLETA',
    'Cliente Ficticio', '', '11111111-1', 'Calle Falsa 123', '', 'SANTIAGO', 'LAS CONDES', canal === 'S' ? 'REGION METROPOLITANA' : 'METROPOLITANA DE SANTIAGO', 'Tarjeta de Crédito',
    money(pu - cup), money(pu), money(3990), money(cup), '0.00', prod, '', fbf ? 'home delivery corp' : 'blueexpress',
    fbf ? 'Fulfillment by Falabella' : 'Dropshipping', mda, '123', fecha(d + 2, 22), estado, fbf ? 'Fulfilled by Falabella' : 'Fulfilled by Seller', motivo];
}

// Período: día 0 = 01-nov … día 27 = 28-nov. Con ventana 7: actual 22–28 nov, anterior 15–21 nov.
export function buildFixture() {
  const rows = [];
  // A: SKU con cero inicial, vende sólo Dropshipping en ambos períodos (candidato FBF), crece.
  for (let d = 14; d <= 27; d++) rows.push(line({ sku: '012345678', skuF: '900001', prod: 'Piscina inflable ficticia', d, canal: d % 2 ? 'S' : 'F', pu: 20000 }));
  for (let d = 22; d <= 27; d++) rows.push(line({ sku: '012345678', skuF: '900001', prod: 'Piscina inflable ficticia', d, canal: 'S', pu: 20000 }));
  // B: dejó de vender: 5 u. en el período anterior, 0 en el actual.
  for (let d = 15; d <= 19; d++) rows.push(line({ sku: '222', skuF: '900002', prod: 'Malla raschel ficticia', d, pu: 15000 }));
  // C: FBF que cae (4 → 1) mientras Dropshipping sigue vendiendo.
  for (const d of [15, 16, 17, 18]) rows.push(line({ sku: '333', skuF: '900003', prod: 'Esmalte al agua ficticio', d, fbf: true, mda: 'Next Day', pu: 30000 }));
  rows.push(line({ sku: '333', skuF: '900003', prod: 'Esmalte al agua ficticio', d: 23, fbf: true, mda: 'Same day', pu: 30000 }));
  for (const d of [22, 24, 26]) rows.push(line({ sku: '333', skuF: '900003', prod: 'Esmalte al agua ficticio', d, pu: 30000 }));
  // D: cancelaciones (sin stock y atraso), una devolución y un pendiente; dos unidades en la misma orden.
  rows.push(line({ sku: '444', skuF: '900004', prod: 'Cooler ficticio 20 litros', d: 20, estado: 'Canceladas', motivo: 'Out of stock', pu: 25000 }));
  rows.push(line({ sku: '444', skuF: '900004', prod: 'Cooler ficticio 20 litros', d: 21, estado: 'Canceladas', motivo: 'Delayed delivery', pu: 25000 }));
  rows.push(line({ sku: '444', skuF: '900004', prod: 'Cooler ficticio 20 litros', d: 22, estado: 'Devoluciones', pu: 25000 }));
  rows.push(line({ sku: '444', skuF: '900004', prod: 'Cooler ficticio 20 litros', d: 25, estado: 'Pendientes', mda: 'Click & Collect', pu: 25000, cup: 5000, ord: 7777 }));
  rows.push(line({ sku: '444', skuF: '900004', prod: 'Cooler ficticio 20 litros', d: 25, estado: 'Enviados', mda: 'Click & Collect', pu: 25000, cup: 5000, ord: 7777 }));
  // E: sólo Falabella con precio distinto en Sodimac.
  for (let d = 10; d <= 16; d++) rows.push(line({ sku: '555', skuF: '900005', prod: 'Parrilla ficticia', d, canal: 'F', pu: 50000 }));
  rows.push(line({ sku: '555', skuF: '900005', prod: 'Parrilla ficticia', d: 12, canal: 'S', pu: 60000 }));
  // Línea duplicada exacta (mismo Item id) que debe omitirse.
  const dup = [...rows[0]];
  rows.push(dup);
  return [HEADER, ...rows];
}
