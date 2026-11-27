# T-0012 · Log

## 2026-11-26 · Sesión 1

Rama `feat/T-0012-contrato-v1-instancias` desde `dev`. Plan aprobado por el usuario (modo plan). **La UI del panel sale a T-0013**: aquí solo backend, contrato, fixtures, infra y docs.

## Diseño aprobado

### Contexto

T-0005 dejó clientes, instancias y talleres con las columnas de clave y heartbeat, pero sin escribirlas. Ahora hay que abrir la frontera plataforma↔instancias: `/v1/register`, `/v1/heartbeat` (estado deseado firmado con EdDSA) y `/v1/rotate-key` en un host público. A eso se suman la revocación, la adopción de talleres existentes, las alertas y las fixtures que usará T-0008a. Es la frontera de seguridad de todas las instalaciones, así que `security` revisa al final (obligatorio).

**Decisiones abiertas resueltas con el usuario (van a `LOG.md` al cerrar):**
1. **Clave SaaS:** el OWNER, con reauth, emite un token de registro mientras la SaaS no tenga clave, y la SaaS se registra como una dedicada. Es el mismo endpoint que "revocar clave".
2. **Un proceso con dos apps Nest**, cada una con su módulo raíz, su puerto, sus guards y sus pipes. Ninguna ruta del panel puede quedar montada en el listener público, ni `/v1` en el del panel.
3. **La firma usa `node:crypto`**. `jose` entra solo como devDependency y hace de verificador independiente en los tests.
4. `MULTIPLE_ORIGINS` por defecto: dos IP distintas en menos de 5 min y solo en `DEDICATED`.
5. **La UI del panel pasa a T-0013** (S, `borrador`). T-0012 entrega todo el backend, incluidos los endpoints del panel.

**Decisiones mías (también a `LOG.md`):**
- `PLATFORM_KEYRING_FILE` es una variable nueva sin valor por defecto. El llavero (`contracts/platform/keyring.json`) se monta en solo lectura en `platform-api`, porque el contexto de build de la imagen es `apps/platform-api` y no incluye `contracts/`.
- Talleres adoptados: `name` sigue siendo NOT NULL y se rellena con el marcador `Taller adoptado · <8 primeros de platformRef>`. Contrato: la instancia solo usa `tenants[].name` al **crear** un taller y nunca renombra uno existente, así que un adoptado no cambia nada visible.
- El estado deseado lista **todos** los talleres de la instancia, `DELETED` y `ADOPTED` incluidos, para que la instancia bloquee las bajas.
- Al activar el dueño se borran los hashes del código y `owner` desaparece del JWS. `ownerEmail` se conserva, porque es el contacto que dio el equipo.
- `rotate-key` solo acepta la clave **actual**. Si la instancia pierde la respuesta, el OWNER revoca la clave y la instancia se registra de nuevo. Es un límite documentado.

### Pasos y responsables

0. **Yo:** crear la rama `feat/T-0012-contrato-v1-instancias` desde `dev`, poner T-0012 `en-curso` en INDEX y copiar este diseño a `docs/work/.../T-0012-*/log.md` (sección "Diseño aprobado") para que los agentes lo lean.

1. **backend.** Migración aditiva `t0012_contract_v1`:
   - `Instance` + `desiredStateHash`, `lastContactIp`, `keyRotationRequestedAt`.
   - `ManagedTenant`: `ownerEmail` pasa a nullable; se añaden `adoptionId` (único por `(instanceId, adoptionId)`) y `reportedFeatures String[]`.
   - Enum `InstanceAlertType` (`SEQ_REGRESSION`, `MULTIPLE_ORIGINS`, `UNKNOWN_TENANT_REF`, `KEY_ROTATION_STALE`) y tabla `InstanceAlert` (`id`, `instanceId`, `type`, `detail` String ≤ 500, `createdAt`, `resolvedAt`) con un **índice único parcial** `(instanceId, type) WHERE resolvedAt IS NULL`.
   - `GRANT UPDATE` **columna a columna** solo de lo que se escribe. `InstanceAlert`: `SELECT`, `INSERT` y `UPDATE(resolvedAt)`. Sin `DELETE` en ninguna tabla.
   - Después, `prisma generate`.

