# Integración con el backend

El frontend consume una capa de servicios (`src/services/index.js`). Con `VITE_API_MODE=mock` esa capa es un backend simulado; con `VITE_API_MODE=http` usa la API real. Estado de la conexión con el backend real (`VITE_API_MODE=http`):

| Módulo del frontend | API (`api.…`) | Estado |
| --- | --- | --- |
| Acceso, invitaciones y recuperación | `auth` | Conectado |
| Usuarios | `users` | Conectado (`services/http/modules/users.js`) |
| Productos y categorías | `products`, `categories` | Conectado (`services/http/modules/catalog.js`) |
| Stock (listado, movimientos, producción, ajustes) | `stock` | Conectado (`services/http/modules/stock.js`) |
| Costos (parámetros y estimaciones) | `costSettings`, `estimates` | Conectado (`services/http/modules/costs.js`) |
| Ventas, anulaciones y devoluciones | `sales` | Conectado (`services/http/modules/sales.js`) |
| Gastos | `expenses` | Conectado (`services/http/modules/expenses.js`) |
| Resumen (dashboard) | `reports` | Conectado (`services/http/modules/reports.js`) |

**Todos los módulos de la interfaz ya usan el backend real.** Si en el futuro se agrega un módulo nuevo y el backend todavía no lo tiene, aparece en el menú como "pronto" y su ruta muestra "Módulo en desarrollo" (se decide con `needs` en cada `module.js`; al agregar `services/http/modules/<modulo>.js` se habilita solo).

Pendiente en el backend: **imágenes de productos** (Supabase Storage). Hasta entonces el formulario de producto no muestra la carga de imagen en modo `http` y la API devuelve `imageUrl: null`.

Diferencias entre la interfaz y el backend, resueltas en `services/http/adapters.js` (con pruebas en `adapters.test.js` y `contract.test.js`):

- El backend rechaza campos desconocidos (`forbidNonWhitelisted`), por eso cada cuerpo se arma campo por campo (productos, categorías, tarifas, estimaciones, ventas y devoluciones).
- `currentCost` del producto es el costo de la estimación vigente o, si no hay, el costo manual (`manualCost`). Al editar un producto con estimación vigente, el costo mostrado **no** se copia como costo manual salvo que la persona lo cambie.
- `isActive` de un producto se cambia con `PATCH /products/:id/status`; al editar no se envía en el cuerpo.
- Todavía no existen en el backend la **imagen** (`imageUrl` llega `null` hasta integrar Storage) ni el **peso** del producto (el peso vive en cada estimación): en modo `http` el formulario de producto no los muestra.
- En una venta, `unitCost` solo se envía con costo manual y `costEstimateId` solo con estimación; el servidor toma el costo de la estimación guardada.
- Las estimaciones se calculan en el navegador para mostrar el resultado al instante y el **servidor las recalcula** al guardar con las mismas fórmulas (aritmética decimal exacta, mitad hacia arriba). Los parámetros admiten hasta 6 decimales.
- Los filtros `from`/`to` incluyen ambos días completos en la zona `America/Argentina/Buenos_Aires`.
- Los movimientos de stock incluyen `VENTA`, `ANULACION` y `DEVOLUCION` con `saleId`, `saleItemId` y `returnId`.

## Cómo conectar un módulo (sin tocar las pantallas)

1. Crear `src/services/http/modules/<modulo>.js` con `export default { <modulo>: { ...operaciones } }`, con los mismos nombres, argumentos y forma de respuesta que `src/services/mock/slices/<modulo>.js`. El registro (`http/registry.js`) lo detecta solo.
2. Usar `authRequest(path, { method, body })` de `src/lib/http.js` (agrega el Bearer, renueva el token y reintenta ante 401). Los filtros van como query string.
3. La forma exacta de cada respuesta es la que devuelven las funciones de `src/services/mock/ops/*.js` (`productView`, `saleView`, `dashboard`, …), cubierta por `parte1.test.js` y `parte2.test.js`. Si el backend decide otra forma, se adapta en `http/modules/` sin tocar las pantallas.

