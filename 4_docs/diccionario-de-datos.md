# Diccionario de datos

Describe las tablas del esquema `public` de PostgreSQL (Supabase) tal como las dejan las migraciones de [`2_backend/supabase/migrations`](../2_backend/supabase/migrations/). Si una migración nueva cambia una tabla, este documento se actualiza junto con ella. El modelo conceptual está en el [diagrama entidad-relación](diagrama-entidad-relacion.md).

**Convenciones generales**

- Claves primarias `bigint GENERATED ALWAYS AS IDENTITY` (salvo `profiles`, que usa el `uuid` de `auth.users`).
- Importes en pesos argentinos como `numeric(12,2)` (detalles) o `numeric(16,2)` (totales de venta). Las tarifas y parámetros de costos usan `numeric(13,6)` para conservar hasta seis decimales.
- Fechas con hora como `timestamptz`.
- **Regla de eliminación:** ninguna clave foránea declara `ON DELETE CASCADE`; el comportamiento es el predeterminado (`NO ACTION`, es decir, se impide borrar un registro referenciado). La aplicación **no borra** registros de negocio: desactiva (`is_active`), anula (`status`) o registra un movimiento compensatorio. Así se conserva el historial.
- Todas las tablas tienen RLS habilitado y sin permisos para `anon` ni `authenticated`: solo el backend (conexión PostgreSQL) accede a los datos.
- La identidad y las contraseñas viven en `auth.users`, que administra Supabase y no se documenta aquí.

## Mapa de tablas

| Tabla | Contenido | Módulo |
| --- | --- | --- |
| `roles` | Roles del sistema | Acceso |
| `profiles` | Perfil, rol y estado de cada miembro | Acceso |
| `product_categories` | Categorías de productos | Productos |
| `products` | Catálogo de productos | Productos |
| `cost_settings` | Tarifas generales (historial) | Costos |
| `cost_estimates` | Estimaciones de costo por producto (historial) | Costos |
| `stock_movements` | Entradas y salidas de stock | Inventario |
| `sales` | Cabecera de ventas | Ventas |
| `sale_items` | Detalle de ventas | Ventas |
| `sale_returns` | Cabecera de devoluciones | Ventas |
| `sale_return_items` | Detalle de devoluciones | Ventas |

Pendientes (no existen todavía): categorías de gastos, gastos y cualquier tabla de reportes (el resumen se calcula con consultas sobre ventas, devoluciones y gastos).

## `roles`

| Campo | Tipo | Oblig. | Valor por defecto | Restricciones / clave | Descripción | Ejemplo |
| --- | --- | :-: | --- | --- | --- | --- |
| `id` | `bigint` | Sí | identidad | PK | Identificador. | `1` |
| `code` | `text` | Sí | — | Único; `code = upper(code)` | Código del rol. | `ADMINISTRADOR` |
| `name` | `text` | Sí | — | — | Nombre visible. | `Administrador` |
| `description` | `text` | No | — | — | Descripción. | `Acceso administrativo al sistema.` |
| `is_active` | `boolean` | Sí | `true` | — | Si el rol puede asignarse. | `true` |
| `created_at` | `timestamptz` | Sí | `now()` | — | Alta. | `2026-10-09 23:17:32+00` |

La migración inicial inserta el rol `ADMINISTRADOR`. Es el único del MVP.

## `profiles`

| Campo | Tipo | Oblig. | Valor por defecto | Restricciones / clave | Descripción | Ejemplo |
| --- | --- | :-: | --- | --- | --- | --- |
| `id` | `uuid` | Sí | — | PK; FK → `auth.users(id)` | Misma identidad que Supabase Auth. | `0b6c…e41` |
| `role_id` | `bigint` | Sí | — | FK → `roles(id)`; índice | Rol del miembro (lo fija el servidor). | `1` |
| `display_name` | `text` | Sí | — | — | Nombre que se muestra en la aplicación. | `Sergio Montenegro` |
| `is_active` | `boolean` | Sí | `true` | — | Si puede ingresar. Desactivar no borra su historial. | `true` |
| `created_at` | `timestamptz` | Sí | `now()` | — | Alta. | — |
| `updated_at` | `timestamptz` | Sí | `now()` | — | Última modificación. | — |
| `invited_by` | `uuid` | No | — | FK → `profiles(id)`; índice | Quién invitó. `NULL` para el primer administrador. | `NULL` |

