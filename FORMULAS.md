# Fórmulas, reglas y limitaciones

Todo se calcula en el navegador a partir del Excel cargado. Ningún indicador se escribe a mano.

## Lectura

- **Unidad**: cada línea del export es una unidad (cada `Item id` es único; el export no trae cantidad). Si un archivo trae `Cantidad`, se usa.
- **Duplicados**: se omite una línea sólo si repite un `Item id` ya leído. Varias líneas de una misma orden son legítimas y se conservan.
- **SKU**: se leen como texto y conservan los ceros iniciales (también si la celda es numérica con formato `000000000`).
- **Venta $** = Σ `Precio pagado` (= `Precio unitario` − `Cupon/Descuentos`). El `Costo de envio` no se suma.
- **Canal**: `Origen del pedido` contiene «sodimac» → Sodimac; «falabella» → Falabella.
- **Modelo logístico**: `Tipo de envio` (Dropshipping / Fulfillment by Falabella), validado con `Tipo de Fulfillment`.
- **Modalidad de entrega**: `Tipo de proveedor de envio` (Regular, Click & Collect, Next Day, Same day). Es una dimensión independiente del modelo logístico.
- **Estados**: Entregadas → entregada; Enviados, Listo para despachar y Pendientes → en proceso; Canceladas → cancelada; Devoluciones → devolución. Un estado desconocido se informa y no se suma.
- **Base de venta** (selector «Base»): venta neta = entregadas + en proceso (por defecto); sólo entregadas; bruta = todas las líneas.
- **Región**: se normaliza a las 16 regiones (el export las escribe de varias formas). Comuna: se agrupa por nombre.
- **Categoría**: el export no la trae. Se infiere por palabras clave del nombre del producto («inferida»); la corrección manual y el catálogo maestro tienen prioridad.

## Períodos

- **Rango**: fechas «desde» y «hasta» del filtro (por defecto, todo el archivo).
- **Comparación de N días**: período actual = N días que terminan en «hasta»; anterior = los N días previos. También se pueden elegir fechas personalizadas.
- **Variación** = (actual − anterior) / anterior. Si el período anterior no tiene ventas, no se calcula (no se inventa un porcentaje).
- **Cobertura del período anterior**: si parte del período anterior cae antes del primer día del archivo, se avisa y el puntaje de las oportunidades de tendencia se multiplica por 0,85.
- **Día atípico**: unidades del día > 2 × mediana diaria. Si el período anterior incluye días atípicos se avisa que las caídas pueden reflejar el fin de un peak.

## Indicadores

| Indicador | Fórmula |
|---|---|
| Venta diaria | unidades del rango / días del rango |
| Días sin ventas | «hasta» − fecha de la última venta (no equivale a días sin stock) |
| Participación FBF | unidades FBF / (unidades FBF + Dropshipping) |
| Precio unitario promedio | Σ(precio unitario × unidades) / unidades |
| Variación de precio | último precio unitario del rango vs el primero |
| Tasa de cancelación | unidades canceladas / (vendidas + canceladas) |
| Valor cancelado | Σ precio pagado de líneas «Canceladas» (venta no concretada, no pérdida contable) |
| ABC | A = SKU del primer 80 % acumulado de la venta; B = hasta 95 %; C = resto |
| Ticket promedio | venta / órdenes distintas |

## Reglas (umbrales editables en *Carga de datos › Parámetros*)

**FBF** (una clase por SKU): *comenzar* = 0 u. FBF y ≥ 8 u. Dropshipping; *evaluar reposición* = unidades FBF caen ≥ 50 % entre períodos (con ≥ 2 u. antes) o ≥ 7 días sin ventas FBF mientras Dropshipping vende; *aumentar* = FBF < 40 % de las unidades con ≥ 8 u. Dropshipping; *baja rotación* = < 0,1 u./día por FBF; *mantener en Dropshipping* = sin FBF y demanda bajo el umbral; *mantener en FBF* = resto. Sin inventario FBF todas requieren validación. Con inventario: cobertura = stock FBF / venta diaria; sugerido = venta diaria × 30 − stock FBF, con tope en stock SAP.

**Recuperación**: *dejó de vender* = ≥ 3 u. antes y 0 ahora; *disminuyó* = variación de unidades ≤ −30 %; *caída FBF / Dropshipping* = la misma regla por modelo; *aumentó* = ≥ +30 % y al menos 2 u. más; *demanda emergente* = 0 antes y ≥ 3 ahora. La acción sólo cita evidencia del archivo (cancelaciones por falta de stock, cambio de precio ≥ 5 %, ventas que siguen en el otro canal o modelo); si no hay evidencia dice «causa no determinada».

**Canales**: *mayor demanda* = un canal concentra ≥ 75 % de las unidades (≥ 6 u.); *sólo en un canal* = ≥ 4 u. y 0 en el otro (no implica que no esté publicado); *diferencia de precio* ≥ 5 %; *tendencias opuestas* = uno sube ≥ 30 % y el otro baja ≥ 30 %.

**Cancelaciones**: motivos reales agrupados en falta de stock, atrasos, precio (incluye descuento no aplicado y cuotas), cliente, problemas de entrega y otros. Las devoluciones no traen motivo.

## Prioridad

Puntaje 0–100 por SKU = caída de venta $ (hasta 30, relativa al percentil 90 del archivo) + demanda histórica (20, percentil de venta) + tendencia (10) + valor cancelado (15, P90) + brecha entre canales o de precio (10) + oportunidad FBF (10); multiplicado por la calidad del dato: 1,0 con ≥ 10 u. y ≥ 3 días con venta, 0,85 con 5–9 u., 0,7 con menos. Prioridad alta ≥ 45, media ≥ 25. La ficha muestra el desglose de cada SKU.

**Confirmada** = el hecho está en el Excel (cancelación por falta de stock, diferencia de precio, alza de ventas). **Por validar** = depende de datos que el Excel no trae (inventario, publicación, dimensiones, costos).

## Limitaciones del export

- No trae inventario, visitas, conversión, costos, imágenes ni motivo de devolución.
- Que un producto no venda en un canal o por FBF no prueba que no esté publicado o sin stock.
- No se puede afirmar que una modalidad aumente la conversión: no hay visitas ni experimentos.
- El primer y el último día del export pueden estar incompletos (la auditoría muestra la hora del primer y último pedido).

## Validación hecha con el export del 17-12-2026

6.091 líneas, 848 SKU (349 con cero inicial), 20-nov a 16-dic. La venta neta ($180.768.060, 5.557 u.) coincide con la suma del Excel por estado (entregadas $140.164.645 + pendientes $20.393.332 + enviados $19.660.733 + listos $549.350), igual que las sumas por SKU, canal, modelo, modalidad y categoría. Las pruebas automáticas (`npm test` y `npm run test:ui`) repiten esta conciliación con cada archivo de `data/`.