2. **backend.** Arranque, firma y llavero:
   - `config/env.ts` añade `PLATFORM_PUBLIC_PORT`, `PLATFORM_SIGNING_KEY_FILE`, `PLATFORM_SIGNING_KID` y `PLATFORM_KEYRING_FILE`, sin valores por defecto. La clave debe ser PKCS8 Ed25519 con `mode & 0o077 === 0`. El `kid` debe estar en el llavero con estado `active`, y la pública derivada debe coincidir con la del llavero. Si algo falla, exit 1. El puerto público tiene que ser distinto de `PORT`.
   - `main.ts` crea dos apps: `AppModule` en `PORT` y `ContractAppModule` en `PLATFORM_PUBLIC_PORT`. La app de contrato usa `trust proxy` 1, json con límite de 64 KB, su propio `ValidationPipe` (`whitelist` y `transform`, **sin** `forbidNonWhitelisted`) y un filtro de excepciones que uniformiza los errores sin reflejar valores ni trazas.
   - Se separa `AuditCoreModule` (solo el servicio) de `AuditModule`, que añade el controller. Así la app de contrato no monta ninguna ruta del panel.
   - Guard global de la app de contrato que deniega por defecto: autenticación de instancia salvo `@RegistrationEndpoint()`.
   - `src/contract/signing/`: JWS compacto con `alg: "EdDSA"` fijo y `typ`, `crypto.sign(null, …)`, y hash canónico (claves ordenadas) del estado deseado sin `nonce`/`iat`/`exp`.
   - `pnpm signing:generate --kid <kid> --out <ruta> [--status active|next]`: abre con `wx` y modo `0400`, imprime `kid`, la pública (JWK `x`) y la entrada del llavero, nunca la privada.
   - `contracts/platform/keyring.json` empieza **vacío**: la clave de producción la genera el usuario.

3. **backend.** Módulo `src/contract/` (`/v1`):
   - **register:** `UPDATE … SET registrationTokenHash = NULL, keyHash = $k, status = CASE WHEN 'PENDING_REGISTRATION' THEN 'ACTIVE' … WHERE registrationTokenHash = $h AND registrationTokenExpiresAt > now() AND status <> 'DELETED' RETURNING …` en una transacción. Se adoptan hasta 500 `adoptionId` de forma idempotente (`ON CONFLICT`) con cliente heredado en las dedicadas o null en la SaaS. Responde `{contractVersion, instanceId, instanceKey, tenants:[{adoptionId, ref}]}`. Cualquier fallo da el mismo 401.
   - **Autenticación de instancia:** `X-Instance-Id` (uuid) y Bearer de 32 bytes en base64url. Compara el SHA-256 con `timingSafeEqual` contra `keyHash` y `previousKeyHash` vigente; si la instancia no existe, compara con un hash ficticio. 401 uniforme para id desconocido, clave errónea, `DELETED` o sin clave.
   - **heartbeat:** se ejecuta en una transacción con `SELECT … FOR UPDATE` de la instancia y vuelve a comprobar la clave y el estado.
     - Guarda `lastContactAt`, `lastContactIp`, `currentVersion` y un `lastReportedState` **reconstruido campo a campo** desde el DTO validado.
     - Por cada taller (solo los de esta instancia): `PENDING` → `ACTIVE` (sistema, auditado); `ownerActivated` → borra los hashes (auditado); actualiza las métricas. Una referencia ajena se ignora y genera `UNKNOWN_TENANT_REF`.
     - Alertas `SEQ_REGRESSION`, `MULTIPLE_ORIGINS` y `KEY_ROTATION_STALE` con `INSERT … ON CONFLICT DO NOTHING`. Un P2002 abortaría la transacción. Se audita solo cuando se inserta.
     - Calcula el estado deseado y su hash: `seq` sube solo si el hash cambia. Responde `{contractVersion, desiredState: "<jws>"}`, con `exp = iat + 30 d`, `update: null`, `registryToken: null` y sin `license`.
   - **rotate-key:** solo con la clave actual y `keyRotationPending`. La clave antigua pasa a `previous` durante 24 h, se apaga la marca y se resuelve `KEY_ROTATION_STALE` abierta. Sin marca, 403 uniforme. Auditado.
   - **Rate limit en memoria** con el `RateLimiter` existente:
     - register: 10 por IP cada 15 min;
     - `/v1` autenticado: 120 por IP y 30 por `instanceId` cada 15 min.
     - Responde 429 con `Retry-After`.
   - **DTO estrictos:** `@MaxLength` en todo, semver, `error` y `featuresInUse` como enums, `@ArrayMaxSize`, `@ValidateNested` y `@Type`. Los campos desconocidos se descartan.
   - Los heartbeats **no se auditan**.

