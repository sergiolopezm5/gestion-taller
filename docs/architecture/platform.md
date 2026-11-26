# Plataforma del proveedor (`apps/platform-*`)

App aparte de la del taller (ADR 0003 y 0004): la usa solo el equipo del proveedor (OWNER y SUPPORT). BD propia (`platform`), sin relación con la BD de los talleres. Tiene el equipo, el acceso con TOTP y la auditoría (T-0004), y clientes, instancias y talleres gestionados con sus estados y secretos de alta (T-0005). Todavía no habla con ninguna instancia: el contrato `/v1` llega en T-0012 y las licencias en T-0006.

Endpoints y modelo, siempre al día: [`platform-api-endpoints.md`](../_generated/platform-api-endpoints.md) y [`platform-data-model.md`](../_generated/platform-data-model.md). Decisiones: `docs/decisions/0003-*` y `0004-*`.

## Estructura

| Pieza | Qué es |
|---|---|
| `apps/platform-api` | NestJS 10 + Prisma 5. Módulos: `common` (guards, decoradores, validadores de texto), `auth`, `sessions`, `team`, `audit`, `health`, `config`, `lifecycle` (transiciones y secretos, puros), `clients`, `instances`, `managed-tenants`, `overview`. Lockfile y Dockerfile propios. No importa nada de `apps/backend` |
| `apps/platform-web` | React 19 + Vite. Copia sus tokens y primitivas (D-048). Sirve estático con `node server.cjs` (puerto 8080) |
| `docker-compose.platform.yml` | `platform-postgres`, `platform-migrate`, `platform-api`, `platform-web`, `platform-proxy` (Caddy). Proyecto `gestion-plataforma`, red y volúmenes propios |
| `docker/platform-proxy/Caddyfile` | Un solo sitio (`PLATFORM_ADMIN_URL`): lista blanca de IP, cabeceras de seguridad, `/api/*` a la API (sin el prefijo) y el resto al web |
| `scripts/platform/` | `backup-db.sh`, `backup-audit.sh`, `restore-db.sh` |

## Variables de entorno

Plantilla: `.env.platform.example` (solo marcadores `CAMBIAR_...`; la API y los scripts los rechazan).

| Variable | Quién | Notas |
|---|---|---|
| `DATABASE_URL` | API | Obligatoria. En el compose la construye con el rol `platform_runtime` (API) o el dueño (migrate) |
| `TEAM_TOTP_ENCRYPTION_KEY` | API | 32 bytes en base64 (`openssl rand -base64 32`). Cifra los secretos TOTP (AES-256-GCM) |
| `TEAM_SESSION_SECRET` | API | Al menos 32 bytes. HMAC de los tokens de sesión |
| `PORT`, `HOST` | API | Opcionales (3000, 0.0.0.0) |
| `POSTGRES_DB/USER/PASSWORD` | postgres, migrate | El usuario es el dueño de las tablas |
| `PLATFORM_RUNTIME_DB_PASSWORD` | migrate, API | Clave del rol `platform_runtime` (mínimo 16 caracteres) |
| `PLATFORM_ADMIN_URL` | proxy | URL del panel, con puerto si no es 443 |
| `PLATFORM_PUBLIC_URL` | (reservada) | Para la API de instancias `/v1` de T-0012. Aún no la usa nadie |
| `ADMIN_ALLOWED_CIDRS` | proxy | CIDR separados por espacios y entre comillas. Fuera de la lista: 403. **En el VPS, solo IP/VPN reales: sin rangos privados ni del bridge de Docker** (IPv6 y docker-proxy llegarían como `172.x.0.1`) |
| `PLATFORM_HTTPS_PORT` | proxy | Puerto HTTPS publicado (443; 8443 en local) |
| `PLATFORM_TLS_MODE` | proxy | `local_certs` solo en local (CA interna). Vacío: Let's Encrypt por TLS-ALPN-01 |
| `BACKUP_DIR`, `PLATFORM_BACKUP_REMOTE`, `PLATFORM_BACKUP_AGE_RECIPIENT` | scripts | Directorio de backups (modo 700), destino rsync/scp opcional y clave pública `age` opcional para cifrar |

Sin valores por defecto para los secretos: si falta uno o es un marcador, la API termina con exit 1.

## Primer OWNER

No hay alta pública. Con la plataforma arrancada:

