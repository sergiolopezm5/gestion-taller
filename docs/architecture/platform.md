# Plataforma del proveedor (`apps/platform-*`)

App aparte de la del taller (ADR 0003 y 0004): la usa solo el equipo del proveedor (OWNER y SUPPORT). BD propia (`platform`), sin relación con la BD de los talleres. Tiene el equipo, el acceso con TOTP y la auditoría (T-0004), y clientes, instancias y talleres gestionados con sus estados y secretos de alta (T-0005). Habla con las instancias por el contrato `/v1` (registro, latido y estado deseado firmado, T-0012; [`platform-contract.md`](platform-contract.md)); planes y licencias con features firmadas (T-0006); límites, caducidad y estados de licencia en T-0014.

Endpoints y modelo, siempre al día: [`platform-api-endpoints.md`](../_generated/platform-api-endpoints.md) y [`platform-data-model.md`](../_generated/platform-data-model.md). Decisiones: `docs/decisions/0003-*` y `0004-*`.

## Estructura

| Pieza | Qué es |
|---|---|
| `apps/platform-api` | NestJS 10 + Prisma 5. Módulos: `common` (guards, decoradores, validadores de texto), `auth`, `sessions`, `team`, `audit`, `health`, `config`, `lifecycle` (transiciones y secretos, puros), `clients`, `instances`, `managed-tenants`, `overview` y `contract` (la API pública `/v1`: registro, latido, rotación, firma y llavero). Lockfile y Dockerfile propios. No importa nada de `apps/backend` |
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
| `PLATFORM_PUBLIC_URL` | proxy | URL del host **público** de `/v1` (otro dominio, **sin** lista blanca de IP). Obligatoria en el compose; requiere su propio registro DNS |
| `PLATFORM_PUBLIC_PORT` | API, proxy | Puerto interno del listener público de la API (3001 en el compose). Sin valor por defecto en la API; debe ser distinto de `PORT` |
| `PLATFORM_SIGNING_KEY_FILE` | API | Ruta (dentro del contenedor) de la clave privada Ed25519 (PEM PKCS8). Debe ser un fichero con modo `0400` (sin acceso de grupo ni otros). En el host: `PLATFORM_SIGNING_KEY_HOST_FILE`, que el compose monta `:ro` solo en `platform-api` |
| `PLATFORM_SIGNING_KID` | API | `kid` de la clave de firma. Debe estar en el llavero con estado `active` y su pública debe coincidir con la derivada de la privada |
| `PLATFORM_ALLOW_TEST_SIGNING_KEY` | solo tests | `1` permite la clave TEST-ONLY (`test-only-*`). El arranque real la rechaza sin esta variable; **nunca en producción**. Si está activa, la API lo escribe en stderr |
| `PLATFORM_KEYRING_FILE` | API | Llavero público (`contracts/platform/keyring.json`, montado `:ro`; en el host `PLATFORM_KEYRING_HOST_FILE`) |
| `ADMIN_ALLOWED_CIDRS` | proxy | CIDR separados por espacios y entre comillas. Fuera de la lista: 403. **En el VPS, solo IP/VPN reales: sin rangos privados ni del bridge de Docker** (IPv6 y docker-proxy llegarían como `172.x.0.1`) |
| `PLATFORM_HTTPS_PORT` | proxy | Puerto HTTPS publicado (443; 8443 en local) |
| `PLATFORM_TLS_MODE` | proxy | `local_certs` solo en local (CA interna). Vacío: Let's Encrypt por TLS-ALPN-01 |
| `BACKUP_DIR`, `PLATFORM_BACKUP_REMOTE`, `PLATFORM_BACKUP_AGE_RECIPIENT` | scripts | Directorio de backups (modo 700), destino rsync/scp opcional y clave pública `age` opcional para cifrar |

Sin valores por defecto para los secretos ni para las variables de `/v1`: si falta uno, es un marcador, la clave no es Ed25519 o tiene permisos abiertos, o el `kid` no está `active` en el llavero, la API termina con exit 1. **Hasta que se genere la clave de producción y se añada al llavero, la plataforma no arranca** (`deployment-vps.md` §11.2b).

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
| `Instance` | `PENDING_REGISTRATION` → `ACTIVE` ↔ `SUSPENDED` → `DELETED` | `SAAS` (una sola no borrada: índice único parcial; sin cliente; nace `ACTIVE`; la crea el OWNER con reauth, D-055) o `DEDICATED` (con cliente; nace `PENDING_REGISTRATION` con token de registro). Zona horaria `Europe/Madrid`, plazo 7 d (1–60) y ventana `03:00-05:00` por defecto. Las columnas de clave y latido las escribe el contrato `/v1` (T-0012) |
| `ManagedTenant` | `PENDING` → `ACTIVE` ↔ `SUSPENDED` → `DELETED` (+ `ADOPTED`) | Los da de alta el panel solo en la SaaS; en dedicadas los crea el instalador y los anuncia la instancia (los adoptados nacen `ADOPTED`, sin cliente en la SaaS, hasta que el equipo los asigna). `platformRef` = uuid aleatorio único. Nace `PENDING` con el email del SUPERADMIN y el código de activación |

