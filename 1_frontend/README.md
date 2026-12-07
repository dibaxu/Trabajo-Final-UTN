# Frontend — Ohana del Sur

React + Vite + Tailwind CSS 4.

## Puesta en marcha

```bash
npm install
npm run dev
```

Por defecto corre en **modo demo** (`VITE_API_MODE=mock`): un backend simulado en el navegador con datos de ejemplo, para desarrollar y probar sin servidor.

| Rol | Correo | Contraseña |
| --- | --- | --- |
| Administrador | `admin@demo.com` | `Admin1234` |
| Operador | `operador@demo.com` | `Operador1234` |

El banner superior permite restablecer los datos de ejemplo. Para usar el backend real: `cp .env.example .env` y poner `VITE_API_MODE=http` (ver **INTEGRACION.md**). En Netlify se definen `VITE_API_MODE=http` y `VITE_API_URL=https://<backend>.vercel.app/api` (ver `4_docs/despliegue.md`).

Scripts: `npm run dev`, `npm run build`, `npm run lint`, `npm test` (reglas de negocio y cálculo, con el runner de Node).

## Despliegue en Netlify

El archivo `netlify.toml` de la raíz del repositorio configura el build:

- **Base directory:** `1_frontend`
- **Build command:** `npm run build`
- **Publish directory:** `dist` (relativo al directorio base)

Netlify debe publicar `1_frontend/dist`, donde Vite genera el HTML y los assets compilados. El `index.html` de `1_frontend` es la entrada de desarrollo y no debe publicarse directamente. La regla de reescritura del mismo archivo permite abrir y recargar rutas como `/login` o `/productos`.

Después de subir esta configuración al repositorio, ejecutar un nuevo deploy. Los valores de `netlify.toml` tienen prioridad sobre los configurados en la interfaz de Netlify.

## Marca

El nombre y el logo se definen en `src/config/brand.js` y `public/logo.png` / `public/favicon.png`. Cambiando esos valores la aplicación se adapta a otro emprendimiento. Las fechas se muestran como día/mes/año.

## Módulos y rutas

Todas las rutas funcionan con el backend real (`VITE_API_MODE=http`) y en modo demo. Si se agrega un módulo que el backend todavía no tiene, el menú lo muestra como "pronto" hasta que exista.

| Ruta | Historia | Acceso | Backend real |
| --- | --- | --- | --- |
| `/login` | HU01 | público | conectado |
| `/auth/accept-invitation` | HU01 / HU15 (enlace del correo de invitación) | público | conectado |
| `/auth/reset-password`, `/auth/forgot-password` | HU01 (recuperar contraseña) | público | conectado |
| `/productos`, `/productos/nuevo`, `/productos/:id` | HU02 | todos | conectado |
| `/costos`, `/costos/historial` | HU03 | todos | conectado |
| `/costos/parametros` | HU13 | administrador | conectado |
| `/stock` (consulta + producción) | HU04, HU05 | todos | conectado |
| `/stock` (ajuste) | HU06 | administrador | conectado |
| `/stock/movimientos` | HU14 | administrador | conectado |
| `/ventas`, `/ventas/nueva`, `/ventas/:id` | HU07, HU12 | todos | conectado |
| anular / devolver (en `/ventas/:id`) | HU10, HU11 | administrador | conectado |
| `/gastos` | HU08 | administrador | conectado |
| `/dashboard` | HU09 | administrador* | conectado |
| `/usuarios` | HU15 | administrador | conectado |

\* Los operadores pueden habilitarse con `OPERATOR_CAN_VIEW_DASHBOARD` en `src/features/auth/permissions.js`.

## Invitaciones y recuperación de contraseña

El acceso es solo por invitación (ver `4_docs/autenticacion.md`). El correo de Supabase abre `/auth/accept-invitation#token_hash=...`:

1. La pantalla lee `token_hash` del fragmento, lo borra de la barra de direcciones y llama a `POST /api/auth/verify` con `type: "invite"` (el enlace es de un solo uso).
2. Con la sesión devuelta, la persona define su contraseña (mínimo 12 caracteres) y se llama a `PATCH /api/auth/password`. Si el servidor rechaza la contraseña, puede corregirla sin volver a abrir el enlace.
3. Se guarda la sesión vigente y se entra a la aplicación.

La recuperación usa `/auth/forgot-password` (pide el correo; la respuesta es genérica) y `/auth/reset-password#token_hash=...` con `type: "recovery"`. Para que los enlaces funcionen hay que configurar en Supabase la **Site URL** con la dirección publicada del frontend y copiar las plantillas de `2_backend/supabase/templates`. En modo demo (`VITE_API_MODE=mock`) se puede probar con `/auth/accept-invitation#token_hash=demo`.

## Estructura y cómo se suma un módulo

```
src/
  modules.js           descubre src/features/*/module.js (rutas, menú, pantalla inicial)
  config/brand.js      nombre y logo
  lib/                 cliente HTTP (renovación de token), sesión, fechas, formatos
  components/          layout, modales, DateField y componentes base (Tailwind)
  services/
    index.js           ÚNICO punto de acceso a datos: `import { api } from 'services'`
    mock/              backend simulado
      ops/             reglas de negocio por módulo (puras, con tests)
      slices/          operaciones de la API por módulo
      seeds/           datos de ejemplo por módulo (se ejecutan por orden de nombre)
    http/modules/      implementaciones reales, una por módulo del backend
  features/<modulo>/   pantallas + module.js
```

Un módulo nuevo = su carpeta en `features/` (con `module.js`) + sus archivos en `services/mock/{ops,slices,seeds}` y, cuando exista el backend, `services/http/modules/`. No hay que editar `App.jsx`, el menú ni los registros.
