# Fórmulas, reglas y limitaciones

Todo se calcula en el navegador a partir del Excel cargado y de los archivos complementarios. Ningún indicador se escribe a mano. Los umbrales son valores de partida editables en *Carga de datos › Reglas y pesos* (globales) y *› Reglas por categoría*; aquí se citan sus valores iniciales.

## 1. Lectura del export

- **Unidad**: cada línea es una unidad (cada `Item id` es único; el export no trae cantidad). Si un archivo trae `Cantidad`, se usa.
- **Duplicados**: se omite una línea sólo si repite un `Item id` ya leído. Varias líneas de una misma orden son legítimas.
- **Varios archivos**: se pueden cargar varios exports a la vez (o agregarlos a los datos actuales). Se combinan por `Item id`: una línea que está en más de un archivo se cuenta una vez, con la versión del archivo más reciente (se procesan del más antiguo al más nuevo según su fecha de modificación). Un archivo que no es un export de pedidos se informa y no detiene a los demás. La auditoría muestra cada archivo, las líneas repetidas entre archivos y concilia sobre las líneas combinadas.
- **SKU**: se leen como texto y conservan los ceros iniciales (también con celdas numéricas con formato `000000000`).
- **Venta $** = Σ `Precio pagado` (= `Precio unitario` − `Cupon/Descuentos`). El `Costo de envio` no se suma.
- **Canal**: `Origen del pedido` contiene «sodimac» → Sodimac; si no, Falabella.
- **Modelo logístico**: `Tipo de envio` (Dropshipping / Fulfillment by Falabella), validado con `Tipo de Fulfillment`.
- **Modalidad de entrega**: `Tipo de proveedor de envio` (Regular, Click & Collect, Next Day, Same Day). Es independiente del modelo logístico.
- **Estados**: Entregadas → entregada; Enviados, Listo para despachar y Pendientes → en proceso; Canceladas; Devoluciones. Un estado desconocido se informa y no se suma.
- **Base de venta**: neta = entregadas + en proceso (por defecto); sólo entregadas; bruta = todas.
- **Región**: normalizada a las 16 regiones. **Categoría**: el export no la trae; se infiere por palabras clave del nombre. La corrección manual y el maestro de productos o de categorías tienen prioridad.
- **Datos personales**: nombre, RUT, dirección, teléfono, correo y código de seguimiento se descartan al leer; no se guardan ni se muestran.

## 2. Serie diaria y días válidos

Por SKU y para el total se arma una serie diaria (unidades, venta, FBF, Dropshipping, Falabella, Sodimac, cancelaciones). Para medir demanda sólo se usan los **días válidos**:

| Se excluye | Regla |
|---|---|
| Día parcial | primer día de un archivo con el primer pedido después de las 06:00, o último día con el último pedido antes de las 20:00 (corte del export), salvo que otro archivo complete ese día |
| Día atípico | unidades del día > 2 × mediana diaria (peak); configurable |
| Evento | días del calendario comercial cargado |
| Sin archivo | días entre archivos que ningún export cubre (hueco): son días sin datos, no sin ventas. También se descuentan de los días con datos de cada período comparado |
| Quiebre (por SKU) | cancelación por falta de stock sin ventas ese día, o stock 0 en el histórico de inventario: **no se lee como baja demanda** |

Las variaciones se calculan sobre la **venta diaria promedio de los días válidos** de cada período, para que un período con menos días comparables no se castigue.

## 3. Motor de tendencias

- **Horizontes**: 3, 7, 14, 21, 30, 60 y 90 días; período actual = los N días que terminan en el último día, anterior = los N previos. Se muestran sólo los que el archivo permite; un horizonte es comparable si ambos períodos tienen ≥ 40 % de días válidos (mín. 2). Si no, se explica por qué.
- **Variación** = (ritmo actual − ritmo anterior) / ritmo anterior. Sin ventas antes no se calcula un porcentaje.
- **Materialidad**: un cambio cuenta si alguno de los períodos tiene ≥ 4 u. y la diferencia es ≥ 3 u. (evita «1 → 2 = +100 %»).

