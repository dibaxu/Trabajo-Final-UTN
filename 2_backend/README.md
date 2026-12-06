# Backend — administración de impresión 3D

NestJS 12 con TypeScript y ESM. PostgreSQL de Supabase se consulta mediante `pg`; `@supabase/supabase-js` queda disponible para Auth y Storage. Las migraciones se gestionan con Supabase CLI desde esta carpeta.

## Preparación

Requiere Node.js 24.15 o posterior de la línea 24 y npm. Para usar Supabase localmente también necesitás Docker Desktop iniciado. La CLI está fijada como dependencia de desarrollo; no hace falta instalarla globalmente.

Desde `2_backend`:

```powershell
npm ci
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
```

Si ya tenés `.env`, completá sus variables sin sobrescribirlo. Obtené `DATABASE_URL` desde Supabase > Connect: conexión directa si tu red admite IPv6, o **Session pooler** para IPv4. Usá la contraseña PostgreSQL y codificá sus caracteres reservados en la URL. No uses una API key como contraseña.

Descargá la CA de Database Settings > SSL Configuration y guardala en `certs/prod-ca-2021.crt`. El certificado CA es público; `.env`, claves y estado temporal de la CLI no se versionan.

| Variable | Uso |
| --- | --- |
| `NODE_ENV` | `development`, `test` o `production`; predeterminado `development`. |
| `PORT` | Puerto HTTP; predeterminado `3000`. |
| `FRONTEND_ORIGIN` | Origen exacto permitido por CORS, sin ruta ni barra final. |
| `DATABASE_URL` | URL PostgreSQL del proyecto. |
| `DATABASE_SSL` | `true` por defecto; `false` solo para PostgreSQL local. |
| `DATABASE_CA_PATH` | Ruta opcional del certificado CA, absoluta o relativa a `2_backend`, independientemente del directorio de ejecución. |
| `DATABASE_POOL_MAX` | Máximo de conexiones por proceso; predeterminado `5`. |
| `SUPABASE_URL` | URL HTTP del proyecto para Auth y Storage. |
| `SUPABASE_PUBLISHABLE_KEY` | Clave publicable; no uses una clave secreta. |
| `SUPABASE_SECRET_KEY` | Clave secreta del backend para crear cuentas e invitar (`sb_secret_...` o `service_role` heredada). Nunca en el frontend. |

Los parámetros SSL de `DATABASE_URL` se reemplazan por `DATABASE_SSL` y `DATABASE_CA_PATH`. Sin una CA configurada se usa la confianza predeterminada de Node; se conserva la verificación del servidor.

## Ejecutar

### Vercel

Configurar **Root Directory** como `2_backend`, **Framework Preset** como NestJS y **Node.js Version** como `24.x` en el panel. `vercel.json` declara el framework y no necesita reglas `functions`.

Además de las variables de la tabla anterior, agregar en las variables del proyecto de Vercel, para Production y para los Preview que usen este backend:

```dotenv
NODE_OPTIONS=--experimental-require-module
DATABASE_CA_PATH=./certs/prod-ca-2021.crt
DATABASE_SSL=true
```

NestJS 12 publica módulos ESM y `@nestjs/throttler` 6.7.1 los carga mediante `require()`. Si el runtime deshabilita esa interoperabilidad, la función falla al cargar con `ERR_REQUIRE_ESM`, antes de atender el login. La opción habilita esa carga; no hace falta modificar archivos de `node_modules`.

El certificado público `certs/prod-ca-2021.crt` debe estar versionado. El código lo lee con una URL literal relativa al módulo para que Node File Trace, utilizado por Vercel, lo incluya automáticamente en la función. Las rutas relativas de `DATABASE_CA_PATH` se resuelven desde `2_backend` tanto al ejecutar TypeScript como al ejecutar `dist`. Para otro archivo CA, también es necesario garantizar su inclusión en el paquete de despliegue.

El entrypoint inicia `bootstrap()` sin `await` en el nivel superior. El adaptador de Vercel captura `server.listen()` durante la importación y abre el servidor después; esperar el arranque desde el propio módulo provoca un bloqueo circular. Los errores del arranque se registran y finalizan el proceso con código 1. La prueba `test/vercel-startup.e2e-spec.ts` reproduce ese contrato y verifica health, Swagger y el preflight CORS sin conexiones a servicios externos.

