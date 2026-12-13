# T-0064 · Log

## 2026-12-13 · Sesión 1 (Opus 5.5, orquestador)

Rama: `feat/T-0064-sesion-larga-recordarme` (desde `dev`). Plan aprobado por el usuario.

### Decisiones del usuario
- Duraciones por defecto (D-360 confirmada): 12 h de inactividad con cookie de sesión, sin «Recordarme»; 30 d con «Recordarme»; 90 d en la PWA instalada; **tope absoluto de 365 d**. Todo por entorno.
- El token de acceso vive **solo en memoria**, no en localStorage.

### Diseño de seguridad (agente `security`, paso 1: APTO con 7 correcciones, ya incorporadas)

**Amenazas**
- **XSS**: el token de acceso solo está en memoria (ni sessionStorage, ni IndexedDB, ni SW, ni `BroadcastChannel`, que solo lleva `{type:'logout'}`) y el refresh es HttpOnly. Mientras está activo, un XSS puede hacer lo mismo que el usuario, incluido renovar y sacar un token de 15 min, pero nunca ve el refresh. La defensa de fondo sigue siendo la CSP (SEC-06, en Report-Only).
- **CSRF en refresh y logout**: SameSite=Strict trabaja por *sitio*. Son el mismo sitio los subdominios de `lopezmilan.es`, otro puerto de la misma IP en LAN con TLS off y `localhost:5173` frente a `:3000`. Hacen falta además:
  - (a) la cabecera obligatoria `X-Requested-With: gestion-taller`, con el valor exacto, que obliga al preflight;
  - (b) un **Origin estricto**: tiene que venir, y ser de `CORS_ALLOWED_ORIGINS` (la lista explícita) o tener el mismo host que la petición (`X-Forwarded-Host` si hay trust proxy; si no, `Host`). La regla de redes privadas no cuenta. Si falta `Origin`, 403.
  - El login lleva solo la cabecera.
- **Robo y reutilización**: un token rotado fuera de la gracia, o uno revocado, revoca toda la familia (idempotente), devuelve 401, borra la cookie y deja un `warn` con `sessionId`, `familyId`, `tenantId`, `userId` y la IP, nunca el token. Residual: el ladrón conserva la sesión hasta que el usuario legítimo renueva.
- **Respuesta perdida o F5 con el refresh en vuelo**: hay gracia de **10 s** (constante). El token padre T0 rotado se acepta **una sola vez** (`graceUsedAt`), con **el mismo user-agent** que la sesión y si su sucesor S no está rotado ni revocado. En ese caso se revoca S, se crea S' en la familia, `T0.replacedById = S'` y se responde 200 `{access_token}` con la cookie de S'. Si falla cualquier condición, se revoca la familia. Riesgo aceptado: si las respuestas llegan en otro orden, puede haber logout (raro, porque hay Web Locks).
- **HTTP en LAN**: `SESSION_COOKIE_SECURE=auto` usa `req.secure` con trust proxy, porque Caddy fija `X-Forwarded-Proto`. Se recomienda `true` en `external` y en SaaS, y `auto` en `off` e `internal`. Con TLS off, la cookie de larga duración viaja en claro: fila SEC nueva, P2 aceptada, y aviso en el log del arranque.
- **Tenants**: la búsqueda por `tokenHash` (256 bits) no lleva `tenantId`. El tenant, el rol y `ver` salen de `User`. Si `session.tenantId ≠ user.tenantId`, se revoca la familia. `revokeAllForUser` filtra por `tenantId`. El cron global es una excepción acotada de `security.md`.
- **Enumeración**: el 401 es idéntico en todos los casos y el logout responde siempre 204.

**Decisiones para el backend**
- **Cookie `gt_refresh`, sin prefijo** (`__Host-` exige `Path=/` y Secure).
  - Atributos: `HttpOnly; SameSite=Strict; Path=<SESSION_COOKIE_PATH>`, Secure según el flag y sin Domain.
  - `Max-Age = ceil((expiresAt - now)/1000)`, solo con rememberMe o isApp.
  - Al borrarla, mismo nombre y mismo Path con `Max-Age=0`. Si llegan varias, se usa la primera.
- **Token**: `randomBytes(32)` en base64url (43 caracteres) y se valida con `^[A-Za-z0-9_-]{43}$` antes de ir a la BD. En la BD se guarda su sha256 en hex.
- **Rotación atómica**: `updateMany({where:{id, rotatedAt:null, revokedAt:null}})` dentro de una transacción. Si `count` es 0, se relee la fila y se pasa a gracia o a reutilización. La gracia se consume igual, con `graceUsedAt: null`.
- **Orden de `rotate`**:
  1. no existe → 401;
  2. revocado → revocar la familia y 401;
  3. rotado → gracia o revocar la familia;
  4. caducado (`expiresAt` o `absoluteExpiresAt`) → 401;
  5. usuario inexistente, otro tenant u otra `ver` → revocar la familia y 401;
  6. rotar.
  Cualquier 401 borra la cookie; un 429 o un 5xx no.
- **Limitador**: ventana fija de **60 por minuto y por IP**, compartida por refresh y logout y aplicada antes de leer la cookie. Responde 429 con `Retry-After`.
- **Respuestas y cabeceras**: `Cache-Control: no-store` en login y refresh.
- **CORS**: `credentials: true` **solo para los orígenes de la lista explícita**; `X-Requested-With` va en `allowedHeaders`. En desarrollo, `CORS_ALLOWED_ORIGINS=http://localhost:5173` en `docker-compose.yml`.
- **Configuración**: `SESSION_COOKIE_PATH` se valida al arrancar (empieza por `/`, sin `;` ni espacios) y sale en el log del arranque.
- **Modelo y limpieza**:
  - `userAgent` se recorta a 512;
  - índices `[tenantId, userId]`, `[familyId]` y `[expiresAt]`;
  - el cron borra por `expiresAt` o `revokedAt` con más de 7 días, nunca por `rotatedAt`.
