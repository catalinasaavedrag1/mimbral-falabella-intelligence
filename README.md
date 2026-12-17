# Mimbral Falabella Intelligence

Aplicación web para analizar los pedidos de **Falabella y Sodimac** (export de pedidos de Falabella Seller Center) y decidir qué productos trabajar, por qué y con qué acción.

**Usar en línea:** https://catalinasaavedrag1.github.io/mimbral-falabella-intelligence/

## Cómo se usa

1. Descarga el export de pedidos desde Falabella Seller Center (Excel `.xlsx`; también acepta `.xls` y `.csv`).
2. Abre la aplicación y, en **Carga de datos**, arrastra el archivo. Puedes **reemplazar** los datos o **combinarlos** con los anteriores (por `Item id` gana el archivo más nuevo).
3. Revisa **Auditoría y conciliación**: líneas leídas, totales por estado y columnas descartadas.
4. Trabaja desde **Oportunidades comerciales**: una fila por SKU con su oportunidad principal, acción sugerida, prioridad y si está confirmada o por validar.

**Privacidad.** La página no contiene datos. El Excel se procesa y se guarda sólo en el navegador de quien lo carga (IndexedDB): no se envía a ningún servidor. Al leerlo se descartan nombres, RUT, direcciones, teléfonos, correos y códigos de seguimiento de los clientes. Para borrar los datos: *Carga de datos › Borrar datos de este navegador*.

## Módulos

| Módulo | Qué responde |
|---|---|
| Oportunidades comerciales | Qué SKU trabajar primero y qué hacer (filtros rápidos: Enviar a FBF, Reponer FBF, Recuperar ventas, Potenciar Falabella/Sodimac, Revisar stock, precio, publicación o problemas logísticos) |
| Análisis de productos | Desempeño de cada SKU, clase ABC, precio, canales, cancelaciones y días sin ventas |
| Fulfillment by Falabella | Qué evaluar enviar, aumentar, reponer, revisar o mantener en Dropshipping, con la razón |
| Recuperación de ventas | Qué dejó de vender, cayó, subió o emerge, comparando 7, 14, 20, 30 días o fechas personalizadas |
| Falabella vs. Sodimac | Brechas de demanda, ventas en un solo canal, diferencias de precio y tendencias opuestas |
| Categorías | Venta, crecimiento, participación FBF, cancelaciones y los SKU que explican cada categoría |
| Modalidades de entrega | Modelo logístico (Dropshipping / FBF) y modalidad (Regular, Click & Collect, Next Day, Same Day) por separado, su combinación, regiones, comunas y operadores |
| Cancelaciones y devoluciones | Valor no concretado por motivo real del Excel y por producto |
| Carga de datos | Pedidos, auditoría, archivos complementarios, parámetros, fórmulas y limitaciones |

Cada tabla se puede ordenar, buscar, seleccionar (varias filas), copiar SKU (uno o en masa) y exportar a Excel. Cualquier SKU abre su ficha lateral.

## Formato esperado

Columnas obligatorias: `SKU del vendedor`, `Fecha de creacion`, `Estado`, `Producto` y `Precio pagado` (o `Precio unitario`).
Recomendadas: `Item id`, `Origen del pedido`, `Tipo de envio`, `Tipo de proveedor de envio`, `Cupon/Descuentos`, `Motivo de cancelacion`, `Orden id`, `SKU de Falabella`, `Region/Departamento de envio`, `Comuna/Distrito/Localidad de envio`.
Los encabezados se reconocen sin importar mayúsculas ni tildes, y la fila de encabezados puede no ser la primera.

## Archivos complementarios (opcionales)

Se cruzan por `SKU del vendedor` (o `SKU de Falabella`): inventario SAP, inventario FBF, catálogo maestro, publicaciones activas e inactivas, precios de competencia, costos y márgenes, visitas y conversión, publicidad y ROAS, dimensiones y peso, comisiones y costos logísticos. Cada uno tiene su plantilla descargable en *Carga de datos › Archivos complementarios*.

## Fórmulas

Ver [FORMULAS.md](FORMULAS.md).

## Desarrollo

```sh
npm install
npm run build      # dist/web/index.html (sin datos) y, si hay un Excel en data/, dist/mimbral-falabella-intelligence.html con los datos incrustados
npm test           # pruebas del motor (incluye conciliación con el Excel de data/ si existe)
PLAYWRIGHT_MODULE=/ruta/playwright-core/index.mjs npm run test:ui   # prueba de punta a punta en Chromium
npm run publicar   # compila y publica docs/index.html en GitHub Pages
```

- `src/engine/`: motor sin dependencias (lectura, períodos, oportunidades, prioridad, reportes). Corre igual en Node y en el navegador.
- `src/web/`: interfaz (HTML, CSS y JavaScript sin framework). `esbuild` la empaqueta en un solo `index.html` junto con SheetJS.
- `data/` y `dist/` no se suben al repositorio: contienen datos comerciales.