Guardar la variable **antes** de crear un nuevo deploy. Los despliegues existentes conservan su configuración anterior. Después del deploy, comprobar `/api/health` y el inicio de sesión desde el frontend.

### Local

```powershell
npm run start:dev
```

El inicio valida las variables y ejecuta `SELECT 1`. Si no puede conectarse, no empieza a aceptar peticiones. No ejecuta migraciones al arrancar.

- Salud: <http://localhost:3000/api/health> (`200` con base disponible; `503` si falla).
- Swagger: <http://localhost:3000/api/docs>.
- OpenAPI JSON: <http://localhost:3000/api/docs-json>.
- OpenAPI YAML: <http://localhost:3000/api/docs-yaml>.

Para frontend: [contrato, ejemplos y flujo para registrar nuevos endpoints](../4_docs/api.md). El documento versionado se encuentra en [`openapi/openapi.json`](openapi/openapi.json) y se genera desde los mismos controladores y DTO que Swagger.

```powershell
npm run openapi:generate
npm run openapi:check
```

Estos comandos compilan y leen los metadatos de la API sin conectarse a PostgreSQL ni Supabase. `openapi:check` permite detectar que el contrato versionado quedó desactualizado.

Para probar los endpoints manualmente, abrir la [colección y el entorno YAML v3 de Postman](postman/README.md) en Local Mode. Incluyen el flujo por invitación, guardado automático de tokens y pruebas de acceso desactivado o sesión cerrada.

El acceso por invitación está implementado. Incluye login, renovación, verificación de enlaces, contraseña, recuperación, logout, perfil, listado de miembros, invitaciones y cambio de estado. Las rutas de negocio requieren una sesión válida y un perfil activo por defecto. Ver el [contrato, diseño y puesta en marcha de autenticación](../4_docs/autenticacion.md).

## Catálogo

| Operación | Rutas |
| --- | --- |
| Consultar productos | `GET /api/products?search=mac&categoryId=1&status=active`, `GET /api/products/:id` |
| Administrar productos | `POST /api/products`, `PATCH /api/products/:id`, `PATCH /api/products/:id/status` |
| Consultar categorías | `GET /api/product-categories` |
| Administrar categorías | `POST /api/product-categories`, `PATCH /api/product-categories/:id` |

Las escrituras requieren el rol `ADMINISTRADOR`. Para dar de alta un producto, enviá al menos `name` y `categoryId`. El producto admite un `manualCost` opcional de hasta dos decimales. Enviar `null` elimina el costo manual y enviar `0` registra un costo de cero. Los importes se expresan como números JSON. El peso corresponde a cada estimación de costo. `imageUrl` se devuelve como `null` hasta incorporar Storage. `stock` es numérico y vale cero cuando el producto todavía no tiene movimientos. `currentEstimateId` identifica la estimación vigente; `currentCost` toma su costo total o el costo manual cuando todavía no hay estimación vigente.

El catálogo conserva los registros al desactivarlos. Los nombres de categoría y los SKU se comparan sin distinguir mayúsculas. Si la base ya tiene registros duplicados con esa regla, resolvé esos duplicados antes de aplicar la [migración del catálogo](supabase/migrations/20261117000442_catalogo_productos.sql).

## Inventario

| Operación | Ruta y entrada |
| --- | --- |
| Consultar existencias | `GET /api/stock?search=mac&categoryId=1&availability=available` |
| Registrar producción | `POST /api/stock/production` con `{ "productId": 1, "quantity": 10, "note": "Lote PLA" }` |
| Ajustar existencias | `POST /api/stock/adjustments` con `{ "productId": 1, "direction": "DECREASE", "quantity": 2, "reason": "Piezas dañadas" }` |
| Consultar movimientos | `GET /api/stock/movements?productId=1&type=PRODUCCION&from=2026-11-01&to=2026-11-30` |

Producción y consulta de existencias requieren un perfil activo. Los ajustes y el historial requieren `ADMINISTRADOR`. Las cantidades son enteros entre 1 y 2147483647. `direction` admite `INCREASE` y `DECREASE`; `availability` admite `available` y `out`. La observación es opcional y el motivo del ajuste es obligatorio, ambos con hasta 200 caracteres.