| Tendencia | Regla (valores iniciales) |
|---|---|
| Sin ventas recientes | ≥ 7 días sin ventas y ≥ 3 u. en el histórico |
| Demanda emergente | ≤ 1 u. antes de la última semana (con ≥ 7 días de historia) y ≥ 3 u. en la última semana |
| Demanda insuficiente | < 5 u. o < 3 días con venta en el histórico |
| Caída abrupta | 7 días ≤ −60 % con volumen material |
| Decrecimiento sostenido | 7 días ≤ −25 % y las dos últimas semanas bajo el nivel de las dos anteriores (o 14 días material con ambas semanas bajo) |
| Recuperación | 7 días ≥ +25 % después de semanas en caída |
| Crecimiento acelerado | 7 días ≥ +60 %, ≥ 8 u. en la última semana y aceleración ≥ 20 pp sobre la semana previa |
| Crecimiento sostenido | 7 días ≥ +25 % sin caída a 14 días, o las dos últimas semanas sobre las dos anteriores |
| Desaceleración | 7 días ≤ −10 %, o crecimiento a 14 días que se frena > 30 pp |
| Demanda irregular | coef. de variación diario ≥ 1,5 y venta en < 35 % de los días |
| Estable | ninguna de las anteriores |

**Portafolio**: corto plazo = variación de 7 días; medio plazo = variación de 14 días (cuando son comparables).

## 4. Pronóstico de demanda (7, 14 y 30 días)

- **Patrón** (Syntetos-Boylan): ADI = días / días con venta; CV² = variabilidad del tamaño. Regular (ADI < 1,32 y CV² < 0,49), errática, intermitente o intermitente y errática.
- **Métodos**: promedio móvil 7 y 14 días, suavización exponencial simple, Holt amortiguado (con ≥ 21 días y ≥ 10 con venta) para demanda regular; Croston (SBA) para intermitente.
- **Validación (backtest)**: se pronostican los últimos 7 días válidos con el resto. Por familia se elige el método de menor WAPE (Σ|error| / Σ real) con ≥ 5 SKU evaluados.
- **Rango**: conservador y optimista = pronóstico × (1 ∓ error de validación del SKU), entre ±15 % y ±90 %.
- **Confianza**: Alta (error ≤ 30 % y ≥ 20 u.), Media (error ≤ 60 % y ≥ 8 u.), Baja, o Insuficiente (< 3 u. o < 7 días válidos).
- Con < 4 semanas válidas no se aplica estacionalidad por día de la semana. Un horizonte de 30 días mayor que la historia se avisa. Los eventos futuros del calendario se aplican sólo si traen factor esperado.

## 5. Optimización FBF (clases A–I)

| Clase | Sin inventario FBF (candidato) | Con inventario FBF (respaldada) |
|---|---|---|
| A Comenzar | 0 u. FBF, ≥ 8 u. Dropshipping, venta en ≥ 20 % de los días (o al alza) y sin caída | ídem con stock FBF 0 |
| B Aumentar | al alza y participación FBF < 40 % | cobertura < 30 días y al alza |
| C Reponer | ventas FBF caen ≥ 50 % (con ≥ 2 u. antes) o ≥ 7 días sin venta FBF mientras Dropshipping vende | cobertura < 14 días |
| D Mantener | sin señales de cambio | cobertura entre 14 y 60 días |
| E Reducir | desaceleración | cobertura > 60 días, o desacelera con cobertura > 30 |
| F Suspender reposición | caída persistente | caída y cobertura > 60 días |
| G Retiro | caída persistente larga y rotación < 0,1 u./día (nunca por una sola semana) | caída persistente y cobertura > 120 días, o stock sin ventas FBF |
| H Migrar a Dropshipping | rotación FBF < 0,1 u./día sin crecimiento (o voluminoso) | ídem y voluminoso o pesado |
| I Híbrida | participación FBF entre 30 % y 70 % con volumen en ambos modelos | ídem |

- **Demanda FBF/día** = máx.(ritmo FBF observado, pronóstico × participación FBF); para A, pronóstico × 50 % (supuesto editable).
- **Posición FBF** = stock disponible (o total − reservado) + tránsito. **Cobertura** = posición / demanda FBF diaria.
- **Objetivo** = demanda × (reposición 5 + frecuencia de envío 7 + seguridad 7 días). **Necesidad** = objetivo − posición.
- **Reserva Mimbral** = demanda Dropshipping × 14 días. **Asignable** = stock SAP − reserva. **Envío sugerido** = mín.(necesidad, asignable).
- **Simulador**: escenarios conservador / base / crecimiento / alta demanda (pronóstico ± su rango); con capacidad o presupuesto las unidades se asignan por puntaje de prioridad hasta agotarlos, y lo que no alcanza queda como «recorte». Retiro conveniente si mantener el exceso 60 días cuesta más que retirarlo (con tarifas).
- Sin inventario FBF ninguna clase es «respaldada». Faltantes informados: inventario FBF, stock SAP, dimensiones, costos, tarifas.