```bash
docker compose -f docker-compose.platform.yml --env-file .env.platform run --rm platform-api \
  pnpm team:create-owner --email tu@correo.com --name "Tu nombre" [--ask-password]
```

Sin `--ask-password` genera una contraseña temporal y la muestra una vez (hay que cambiarla en el primer acceso; caduca a las 72 h). Solo funciona si no hay ningún OWNER activo, salvo con `--force-additional`. Queda auditado (`team.owner_created_cli`). En el primer acceso se da de alta el TOTP y se muestran 10 códigos de recuperación, una sola vez.

## Cómo correrlo en local

**API + web en desarrollo** (sin proxy ni TLS; usa Chrome o Firefox, que aceptan cookies `Secure` en `localhost`):

```bash
docker run -d --rm --name platform-pg -p 55432:5432 -e POSTGRES_PASSWORD=dev -e POSTGRES_DB=platform postgres:15.5
cd apps/platform-api
# .env local (no versionado) con:
#   DATABASE_URL=postgresql://postgres:dev@localhost:55432/platform
#   TEAM_TOTP_ENCRYPTION_KEY=<openssl rand -base64 32>
#   TEAM_SESSION_SECRET=<openssl rand -base64 48>
pnpm install && pnpm exec prisma migrate dev && pnpm team:create-owner --email a@b.co --name Dev
set -a; source .env; set +a; pnpm start:dev          # :3000
cd ../platform-web && pnpm install && pnpm dev       # el proxy de Vite reenvía /api a la API
```

**Stack completo con TLS local** (solo en local hace falta incluir el rango del gateway de Docker Desktop en la lista blanca; en el VPS no): copia `.env.platform.example` a `.env.platform` (no versionado), genera los secretos y pon `PLATFORM_ADMIN_URL=https://localhost:8443`, `PLATFORM_HTTPS_PORT=8443`, `PLATFORM_TLS_MODE=local_certs` y en `ADMIN_ALLOWED_CIDRS` la IP con la que llegas. Con Docker Desktop llegas con la IP del gateway del bridge (p. ej. `192.168.65.1`): añade `192.168.0.0/16` y `172.16.0.0/12` solo en tu `.env.platform` local. Después:

```bash
docker compose -f docker-compose.platform.yml --env-file .env.platform up -d --build   # migra solo
curl -skI https://localhost:8443/        # el certificado es de la CA interna de Caddy (-k)
```

En el VPS la lista blanca ve la IP real (DNAT de iptables).

## Clientes, instancias y talleres (T-0005)

| Entidad | Estados | Notas |
|---|---|---|
| `Client` | `ACTIVE` → `DELETED` | NIF/CIF opcional, normalizado y **no único**: el alta y la edición devuelven `duplicateTaxId` como aviso (D-053). La baja se bloquea (409 con `pending`) mientras quede una instancia o un taller sin dar de baja (D-054) |
| `Instance` | `PENDING_REGISTRATION` → `ACTIVE` ↔ `SUSPENDED` → `DELETED` | `SAAS` (una sola no borrada: índice único parcial; sin cliente; nace `ACTIVE`; la crea el OWNER con reauth, D-055) o `DEDICATED` (con cliente; nace `PENDING_REGISTRATION` con token de registro). Zona horaria `Europe/Madrid`, plazo 7 d (1–60) y ventana `03:00-05:00` por defecto. Ya lleva las columnas de clave y heartbeat de T-0012, sin escribir |
| `ManagedTenant` | `PENDING` → `ACTIVE` ↔ `SUSPENDED` → `DELETED` (+ `ADOPTED`, T-0012) | Solo se dan de alta en la SaaS (en dedicadas los crea el instalador). `platformRef` = uuid aleatorio único. Nace `PENDING` con el email del SUPERADMIN y el código de activación |