Las escrituras responden `201` con `{ movement, stockBefore, stockAfter }`. El servidor asigna fecha y usuario. Cada POST confirmado registra una operación nueva. Un producto inexistente devuelve `404`; un producto inactivo o datos inválidos devuelven `400`; un ajuste con stock insuficiente devuelve `409`.

Los filtros de fecha incluyen ambos días completos en `America/Argentina/Buenos_Aires`. El historial incluye productos inactivos y admite `PRODUCCION`, `AJUSTE_POSITIVO`, `AJUSTE_NEGATIVO`, `VENTA`, `ANULACION` y `DEVOLUCION`, ordenados por fecha e identificador descendentes. Los movimientos comerciales incluyen `saleId`, `saleItemId` y, cuando corresponde, `returnId`. Las consultas devuelven listas completas.

`InventoryService` concentra las consultas de movimientos, el cálculo de saldos y las transacciones. Bloquea la fila del producto antes de calcular el saldo y registrar una entrada o salida, coordinando las escrituras simultáneas y los cambios de estado del producto. Las correcciones se registran como movimientos nuevos. La interfaz compartida `getBalances(productIds, client?)` entrega existencias por lote y permite usar una transacción existente. Productos consume esa interfaz para incluir stock.

La [migración de Inventario](supabase/migrations/20261121200218_inventario_movimientos.sql) crea el historial con sus claves foráneas, restricciones de signo y motivo, índices y RLS. Conserva bloqueado el acceso de `anon` y `authenticated`. La migración de Ventas incorpora las relaciones con los detalles de ventas y devoluciones.

## Ventas

| Operación | Ruta |
| --- | --- |
| Consultar ventas | `GET /api/sales?from=2026-11-01&to=2026-11-30&status=CONFIRMADA&saleType=MINORISTA` |
| Consultar una venta | `GET /api/sales/:id` |
| Confirmar una venta | `POST /api/sales` |
| Anular una venta | `POST /api/sales/:id/cancel` |
| Registrar una devolución | `POST /api/sales/:id/returns` |

Para confirmar una venta, enviá el tipo obligatorio `MAYORISTA` o `MINORISTA` y al menos un detalle.

```json
{
  "saleType": "MINORISTA",
  "notes": "Venta en feria",
  "items": [
    { "productId": 1, "quantity": 2, "unitPrice": 1500, "costSource": "MANUAL", "unitCost": 650 }
  ]
}
```

El costo manual es explícito por detalle y queda guardado como dato histórico. Para aplicar una estimación, enviá `{ "productId": 1, "quantity": 2, "unitPrice": 1500, "costSource": "ESTIMACION", "costEstimateId": 5 }` y omití `unitCost`. Costos verifica que la estimación pertenezca al producto y obtiene su importe guardado. Puede elegirse una estimación histórica aunque otra esté vigente. Los detalles manuales deben omitir `costEstimateId`.

Los precios y costos unitarios admiten hasta dos decimales y se calculan en centavos enteros antes de guardarse como `numeric`. El servidor calcula subtotales, costos y margen. Los detalles repetidos de un producto se acumulan cuando coinciden precio, origen, estimación y costo; diferencias devuelven `400`. Cambiar tarifas o estimaciones vigentes conserva el costo aplicado en ventas anteriores.

La confirmación responde `201` y guarda cabecera, detalles y movimientos en una transacción. Inventario bloquea todos los productos en orden de identificador antes de crear los detalles, verifica que estén activos y comprueba el saldo. Un producto inexistente devuelve `404`, uno inactivo devuelve `400` y existencias insuficientes devuelven `409`. Cada POST confirmado crea una operación nueva.

Anular exige `ADMINISTRADOR` y `{ "reason": "Error de carga" }`. Responde `200`, restituye las unidades y registra usuario, fecha y motivo. Solo se permite sobre una venta `CONFIRMADA` sin devoluciones; una segunda anulación devuelve `409`.

Devolver exige `ADMINISTRADOR` y `{ "reason": "Producto devuelto", "items": [{ "saleItemId": 1, "quantity": 1 }] }`. Responde `201` con la venta actualizada. Las cantidades deben pertenecer a la venta y respetar las unidades pendientes. El estado pasa a `PARCIALMENTE_DEVUELTA` o `DEVUELTA`; una venta `ANULADA` impide devoluciones. Las restituciones incluyen productos que fueron desactivados después de venderlos.

