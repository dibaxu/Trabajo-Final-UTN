# Informe final — Ohana del Sur

**Aplicación web administrativa para un emprendimiento de impresión 3D**
Proyecto final · Tecnicatura Universitaria en Programación (UTN)
Autores: Sergio Andrés Montenegro · Pedro Antonio Sota Taier · Santiago Julián Pace
Estado documentado al 1 de diciembre de 2026.

> Las secciones marcadas con **[completar]** requieren datos que solo el equipo conoce (reparto de tareas, enlaces definitivos, conclusiones personales). El resto describe el sistema tal como está en el repositorio.

## 1. Resumen

Ohana del Sur es una aplicación web responsiva que centraliza la administración de un emprendimiento de impresión 3D: catálogo de productos, cálculo de costos de fabricación, stock, ventas mayoristas y minoristas (con anulaciones y devoluciones), gastos y resultados. Reemplaza planillas y cálculos manuales por un sistema donde cada operación queda registrada, es auditable y puede usarse desde varios dispositivos a la vez, por ejemplo durante una feria.

El sistema se compone de un frontend en React, una API en NestJS y una base de datos PostgreSQL con autenticación en Supabase. El acceso es solo por invitación. El stock se calcula a partir de movimientos inmutables, y cada venta conserva los precios y costos con los que se hizo, de modo que los cambios posteriores no alteran el historial.

## 2. Introducción y objetivos

**Problema.** El emprendimiento calculaba costos, controlaba el stock y registraba ventas y gastos en forma manual. Eso dificultaba conocer el margen real, evitar vender sin stock y reconstruir qué ocurrió con una venta.

**Objetivo general.** Desarrollar una aplicación web que permita registrar productos, ventas y gastos, automatizar el cálculo de costos y ganancias y generar reportes confiables para la toma de decisiones.

**Objetivos específicos.**

1. Registrar productos con categorías y mantener su historial sin borrar datos.
2. Estimar el costo de fabricación de cada pieza y sugerir precios de venta.
3. Llevar el stock por movimientos, sin permitir saldos negativos.
4. Registrar ventas con descuento automático de stock, y soportar anulaciones y devoluciones.
5. Registrar gastos y calcular el resultado de un período.
6. Garantizar acceso controlado (solo personas invitadas) y trazabilidad de quién hizo cada operación.
7. Permitir uso desde PC, tablet y celular, con varias personas trabajando en simultáneo.

## 3. Alcance y requisitos

Los requisitos se expresaron como 15 historias de usuario ([detalle y criterios de aceptación](historias%20de%20usuario.md)). Estado de cada una:

| Historia | Descripción | Prioridad | Estado |
| --- | --- | :-: | --- |
| HU01 | Iniciar sesión (acceso por invitación y recuperación) | Alta | Completa |
| HU02 | Gestionar productos y categorías | Alta | Completa (imagen pendiente de Storage) |
| HU03 | Estimar el costo de un producto | Alta | Completa |
| HU04 | Registrar producción | Alta | Completa |
| HU05 | Consultar stock | Alta | Completa |
| HU06 | Ajustar stock | Baja | Completa |
| HU07 | Registrar una venta | Alta | Completa |
| HU08 | Registrar gastos | Alta | Interfaz completa; **backend pendiente** |
| HU09 | Consultar dashboard y resultados | Alta | Interfaz completa; **backend pendiente** |
| HU10 | Anular una venta | Alta | Completa |
| HU11 | Registrar una devolución | Normal | Completa |
| HU12 | Seleccionar el costo aplicado a una venta | Alta | Completa |
| HU13 | Administrar parámetros de costos | Normal | Completa |
| HU14 | Consultar movimientos de stock | Baja | Completa |
| HU15 | Gestionar usuarios y roles | Baja | Completa para el rol único del MVP |

**Fuera del alcance del MVP:** integración con e-commerce, dashboard con gráficos avanzados, exportación a PDF/Excel, gestión de insumos y módulo de ferias.