Una cuenta de `auth.users` sin fila en `profiles` **no** tiene acceso a la aplicación.

## `product_categories`

| Campo | Tipo | Oblig. | Valor por defecto | Restricciones / clave | Descripción | Ejemplo |
| --- | --- | :-: | --- | --- | --- | --- |
| `id` | `bigint` | Sí | identidad | PK | Identificador. | `3` |
| `name` | `text` | Sí | — | Único sin distinguir mayúsculas ni espacios (`lower(btrim(name))`) | Nombre de la categoría. | `Llaveros` |
| `is_active` | `boolean` | Sí | `true` | — | Las inactivas no se asignan a productos nuevos. | `true` |
| `created_at` | `timestamptz` | Sí | `now()` | — | Alta. | — |
| `updated_at` | `timestamptz` | Sí | `now()` | — | Última modificación. | — |

## `products`

| Campo | Tipo | Oblig. | Valor por defecto | Restricciones / clave | Descripción | Ejemplo |
| --- | --- | :-: | --- | --- | --- | --- |
| `id` | `bigint` | Sí | identidad | PK | Identificador. | `12` |
| `category_id` | `bigint` | Sí | — | FK → `product_categories(id)`; índice | Categoría. | `3` |
| `sku` | `text` | No | — | Único sin distinguir mayúsculas ni espacios cuando existe | Código interno. | `LLV-001` |
| `name` | `text` | Sí | — | — | Nombre. | `Llavero Ohana` |
| `description` | `text` | No | — | — | Descripción libre. | `PLA azul, 5 cm` |
| `image_path` | `text` | No | — | — | Ruta de la imagen en Storage (la API devuelve `imageUrl: null` hasta integrar Storage). | `NULL` |
| `reference_sale_price` | `numeric(12,2)` | Sí | `0` | `>= 0` | Precio de referencia (sugerencia al vender; el precio real se guarda en cada venta). | `1500.00` |
| `manual_cost` | `numeric(12,2)` | No | — | `>= 0` | Costo cargado a mano. `NULL` = sin registrar. Si hay una estimación vigente, esta prevalece como costo actual. | `650.00` |
| `is_active` | `boolean` | Sí | `true` | — | Los inactivos no se venden ni aparecen en el stock; conservan su historial. | `true` |
| `created_by` | `uuid` | Sí | — | FK → `profiles(id)`; índice | Quién lo creó. | — |
| `created_at` | `timestamptz` | Sí | `now()` | — | Alta. | — |
| `updated_at` | `timestamptz` | Sí | `now()` | — | Última modificación. | — |

El **stock** no es una columna: se calcula sumando `stock_movements.quantity_delta` del producto.

## `cost_settings`

Tarifas generales que se usan como valores predeterminados al estimar. Cada cambio agrega una fila; no se modifica ni se borra el historial.

| Campo | Tipo | Oblig. | Valor por defecto | Restricciones / clave | Descripción | Ejemplo |
| --- | --- | :-: | --- | --- | --- | --- |
| `id` | `bigint` | Sí | identidad | PK | Identificador. | `2` |
| `filament_price_per_kg` | `numeric(13,6)` | Sí | — | `>= 0` | Precio del filamento por kg. | `20000` |
| `electricity_price_per_kwh` | `numeric(13,6)` | Sí | — | `>= 0` | Costo del kWh. | `150` |
| `wear_cost_per_hour` | `numeric(13,6)` | Sí | — | `>= 0` | Desgaste de la impresora por hora. | `50` |
| `labor_cost_per_hour` | `numeric(13,6)` | Sí | — | `>= 0` | Valor de la hora de trabajo. | `3000` |
| `effective_from` | `timestamptz` | Sí | `clock_timestamp()` | Índice descendente | Desde cuándo rige. La vigente es la más reciente que ya comenzó. | `2026-12-01 03:00+00` |
| `created_by` | `uuid` | Sí | — | FK → `profiles(id)`; índice | Quién la cargó. | — |
| `created_at` | `timestamptz` | Sí | `now()` | — | Alta. | — |

