# Ohana del Sur — Gestión administrativa para impresión 3D

Proyecto final de la **Tecnicatura Universitaria en Programación** (UTN).

Aplicación web responsiva para administrar un emprendimiento de impresión 3D: catálogo de productos, **cálculo de costos** de fabricación, **stock** por movimientos, **ventas** mayoristas y minoristas con anulaciones y devoluciones, gastos y un resumen de resultados. Está pensada para usarse desde la computadora o el celular, incluso en ferias, con varias personas trabajando a la vez.

| | |
| --- | --- |
| Aplicación publicada | `https://trabajo-final-utn-frontend.netlify.app` (frontend en Netlify; API en Vercel y base en Supabase) |
| Video explicativo | Se agregará al finalizar el proyecto |
| Autores | Sergio Andrés Montenegro · Pedro Antonio Sota Taier · Santiago Julián Pace |

## Objetivos

- Registrar productos, ventas y gastos de manera organizada.
- Automatizar el cálculo de costos y ganancias, conservando el historial.
- Generar reportes por período y por producto.
- Facilitar el acceso desde PC, celular y tablet, con uso colaborativo en simultáneo.
- Diseñar un sistema escalable que pueda crecer con nuevas funcionalidades.

## Estado del proyecto

| Módulo | Historias | Backend | Frontend con el backend real |
| --- | --- | :-: | :-: |
| Acceso por invitación, recuperación de contraseña | HU01 | Listo | Listo |
| Usuarios (invitar, habilitar/deshabilitar) | HU15 | Listo | Listo |
| Productos y categorías | HU02 | Listo | Listo |
| Costos: tarifas y estimaciones | HU03, HU13 | Listo | Listo |
| Stock: producción, ajustes, existencias y movimientos | HU04, HU05, HU06, HU14 | Listo | Listo |
| Ventas, anulaciones y devoluciones | HU07, HU10, HU11, HU12 | Listo | Listo |
| Gastos | HU08 | **Pendiente** | Pantalla lista; se habilita al publicarse el backend |
| Resumen / dashboard | HU09 | **Pendiente** | Pantalla lista; se habilita al publicarse el backend |

Mientras un módulo no existe en el servidor, el menú lo muestra como "pronto" en lugar de fallar. En **modo demostración** (sin servidor) todos los módulos funcionan con datos simulados en el navegador. El detalle del contrato y lo que falta construir en el backend (tablas y endpoints de gastos y reportes) está en [`1_frontend/INTEGRACION.md`](1_frontend/INTEGRACION.md).

Otros pendientes conocidos: almacenamiento de imágenes de productos (Supabase Storage), datos de demostración en `seed.sql`, integración continua (CI) y el video explicativo.

## Tecnologías

| Capa | Tecnología |
| --- | --- |
| Frontend | React 19, Vite, Tailwind CSS 4, React Router 7 |
| Backend | NestJS 12 (TypeScript, ESM), validación con `class-validator`, OpenAPI/Swagger |
| Base de datos y autenticación | Supabase: PostgreSQL y Supabase Auth (acceso por invitación), RLS activo |
| Despliegue | Netlify (frontend), Vercel (backend), Supabase (datos y Auth) |
| Pruebas | `node --test` (frontend), Vitest (backend, incluidas pruebas contra PostgreSQL real) |

```text
Navegador ──► React (Netlify) ──► NestJS /api (Vercel) ──► PostgreSQL + Auth (Supabase)
```

El frontend nunca consulta la base directamente: toda operación pasa por la API de Nest, que valida permisos, reglas de negocio y transacciones. Detalles en [arquitectura](4_docs/arquitectura.md).

## Estructura del repositorio

```text
.
├── 1_frontend/     Aplicación React (código, pruebas, INTEGRACION.md)
├── 2_backend/      API NestJS, migraciones y semillas de Supabase, contrato OpenAPI
│   └── supabase/migrations/   Scripts SQL (DDL) versionados
├── 3_database/     Documentación para reconstruir y revisar la base
├── 4_docs/         Documentación del proyecto (ver índice abajo)
└── netlify.toml    Configuración de despliegue del frontend
```

## Instalación y uso

Requisitos: Node.js 24 y npm. Para la base local, además, Docker Desktop.

### 1. Clonar

```bash
git clone https://github.com/dibaxu/Trabajo-Final-UTN.git
cd Trabajo-Final-UTN
```

### 2. Probar solo el frontend (modo demostración)

No necesita servidor ni base de datos: los datos de ejemplo se guardan en el navegador.

```bash
cd 1_frontend
npm install
npm run dev
```

Abrir <http://localhost:5173>. Cuentas de prueba: `admin@demo.com` / `Admin1234` (administrador) y `operador@demo.com` / `Operador1234` (operador).

### 3. Frontend contra el backend real

