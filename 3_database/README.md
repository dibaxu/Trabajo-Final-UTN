# Base de datos — documentación

Motor: **PostgreSQL en Supabase**. Esta carpeta conserva documentación; el SQL ejecutable vive exclusivamente en [`2_backend/supabase/migrations`](../2_backend/supabase/migrations/).

## Migraciones

El SQL ejecutable vive en [`2_backend/supabase/migrations`](../2_backend/supabase/migrations/). Cada archivo se aplica en orden de fecha:

| Migración | Contenido |
| --- | --- |
| `20261009231732_schema_inicial.sql` | `roles`, `profiles`, `product_categories` y `products`; rol `ADMINISTRADOR`; RLS habilitado |
| `20261017211747_acceso_por_invitacion.sql` | `profiles.invited_by` (quién invitó) |
| `20261117000442_catalogo_productos.sql` | `products.manual_cost`; unicidad de nombre de categoría y SKU sin distinguir mayúsculas |
| `20261121200218_inventario_movimientos.sql` | `stock_movements` (producción y ajustes) |
| `20261122133649_ventas_anulaciones_devoluciones.sql` | `sales`, `sale_items`, `sale_returns`, `sale_return_items` y movimientos `VENTA`, `ANULACION`, `DEVOLUCION` |
| `20261129020511_costos_estimaciones.sql` | `cost_settings`, `cost_estimates` y el origen del costo (`MANUAL` o `ESTIMACION`) en `sale_items` |

Cada tabla, campo, tipo y restricción está descrito en el [diccionario de datos](../4_docs/diccionario-de-datos.md). Quedan por implementar las tablas de gastos; el [DER](../4_docs/diagrama-entidad-relacion.md) contiene el diseño completo.

Todas las tablas tienen RLS habilitado y acceso revocado a `anon` y `authenticated`. El frontend no puede hacer CRUD directo mediante la Data API de Supabase: Nest accede por PostgreSQL e implementa la autorización. El [módulo de acceso](../4_docs/autenticacion.md) consulta el estado actual del perfil y de `auth.sessions`; no se agregan permisos a la Data API.

## Reconstrucción local para desarrollo

Requisitos: Node.js, npm y Docker Desktop iniciado. Desde `2_backend`:

```powershell
npm ci
npm run db:start
npm run db:reset
npm run db:status
```

`db:reset` ejecuta `supabase db reset --local`: descarta los datos locales y reconstruye la base usando todas las migraciones, seguidas de `seed.sql`. Supabase local crea previamente `auth.users` y los roles internos necesarios. El seed está preparado para datos ficticios y por ahora solo contiene comentarios (ver pendientes en el README principal).

Para conectar Nest al entorno local, copiá la URL PostgreSQL y los valores de API de `db:status` a tu `.env`, usá `DATABASE_SSL=false` y dejá `DATABASE_CA_PATH` vacío. No publiques las claves mostradas por ese comando.

## Crear cambios

```powershell
npm run db:migration:new -- agregar_costos
```

La CLI genera `supabase/migrations/<timestamp>_agregar_costos.sql`. Agregá el SQL ahí, revisalo y probalo reconstruyendo la base local. Una migración compartida y aplicada no se edita: la corrección se incorpora en otra migración.

Versioná migraciones, `config.toml`, `seed.sql` y documentación. No mantengas una segunda copia del SQL en `3_database`, ni subas dumps con datos reales, contraseñas o archivos de `.temp`.

## Aplicación remota

Desde `2_backend`, vinculá el checkout si todavía no está vinculado:

```powershell
npm run supabase -- login
npm run supabase -- link --project-ref TU_PROJECT_REF
npm run db:migration:list
npm run db:push:dry
```

Después de comprobar el proyecto y las migraciones pendientes:

```powershell
npm run db:push
```

Ese último comando modifica la base remota. El arranque de Nest no aplica SQL automáticamente. Esta configuración inicial no ejecutó migraciones remotas.

## Si ya ejecutaste `001_inicial.sql` desde el SQL Editor

No vuelvas a aplicar la migración inicial sobre esas tablas. Primero compará el esquema completo con el archivo de migración.

Solo si coincide exactamente, registrá esa versión como aplicada:

```powershell
npm run supabase -- migration repair 20261009231732 --status applied --linked
npm run db:migration:list
npm run db:push:dry
```

`migration repair` cambia el historial remoto, no ejecuta el SQL. No lo uses para ocultar diferencias de esquema. Si existen diferencias, revisá el esquema remoto mediante `supabase db pull` y acordá una migración de referencia antes de hacer `db push`.

Referencias: [migraciones de Supabase](https://supabase.com/docs/guides/local-development/database-migrations), [CLI](https://supabase.com/docs/reference/cli/introduction), [RLS](https://supabase.com/docs/guides/database/postgres/row-level-security).