## `cost_estimates`

Una estimación guarda **todos los parámetros usados** y el resultado, para que los cambios de tarifas posteriores no alteren lo ya calculado.

| Campo | Tipo | Oblig. | Valor por defecto | Restricciones / clave | Descripción | Ejemplo |
| --- | --- | :-: | --- | --- | --- | --- |
| `id` | `bigint` | Sí | identidad | PK; `UNIQUE (id, product_id)` | Identificador. | `5` |
| `product_id` | `bigint` | Sí | — | FK → `products(id)` | Producto estimado. | `12` |
| `cost_setting_id` | `bigint` | No | — | FK → `cost_settings(id)`; índice | Tarifas de las que partió (`NULL` = cálculo manual). | `2` |
| `weight_grams` | `numeric(13,6)` | Sí | — | `>= 0` | Peso de la pieza (g). | `40` |
| `print_duration_minutes` | `integer` | Sí | — | `>= 0` | Duración de la impresión en minutos (horas × 60 + minutos). | `150` |
| `power_watts` | `numeric(13,6)` | Sí | — | `>= 0` | Consumo eléctrico (W). | `200` |
| `labor_hours` | `numeric(13,6)` | Sí | — | `>= 0` | Horas de trabajo manual. | `0.5` |
| `filament_price_per_kg` | `numeric(13,6)` | Sí | — | `>= 0` | Precio del filamento usado. | `20000` |
| `electricity_price_per_kwh` | `numeric(13,6)` | Sí | — | `>= 0` | Costo del kWh usado. | `150` |
| `wear_cost_per_hour` | `numeric(13,6)` | Sí | — | `>= 0` | Desgaste por hora usado. | `50` |
| `labor_cost_per_hour` | `numeric(13,6)` | Sí | — | `>= 0` | Valor de la hora de trabajo usado. | `3000` |
| `extra_cost` | `numeric(13,6)` | Sí | — | `>= 0` | Costos extras. | `300` |
| `material_cost` | `numeric(12,2)` | Sí | — | `>= 0` | Resultado: material. | `800.00` |
| `electricity_cost` | `numeric(12,2)` | Sí | — | `>= 0` | Resultado: electricidad. | `75.00` |
| `wear_cost` | `numeric(12,2)` | Sí | — | `>= 0` | Resultado: desgaste. | `125.00` |
| `labor_cost` | `numeric(12,2)` | Sí | — | `>= 0` | Resultado: mano de obra. | `1500.00` |
| `extras_cost` | `numeric(12,2)` | Sí | — | `>= 0` | Resultado: extras. | `300.00` |
| `total_cost` | `numeric(12,2)` | Sí | — | Debe ser igual a la suma de los cinco componentes | Costo total. | `2800.00` |
| `suggested_prices` | `jsonb` | Sí | — | Debe ser un arreglo | Precios sugeridos (×2, ×3, ×4, ×5) calculados al guardar. | `[{"id":"mayorista","price":5600,…}]` |
| `is_current` | `boolean` | Sí | `false` | Índice único parcial: una sola vigente por producto | Si es la estimación vigente. | `true` |
| `created_by` | `uuid` | Sí | — | FK → `profiles(id)`; índice | Quién la guardó. | — |
| `created_at` | `timestamptz` | Sí | `clock_timestamp()` | Índice por producto y fecha | Alta. | — |

## `stock_movements`

Libro de movimientos: el stock de un producto es la suma de sus `quantity_delta`. Las correcciones son movimientos nuevos; nunca se edita ni borra uno anterior.

