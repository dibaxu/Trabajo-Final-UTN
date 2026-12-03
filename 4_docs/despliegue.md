# Despliegue

La aplicación se publica en tres servicios. Cada uno se configura una sola vez; después, cada `git push` a la rama principal genera un deploy nuevo.

| Parte | Servicio | Carpeta | Qué publica |
| --- | --- | --- | --- |
| Base de datos y autenticación | Supabase | `2_backend/supabase` | PostgreSQL, Auth y (a futuro) Storage |
| API | Vercel | `2_backend` | NestJS (`/api/...`) |
| Interfaz | Netlify | `1_frontend` | React compilado (`dist`) |

```text
Navegador ──► Netlify (React) ──HTTPS──► Vercel (NestJS /api) ──► Supabase (PostgreSQL + Auth)
```

El navegador solo habla con la API de Nest: las tablas no son accesibles desde el frontend (RLS activo y sin permisos para `anon`/`authenticated`).

**Orden recomendado:** 1) Supabase, 2) Vercel, 3) Netlify, 4) volver a Supabase y a Vercel para cargar las URLs definitivas, 5) verificación.

## 1. Supabase

1. Crear el proyecto y anotar: **Project URL**, **publishable key**, **secret key** (Project Settings → API Keys) y la cadena **Connect → Session pooler** (usar el pooler si la red es solo IPv4).
2. Descargar el certificado CA (Database Settings → SSL Configuration) y guardarlo como `2_backend/certs/prod-ca-2021.crt` (ya está versionado; es público).
3. Aplicar las migraciones desde `2_backend`:

   ```powershell
   npm ci
   npm run supabase -- login
   npm run supabase -- link --project-ref TU_PROJECT_REF
   npm run db:migration:list
   npm run db:push:dry
   npm run db:push
   ```

   `db:push` modifica la base remota: revisar antes la salida de `db:push:dry`. Más detalles y qué hacer si la base ya tenía el script inicial en [3_database/README.md](../3_database/README.md).