## Contrato de la parte 1 (implementado en el backend)

Es el contrato propuesto desde la interfaz; el backend lo implementó. La fuente de verdad es `2_backend/openapi/openapi.json`. Prefijo `/api`, JSON en camelCase, sin envoltorio `data`, errores `{statusCode, message, error}` (igual que auth). Importes numéricos; fechas con hora en ISO 8601; fechas de calendario y filtros `from`/`to` como `YYYY-MM-DD`. La interfaz muestra las fechas como día/mes/año.

| Servicio (`api.…`) | Endpoint propuesto | Notas |
| --- | --- | --- |
| `categories.list/create/update` | `GET/POST /product-categories`, `PATCH /product-categories/:id` | `{name, isActive}`. Nombre único. |
| `products.list` | `GET /products?search&categoryId&status=active\|inactive` | Cada producto incluye `categoryName` y `stock` (suma de movimientos). |
| `products.get/create/update` | `GET /products/:id`, `POST /products`, `PATCH /products/:id` | `name`, `categoryId`, `sku` (único), `description`, `imageUrl`, `referenceSalePrice`, `currentCost`, `weightGrams`, `isActive`. Sin borrado físico. |
| `costSettings.current/list/create` | `GET /cost-settings/current`, `GET /cost-settings`, `POST /cost-settings` | `filamentPricePerKg`, `electricityPricePerKwh`, `wearCostPerHour`, `laborCostPerHour`, `effectiveFrom`. Crear nunca borra anteriores. |
| `estimates.list/create` | `GET /cost-estimates?productId`, `POST /cost-estimates` | El cliente envía `params`; **el servidor recalcula** con las mismas fórmulas (ver abajo). La primera estimación de un producto queda vigente. |
| `estimates.setCurrent` | `POST /cost-estimates/:id/current` | Marca vigente y actualiza `currentCost` del producto. |
| `stock.list` | `GET /stock?search&categoryId&availability=available\|out` | Solo productos activos. |
| `stock.movements` | `GET /stock/movements?productId&type&from&to` | Admin. Incluye `saleId` / `returnId`. |
| `sales.list/get/create` | `GET /sales?from&to&saleType&status`, `GET /sales/:id`, `POST /sales` | `{saleType, notes, items:[{productId, quantity, unitPrice, costSource, unitCost \| costEstimateId}]}`. Descuenta stock en la misma transacción; 409 si no alcanza. |
| `sales.cancel` | `POST /sales/:id/cancel` | Admin. `{reason}`. Solo ventas `CONFIRMADA` sin devoluciones. |
| `sales.createReturn` | `POST /sales/:id/returns` | Admin. `{reason, items:[{saleItemId, quantity}]}`. |
| `stock.registerProduction` | `POST /stock/production` | `{productId, quantity, note}` → `{movement, stockBefore, stockAfter}`. |
| `stock.adjust` | `POST /stock/adjustments` | Admin. `{productId, direction: INCREASE\|DECREASE, quantity, reason}`. 409 si dejaría stock negativo. |

Movimientos de stock: `PRODUCCION`, `VENTA`, `DEVOLUCION`, `ANULACION`, `AJUSTE_POSITIVO`, `AJUSTE_NEGATIVO` (todos soportados por la migración de ventas).

### Fórmulas de estimación (HU03)

`tiempoTotal = horas + minutos/60`; material `= peso/1000 × precioKg`; electricidad `= consumoW/1000 × costoKWh × tiempoTotal`; desgaste `= desgasteHora × tiempoTotal`; mano de obra `= horasTrabajo × valorHora`; extras. Cada componente se redondea a 2 decimales (mitad hacia arriba) y el total es la suma de los componentes ya redondeados. Referencia: `src/features/costs/calc.js`.

> En la lista de fórmulas original, electricidad y desgaste usaban solo las horas enteras; se siguió el criterio de la HU03 (tiempo total).