Las consultas incluyen detalles, devoluciones, unidades devueltas por detalle y responsables. Los filtros de fecha incluyen ambos días en `America/Argentina/Buenos_Aires`. Los totales de la venta conservan sus valores originales después de anulaciones o devoluciones; el estado y las cantidades devueltas permiten calcular los resultados netos.

`SalesService` concentra el ciclo de vida, los cálculos y las reglas de las ventas. Inventario conserva la responsabilidad sobre las existencias mediante `fulfillSale` y `restoreSale`, usando el cliente de la misma transacción. Las consultas de ventas leen una instantánea consistente para que estado, detalles y devoluciones correspondan al mismo momento.

La [migración de Ventas](supabase/migrations/20261122133649_ventas_anulaciones_devoluciones.sql) agrega ventas, detalles y devoluciones, amplía los movimientos comerciales y protege las tablas con RLS y permisos exclusivos del backend.

## Costos

| Operación | Ruta |
| --- | --- |
| Consultar tarifas vigentes | `GET /api/cost-settings/current` |
| Consultar historial de tarifas | `GET /api/cost-settings` |
| Registrar tarifas | `POST /api/cost-settings` |
| Simular un cálculo | `POST /api/cost-estimates/preview` |
| Consultar estimaciones | `GET /api/cost-estimates?productId=1` |
| Guardar una estimación | `POST /api/cost-estimates` |
| Seleccionar la vigente | `POST /api/cost-estimates/:id/current` |

El historial y la creación de tarifas requieren `ADMINISTRADOR`. Las demás operaciones requieren un perfil activo. Una configuración recibe `filamentPricePerKg`, `electricityPricePerKwh`, `wearCostPerHour`, `laborCostPerHour` y una fecha `effectiveFrom` opcional en ISO 8601 con zona horaria. Omitir la fecha utiliza el instante del registro. La configuración vigente es la más reciente cuya fecha ya comenzó, con desempate por ID mayor. La consulta devuelve `null` cuando todavía no existe ninguna aplicable.

La simulación responde `200` y recibe `{ "params": { "weightGrams": 100, "printHours": 2, "printMinutes": 30, "powerWatts": 200, "laborHours": 0.5, "extras": 300 } }`. Guardar agrega `productId` al mismo cuerpo y responde `201`. Cada POST de guardado confirmado crea un registro histórico.

Las tarifas particulares `filamentPricePerKg`, `kwhCost`, `wearPerHour` y `laborRate` heredan la configuración vigente cuando se omiten. Un valor explícito, incluido cero, prevalece para ese cálculo. `costSettingId` permite elegir una configuración histórica o futura. Enviarlo como `null` indica un cálculo manual sin configuración; las tarifas omitidas toman cero. El peso, consumo, horas de trabajo y extras omitidos también toman cero. Los cuerpos rechazan resultados o propiedades desconocidas.

Los parámetros decimales admiten hasta seis decimales y un máximo de `9999999.999999`. Las horas y minutos de impresión son enteros, con minutos entre 0 y 59 y duración total de hasta 2147483647 minutos. El cálculo redondea cada componente a dos decimales, mitad hacia arriba, usando aritmética decimal exacta. El total suma los componentes redondeados y admite hasta `9999999999.99`. Electricidad y desgaste utilizan el tiempo completo de impresión.

El resultado contiene `timeHours`, `breakdown`, `total` y `suggestedPrices`. Los precios sugeridos usan multiplicadores fijos de 2, 3, 4 y 5 para Mayorista, Ganancia media, Estándar y Minorista. Cada estimación conserva todos los parámetros utilizados, sus componentes redondeados y sus precios sugeridos. Los cambios de tarifas posteriores conservan esos valores.

La primera estimación de un producto queda vigente automáticamente. Seleccionar otra responde `200` y cambia únicamente su vigencia. Las estimaciones también pueden consultarse y seleccionarse para productos inactivos. El bloqueo del producto y un índice único parcial coordinan creaciones y selecciones simultáneas para mantener una sola vigente.