- **Transiciones** en `src/lifecycle/transitions.ts`: `ACTIVE ↔ SUSPENDED`, cualquiera → `DELETED` (irreversible). Se aplican con `updateMany` condicionado al estado de partida (409 si cambió en carrera). Ningún paso a `ACTIVE` desde `PENDING*` se hace en el panel (D-057): lo hace el sistema vía `/v1` (`SYSTEM_RULES`: instancia al registrarse, taller al reportarse por primera vez). La única salida de `ADOPTED` es `POST /instances/:id/tenants/:tid/assign`.
- **Baja de una instancia** → sus talleres pasan a `DELETED` en la misma transacción (un `tenant.deleted` por taller) y se borran los hashes de token y código. Suspender una instancia no cambia sus talleres.
- **Suspender o dar de baja la SaaS** exige `confirmName` (el nombre exacto) además del motivo. Todas las transiciones piden `reason` (3–500).
- **Secretos de un solo uso** (`src/lifecycle/secrets.ts`), solo en la respuesta del alta o de la regeneración (`secret`); en BD solo SHA-256 + caducidad:
  - Token de registro (dedicadas): 256 bits en base64url, 72 h, regenerable por OWNER y SUPPORT solo en `PENDING_REGISTRATION`.
  - Código de activación (talleres): 120 bits en base32 Crockford con guiones, 7 días, regenerable solo por el OWNER con reauth, solo en `PENDING` y con `ownerActivated=false` (D-036).
- Las vistas de la API nunca incluyen hashes (`hasRegistrationToken`/`hasActivationCode` y su caducidad). Los textos (DTO) se recortan, tienen longitud máxima y no admiten caracteres de control; el panel los pinta como texto.

## Planes y licencias (T-0006)

Sustituyen a `pnpm tenant:features` cuando la instancia tenga agente (T-0008a).

**Catálogo de features.** Es la constante `FEATURES` de `src/contract/dto/enums.ts` (`plateLookup`, `aiEstimation`, `voiceAi`, `fluidsLookup`, D-031) y es la **única fuente**: un test comprueba que coincide con el esquema JSON del contrato y que los planes sembrados son un subconjunto. Añadir una feature es un cambio aditivo del contrato: cambia la licencia firmada de las instancias (el `seq` sube en su siguiente latido) y el OWNER la añade a los planes desde /planes.

**`Plan`**
- Campos:
  - `code`: único, `^[A-Z0-9_]{2,32}$`, **inmutable**; es el que va firmado.
  - `name`.
  - `features`: lista del catálogo.
  - `maxUsers` y `maxTenants`: enteros ≥ 1, o `null` = sin límite. Se guardan, pero **no se aplican hasta T-0014**.
  - `active`.
  - `isDefault`: como mucho uno, con un índice único parcial.
- Planes sembrados por la migración: `BASE` (sin features) y `COMPLETO` (`plateLookup` y `aiEstimation`; las features nuevas no se añaden por migración, D-073: el OWNER las activa desde /planes), sin predeterminado.
- Un plan desactivado queda **congelado**: no se edita, no admite licencias nuevas y ninguna licencia puede pasar a él. Las licencias que ya lo usan siguen igual y se les pueden cambiar las sobrescrituras.
- El plan predeterminado no se puede desactivar.
- Cambiar las features de un plan cambia el estado deseado de **todas** las instancias que lo usan: su `seq` sube en el siguiente latido.

**`License`**
- Campos:
  - `scope`: `INSTANCE` en una dedicada no borrada; `TENANT` en un taller **de la SaaS** en `PENDING`, `ACTIVE` o `SUSPENDED` y con cliente.
  - `planId`.
  - `instanceId` o `tenantId`: exactamente uno, con un `CHECK` según el ámbito.
  - `clientId`: el del padre, nunca el que manda el cliente.
  - `featureOverrides`: mapa `feature → true|false`.
- Hay una licencia por instancia y una por taller.
- No puede tener licencia:
  - un `ADOPTED` sin asignar;
  - un taller de una dedicada, porque manda la licencia de la instancia;
  - la propia SaaS.