## 6. Recuperación de ventas

Segmentos (período actual vs anterior, 7 días por defecto): *dejó de vender* = ≥ 3 u. antes y 0 ahora; *disminuyó* = ≤ −30 %; *caída FBF / Dropshipping* = la misma regla por modelo; *aumentó* = ≥ +30 % y ≥ 2 u. más; *emergente* = 0 antes y ≥ 3 ahora.

**Causa**: *confirmada* sólo cuando el archivo la muestra (publicación inactiva en el archivo de publicaciones; cancelaciones por falta de stock). *Hipótesis* en el resto (cambio de precio ≥ 5 %, caída FBF mientras Dropshipping vende, el otro canal sí vende). Sin evidencia: «causa no determinada».

## 7. Categorías, ABC-XYZ, Pareto y venta cruzada

- **ABC**: A = SKU del primer 80 % acumulado de la venta; B hasta 95 %; C el resto.
- **XYZ** (con ≥ 14 días válidos): coeficiente de variación diario ≤ 1 → X, ≤ 2 → Y, mayor → Z. Cada celda ABC-XYZ trae una estrategia de inventario.
- **Pareto**: cuántos SKU explican el 80 % de la venta, y el peso del 1 %, 10 % y 20 % principal.
- **Venta cruzada**: pares de SKU en la misma orden (≥ 2 órdenes). Soporte = órdenes con el par / órdenes; confianza A→B = órdenes con el par / órdenes con A; lift = soporte / (soporte A × soporte B). Accesorio = precio ≤ 35 % del principal. Es asociación, no causalidad.

## 8. Canales, logística, geografía y cancelaciones

- **Falabella vs. Sodimac**: dominio de un canal ≥ 75 % de las unidades (≥ 6 u.); ventas sólo en un canal con ≥ 4 u. (no prueba que no esté publicado); diferencia de precio ≥ 5 %; tendencias opuestas ± 30 %.
- **Cambios logísticos (antes/después)**: SKU que empezó a vender por FBF tras ≥ 7 días sólo con Dropshipping. Se compara el ritmo diario de los 7 días previos y los 7 posteriores. Es «comparable» sólo si el precio varió < 5 % y no hay días atípicos; aun así no prueba causalidad.
- **Geografía**: venta, crecimiento, cancelación, participación de modalidades rápidas y concentración (HHI) por región; al elegir una región se ven sus SKU.
- **Cancelaciones**: motivo real del Excel agrupado en falta de stock, atrasos, precio, cliente, problemas de entrega y otros. **Controlable por Mimbral** = falta de stock, atrasos y precio. **Requiere investigación** = cliente, logística del operador, otros. Recurrente = ≥ 3 pedidos cancelados. Las devoluciones no traen motivo.

## 9. Precios, rentabilidad y publicidad

- **Margen de contribución** = (precio pagado − costo − comisión × precio − costo logístico − preparación) / precio. Alerta bajo 20 %; margen negativo = acción respaldada.
- **Precio mínimo rentable** = (costo + logística + preparación) / (1 − comisión − margen mínimo). **Nunca se sugiere un precio bajo este mínimo**: si la competencia está bajo él, la acción es «no bajar».
- **Competencia**: se informa una diferencia ≥ 5 %. Sin costos, la sugerencia es sólo candidata. El impacto se calcula a volumen constante (la elasticidad no se conoce).
- **Asociación precio-volumen**: cambio de precio ≥ 5 % y de unidades en la última semana; descriptivo, no causal.
- **Rentabilidad**: sólo con costos cargados; se informa qué falta (comisiones, tarifas FBF, publicidad). Costo de capital del inventario 1,5 % mensual sobre el costo.
- **Publicidad**: ROAS = ventas atribuidas / inversión (bajo 3 → revisar); ACOS = inversión / ventas; CPC; CTR. Sin datos de publicidad ni visitas, sólo se proponen **candidatos a auditar** (SKU que crecen). Medianas de visitas y conversión con ≥ 5 SKU.