- **Transiciones** en `src/lifecycle/transitions.ts`: `ACTIVE ↔ SUSPENDED`, cualquiera → `DELETED` (irreversible). Se aplican con `updateMany` condicionado al estado de partida (409 si cambió en carrera). Ningún paso a `ACTIVE` desde `PENDING*` se hace en el panel: llegará con el contrato v1 (D-057).
- **Baja de una instancia** → sus talleres pasan a `DELETED` en la misma transacción (un `tenant.deleted` por taller) y se borran los hashes de token y código. Suspender una instancia no cambia sus talleres.
- **Suspender o dar de baja la SaaS** exige `confirmName` (el nombre exacto) además del motivo. Todas las transiciones piden `reason` (3–500).
- **Secretos de un solo uso** (`src/lifecycle/secrets.ts`), solo en la respuesta del alta o de la regeneración (`secret`); en BD solo SHA-256 + caducidad:
  - Token de registro (dedicadas): 256 bits en base64url, 72 h, regenerable por OWNER y SUPPORT solo en `PENDING_REGISTRATION`.
  - Código de activación (talleres): 120 bits en base32 Crockford con guiones, 7 días, regenerable solo por el OWNER con reauth, solo en `PENDING` y con `ownerActivated=false` (D-036).
- Las vistas de la API nunca incluyen hashes (`hasRegistrationToken`/`hasActivationCode` y su caducidad). Los textos (DTO) se recortan, tienen longitud máxima y no admiten caracteres de control; el panel los pinta como texto.

## Roles

| Acción | OWNER | SUPPORT |
|---|---|---|
| Ver clientes, instancias, talleres y recuentos (`GET /clients`, `/instances`, `/instances/:id/tenants`, `/overview`) | sí | sí |
| Alta y edición de clientes, instancias dedicadas y talleres; regenerar el token de registro | sí | sí |
| Alta de la instancia SaaS; suspender, reactivar y dar de baja (clientes, instancias, talleres); regenerar el código de activación | sí, con TOTP reciente (5 min) | no |
| Ver auditoría (`GET /audit`) | sí | sí |
| Ver el equipo (`GET /team`) | sí | no |
| Alta, rol, desactivar/reactivar (también desbloquea), reset 2FA, revocar sesiones | sí, con TOTP reciente (5 min) | no |
| `/auth/*` propio (me, reauth, logout, contraseña) | sí | sí |

Nunca puede quedar el equipo sin un OWNER activo (se comprueba en transacción con las filas de OWNER bloqueadas).

- **Contraseñas temporales** (alta, reset-2fa y CLI sin `--ask-password`): se devuelven una vez, obligan a cambiarlas y caducan a las 72 h. Una temporal caducada da el mismo error genérico de credenciales; el OWNER genera otra con `POST /team/:id/reset-2fa`, que además borra el TOTP, cierra las sesiones y pide el alta de un 2FA nuevo.
- **Desbloqueo:** una cuenta bloqueada por intentos fallidos la desbloquea otro OWNER con `POST /team/:id/reactivate` (pone `failedAttempts` a 0 y `lockedUntil` a null aunque la cuenta ya esté activa).
- Contraseñas: mínimo 12 caracteres y máximo 72 **bytes** UTF-8 (límite de bcrypt).

## Contrato resumido

Todo bajo `/api` en el proxy (la API no lleva prefijo). Cookie `__Host-platform_session` (HttpOnly, Secure, SameSite=Strict, Path=/). Los métodos que no son GET exigen `X-Platform-Request: 1`. Sin CORS. Rutas, cuerpos y roles: [`platform-api-endpoints.md`](../_generated/platform-api-endpoints.md). Errores en español: 401 sin sesión, 403 rol/CSRF/`REAUTH_REQUIRED`/`PASSWORD_CHANGE_REQUIRED`/`TOTP_INVALID`, 409 conflicto, 423 `ACCOUNT_LOCKED` (con `retryAfter`), 429 rate limit.

## Sesión, TOTP y defensas

- **Flujo:** `POST /auth/login` crea una sesión **parcial** (5 min); `POST /auth/totp` (o el alta del 2FA) la cambia por una **completa** de 8 h con un token nuevo. El token solo se guarda como HMAC-SHA256 en `TeamSession`.
- **Deny por defecto:** un guard global rechaza todo salvo `@Public()`; las sesiones parciales solo entran en `@PartialSession()`. `RolesGuard` falla si una ruta no pública no declara `@Roles()`.
- **TOTP:** RFC 6238 (SHA1, 6 dígitos, 30 s) con `node:crypto`, tolerancia de ±1 paso, sin reutilizar un paso ya usado (`lastTotpStep`, actualización atómica). Secreto cifrado con AES-256-GCM atado al id del usuario. Códigos de recuperación de 80 bits, guardados con SHA-256 y de un solo uso.
- **Re-autenticación:** las acciones de equipo llevan `@RequireReauth()`: piden `POST /auth/reauth` con un código TOTP en los últimos 5 min.
- **Bloqueo:** desde el 5.º fallo, 1 min y se duplica hasta 1 h. También cuenta para emails inexistentes (en memoria), así que la respuesta no delata cuentas. Se compara siempre contra un hash bcrypt (coste 12), exista o no el usuario.
- **Rate limit:** 30 por IP y 10 por email o usuario cada 15 min en login, totp, password, 2fa/enable y reauth. Responde 429 con `Retry-After`.
- **CSRF:** cabecera `X-Platform-Request: 1` además de SameSite=Strict. **IP real:** `trust proxy` = 1 salto; Caddy fija `X-Forwarded-For`.
- **Cabeceras (Caddy):** CSP sin scripts inline, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `nosniff`, HSTS, `Permissions-Policy` restrictiva. La API añade `Cache-Control: no-store`.