| Campo | Tipo | Oblig. | Valor por defecto | Restricciones / clave | Descripción | Ejemplo |
| --- | --- | :-: | --- | --- | --- | --- |
| `id` | `bigint` | Sí | identidad | PK | Identificador. | `40` |
| `product_id` | `bigint` | Sí | — | FK → `products(id)`; índice por producto y fecha | Producto afectado. | `12` |
| `movement_type` | `text` | Sí | — | `PRODUCCION`, `AJUSTE_POSITIVO`, `AJUSTE_NEGATIVO`, `VENTA`, `ANULACION`, `DEVOLUCION` (ver regla abajo) | Tipo de movimiento. | `VENTA` |
| `quantity_delta` | `integer` | Sí | — | Distinto de cero; el signo depende del tipo | Cantidad con signo (+ entrada, − salida). | `-2` |
| `reason` | `text` | No | — | Hasta 200 caracteres; obligatorio en ajustes, anulaciones y devoluciones | Motivo u observación. | `Piezas dañadas` |
| `occurred_at` | `timestamptz` | Sí | `clock_timestamp()` | Índice descendente | Cuándo ocurrió. | — |
| `created_by` | `uuid` | Sí | — | FK → `profiles(id)`; índice | Quién lo registró. | — |
| `created_at` | `timestamptz` | Sí | `now()` | — | Alta. | — |
| `sale_item_id` | `bigint` | No | — | FK compuesta `(sale_item_id, product_id)` → `sale_items(id, product_id)` | Detalle de venta asociado. | `31` |
| `sale_return_item_id` | `bigint` | No | — | FK compuesta `(sale_return_item_id, sale_item_id)` → `sale_return_items(id, sale_item_id)`; único cuando existe | Detalle de devolución asociado. | `NULL` |

**Regla de tipo y signo** (restricción `stock_movements_type_and_sign`):

| Tipo | Signo | `sale_item_id` | `sale_return_item_id` |
| --- | --- | --- | --- |
| `PRODUCCION`, `AJUSTE_POSITIVO` | `> 0` | `NULL` | `NULL` |
| `AJUSTE_NEGATIVO` | `< 0` | `NULL` | `NULL` |
| `VENTA` | `< 0` | obligatorio | `NULL` |
| `ANULACION` | `> 0` | obligatorio | `NULL` |
| `DEVOLUCION` | `> 0` | obligatorio | obligatorio |

Un índice único impide registrar dos veces la `VENTA` o la `ANULACION` de un mismo detalle y dos movimientos para el mismo detalle de devolución.

## `sales`

| Campo | Tipo | Oblig. | Valor por defecto | Restricciones / clave | Descripción | Ejemplo |
| --- | --- | :-: | --- | --- | --- | --- |
| `id` | `bigint` | Sí | identidad | PK | Número de venta. | `18` |
| `status` | `text` | Sí | `CONFIRMADA` | `CONFIRMADA`, `ANULADA`, `PARCIALMENTE_DEVUELTA`, `DEVUELTA` | Estado. | `CONFIRMADA` |
| `sale_type` | `text` | Sí | — | `MAYORISTA` o `MINORISTA` | Tipo de venta (de toda la cabecera). | `MINORISTA` |
| `sold_at` | `timestamptz` | Sí | `clock_timestamp()` | Índice descendente | Fecha y hora de la venta. | — |
| `total_amount` | `numeric(16,2)` | Sí | — | `>= 0` | Total vendido (suma de `line_total`). | `3000.00` |
| `total_cost` | `numeric(16,2)` | Sí | — | `>= 0` | Costo total (suma de `line_cost`). | `1300.00` |
| `gross_margin` | `numeric(16,2)` | Sí | calculada | `total_amount − total_cost` (columna generada) | Margen bruto. | `1700.00` |
| `notes` | `text` | No | — | Hasta 300 caracteres | Observaciones. | `Venta en feria` |
| `cancellation_reason` | `text` | No | — | Hasta 200 caracteres; obligatorio solo si `ANULADA` | Motivo de anulación. | `Error de carga` |
| `created_by` | `uuid` | Sí | — | FK → `profiles(id)`; índice | Quién vendió. | — |
| `cancelled_by` | `uuid` | No | — | FK → `profiles(id)`; índice | Quién anuló. | `NULL` |
| `cancelled_at` | `timestamptz` | No | — | — | Cuándo se anuló. | `NULL` |
| `created_at` | `timestamptz` | Sí | `now()` | — | Alta del registro. | — |