## 4. Arquitectura y tecnologías

```text
Navegador ──► React (Netlify) ──HTTPS──► NestJS /api (Vercel) ──► PostgreSQL + Auth (Supabase)
```

| Capa | Responsabilidad | Tecnología |
| --- | --- | --- |
| Frontend | Interfaz, formularios, validaciones de experiencia, manejo de sesión | React 19, Vite, Tailwind CSS 4, React Router 7 |
| Backend | Autorización, validaciones definitivas, reglas de negocio, transacciones, contrato OpenAPI | NestJS 12, TypeScript, `class-validator`, Swagger |
| Datos | Autenticación, PostgreSQL, (a futuro) imágenes | Supabase |

**Decisiones principales**

- **El frontend no accede a la base.** Todas las tablas tienen RLS activo y sin permisos para `anon` ni `authenticated`; la única puerta es la API, que valida permisos y reglas. Así la lógica crítica no depende del navegador.
- **Acceso por invitación.** No hay registro público. La identidad y las contraseñas son de Supabase Auth; el rol y el estado de cada persona se consultan en la base en cada petición, y se verifica que la sesión no haya sido revocada. Ver [autenticación](autenticacion.md).
- **Historial inmutable.** Nada de negocio se borra: los productos se desactivan, las ventas se anulan y las correcciones de stock son movimientos nuevos.
- **Dinero exacto.** Los importes usan `numeric` en la base y aritmética decimal exacta en el servidor (centavos enteros), con redondeo uniforme a dos decimales (mitad hacia arriba).
- **Contrato único.** La API se documenta desde los controladores y DTO (Swagger); el archivo [`openapi.json`](../2_backend/openapi/openapi.json) se versiona y `npm run openapi:check` detecta si quedó desactualizado.
- **Frontend desacoplado del backend.** Las pantallas solo usan una capa de servicios (`api.<módulo>.<operación>()`). Con `VITE_API_MODE=mock` esa capa es un backend simulado en el navegador; con `http` usa la API real. Esto permitió construir y probar la interfaz completa antes de que existiera el servidor, y que cada módulo del backend se conecte agregando un solo archivo.
- **Escalabilidad.** Cada módulo del frontend (`features/<modulo>/module.js`) declara sus rutas, menú y dependencias, y se descubre solo; el backend se organiza en módulos Nest con servicios y consultas propias.

## 5. Modelo de datos

El esquema `public` tiene 11 tablas: `roles`, `profiles`, `product_categories`, `products`, `cost_settings`, `cost_estimates`, `stock_movements`, `sales`, `sale_items`, `sale_returns` y `sale_return_items`. Se describen campo por campo, con tipos, restricciones y reglas de eliminación, en el [diccionario de datos](diccionario-de-datos.md); el diseño conceptual está en el [diagrama de dominio](diagrama-dominio.md) y el [DER](diagrama-entidad-relacion.md). Las migraciones SQL versionadas están en [`2_backend/supabase/migrations`](../2_backend/supabase/migrations/).

Decisiones del modelo que sostienen las reglas de negocio:

- **El stock no es una columna:** es la suma de `stock_movements.quantity_delta`. Una restricción valida el signo según el tipo de movimiento y obliga a justificar ajustes, anulaciones y devoluciones.
- **Las ventas guardan su propia historia:** `sale_items` conserva precio y costo unitarios; el margen se calcula con columnas generadas. Cambiar luego el precio o el costo del producto no altera ventas pasadas.
- **Integridad entre tablas:** claves compuestas aseguran, por ejemplo, que la estimación usada en una venta pertenezca al mismo producto y que un movimiento de devolución corresponda a su detalle de venta. Índices únicos impiden duplicar la baja de stock de una venta o dos estimaciones vigentes de un mismo producto.

## 6. Reglas de negocio implementadas

**Costo de una pieza (HU03).** Con `tiempo = horas + minutos/60`:

| Componente | Fórmula |
| --- | --- |
| Material | `peso (g) / 1000 × precio del kg` |
| Electricidad | `consumo (W) / 1000 × costo del kWh × tiempo` |
| Desgaste | `desgaste por hora × tiempo` |
| Mano de obra | `horas de trabajo × valor de la hora` |
| Extras | importe ingresado |

Cada componente se redondea a centavos y el **total es la suma de los componentes ya redondeados**, de modo que el desglose siempre cierra. Los **precios sugeridos** son `costo total × 2, 3, 4 y 5` (Mayorista, Ganancia media, Estándar y Minorista). El cálculo existe en dos lugares con el mismo resultado: el navegador (para mostrarlo al instante) y el servidor, que **recalcula al guardar** y es quien manda.

**Estimaciones y costo vigente.** Cada estimación guarda todos los parámetros y el resultado. La primera de un producto queda vigente; luego se elige cuál es la vigente (una sola por producto, garantizado por un índice único). El costo actual del producto es el de la estimación vigente o, si no hay, el costo manual.

**Stock (HU04–HU06, HU14).** Producción, ajustes, ventas, anulaciones y devoluciones generan movimientos. Antes de escribir se bloquea el producto para calcular el saldo de forma consistente; un ajuste o venta que dejaría stock negativo se rechaza (`409`).

**Ventas (HU07, HU12).** Tipo obligatorio (mayorista o minorista) y al menos un producto activo. Cada línea indica precio y origen del costo: **estimación** (el servidor toma el costo guardado) o **manual**. Cabecera, detalles y descuento de stock se confirman en **una sola transacción**; si algo falla no queda nada a medias.

**Anulaciones y devoluciones (HU10, HU11).** Anular exige motivo, repone todo el stock y solo se permite en ventas confirmadas sin devoluciones. Devolver permite unidades parciales o totales sin superar lo vendido, repone stock y actualiza el estado (`PARCIALMENTE_DEVUELTA` o `DEVUELTA`). Los totales originales no se modifican: los resultados netos se obtienen con el estado y las cantidades devueltas.

**Gastos y resultado (HU08, HU09).** Reglas definidas y probadas en la interfaz: solo cuentan las ventas del período no anuladas; las devoluciones restan unidades, ingresos y costo; solo cuentan los gastos activos; `resultado neto = ingresos − costo − gastos`. Falta la parte del servidor (ver sección 10).

## 7. Seguridad

- Acceso solo por invitación; contraseñas de 12 a 128 caracteres administradas por Supabase Auth.
- Cada petición valida el token, la sesión no revocada y el perfil activo; los cambios de estado de una cuenta rigen de inmediato.
- Autorización por rol en el servidor (`@AdminOnly()`): ajustes y movimientos de stock, tarifas de costos, anulaciones, devoluciones, usuarios y escritura de catálogo.
- Validación de todos los cuerpos de entrada con rechazo de campos desconocidos; consultas SQL parametrizadas.
- Límite de intentos (rate limiting), con límites más estrictos en acceso y envío de correos.
- CORS restringido al origen del frontend; la clave secreta de Supabase vive solo en el backend.
- El frontend renueva el token una sola vez ante varias peticiones simultáneas y limpia los tokens de la barra de direcciones al aceptar una invitación.

## 8. Calidad y pruebas