`CostsService` concentra fórmulas, configuración aplicable, instantáneas y selección de vigencia. Productos consulta costos vigentes por lote; Ventas obtiene costos de estimaciones seleccionadas mediante la interfaz del módulo y el cliente de su transacción.

La [migración de Costos](supabase/migrations/20261129020511_costos_estimaciones.sql) crea configuraciones y estimaciones, agrega su referencia a los detalles de venta, mantiene RLS y conserva el acceso exclusivo del backend. El peso permanece en `cost_estimates.weight_grams`.

## Gastos

| Operación | Ruta |
| --- | --- |
| Consultar categorías | `GET /api/expense-categories` |
| Consultar gastos | `GET /api/expenses?from=2026-12-01&to=2026-12-31&categoryId=1&status=ACTIVO` |
| Consultar un gasto | `GET /api/expenses/:id` |
| Registrar un gasto | `POST /api/expenses` |
| Editar un gasto activo | `PATCH /api/expenses/:id` |
| Anular un gasto | `POST /api/expenses/:id/void` |

Todas las operaciones requieren `ADMINISTRADOR` activo. Las categorías iniciales son Insumos, Servicios, Transporte, Feria y Otros. La consulta incluye categorías inactivas para mostrar asignaciones históricas; los nuevos gastos y cambios de categoría requieren una categoría activa. Cada registro representa un egreso operativo adicional al costo de fabricación aplicado en las ventas.

```json
{
  "categoryId": 3,
  "incurredOn": "2026-12-06",
  "amount": 1500.50,
  "description": "Traslado a la feria"
}
```

Registrar responde `201` con el gasto, su categoría y el responsable autenticado. El importe debe estar entre `0.01` y `9999999999.99`, con hasta dos decimales. La descripción es opcional, se recortan sus espacios y admite hasta 200 caracteres. Cada POST de creación confirmado representa un gasto nuevo.

`incurredOn`, `from` y `to` son fechas de calendario `YYYY-MM-DD`. Ambos extremos del período se incluyen. La fecha del gasto se conserva como `date`; las fechas de creación, modificación y anulación se devuelven como instantes ISO 8601. La lista se ordena por fecha del gasto e identificador descendentes. Sin filtro de estado incluye `ACTIVO` y `ANULADO`.

Editar responde `200`, conserva los campos omitidos y permite quitar la descripción enviando `null`. Puede conservarse la categoría actual cuando fue desactivada. El usuario y la fecha de creación permanecen asociados al registro original.

Anular responde `200` y recibe un cuerpo vacío opcional. Registra el usuario autenticado y el instante de la operación, conservando fecha del gasto, importe, categoría y descripción. Un gasto anulado devuelve `409` ante otra anulación o una edición. Los gastos inexistentes devuelven `404`; datos inválidos o categorías inexistentes o inactivas al asignarlas devuelven `400`.

`ExpensesService` concentra las reglas de registro, consulta, edición y anulación. Las escrituras usan transacciones y bloquean el gasto antes de comprobar su estado, coordinando solicitudes simultáneas. Los importes se guardan como `numeric` y los gastos operativos activos quedan disponibles para calcular el resultado del período.

La [migración de Gastos](supabase/migrations/20261206140124_gastos_operativos.sql) crea categorías y gastos, carga las cinco categorías iniciales y agrega claves foráneas, índices, restricciones de estado y RLS con acceso exclusivo del backend.

## Reportes y dashboard

| Operación | Ruta |
| --- | --- |
| Consultar indicadores del dashboard | `GET /api/reports/dashboard?from=2026-12-01&to=2026-12-31` |
| Consultar el resumen económico | `GET /api/reports/summary?from=2026-12-01&to=2026-12-31&saleType=MAYORISTA` |

Ambas rutas requieren `ADMINISTRADOR` activo y comparten el mismo cálculo. Admiten `from`, `to` y `saleType`. Sin fechas consultan desde el primer día del mes actual hasta hoy en `America/Argentina/Buenos_Aires`. Si se omite `to`, se utiliza hoy; si se omite `from`, se utiliza el primer día del mes de `to`. Las fechas son `YYYY-MM-DD` y ambos extremos se incluyen.