- **`isApp`** lo declara el cliente: solo alarga su propia sesión y se documenta.
- Regla para el futuro: todo cambio de contraseña sube `tokenVersion`.

**Frontend**
- Se cierra la sesión (`expireSession`) **solo si el refresh da 401**.
- Con 429, 5xx o un error de red no se cierra: se reintenta tras `Retry-After`.
- `refreshSession` no pasa por el tratamiento de 401 de `toApiError`, y cada petición se reintenta una sola vez.

### Implementación
- **Backend** (agente `backend`):
  - Migración `20261213120000_auth_sessions`, aditiva. El SQL sale de `prisma migrate diff` porque el sandbox no tenía BD; se aplicó bien en Docker local.
  - Ficheros nuevos en `auth/`: `session-config.ts`, `session-cookie.ts`, `auth-sessions.service.ts`, `auth-sessions-cleanup.service.ts` (cron a las 03:45) y `session-request.guard.ts` (`SessionRequestGuard`, `SessionRateLimiter` y `CsrfHeaderGuard`).
  - Endpoints `POST /auth/refresh` y `POST /auth/logout`.
  - `LoginDto` gana `rememberMe` e `isApp`.
  - En `configure-http.ts`, CORS con credenciales solo para la lista explícita.
  - Variables en los tres compose y en los `.env*.example`.
- **Frontend** (agente `frontend`):
  - Ficheros nuevos: `shared/api/access-token.ts` (token en memoria, borra el heredado) y `shared/api/session-refresh.ts` (single-flight, Web Locks y `withSessionLock`).
  - `http-client.ts`: un reintento tras renovar. Solo un 401 del refresh cierra la sesión.
  - `auth-store.tsx`: refresh al arrancar, renovación al volver a la pestaña, logout por `BroadcastChannel` y logout en el servidor.
  - `route-guards.tsx`: primero `isChecking`; además `PublicOnly` guarda el destino al montar.
  - Casilla «Recordarme en este dispositivo», marcada en modo app.
- **Desviaciones aceptadas por security**:
  - el limitador va antes de la cabecera y del Origin;
  - un 403 en el refresh es transitorio en el front;
  - el refresh se hace con `fetch` directo.
- **Correcciones mías**:
  - `docker-compose.yml` de desarrollo: `CORS_ALLOWED_ORIGINS` añade `http://localhost:8080`, el frontend de ese compose;
  - arreglos de la revisión de security (SEC-50): `CsrfHeaderGuard` en el login (antes se podía hacer CSRF de login con un formulario `urlencoded`); el logout dentro del lock de la renovación (`withSessionLock`); un reintento del logout si falla;
  - nota en el README del front sobre `SESSION_COOKIE_PATH=/api/auth` con el proxy de Vite.

### Verificación
- `qa`: LISTO. `security`, revisión final: APTO, con 5 P3; los tres de SEC-50 se cierran en esta tarea.
- Backend: `pnpm build` OK y `pnpm test` con 169 suites y 3905 tests. `npx eslint src/auth src/config src/testing` limpio.
- Frontend: `pnpm lint` OK, `pnpm build` OK y `pnpm test` con 135 ficheros y 1158 tests.
- `node scripts/docs/generate.mjs`: regenerado. Refresh y logout salen como `PÚBLICO`, que es intencionado.
- **Docker local** (Postgres real, `JWT_EXPIRES_IN=1m` con un override del scratchpad):
  - login sin cabecera → 403;
  - login con «Recordarme» → cookie `Max-Age=2592000`, `Path=/auth`, sin Domain;
  - refresh → 200 y `/me` con el token nuevo → 200;
  - refresh sin Origin → 403;
  - **dos refresh simultáneos con la misma cookie → los dos 200 (uno entra por la gracia) y una sola sesión viva en la familia**;
  - reutilizar un token rotado hace más de 10 s → 401, familia revocada (los sucesores dan 401) y `warn` sin token;
  - logout → 204 con `Max-Age=0`, y el refresh viejo → 401;
  - preflight desde `localhost:8080` con credenciales y desde una IP privada sin credenciales.

### Cierre
- Aprobada por el usuario el 2026-12-13. Modelo Opus 5.5, esfuerzo high. Decisiones: D-359, D-360 (confirmada, tope 365 d) y D-395 a D-399. ADR 0010.
- Pendientes:
  - T-0042 (límite de intentos del login): completa el límite de refresh y logout de D-398.
  - Activar TLS en el VPS: con TLS off la cookie de 30 a 90 d viaja en claro (SEC-48).
  - Avisar en la release: cada dispositivo vuelve a entrar una vez tras desplegar.
  - Checkbox nativo en el login (no hay primitiva en el design system).
  - Tests de concurrencia con Prisma simulado. Verificados en Docker con Postgres real.