4. Authentication → **Sign In / Providers**: desactivar *Allow new users to sign up* y los usuarios anónimos; exigir contraseñas de al menos 12 caracteres.
5. Authentication → **URL Configuration**: *Site URL* = URL pública del frontend (sin barra final) y, en *Redirect URLs*, agregar `https://<frontend>/auth/accept-invitation` y `https://<frontend>/auth/reset-password`.
6. Opcional: copiar `2_backend/supabase/templates/invite.html` y `recovery.html` en las plantillas **Invite user** y **Reset password** (Authentication → Emails). Con ellas el enlace del correo apunta directo al frontend con `token_hash`. Sin personalizarlas también funciona con las plantillas estándar.
7. El servicio de correo incluido en Supabase tiene límites de destinatarios y frecuencia; para invitar a personas fuera del equipo hay que configurar un SMTP propio.
8. **Primer administrador** (una sola vez, sin endpoint público): invitarlo desde el Dashboard (*Authentication → Users → Invite user*) y, antes de usar el correo, ejecutar en el SQL Editor el `INSERT` de [autenticación](autenticacion.md#configuración-y-puesta-en-marcha) con su correo y nombre. Después ese administrador invita al resto desde la pantalla **Usuarios**.

## 2. Vercel (backend)

1. *Add New Project* → importar el repositorio. **Root Directory:** `2_backend`. **Framework Preset:** NestJS. **Node.js Version:** `24.x`.
2. Variables de entorno (Production y los Preview que se usen):

   | Variable | Valor |
   | --- | --- |
   | `NODE_ENV` | `production` |
   | `FRONTEND_ORIGIN` | Origen exacto del frontend, sin ruta ni barra final. Ej.: `https://trabajo-final-utn-frontend.netlify.app` |
   | `DATABASE_URL` | Cadena del *Session pooler* con la contraseña de PostgreSQL (caracteres reservados codificados) |
   | `DATABASE_SSL` | `true` |
   | `DATABASE_CA_PATH` | `./certs/prod-ca-2021.crt` |
   | `DATABASE_POOL_MAX` | `5` (o menos en el plan gratuito) |
   | `SUPABASE_URL` | Project URL |
   | `SUPABASE_PUBLISHABLE_KEY` | Clave publicable |
   | `SUPABASE_SECRET_KEY` | Clave secreta. **Solo en el backend.** |
   | `NODE_OPTIONS` | `--experimental-require-module` |

3. Guardar las variables **antes** de desplegar: un deploy existente conserva la configuración anterior.
4. Comprobar `https://<backend>.vercel.app/api/health` (debe responder `200`) y `https://<backend>.vercel.app/api/docs` (Swagger).

## 3. Netlify (frontend)

El archivo [`netlify.toml`](../netlify.toml) de la raíz ya define el build: base `1_frontend`, comando `npm run build`, publicación en `dist` y la regla que reescribe cualquier ruta a `index.html` (para que `/productos` o `/auth/accept-invitation` funcionen al recargar).

1. *Add new site* → importar el repositorio (sin cambiar lo que toma de `netlify.toml`).
2. Site configuration → Environment variables:

   | Variable | Valor |
   | --- | --- |
   | `VITE_API_MODE` | `http` |
   | `VITE_API_URL` | `https://<backend>.vercel.app/api` |

   Si `VITE_API_MODE` no se define, la aplicación se publica en **modo demostración** (datos simulados en el navegador). Las variables `VITE_*` se leen al compilar: después de cambiarlas hay que volver a desplegar.
3. Desplegar y abrir la URL pública.

## 4. Cerrar el circuito

- Copiar la URL de Netlify en `FRONTEND_ORIGIN` (Vercel) y en *Site URL* / *Redirect URLs* (Supabase), y volver a desplegar el backend.
- Si cambia el dominio del frontend, repetir ese paso: sin él el navegador bloquea las peticiones por CORS y los enlaces de invitación redirigen mal.

## 5. Verificación

1. `GET /api/health` responde `200`.
2. Iniciar sesión con el primer administrador.
3. Crear una categoría y un producto; registrar producción de unidades y ver el stock.
4. En **Costos**, cargar tarifas, guardar una estimación y marcarla vigente; el costo del producto debe actualizarse.
5. Registrar una venta, anularla y registrar otra con devolución parcial; el stock debe reponerse y el historial de movimientos mostrar `VENTA`, `ANULACION` y `DEVOLUCION`.
6. Desde **Usuarios**, invitar a otra persona, abrir el correo y definir su contraseña.
7. Verificar que **Gastos** y **Resumen** aparecen como "pronto" mientras el backend no los publique (ver [INTEGRACION.md](../1_frontend/INTEGRACION.md)).

## Problemas frecuentes

| Síntoma | Causa probable | Solución |
| --- | --- | --- |
| "No se pudo conectar con el servidor." | `VITE_API_URL` mal escrita o backend caído | Revisar la URL (debe terminar en `/api`) y `/api/health`; volver a desplegar el frontend tras cambiarla |
| Error CORS en la consola del navegador | `FRONTEND_ORIGIN` no coincide exactamente con el origen del frontend | Corregirla (sin barra final) y redeplegar el backend |
| Módulos en "pronto" aunque el backend los tiene | Falta el archivo en `1_frontend/src/services/http/modules/` o el sitio se compiló en modo `mock` | Ver `INTEGRACION.md`; comprobar `VITE_API_MODE=http` y redeplegar |
| El enlace del correo abre "enlace no válido" | Ya se usó, venció o *Site URL*/*Redirect URLs* no coinciden | Reenviar la invitación desde **Usuarios** y revisar la configuración de URLs en Supabase |
| `ERR_REQUIRE_ESM` en los logs de Vercel | Falta `NODE_OPTIONS=--experimental-require-module` | Agregar la variable y redeplegar |
| `503` en `/api/health` | `DATABASE_URL` o certificado incorrectos | Revisar la cadena (usar el *Session pooler* si no hay IPv6) y `DATABASE_CA_PATH` |
| `401` en todas las llamadas tras un rato | Sesión vencida o revocada | Volver a iniciar sesión; si persiste, revisar el reloj del dispositivo |
| Los correos no llegan | Límite del SMTP integrado de Supabase | Configurar un SMTP propio |

## Desarrollo local

Para trabajar sin servicios externos: `npm run dev` en `1_frontend` (modo demo, sin variables). Para probar contra una API local: `VITE_API_MODE=http` y `VITE_API_PROXY_TARGET=http://localhost:3000` en `1_frontend/.env`, y el backend con `npm run start:dev` (ver [README del backend](../2_backend/README.md)). La base local se levanta con Docker y Supabase CLI (`npm run db:start` y `npm run db:reset`).