### Precios sugeridos

`precio = costo total × multiplicador`: ×2 Mayorista, ×3 Ganancia media, ×4 Estándar, ×5 Minorista (`src/features/costs/priceRules.js`). Si pasan a ser configurables (HU13) deben venir del backend; las estimaciones guardadas conservan los precios calculados.

### Permisos

El front oculta lo que no corresponde según `src/features/auth/permissions.js`, pero el backend debe validarlo (`@AdminOnly()`): ajustes de stock, movimientos, parámetros de costos y, anulaciones, devoluciones, usuarios y, cuando existan, gastos y (salvo que se habilite) el resumen. El MVP solo tiene el rol `ADMINISTRADOR`; la interfaz ya contempla `OPERADOR` (HU01/HU15) para cuando se agregue.


## Contrato de la parte 2 (gastos y resumen, implementado en el backend)

Tablas `expense_categories` y `expenses` (migración `20261206140124_gastos_operativos.sql`, con las categorías iniciales Insumos, Servicios, Transporte, Feria y Otros). Todos los endpoints requieren administrador.

| Servicio (`api.…`) | Endpoint | Notas |
| --- | --- | --- |
| `expenses.categories` | `GET /expense-categories` | `[{id, name, isActive}]`; incluye inactivas para conservar referencias. |
| `expenses.list` | `GET /expenses?from&to&categoryId&status` | `from`/`to` incluyen ambos días. Sin `status` trae `ACTIVO` y `ANULADO`. Orden: fecha desc. |
| `expenses.get` | `GET /expenses/:id` | |
| `expenses.create` | `POST /expenses` | `{categoryId, incurredOn (YYYY-MM-DD), amount (0,01 a 9.999.999.999,99), description?}`. `description` ≤ 200 caracteres o `null`. |
| `expenses.update` | `PATCH /expenses/:id` | Mismos campos; `409` si el gasto está anulado. |
| `expenses.void` | `POST /expenses/:id/void` | Sin cuerpo; el servidor registra quién y cuándo. `409` si ya estaba anulado. Los gastos no se borran. |
| `reports.dashboard` | `GET /reports/dashboard?from&to&saleType` | Por defecto, el mes actual hasta hoy (Buenos Aires). `/reports/summary` devuelve lo mismo. |

Cada gasto: `{id, categoryId, categoryName, incurredOn, amount, description, status, createdBy, createdByName, voidedBy, voidedByName, voidedAt, createdAt, updatedAt}`.

Respuesta del resumen: `{from, to, saleType, revenue, cogs, grossMargin, units, salesCount, expenses, netResult, byType: {MAYORISTA, MINORISTA}: {revenue, cogs, grossMargin, units, salesCount}, byProduct: [{productId, productName, units, revenue, cogs, grossMargin}], expensesByCategory: [{name, amount}]}`.

Reglas de cálculo: cuentan las ventas del período que no están `ANULADA`; las devoluciones se descuentan de la venta original; los costos son los históricos de cada línea; los gastos son solo los `ACTIVO` del período (con `saleType` se filtran las ventas pero se conservan todos los gastos); `netResult = revenue − cogs − expenses`. La interfaz envía `from` y `to` (mes actual por defecto); el filtro `saleType` ya existe en el servidor pero la pantalla todavía no lo ofrece.

Los cuerpos se arman en `expenseToApi` (`adapters.js`), con pruebas en `adapters.test.js` y `contract.test.js`.

## Imágenes de productos (pendiente)

Cuando el backend publique la carga de imágenes con Supabase Storage, hay que: (1) agregar en `services/http/modules/catalog.js` la llamada de subida con el contrato definido por el backend; (2) mostrar de nuevo el campo de imagen en `ProductFormPage.jsx` en modo `http` (hoy se oculta con una nota); (3) usar `imageUrl` en la lista y el detalle de productos. El resto de la aplicación no cambia.
