# Mimbral Falabella Intelligence

Aplicación web para analizar los pedidos de **Falabella y Sodimac** (export de pedidos de Falabella Seller Center) y decidir qué productos trabajar, por qué y con qué acción.

**Usar en línea:** https://catalinasaavedrag1.github.io/mimbral-falabella-intelligence/

## Cómo se usa

1. Descarga el export de pedidos desde Falabella Seller Center (Excel `.xlsx`; también acepta `.xls` y `.csv`).
2. Abre la aplicación y, en **Carga de datos**, arrastra uno o varios archivos (por ejemplo, un export por mes). Puedes **reemplazar** los datos o **agregarlos** a los anteriores. Una línea (`Item id`) que esté en más de un archivo se cuenta una vez, con el estado del archivo más reciente; si entre los archivos faltan días, la app lo avisa y no los lee como días sin ventas.
3. Revisa **Auditoría y conciliación**: líneas leídas, totales por estado y columnas descartadas.
4. Trabaja desde el **Centro de decisiones** (qué hacer hoy) y el **Plan de acción** (responsable, estado y seguimiento).
5. Opcional: en *Carga de datos › Centro de datos* suma inventario, costos, competencia, visitas o publicidad para pasar de candidatos a acciones respaldadas.

**Privacidad.** La página no contiene datos. El Excel se procesa y se guarda sólo en el navegador de quien lo carga (IndexedDB): no se envía a ningún servidor. Al leerlo se descartan nombres, RUT, direcciones, teléfonos, correos y códigos de seguimiento de los clientes. Para borrar los datos: *Carga de datos › Borrar datos de este navegador*.

Funciona en computador, tableta y teléfono: en pantallas angostas el menú y los filtros se pliegan y las tablas se desplazan.

## Módulos

| Grupo | Módulo | Qué responde |
|---|---|---|
| Decisiones | Centro de decisiones | Qué SKU trabajar hoy, por pregunta de negocio, con prioridad, nivel de respaldo y confianza |
| | Plan de acción | Tareas por SKU con responsable, estado, comentarios, fechas, descarte con motivo y seguimiento a 7, 14 y 30 días |
| Ventas y demanda | Evolución de ventas | Venta diaria, horizontes de 3 a 90 días y tendencia por categoría, canal o modelo |
| | Inteligencia por producto | Desempeño de cada SKU, ABC-XYZ, portafolio, precio, canales y recomendaciones |
| | Demanda y tendencias | 11 tendencias (crecimiento acelerado, caída abrupta, emergente…) con su razón |
| | Pronóstico de demanda | 7, 14 y 30 días con rango, confianza y validación de métodos |
| | Recuperación de ventas | Qué dejó de vender o cayó, con causa confirmada o hipótesis |
| Surtido y canales | Categorías | Resumen, matriz ABC-XYZ, Pareto y venta cruzada |
| | Falabella vs. Sodimac | Brechas de demanda, ventas en un solo canal y diferencias de precio |
| | Análisis geográfico | Venta, crecimiento y cancelación por región; los SKU de cada región |
| Operación | Optimización FBF | Estrategia A–I por SKU y simulador con propuesta de envío exportable |
| | Logística y modalidades | Modelo y modalidad de entrega, regiones, operadores y comparación antes/después de cambios logísticos |
| | Cancelaciones y devoluciones | Qué controla Mimbral y qué requiere investigación, por SKU y por motivo |
| Precio y rentabilidad | Precios y competitividad | Precio mínimo rentable, margen, competencia y precio sugerido (nunca bajo el mínimo) |
| | Publicidad y posicionamiento | ROAS, conversión y posición; sin datos, sólo candidatos a auditar |
| | Rentabilidad | Margen por SKU, canal, modelo y categoría (requiere costos) |
| Datos | Carga de datos y configuración | Pedidos, auditoría, centro de datos (17 fuentes), reglas y pesos, reglas por categoría y fórmulas |

Cada tabla se puede ordenar, buscar, elegir columnas, seleccionar filas, copiar SKU (uno o en masa) y exportar a Excel. Cualquier SKU abre su ficha lateral con resumen comercial, evolución, pronóstico y recomendaciones.

## Formato esperado

Columnas obligatorias: `SKU del vendedor`, `Fecha de creacion`, `Estado`, `Producto` y `Precio pagado` (o `Precio unitario`).
Recomendadas: `Item id`, `Origen del pedido`, `Tipo de envio`, `Tipo de proveedor de envio`, `Cupon/Descuentos`, `Motivo de cancelacion`, `Orden id`, `SKU de Falabella`, `Region/Departamento de envio`, `Comuna/Distrito/Localidad de envio`.
Los encabezados se reconocen sin importar mayúsculas ni tildes, y la fila de encabezados puede no ser la primera.

## Centro de datos (opcional)

17 fuentes cruzadas por `SKU del vendedor` (o `SKU de Falabella`): maestro de productos, categorías, stock SAP, stock FBF, tránsito, histórico de inventario, compras futuras, costos, comisiones, tarifas FBF, precios propios, competencia, publicaciones, visitas, publicidad, dimensiones y calendario comercial. Cada una tiene plantilla descargable y vigencia. Si las columnas de un archivo no se reconocen, se eligen a mano y el mapeo queda guardado.

## Fórmulas, reglas y limitaciones

Ver [FORMULAS.md](FORMULAS.md). Todas las recomendaciones muestran los datos usados, la regla, lo que falta, la confianza y si es una acción respaldada por datos, un candidato para evaluación o información insuficiente.

## Desarrollo

```sh
npm install
npm run build      # dist/web/index.html (sin datos) y, si hay un Excel en data/, dist/mimbral-falabella-intelligence.html con los datos incrustados
npm test           # pruebas del motor (incluye conciliación con el Excel de data/ si existe)
PLAYWRIGHT_MODULE=/ruta/playwright-core/index.mjs npm run test:ui   # punta a punta en Chromium: 17 módulos y 4 anchos
# MFI_FIXTURE=1 fuerza el Excel sintético; MFI_URL=https://… prueba la página publicada
npm run publicar   # compila y publica docs/index.html en GitHub Pages
```

- `src/engine/`: motor sin dependencias (lectura, series diarias, tendencias, pronóstico, FBF, precios, rentabilidad, publicidad, puntajes, plan). Corre igual en Node y en el navegador.
- `src/web/`: interfaz (HTML, CSS y JavaScript sin framework). `esbuild` la empaqueta en un solo `index.html` junto con SheetJS.
- `data/` y `dist/` no se suben al repositorio: contienen datos comerciales.