```bash
cd 1_frontend
cp .env.example .env
# Editar .env: VITE_API_MODE=http  (y VITE_API_PROXY_TARGET si el backend no está en http://localhost:3000)
npm run dev
```

### 4. Backend

```bash
cd 2_backend
npm ci
cp .env.example .env     # completar las variables (ver 2_backend/README.md)
npm run start:dev
```

- Salud: <http://localhost:3000/api/health>
- Swagger: <http://localhost:3000/api/docs>

Base de datos local: `npm run db:start` y `npm run db:reset` (aplica todas las migraciones y el `seed.sql`). Para Supabase remoto y el primer administrador, ver [despliegue](4_docs/despliegue.md) y [3_database/README.md](3_database/README.md).

### 5. Verificar la calidad

| Dónde | Comando | Qué hace |
| --- | --- | --- |
| `1_frontend` | `npm run lint` | Reglas de estilo y errores comunes |
| `1_frontend` | `npm test` | Reglas de negocio, adaptadores y contrato de la API |
| `1_frontend` | `npm run build` | Compila para producción (`dist/`) |
| `2_backend` | `npm run lint`, `npm test` | Lint y pruebas unitarias |
| `2_backend` | `npm run test:e2e` | Pruebas de integración (con `AUTH_TEST_DATABASE_URL` incluye PostgreSQL real) |
| `2_backend` | `npm run openapi:check` | Verifica que `openapi.json` esté al día |

## Despliegue

Pasos completos, variables de entorno y verificación en [`4_docs/despliegue.md`](4_docs/despliegue.md). En resumen: migraciones en Supabase → backend en Vercel (Root Directory `2_backend`) → frontend en Netlify (`VITE_API_MODE=http`, `VITE_API_URL=https://<backend>.vercel.app/api`) → cargar la URL del frontend en `FRONTEND_ORIGIN` y en la configuración de URLs de Supabase.

## Funcionalidades del MVP

- **Acceso solo por invitación**: no hay registro público; cada persona define su contraseña desde el enlace del correo. Un administrador puede habilitar o deshabilitar cuentas.
- **Productos** con categorías, código interno, precio de referencia y costo; se desactivan en lugar de borrarse.
- **Costos**: estimación con material, electricidad, desgaste, mano de obra y extras; precios sugeridos (×2, ×3, ×4, ×5); historial de estimaciones con una vigente por producto; tarifas con vigencia.
- **Stock** calculado a partir de movimientos inmutables (producción, venta, anulación, devolución y ajustes), sin stock negativo.
- **Ventas** mayoristas y minoristas con precio y costo históricos por línea, descuento de stock en la misma transacción, **anulación** con motivo y **devoluciones** parciales o totales.
- **Gastos** y **resumen** con ingresos, costos, margen, gastos y resultado neto (interfaz lista; backend pendiente).

Fuera del MVP: integración con e-commerce, gráficos avanzados, exportación a PDF/Excel, gestión de insumos y módulo de ferias.

## Documentación

| Documento | Contenido |
| --- | --- |
| [Historias de usuario](4_docs/historias%20de%20usuario.md) | Requisitos funcionales y criterios de aceptación |
| [Módulos](4_docs/modulos.md) | Descripción y estado de cada módulo |
| [Arquitectura](4_docs/arquitectura.md) | Responsabilidades de cada capa y decisiones |
| [Diagrama de dominio](4_docs/diagrama-dominio.md), [DER](4_docs/diagrama-entidad-relacion.md), [secuencia](4_docs/diagrama-de-secuencia.md) | Modelo conceptual y flujos |
| [Diccionario de datos](4_docs/diccionario-de-datos.md) | Tablas, campos, tipos, restricciones y reglas de eliminación |
| [API](4_docs/api.md) y [`openapi.json`](2_backend/openapi/openapi.json) | Contrato HTTP; Swagger en `/api/docs` |
| [Acceso por invitación](4_docs/autenticacion.md) | Flujo de invitación, recuperación y primer administrador |
| [Despliegue](4_docs/despliegue.md) | Supabase, Vercel y Netlify paso a paso |
| [Manual de usuario](4_docs/manual-de-usuario.md) | Uso de cada pantalla |
| [Informe final](4_docs/informe-final.md) | Desarrollo, decisiones, pruebas, resultados y limitaciones |
| [Planificación](4_docs/planificacion.md) | Cronograma original |
| [Integración frontend–backend](1_frontend/INTEGRACION.md) | Estado de la conexión y contrato de lo pendiente |
| [Base de datos](3_database/README.md) y [migraciones](2_backend/supabase/migrations/) | Reconstrucción local, aplicación remota |
| [Backend](2_backend/README.md) y [Frontend](1_frontend/README.md) | Guías de cada parte |

## Autores

- Sergio Andrés Montenegro
- Pedro Antonio Sota Taier
- Santiago Julián Pace