4. **backend.** Endpoints del panel, para que T-0013 solo pinte:
   - `POST /instances/:id/key/rotation` (OWNER + reauth, `reason`): exige que haya clave.
   - `POST /instances/:id/key/revoke` (OWNER + reauth, `reason`, y `confirmName` en la SaaS): borra las dos claves, emite un token de registro y lo devuelve como `secret` una vez. Sin clave (SaaS nueva o dedicada ya revocada), solo emite el token. No vale para `DELETED` ni `PENDING_REGISTRATION`.
   - `GET /instances/:id/alerts?open=` y `POST /instances/:id/alerts/:alertId/resolve` (OWNER y SUPPORT, auditado).
   - `POST /instances/:id/tenants/:tid/assign` (OWNER y SUPPORT, `name` + `clientId`): `ADOPTED` → `ACTIVE`. En la SaaS el cliente es obligatorio y activo (`lockActiveClient`). En la dedicada debe ser el de la instancia.
   - Las vistas añaden `hasKey`, `keyRotationPending`, `keyRotationRequestedAt`, `lastReportedState`, `openAlerts`, `reportedFeatures` y `ownerActivated`. `/overview` añade `instancesWithoutContact` (> 45 min) y `openAlerts`.
   - Nuevas transiciones de sistema en `lifecycle/transitions.ts` (`SYSTEM_RULES` aparte) para que el panel no pueda usarlas, salvo `assign`.

5. **backend.** Infraestructura y documentación:
   - `Caddyfile`: segundo sitio `{$PLATFORM_PUBLIC_URL}` sin lista blanca, `request_body max_size 64KB`, cabeceras de seguridad, `-Server`, `handle /v1/*` hacia `platform-api:3001` y el resto 404.
   - Compose: variables nuevas, clave y llavero montados `:ro` solo en `platform-api`, y comentario con el registro DNS. `.env.platform.example` con marcadores `CAMBIAR_`.
   - `generate.mjs` reconoce los decoradores de `/v1`: acceso "instancia" o "token-registro".
   - `docs/architecture/platform-contract.md`.
   - `contracts/platform/v1/`: request y response de cada endpoint, errores, `desired-state.example.jws` y su payload, `schemas/*.schema.json` y `test-keys/` (`TEST-ONLY` privada y pública, más `keyring.test.json` con `kid: test-only-1`).
   - ADR 0004 §1 ajustado: `ownerActivated`, `platformRef` de los adoptados y envoltorio de la respuesta.
   - `deployment-vps.md` con la generación, rotación y compromiso de la clave (SEC-16).
   - `platform.md`, `security.md` (SEC-20 completada para `/v1`; SEC-16 sigue abierto), `features.md` y `deployment-models.md`.

6. **qa.** Tests de la lista del prompt:
   - e2e con Postgres real: carrera de dos `register` con `Promise.all`, todas las variantes de clave, `seq`, `owner`, referencia ajena, rotación, revocación y nuevo registro, adopción idempotente, alertas sin duplicar, y permisos de `platform_runtime` con `UPDATE` de una columna no concedida → error.
   - Listeners: se enumeran las rutas de la app de contrato (todas `/v1/*`); `/v1` devuelve 404 en el panel y `/auth/login` 404 en el público. El arranque falla con variables ausentes, una clave RSA, permisos `0644` o un `kid` ausente o revocado.
   - Unit: firma con verificador `jose` (`none`, otro `alg`, `kid` desconocido o revocado, firma alterada, `exp` pasado), hash canónico y DTO hostiles (`__proto__`, controles, HTML, strings enormes).
   - Test de contrato (las fixtures validan contra los esquemas con `ajv` como devDependency y el JWS verifica con la clave de pruebas) y test de que no salen secretos en respuestas ni en logs.

7. **security** (solo lectura, obligatorio): revisa el diff completo y confirma el diseño de los dos listeners. Los P1 y P2 vuelven a backend, como máximo dos vueltas.

8. **Yo:** verificación, stack Docker local limpio (`down -v` y `up --build`), `curl` a mano, y resumen para tu aprobación.

### Riesgos