Regla `sales_cancellation_state`: una venta `ANULADA` debe tener usuario, fecha y motivo de anulación; una que no lo está, ninguno de los tres. Los totales **no cambian** con anulaciones o devoluciones: el estado y las cantidades devueltas permiten calcular los resultados netos.

## `sale_items`

| Campo | Tipo | Oblig. | Valor por defecto | Restricciones / clave | Descripción | Ejemplo |
| --- | --- | :-: | --- | --- | --- | --- |
| `id` | `bigint` | Sí | identidad | PK; `UNIQUE (id, product_id)` | Identificador. | `31` |
| `sale_id` | `bigint` | Sí | — | FK → `sales(id)`; único junto con `product_id` | Venta. | `18` |
| `product_id` | `bigint` | Sí | — | FK → `products(id)`; índice | Producto vendido (una línea por producto). | `12` |
| `cost_source` | `text` | Sí | — | `MANUAL` (sin `cost_estimate_id`) o `ESTIMACION` (con `cost_estimate_id`) | Origen del costo aplicado. | `ESTIMACION` |
| `cost_estimate_id` | `bigint` | No | — | FK compuesta `(cost_estimate_id, product_id)` → `cost_estimates(id, product_id)`; índice | Estimación usada; debe pertenecer al mismo producto. | `5` |
| `quantity` | `integer` | Sí | — | `> 0` | Unidades vendidas. | `2` |
| `unit_price` | `numeric(12,2)` | Sí | — | `>= 0` | Precio unitario efectivo (histórico). | `1500.00` |
| `unit_cost` | `numeric(12,2)` | Sí | — | `>= 0` | Costo unitario aplicado (histórico). | `650.00` |
| `line_total` | `numeric(16,2)` | Sí | calculada | `quantity × unit_price` | Total de la línea. | `3000.00` |
| `line_cost` | `numeric(16,2)` | Sí | calculada | `quantity × unit_cost` | Costo de la línea. | `1300.00` |
| `line_margin` | `numeric(16,2)` | Sí | calculada | `quantity × (unit_price − unit_cost)` | Margen de la línea. | `1700.00` |

## `sale_returns`

| Campo | Tipo | Oblig. | Valor por defecto | Restricciones / clave | Descripción | Ejemplo |
| --- | --- | :-: | --- | --- | --- | --- |
| `id` | `bigint` | Sí | identidad | PK | Identificador. | `4` |
| `sale_id` | `bigint` | Sí | — | FK → `sales(id)`; índice | Venta devuelta. | `18` |
| `returned_at` | `timestamptz` | Sí | `clock_timestamp()` | — | Fecha de la devolución. | — |
| `reason` | `text` | Sí | — | No vacío; hasta 200 caracteres | Motivo. | `Producto defectuoso` |
| `created_by` | `uuid` | Sí | — | FK → `profiles(id)`; índice | Quién la registró. | — |
| `created_at` | `timestamptz` | Sí | `now()` | — | Alta. | — |

## `sale_return_items`

| Campo | Tipo | Oblig. | Valor por defecto | Restricciones / clave | Descripción | Ejemplo |
| --- | --- | :-: | --- | --- | --- | --- |
| `id` | `bigint` | Sí | identidad | PK; `UNIQUE (id, sale_item_id)` | Identificador. | `7` |
| `sale_return_id` | `bigint` | Sí | — | FK → `sale_returns(id)`; único junto con `sale_item_id` | Devolución. | `4` |
| `sale_item_id` | `bigint` | Sí | — | FK → `sale_items(id)`; índice | Detalle de venta devuelto. | `31` |
| `quantity` | `integer` | Sí | — | `> 0` (el servicio verifica que no supere lo pendiente de devolver) | Unidades devueltas. | `1` |

## Relaciones principales

```text
roles 1─* profiles 1─* (products, cost_settings, cost_estimates, stock_movements, sales, sale_returns)
product_categories 1─* products 1─* cost_estimates
cost_settings 1─* cost_estimates
products 1─* sale_items *─1 sales
sale_items 0..1─* cost_estimates (la estimación aplicada)
sales 1─* sale_returns 1─* sale_return_items *─1 sale_items
products 1─* stock_movements (opcionalmente ligados a un sale_item y a un sale_return_item)
```
