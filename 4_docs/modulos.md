# Módulos del sistema

La aplicación administrativa para el emprendimiento de impresión 3D se dividirá en los siguientes módulos:

## 1. Usuarios y acceso

Permitirá iniciar y cerrar sesión mediante Supabase Auth, consultar el perfil y administrar el estado y rol de los usuarios. En el MVP todos los usuarios tendrán el rol ADMINISTRADOR; más adelante se podrán incorporar otros roles y permisos.

El [acceso por invitación](autenticacion.md) está implementado en el backend (`AuthModule` concentra autenticación, perfiles y administración del acceso) y en el frontend (aceptar invitación, recuperar contraseña y pantalla **Usuarios**). El cambio de rol queda para cuando existan otros roles.

## 2. Gestión de productos

Permitirá crear, consultar, modificar y desactivar productos y sus categorías. Incluirá nombre, código interno, descripción, imagen y precio de referencia. Los productos con operaciones históricas se desactivarán para conservar sus registros.

## 3. Costos de producción

Permitirá configurar los precios de filamento, electricidad, desgaste y mano de obra, y estimar el costo de fabricar un producto según su peso, tiempo de impresión y gastos adicionales. Guardará el historial de estimaciones y permitirá seleccionar la vigente.

## 4. Producción y stock

Permitirá registrar unidades producidas, consultar existencias y realizar ajustes con un motivo. El stock se calculará a partir de las entradas y salidas registradas, conservando el historial de movimientos de cada producto.

## 5. Gestión de ventas

Permitirá registrar ventas mayoristas y minoristas con sus productos, cantidades, precios y costos aplicados. Calculará los totales y el margen, actualizará el stock y permitirá registrar anulaciones y devoluciones sin borrar el historial.

## 6. Gestión de gastos

Permitirá registrar y consultar gastos del emprendimiento por fecha y categoría, indicando importe, descripción y usuario responsable. También contemplará su modificación o anulación para mantener actualizada la información económica.

## 7. Reportes y dashboard

Mostrará resúmenes por período y producto, incluyendo ingresos, costos, margen bruto, gastos, resultado neto y unidades vendidas. Permitirá distinguir las ventas mayoristas de las minoristas y consultar el total general.

## Estado de implementación

| Módulo | Backend | Frontend con el backend real |
| --- | :-: | :-: |
| 1. Usuarios y acceso | Listo | Listo |
| 2. Gestión de productos | Listo (la imagen espera a Supabase Storage) | Listo |
| 3. Costos de producción | Listo | Listo |
| 4. Producción y stock | Listo | Listo |
| 5. Gestión de ventas (anulaciones y devoluciones) | Listo | Listo |
| 6. Gestión de gastos | Pendiente (sin tablas ni endpoints) | Pantalla lista (modo demostración) |
| 7. Reportes y dashboard | Pendiente (sin endpoints) | Pantalla lista (modo demostración) |

Las migraciones vigentes están en [`2_backend/supabase/migrations`](../2_backend/supabase/migrations/): esquema inicial (roles, perfiles, categorías y productos), acceso por invitación, catálogo, inventario, ventas con anulaciones y devoluciones, y costos con estimaciones. El [diccionario de datos](diccionario-de-datos.md) describe cada tabla. Las tablas de gastos se incorporarán en una migración nueva. La carpeta `3_database` conserva la [documentación para reconstruir y revisar la base](../3_database/README.md).