| Nivel | Qué cubre | Cómo se ejecuta |
| --- | --- | --- |
| Frontend: reglas de negocio | Fórmulas de costos, validaciones, reglas de stock, ventas, anulaciones, devoluciones, gastos, resumen y usuarios sobre el backend simulado | `npm test` en `1_frontend` (runner de Node) |
| Frontend: contrato con la API | Que cada petición (ruta, método y cuerpo) coincida con `openapi.json`, con `fetch` simulado; incluye productos, categorías, stock, costos y ventas | `npm test` (`services/http/contract.test.js`, `adapters.test.js`) |
| Frontend: acceso | Lectura del enlace de invitación, validación de contraseña y flujo de verificación | `npm test` |
| Backend: unitarias | Servicios (por ejemplo, cálculo de costos y autenticación) | `npm test` en `2_backend` (Vitest) |
| Backend: integración | Aplicación Nest y flujos contra PostgreSQL real (acceso, catálogo, inventario, ventas y costos) | `npm run test:e2e` con `AUTH_TEST_DATABASE_URL` |
| Estático | Lint en ambas partes; verificación del contrato OpenAPI | `npm run lint`, `npm run openapi:check` |

Además de las pruebas automáticas, el flujo completo (invitar → definir contraseña → producir → estimar → vender → anular/devolver) puede recorrerse siguiendo la lista de verificación de [despliegue](despliegue.md#5-verificación) y el [manual de usuario](manual-de-usuario.md).

## 9. Despliegue y operación

Frontend en Netlify, API en Vercel y datos en Supabase, con migraciones versionadas aplicadas con Supabase CLI. Variables, orden de configuración, primer administrador y solución de problemas frecuentes en [despliegue](despliegue.md). La aplicación publicada: **[completar con la URL definitiva]**.

## 10. Resultados, limitaciones y trabajo futuro

**Resultados.** El sistema permite operar el ciclo comercial completo: cargar productos, calcular costos, producir, vender, anular y devolver con trazabilidad total, controlando el acceso por invitación. La interfaz y el servidor están cubiertos por pruebas automáticas y documentación de API generada desde el código.

**Limitaciones conocidas (al 1/12/2026).**

1. **Gastos y resumen sin backend.** Faltan las tablas y endpoints de HU08 y HU09. La interfaz está terminada y probada contra el backend simulado; el contrato propuesto y los dos archivos que la conectan están en [`1_frontend/INTEGRACION.md`](../1_frontend/INTEGRACION.md). Mientras tanto aparecen como "pronto" en la aplicación publicada.
2. **Imágenes de productos.** Se guardará la ruta en `products.image_path` con Supabase Storage; hoy la API devuelve `imageUrl: null`.
3. **Un solo rol.** El MVP tiene únicamente `ADMINISTRADOR`. La interfaz ya contempla un rol `OPERADOR`, pero el servidor todavía no lo incluye.
4. **Datos de demostración** (`seed.sql`) y **integración continua** (ejecutar lint, pruebas y `openapi:check` en cada cambio) pendientes.

**Trabajo futuro.** Completar gastos y resumen; roles adicionales; imágenes con Storage; gráficos y exportación a PDF/Excel; configuración de los multiplicadores de precio desde el backend; módulo de ferias y gestión de insumos.

## 11. Organización del trabajo

| Integrante | Tareas principales |
| --- | --- |
| Sergio Andrés Montenegro | **[completar]** (frontend y conexión con la API, documentación) |
| Pedro Antonio Sota Taier | **[completar]** |
| Santiago Julián Pace | **[completar]** |

El flujo de trabajo usó ramas por funcionalidad y *pull requests* revisados por otro integrante antes de integrar a la rama principal. La [planificación original](planificacion.md) divide el proyecto en ocho semanas (diseño técnico, fundaciones, productos y costos, stock, ventas, anulaciones y devoluciones, gastos y dashboard, cierre).

## 12. Conclusiones

**[completar]** Reflexiones del equipo sobre lo aprendido (diseño de una API con contrato, trabajo coordinado frontend/backend, manejo de dinero y concurrencia, pruebas) y sobre qué se haría distinto.

## 13. Referencias

- Documentación del proyecto: [índice en el README](../README.md#documentación).
- [NestJS](https://docs.nestjs.com), [React](https://react.dev), [Vite](https://vite.dev), [Tailwind CSS](https://tailwindcss.com), [Supabase](https://supabase.com/docs), [PostgreSQL](https://www.postgresql.org/docs/).