- **Al desplegar, la plataforma no arranca** hasta que generes la clave de producción, la añadas a `keyring.json` y crees el DNS del host público. Va como paso manual en `deployment-vps.md` y en el resumen.
- El permiso `0400` de la clave montada debe ser legible por el uid `node` (1000). Se documenta `chown 1000`. En Docker Desktop se prueba con el stack local.
- El rate limit en memoria vale con una sola API (límite ya conocido).
- Es una tarea grande para el agente backend: si se queda corto, lo divido en dos encargos (pasos 1–3 y 4–5).

### Verificación

```bash
cd apps/platform-api && pnpm install && pnpm exec prisma generate && pnpm lint && pnpm build && pnpm test && pnpm test:e2e:db
cd apps/platform-web && pnpm lint && pnpm build && pnpm test      # sin cambios funcionales: tipos de la vista
node scripts/docs/generate.mjs && node scripts/docs/generate.mjs --check
docker compose -f docker-compose.platform.yml --env-file .env.platform.example config >/dev/null
git status --short   # nada en apps/backend ni apps/frontend; ninguna privada fuera de test-keys/
# Stack local limpio: signing:generate (clave de desarrollo) → alta de dedicada → curl register/heartbeat
# en el host público → verificar el JWS → clave errónea = 401; /v1 en el panel = 404; /auth en el público = 404
```

### Cierre (con tu aprobación)

`log.md`, D-058 en adelante en `LOG.md`, `CHANGELOG.md` (Interno), INDEX y README de la épica (T-0012 `hecho` y **T-0013 añadida en `borrador`**: UI del panel), `STATUS.md`, commit en la rama y merge `--no-ff` a `dev`. Sin push.

## 2026-11-26 · iteración 1 · opus/high (plan)

**Resultado:** hecho — backend, contrato, infra y docs. La UI del panel sale a T-0013.

**Cambios**
- `apps/platform-api/prisma/migrations/20261126180000_t0012_contract_v1/` — migración aditiva; GRANT UPDATE por columna; sin DELETE.
- `apps/platform-api/src/main.ts`, `config/env.ts` — dos apps Nest en un proceso: panel en `PORT`, contrato en `PLATFORM_PUBLIC_PORT`; variables sin defecto.
- `apps/platform-api/src/contract/` — register, heartbeat, rotate-key, firma EdDSA (`signing/`), auth de instancia, rate limit, DTOs estrictos, alertas.
- `apps/platform-api/src/audit/audit-core.module.ts` — `AuditCoreModule` sin controller.
- `instances/`, `managed-tenants/`, `lifecycle/transitions.ts`, `overview/` — rotación, revocación, alertas, asignación y vistas ampliadas.
- `contracts/platform/` — `keyring.json` vacío; `v1/` con fixtures, schemas y JWS de ejemplo; `test-keys/` TEST-ONLY.
- `docker/platform-proxy/Caddyfile`, `docker-compose.platform.yml`, `.env.platform.example` — segundo sitio público solo `/v1/*`; clave y llavero `:ro` solo en `platform-api`.
- `scripts/docs/generate.mjs` — reconoce decoradores de `/v1`.
- Docs: `architecture/platform-contract.md` (nuevo), `platform.md`, `security.md`, `deployment-models.md`, `product/features.md`, `deployment-vps.md` §11.2b, ADR 0004 §1 (nota de ajuste), `_generated/`.

**Decisiones**
- D-058 a D-067 en `decisions/LOG.md`. Todas dentro del ADR 0004; ninguna ADR nueva.

**Verificación**
- `platform-api`: lint ✅ · build ✅ · test 137 ✅ · test:e2e 27 ✅ · test:e2e:db 295 ✅.
- `platform-web`: lint ✅ · build ✅ · test 32 ✅.
- `generate.mjs --check` ✅ · `compose config` ✅.
- Stack Docker local recreado desde cero: register y heartbeat en `https://api.localhost:8443`, JWS verificado, 401 con clave errónea, 404 cruzados entre hosts ✅.
- security: APTO CON CAMBIOS → corregidos 2 P2 (anidados aceptaban arrays; clave TEST-ONLY sin rechazar) y 6 P3 → re-revisión APTO (P3 de `seq` imposible corregido con test).
- qa: LISTO.

**Pendiente / riesgos**
- Producción: la plataforma no arranca hasta generar la clave, añadirla a `keyring.json` y crear el DNS del host público (`deployment-vps.md` §11.2b).
- Rate limit en memoria (SEC-23, P3).
- `rotate-key` con respuesta perdida: revocar y registrar de nuevo (SEC-24, P3).
- UI del panel: T-0013.