- Un taller `DELETED` conserva su licencia, pero ya no se puede cambiar.

**Features efectivas** (`src/licensing/lib/features.ts`, una función pura): las del plan, con las sobrescrituras encima. Una clave desconocida se rechaza al guardar y se ignora al calcular. La vista de la API devuelve cada feature con `value` y `source` (`plan` | `override`).

**Licencia automática** (D-075). Se crea al dar de alta una dedicada, al dar de alta un taller SaaS y al asignar un adoptado de la SaaS.
- Sin `planId`, se usa el plan predeterminado. Si no hay ninguno, no se crea licencia y el panel avisa con "Sin licencia".
- Un `planId` distinto del predeterminado exige OWNER y TOTP reciente (`assertFreshReauth`, `src/common/reauth.ts`). SUPPORT solo puede dar de alta con el predeterminado.
- Se audita como `license.created` con `automatic: true`.

**Estado firmado:** el campo `license` de [`platform-contract.md`](platform-contract.md#post-v1heartbeat). Sin licencia, `null`: la instancia no cambia nada.

**Panel**
- `/planes`.
- Sección "Licencia" en la ficha de una dedicada y en la de un taller SaaS: plan, cada feature con su origen, y las acciones de crear, cambiar de plan y sobrescribir (Heredar/Activar/Desactivar), con motivo y TOTP.
- Selector de plan en las tres altas.
- Tarjeta "Sin licencia" en Inicio (`withoutLicense`): cuenta las dedicadas no borradas y los talleres SaaS que pueden tener licencia y no la tienen.

> **Antes de activar el agente en el taller de producción** (D-072): la plataforma no importa su `plateLookupAllowed`. El OWNER asigna el taller adoptado a su cliente y le crea una licencia con las features que ya usa. Si hay un plan predeterminado, la asignación crea la licencia con ese plan: hay que elegir el plan correcto en el selector.

## Vistas del panel del contrato v1 (T-0013)

`apps/platform-web` pinta lo que la plataforma ya recibe de las instancias. Todo lo que envía una instancia (estado reportado, `detail` de las alertas, versiones, ids de despliegue, nombres de los talleres adoptados, enums que el panel aún no conoce) se pinta **como texto** con React: nunca como HTML ni dentro de un enlace (SEC-20, con test de textos hostiles). Un valor de enum desconocido se muestra tal cual en tono neutro (compatibilidad hacia delante del contrato); un valor de tipo inesperado se muestra como "—" en vez de romper la ficha (D-070).

- **Ficha de instancia** (`/instancias/:id`):
  - *Estado*: último contacto (fecha y "hace X") o "Aún no ha contactado", IP del último contacto (solo en la ficha, el listado no la trae), versión, modo, salud (`backend`, `db`, `updater`), último backup, disco libre, última actualización (estado, paso, error y despliegue, solo lectura), último estado aplicado (`seq` e `iat`) y versión del contrato.
  - *Sin contacto*: estado **derivado en el front** con la misma regla que `/overview`: `ACTIVE` o `SUSPENDED`, con clave y sin latido en 45 min (`NO_CONTACT_MS` en `features/instances/model/types.ts`, fijo; se duplica de `overview.service.ts`). También sale como badge en el listado `/instancias`, junto al número de alertas abiertas.
  - *Alertas*: las abiertas (`?open=true`) con tipo, detalle y fecha, y "Marcar como resuelta"; un interruptor enseña también las resueltas (máx. 200, las más recientes).
  - *Clave*: "Con clave"/"Sin clave", rotación pendiente (desde cuándo) y token de registro vigente; nunca hashes. "Marcar rotación de clave" solo con clave y sin rotación pendiente. "Revocar clave" muestra **una vez** el token de registro nuevo (`OneTimeSecretDialog`, estado local, mutación con `gcTime: 0` y `reset()`); en la SaaS pide además el nombre exacto (`confirmName`). Sin clave el mismo botón se llama "Emitir token de registro". Ninguna de las dos se ofrece en `DELETED` ni `PENDING_REGISTRATION`.
  - *Talleres*: recuento por estado (`tenantCounts`) y la lista, ahora **también en las dedicadas** (el alta solo en la SaaS).
- **Por asignar**: bloque encima de la lista con los talleres `ADOPTED` de la instancia. "Asignar" pide nombre (≤ 120) y cliente: en una dedicada es el de la instancia y va fijo; en la SaaS se elige entre los clientes activos. Al asignarlo pasa a `ACTIVE` y sale del bloque. El nombre `Taller adoptado · <ref8>` es un marcador hasta entonces.
- **Ficha de taller**: dueño (`ownerEmail`, o "Sin dueño asignado" en los adoptados), activación, usuarios activos y features en uso que informa la instancia, y aviso de marcador en los adoptados. El `adoptionId` **no se expone** en la vista de la API (decisión de T-0012, cubierta por test): para casar un taller con la instancia se usa la referencia (`platformRef`).
- **Inicio**: tarjetas "Sin contacto" (`instancesWithoutContact`) y "Alertas abiertas" (`openAlerts`) con enlace a `/instancias`, en tono de aviso si hay alguna.

Qué exige cada acción: la tabla de [Roles](#roles). Rotar y revocar la clave son del OWNER con TOTP reciente (ocultas a SUPPORT); resolver alertas y asignar talleres, de OWNER y SUPPORT sin reauth.

## Roles

| Acción | OWNER | SUPPORT |
|---|---|---|
| Ver clientes, instancias, talleres y recuentos (`GET /clients`, `/instances`, `/instances/:id/tenants`, `/overview`) | sí | sí |
| Alta y edición de clientes, instancias dedicadas y talleres; regenerar el token de registro | sí | sí |
| Alta de la instancia SaaS; suspender, reactivar y dar de baja (clientes, instancias, talleres); regenerar el código de activación | sí, con TOTP reciente (5 min) | no |
| Ver alertas y resolverlas; asignar nombre y cliente a un taller adoptado (`/instances/:id/alerts`, `.../tenants/:tid/assign`) | sí | sí |
| Marcar rotación de clave y revocar la clave de una instancia (`/instances/:id/key/rotation`, `.../key/revoke`) | sí, con TOTP reciente (5 min) | no |
| Ver planes y licencias (`GET /plans`, `.../license`) | sí | sí |
| Crear, editar, desactivar y reactivar planes y marcar el predeterminado; crear y cambiar licencias y sobrescrituras (`/plans`, `PUT .../license`) | sí, con TOTP reciente (5 min) | no |
| Dar de alta una dedicada o un taller, o asignar un adoptado, con licencia automática | con cualquier plan (un plan distinto del predeterminado pide TOTP reciente) | solo con el plan predeterminado |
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

## Host público `/v1`, firma y llavero (T-0012)

- **Dos apps Nest en un proceso** (`main.ts`): el panel (`AppModule`, `PORT`) y la API de instancias (`ContractAppModule`, `PLATFORM_PUBLIC_PORT`). Cada una tiene su módulo raíz, sus guards y sus pipes: el listener público no monta ninguna ruta del panel (`AuditCoreModule` es solo el servicio, sin controller) y el del panel no monta `/v1`. En Caddy, un segundo sitio `{$PLATFORM_PUBLIC_URL}` sin lista blanca solo enruta `/v1/*` (el resto, 404), con `request_body max_size 64KB`, cabeceras de seguridad y sin `Server`.
- **App pública**: guard global que deniega por defecto (autenticación de instancia salvo `@RegistrationEndpoint()`), `ValidationPipe` propio (`whitelist`, **sin** `forbidNonWhitelisted`: los campos desconocidos se ignoran), cuerpo ≤ 64 KB y un filtro que devuelve errores uniformes sin reflejar valores. Rate limit en memoria: register 10/IP, resto 120/IP y 30/instancia cada 15 min (429 con `Retry-After`).
- **Firma**: JWS compacto EdDSA con `node:crypto` (`alg` fijo, nunca de la entrada). La clave privada (`PLATFORM_SIGNING_KEY_FILE`, `0400`) solo existe en `platform-api` y solo la carga la app pública (el `Env` del panel no la lleva; `main.ts` la valida antes de crear las apps). El arranque rechaza un llavero con claves `test-only*`. El llavero `contracts/platform/keyring.json` lista solo claves públicas con su estado (`active`, `next`, `revoked`); la clave siguiente se genera y guarda fuera de línea y entra al llavero antes de usarse. `pnpm signing:generate` crea el par sin imprimir la privada. Guía de generación, rotación y compromiso: `deployment-vps.md` §11.2b.
- **Clave de instancia**: 256 bits, solo su SHA-256 en BD, comparado con `timingSafeEqual` (también contra un hash ficticio si la instancia no existe). La anterior vale 24 h tras rotar. El OWNER marca la rotación o revoca la clave (nuevo token de registro) desde el panel; en la SaaS, la revocación sin clave es la forma de obtener su primera clave.
- **Alertas** (`InstanceAlert`, una abierta por instancia y tipo): `SEQ_REGRESSION`, `MULTIPLE_ORIGINS` (dos IP en < 5 min, solo dedicadas), `UNKNOWN_TENANT_REF`, `KEY_ROTATION_STALE` (> 24 h). Se resuelven desde el panel (OWNER y SUPPORT, auditado).
- **Inicio**: `GET /overview` suma `instancesWithoutContact` (con clave y sin latido en 45 min) y `openAlerts`.

## Rol `platform_runtime` y auditoría

La migración inicial crea `platform_runtime` (NOLOGIN) con `SELECT, INSERT` solo en `AuditEvent` y `SELECT`/`INSERT`/`UPDATE` (por columnas) en `TeamUser` y `TeamSession` y `DELETE` solo en `TeamSession`, sin `TRUNCATE` ni DDL. `Client`, `Instance` y `ManagedTenant` (T-0005) tienen `SELECT`/`INSERT` y `UPDATE` solo de las columnas que escribe el panel: sin `id`, `createdAt`, `platformRef`, `adoptionId`, `ownerEmail`, `type` ni `instanceId`; T-0012 concede, columna a columna, las de clave y latido (`keyHash`, `previousKey*`, `keyRotation*`, `lastContact*`, `lastReportedState`, `desiredSeq`, `desiredStateHash`, `currentVersion`) y, en el taller, `clientId`, `ownerActivated`, `reportedActiveUsers`, `reportedAt` y `reportedFeatures`; `InstanceAlert` solo admite `SELECT`, `INSERT` y `UPDATE(resolvedAt)`; `Plan` (T-0006) admite `UPDATE` de `name`, `features`, `maxUsers`, `maxTenants`, `active`, `isDefault` y `updatedAt` (nunca de `code`), y `License` solo de `planId`, `featureOverrides` y `updatedAt` (nunca de `scope`, `instanceId`, `tenantId` ni `clientId`); sin `DELETE` ni `TRUNCATE` (borrado lógico, D-026). `UPDATE` es **por columnas** y excluye `id`, `createdAt`, `email`, `tokenHmac`, `userId`..., y las claves foráneas de la auditoría son `ON UPDATE/DELETE RESTRICT`: no se puede reescribir el id de un usuario ni arrastrar la auditoría. El dueño de las tablas es el rol de migración. `platform-migrate` ejecuta `prisma migrate deploy` y `prisma/scripts/grant-runtime-login.cjs`, que da `LOGIN` y la clave de `PLATFORM_RUNTIME_DB_PASSWORD`. La API se conecta siempre como `platform_runtime`, así que una inyección o un bug no pueden alterar la auditoría.

`AuditService.record()` filtra secretos (claves tipo password, hash, token, secret, totp, recovery...) y se ejecuta en la misma transacción que el cambio. Se auditan: altas, ediciones (antes/después), transiciones con motivo y emisión de secretos (sin el secreto, solo `expiresAt`) de clientes, instancias y talleres; login correcto y fallido, alta y baja de TOTP, uso de códigos de recuperación, cambios de contraseña, reauth, cambios del equipo, revocación de sesiones y el alta de OWNER por CLI. Los textos que vienen del cliente (email intentado, user-agent) se tratan como no confiables: la UI los pinta solo como texto.

Copia fuera del host: `scripts/platform/backup-audit.sh` exporta `AuditEvent` a JSONL y `backup-db.sh` hace el `pg_dump`; ambos copian a `PLATFORM_BACKUP_REMOTE` si está definida. Restauración: `scripts/platform/restore-db.sh` (ver la sección 11 de `docs/deployment-vps.md`).

## Límites conocidos

- El rate limit y el bloqueo de emails inexistentes viven en memoria: válido con **una sola instancia** de API, y se reinician con ella.
- Un código TOTP no se reutiliza: una re-autenticación justo después del login necesita el código siguiente (hasta 30 s).
- El grupo `docker` equivale a root en el host y no aísla secretos entre el taller y la plataforma si comparten VPS (SEC-16). Los backups van sin cifrar salvo que se defina `PLATFORM_BACKUP_AGE_RECIPIENT`; la copia remota debe ir a un destino de confianza.
- Red: `platform-postgres`, `platform-migrate`, `platform-api` y `platform-web` están en una red `internal` (sin salida a Internet); solo `platform-proxy` publica puerto (IPv4) y sale a Internet para ACME.
- Misma máquina que el taller de producción (D-028, SEC-16 abierto): hay que mudarla a un VPS aparte antes de lanzar a clientes.
- Desde T-0021 el proxy del taller publica el 80 y el 443: la plataforma va en **otro VPS** (D-168, D-028) y no hay proxy frontal común. En el mismo host, su compose fallaría al publicar el 443 sin afectar al taller.