## 10. Puntajes y prioridad

Cinco puntajes independientes (0–100), uno por eje. Cada componente vale 0–1 o «sin datos»:

| Eje | Componentes y pesos iniciales |
|---|---|
| Comercial | impacto 30, demanda 20, crecimiento 20, aceleración 10, rentabilidad 20 |
| FBF | demanda 25, crecimiento 20, concentración en Dropshipping 20, frecuencia 15, riesgo de quiebre 10, rentabilidad 10 |
| Inventario | riesgo de quiebre 40, sobrestock 35, decrecimiento 15, impacto 10 |
| Recuperación | ventas recuperables 40, decrecimiento 20, urgencia 15, demanda 25 |
| Operacional | valor cancelado 45, tasa de cancelación 30, devoluciones 25 |

- **Un dato faltante no vale cero**: puntaje = Σ(peso × componente) / Σ(pesos con datos) × √(fracción del peso con datos). Se informa qué faltó.
- Las referencias (P90 de impacto, caída, cancelaciones) salen del propio archivo.
- **Prioridad del SKU** = el mayor puntaje entre los ejes donde tiene recomendaciones. Alta ≥ 65, media ≥ 40.
- **Impacto sin duplicar**: por SKU se toma el mayor impacto entre sus recomendaciones, no la suma.
- **Confianza** va aparte de la prioridad: un SKU puede ser urgente y tener datos débiles.

## 11. Recomendaciones

Cada recomendación muestra los datos usados, la regla aplicada, los datos faltantes, qué validar, la confianza (Alta, Media o Baja) y su nivel:

- **Acción respaldada por datos**: el hecho está en los archivos (cancelación por falta de stock, cobertura con inventario cargado, margen con costos, diferencia de precio entre canales).
- **Candidato para evaluación**: depende de datos que no se cargaron (inventario, publicación, costos, visitas).
- **Información insuficiente**: demanda demasiado baja para concluir.

## 12. Plan de acción y seguimiento

- Una tarea por SKU y tipo de acción, con estado (pendiente, en revisión, ejecutada, pospuesta, descartada con motivo), responsable, comentario, fecha de ejecución y fecha de postergación. Se guarda en el navegador.
- **Seguimiento** a 7, 14 y 30 días desde la fecha de ejecución: variación del SKU (después vs antes) menos la variación del resto de su categoría en las mismas fechas. Mejoró si es ≥ +10 pp, empeoró si es ≤ −10 pp. Si el precio cambió ≥ 5 % se avisa. **No se atribuye causalidad.**

## 13. Centro de datos

17 fuentes opcionales cruzadas por `SKU del vendedor` (o `SKU de Falabella`): maestro de productos, categorías, stock SAP, stock FBF, tránsito, histórico de inventario, compras futuras, costos, comisiones, tarifas FBF, precios propios, competencia, publicaciones, visitas, publicidad, dimensiones y calendario comercial. Cada una tiene plantilla, vigencia (p. ej. 2 días para stock, 30 para costos) y aviso cuando vence. Si las columnas no se reconocen, se eligen a mano y el mapeo se guarda para la próxima carga.

## 14. Limitaciones del export

- No trae inventario, visitas, conversión, costos, imágenes ni motivo de devolución: lo que dependa de ellos es candidato hasta cargarlos.
- Que un producto no venda en un canal o por FBF no prueba que no esté publicado o sin stock.
- No se puede afirmar que una modalidad o una acción aumente la venta: no hay experimentos, sólo asociaciones.
- El primer y el último día del export suelen estar incompletos; se excluyen de las tendencias.
- Con menos de 30 días de historia, los horizontes de 30, 60 y 90 días no se calculan y el pronóstico a 30 días tiene menor confianza.

## 15. Validación con el export del 17-12-2026

6.091 líneas, 848 SKU (349 con cero inicial), 20-nov a 16-dic. La venta neta ($180.768.060, 5.557 u.) coincide con la suma del Excel por estado (entregadas $140.164.645 + pendientes $20.393.332 + enviados $19.660.733 + listos $549.350), igual que las sumas por SKU, canal, modelo, modalidad y categoría. `npm test` repite esta conciliación con cada archivo de `data/` y prueba las reglas con un Excel sintético; `npm run test:ui` recorre los 17 módulos en Chromium en 4 anchos de pantalla.