## Rol `platform_runtime` y auditoría

La migración inicial crea `platform_runtime` (NOLOGIN) con `SELECT, INSERT` solo en `AuditEvent` y `SELECT`/`INSERT`/`UPDATE` (por columnas) en `TeamUser` y `TeamSession` y `DELETE` solo en `TeamSession`, sin `TRUNCATE` ni DDL. `Client`, `Instance` y `ManagedTenant` (T-0005) tienen `SELECT`/`INSERT` y `UPDATE` solo de las columnas que escribe el panel: sin `id`, `createdAt`, `platformRef`, `type`, `clientId`/`instanceId` ni las columnas de clave y heartbeat (se concederán en T-0012, D-056); sin `DELETE` ni `TRUNCATE` (borrado lógico, D-026). `UPDATE` es **por columnas** y excluye `id`, `createdAt`, `email`, `tokenHmac`, `userId`..., y las claves foráneas de la auditoría son `ON UPDATE/DELETE RESTRICT`: no se puede reescribir el id de un usuario ni arrastrar la auditoría. El dueño de las tablas es el rol de migración. `platform-migrate` ejecuta `prisma migrate deploy` y `prisma/scripts/grant-runtime-login.cjs`, que da `LOGIN` y la clave de `PLATFORM_RUNTIME_DB_PASSWORD`. La API se conecta siempre como `platform_runtime`, así que una inyección o un bug no pueden alterar la auditoría.

`AuditService.record()` filtra secretos (claves tipo password, hash, token, secret, totp, recovery...) y se ejecuta en la misma transacción que el cambio. Se auditan: altas, ediciones (antes/después), transiciones con motivo y emisión de secretos (sin el secreto, solo `expiresAt`) de clientes, instancias y talleres; login correcto y fallido, alta y baja de TOTP, uso de códigos de recuperación, cambios de contraseña, reauth, cambios del equipo, revocación de sesiones y el alta de OWNER por CLI. Los textos que vienen del cliente (email intentado, user-agent) se tratan como no confiables: la UI los pinta solo como texto.

Copia fuera del host: `scripts/platform/backup-audit.sh` exporta `AuditEvent` a JSONL y `backup-db.sh` hace el `pg_dump`; ambos copian a `PLATFORM_BACKUP_REMOTE` si está definida. Restauración: `scripts/platform/restore-db.sh` (ver la sección 11 de `docs/deployment-vps.md`).

## Límites conocidos

- El rate limit y el bloqueo de emails inexistentes viven en memoria: válido con **una sola instancia** de API, y se reinician con ella.
- Un código TOTP no se reutiliza: una re-autenticación justo después del login necesita el código siguiente (hasta 30 s).
- El grupo `docker` equivale a root en el host y no aísla secretos entre el taller y la plataforma si comparten VPS (SEC-16). Los backups van sin cifrar salvo que se defina `PLATFORM_BACKUP_AGE_RECIPIENT`; la copia remota debe ir a un destino de confianza.
- Red: `platform-postgres`, `platform-migrate`, `platform-api` y `platform-web` están en una red `internal` (sin salida a Internet); solo `platform-proxy` publica puerto (IPv4) y sale a Internet para ACME.
- Misma máquina que el taller de producción (D-028, SEC-16 abierto): hay que mudarla a un VPS aparte antes de lanzar a clientes.
- Cuando el taller pase a TLS, los dos necesitarán el 443: hará falta un proxy frontal común (D-050).