La respuesta contiene `from`, `to`, `saleType`, `revenue`, `cogs`, `grossMargin`, `expenses`, `netResult`, `units`, `salesCount`, `byType`, `byProduct` y `expensesByCategory`. El margen bruto es ingresos menos costo vendido; el resultado neto resta además los gastos operativos. Ambos tipos de venta siempre aparecen en `byType`, incluso cuando sus indicadores valen cero.

El cálculo utiliza el precio y el costo históricos de los detalles de venta. Excluye las ventas anuladas y descuenta todas las devoluciones de las cantidades originales. Una devolución posterior corrige el reporte del período de la venta original. Las ventas totalmente devueltas conservan su conteo y aportan cero unidades e importes netos. El desglose por producto incluye únicamente cantidades netas positivas, con productos desactivados cuando tienen ventas históricas.

Los gastos se toman por `incurredOn` y estado `ACTIVO`, incluidas sus categorías históricas inactivas. El filtro `saleType` limita las ventas y el desglose por producto; los gastos y su desglose corresponden al período completo. Por eso, al filtrar por tipo, `netResult` resta los gastos globales del período al margen de las ventas seleccionadas.

Los productos se ordenan por ingresos descendentes, con desempate por ID. Las categorías de gasto se ordenan por importe descendente, con desempate por ID. Sin operaciones se devuelven indicadores en cero y listas vacías.

`ReportsService` concentra la selección del período y las reglas de agregación. Una única consulta obtiene los desgloses sobre la misma instantánea de PostgreSQL. Los importes se agregan como `numeric` y se concilian en centavos enteros antes de devolver números JSON. Si un resultado excede la precisión numérica disponible, la API devuelve `400` para permitir acotar el período.

El módulo utiliza las tablas existentes de ventas, devoluciones, productos y gastos. Swagger y el contrato OpenAPI describen las dos rutas y sus indicadores.

## Estructura y convenciones

```text
src/
├── config/                  # Validación de entorno y configuración HTTP
├── infrastructure/
│   ├── database/            # Pool PostgreSQL, consultas y transacciones
│   └── supabase/            # Fábrica de clientes, sin sesiones compartidas
└── modules/                 # auth (incluye usuarios), products, costs, inventory,
                            # sales, expenses, reports y health
supabase/
├── config.toml
├── migrations/              # Única fuente de cambios SQL
└── seed.sql                 # Datos ficticios de desarrollo
```

Los imports locales terminan en `.js` aunque el archivo fuente sea `.ts`. Las dependencias de infraestructura se importan explícitamente. Los módulos exportan operaciones de negocio y mantienen sus repositories internos. Ver [diseño del módulo de acceso](../4_docs/autenticacion.md).

Usá SQL parametrizado (`$1`, `$2`) para valores. En transacciones, ejecutá todas las consultas sobre el cliente recibido en `DatabaseService.transaction()` y pasalo a los repositories necesarios; no abras otra conexión para una parte de la operación.

## Verificar

```powershell
npm run build
npm run lint
npm test
npm run test:e2e
```

Para ejecutar lo compilado: `npm run start:prod` después de `npm run build`.

Para incluir las pruebas de todos los módulos, incluidos los reportes, con PostgreSQL real, configurá `AUTH_TEST_DATABASE_URL` con una base local vacía llamada `auth_test` antes de ejecutar `npm run test:e2e`. La suite crea y elimina sus esquemas de prueba.

## Migraciones

Ejecutá los comandos desde `2_backend`. Ver [documentación de base de datos](../3_database/README.md) para reconstrucción local, aplicación remota y bases que ya ejecutaron el script inicial manualmente.

```powershell
npm run db:migration:new -- agregar_costos
npm run db:start
npm run db:reset
```

`db:reset` apunta explícitamente a la base **local** y borra sus datos. Para el proyecto remoto, primero revisá `npm run db:push:dry`; `npm run db:push` aplica las migraciones pendientes y modifica ese proyecto.

`supabase/config.toml` configura el entorno local: su configuración de Auth apunta al frontend Vite y tiene el registro público deshabilitado para el MVP. Los ajustes de Auth del proyecto remoto deben configurarse en su Dashboard.

Referencias: [conexiones Supabase](https://supabase.com/docs/guides/database/connecting-to-postgres), [migraciones](https://supabase.com/docs/guides/local-development/database-migrations), [transacciones pg](https://node-postgres.com/features/transactions).
