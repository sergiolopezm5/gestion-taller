# T-0005 · Clientes, instancias y talleres gestionados

## Contexto
La plataforma (T-0004) ya tiene login con TOTP, equipo y auditoría. Esta tarea añade lo que el equipo necesita para dar de alta y gestionar **clientes**, **instancias** (una SaaS y las dedicadas) y **talleres gestionados**: estados, borrado lógico, secretos de un solo uso (token de registro y código de activación), auditoría y pantallas. No se habla todavía con ninguna instancia: `/v1`, la firma, el heartbeat y la adopción van en T-0012. Prompt: `docs/work/F4-lanzamiento/E-01-plataforma/T-0005-gestion-instancias/prompt.md`.

Rama: `feat/T-0005-gestion-instancias` desde `dev` (árbol limpio). INDEX → `en-curso`.

## Decisiones (van a LOG.md al cerrar)
- **D-053** NIF/CIF opcional y **no único**. El panel avisa si hay otro cliente con el mismo NIF normalizado, pero deja guardar (filiales y errores de alta). *Respuesta del usuario.*
- **D-054** La baja de un cliente **se bloquea** (409 con lo pendiente) mientras tenga instancias o talleres que no estén `DELETED`. *Respuesta del usuario.*
- **D-055** La instancia SaaS la crea **el OWNER desde el panel**, con re-autenticación TOTP (`POST /instances/saas`). Un índice único parcial garantiza que solo hay una. *Respuesta del usuario.*
- **D-056** (mía) `platform_runtime` recibe `UPDATE` **solo** en las columnas que escribe T-0005. Las de clave y heartbeat (`keyHash`, `previousKeyHash`, `currentVersion`, `lastContactAt`, `desiredSeq`…) se conceden en la migración de T-0012. Así se aplica el mínimo privilegio.
- **D-057** (mía) Suspender una instancia **no** cambia el estado de sus talleres, porque la instancia ya aplica el efecto. Dar de baja una instancia **sí** pasa sus talleres a `DELETED` y borra los hashes de token y código. Ningún taller pasa a `ACTIVE` desde el panel: `PENDING_REGISTRATION→ACTIVE` y `PENDING→ACTIVE` llegarán con T-0012.

## Modelo (`apps/platform-api/prisma`), migración aditiva `t0005_clients_instances`
- Enums: `ClientStatus {ACTIVE, DELETED}` · `InstanceType {SAAS, DEDICATED}` · `InstanceStatus {PENDING_REGISTRATION, ACTIVE, SUSPENDED, DELETED}` · `ManagedTenantStatus {PENDING, ACTIVE, SUSPENDED, DELETED, ADOPTED}`.
- **Client**: `id, name, taxId?, contactName?, contactEmail?, contactPhone?, notes?, status, statusReason?, deletedAt?, createdAt, updatedAt`, con un índice en `taxId`.
- **Instance**: `id, name, type, status, clientId?` (CHECK: SAAS ⇔ clientId NULL)`, timezone='Europe/Madrid', updateDeadlineDays=7, updateWindow='03:00-05:00', registrationTokenHash?, registrationTokenExpiresAt?`. Campos de T-0012 que solo se rellenan en el alta: `keyHash?, previousKeyHash?, previousKeyExpiresAt?, keyRotationPending=false, currentVersion?, lastContactAt?, lastReportedState Json?, desiredSeq=0`. Además: `statusReason?, statusChangedAt?, deletedAt?, createdAt, updatedAt`. Índice único parcial en SQL: `CREATE UNIQUE INDEX … ON "Instance"("type") WHERE "type"='SAAS' AND "status"<>'DELETED'`.
- **ManagedTenant**: `id, instanceId, clientId?` (null solo para `ADOPTED`, T-0012)`, name, platformRef uuid @unique` (lo genera la API con `randomUUID()`)`, ownerEmail, activationCodeHash?, activationCodeExpiresAt?, ownerActivated=false, status, reportedActiveUsers?, reportedAt?, statusReason?, statusChangedAt?, deletedAt?, createdAt, updatedAt`.
- FKs `ON DELETE RESTRICT ON UPDATE RESTRICT`. Los GRANT se dan tabla a tabla, siguiendo el patrón de `migrations/20261126081246_init_platform/migration.sql`:
  - `REVOKE ALL` y después `GRANT SELECT, INSERT` en cada tabla.
  - `GRANT UPDATE (…)` solo en las columnas que edita T-0005. Quedan fuera `id`, `createdAt`, `platformRef`, `instanceId`, `type`, `clientId` de la instancia y las columnas de T-0012.
  - Sin `DELETE` ni `TRUNCATE`.
- Después: `prisma generate`, y añadir las tablas a `resetData` en `test/db/support/app.ts`.

## Backend (agente `backend`)
- `src/lifecycle/transitions.ts` (puro, con spec): transiciones por entidad. `ACTIVE↔SUSPENDED`; cualquier estado → `DELETED`; desde `DELETED`, nada. `assertTransition()` → 409.
- `src/lifecycle/secrets.ts` (puro, con spec):
  - Token de registro: 32 bytes en base64url, caduca a las 72 h.
  - Código de activación: 120 bits en base32 Crockford, en grupos `XXXX-…`, que se normaliza antes del hash. Caduca a los 7 días.
  - Para los dos se guarda `sha256` en hex. Hay helpers de caducidad.
- Módulos `clients`, `instances`, `managed-tenants`, `overview`:
  - Patrón de `team`: `@Roles` en cada ruta, `@RequireReauth()` en las acciones de OWNER, `requestMeta(req)`, y `audit.record(…, tx)` dentro de `$transaction`.
  - Cada servicio tiene un `select` VIEW **sin hashes**: expone `registrationTokenExpiresAt` / `activationCodeExpiresAt` y `hasRegistrationToken` / `hasActivationCode`.
  - Los secretos solo salen en la respuesta del alta o de la regeneración, en el campo `secret`.
- DTOs:
  - Se hace `trim` y se limitan las longitudes (name 120, notes 2000, email 254 en minúsculas).
  - Se rechazan los caracteres de control.
  - `timezone` IANA, validada con `Intl.DateTimeFormat`. `updateDeadlineDays` entre 1 y 60. `updateWindow` con regex `HH:MM-HH:MM`, con inicio ≠ fin.
  - Transiciones: `reason` obligatorio (3–500). En la instancia SAAS, `confirmName` tiene que ser igual al nombre.
- Concurrencia:
  - Las transiciones hacen `updateMany where {id, status: from}`; si el recuento es 0, responde 409.
  - La baja del cliente y las altas que lo referencian bloquean la fila del cliente (`SELECT … FOR UPDATE`).
  - Un P2002 del índice SaaS → 409.
- Ids:
  - Se valida `ParseUUIDPipe`.
  - El taller se busca por `{id: tid, instanceId: id}`: si es de otra instancia, 404.
  - `clientId` tiene que existir y estar `ACTIVE`; si no, 400 o 404 con un mensaje genérico.
- Auditoría:
  - Eventos `client.*`, `instance.*`, `tenant.*` (`created`, `updated` con before/after, `suspended`, `reactivated`, `deleted` con motivo, `registration_token_issued`, `activation_code_issued`).
  - En la cascada se registra un `tenant.deleted` por taller.
  - **No usar claves con "token"/"hash"/"secret" en `after`**, porque `sanitize` las borra: usar `expiresAt`.

### Contrato API (sin prefijo; las escrituras llevan `X-Platform-Request: 1`)
| Método y ruta | Roles | Notas |
|---|---|---|
| `GET /overview` | O,S | `{clients:{ACTIVE,DELETED}, instances:{…por estado}, tenants:{…por estado}}` |
| `GET /clients?search&status&page&pageSize` · `GET /clients/:id` | O,S | La ficha incluye resúmenes de instancias y talleres |
| `POST /clients` · `PATCH /clients/:id` | O,S | `{name, taxId?, contactName?, contactEmail?, contactPhone?, notes?}`. La respuesta incluye `duplicateTaxId: boolean` |
| `POST /clients/:id/delete` | O + reauth | `{reason}`. 409 si hay algo sin dar de baja |
| `GET /instances?search&status&type&clientId&page&pageSize` · `GET /instances/:id` | O,S | |
| `POST /instances` | O,S | DEDICATED: `{name, clientId, timezone?, updateDeadlineDays?, updateWindow?}` → `{instance, secret}` |
| `POST /instances/saas` | O + reauth | `{name, timezone?, …}`. 409 si ya hay una |
| `PATCH /instances/:id` | O,S | name, timezone, plazo y ventana. Si está `DELETED`, 409 |
| `POST /instances/:id/registration-token` | O,S | Solo DEDICATED en `PENDING_REGISTRATION` → `{secret, expiresAt}` |
| `POST /instances/:id/{suspend,reactivate,delete}` | O + reauth | `{reason, confirmName?}`. La baja tiene cascada |
| `GET /instances/:id/tenants?search&status&page&pageSize` · `GET /instances/:id/tenants/:tid` | O,S | |
| `POST /instances/:id/tenants` | O,S | Solo SAAS no suspendida ni borrada. `{name, clientId, ownerEmail}` → `{tenant, secret}` |
| `PATCH /instances/:id/tenants/:tid` | O,S | Solo `name` (el email no se toca, D-036) |
| `POST /instances/:id/tenants/:tid/activation-code` | O + reauth | Solo `PENDING` y `!ownerActivated` → `{secret, expiresAt}` |
| `POST /instances/:id/tenants/:tid/{suspend,reactivate,delete}` | O + reauth | `{reason}` |

## Frontend (agente `frontend`, en paralelo con el backend sobre este contrato; no comparten ficheros)
- `features/clients`, `features/instances`, `features/tenants` (api/hooks/model/pages/components), con claves nuevas en `shared/api/query-keys.ts` y peticiones con `httpRequest`.
- Rutas en `app/routes.tsx`: `/clientes`, `/clientes/:id`, `/instancias`, `/instancias/:id`, `/instancias/:id/talleres/:tid`, y entradas nuevas en `app-shell`.
- Listados con búsqueda, filtro de estado y paginación. Fichas con un badge por estado (variantes semánticas).
- Formularios con `form-modal`/`form-field`. Las acciones sensibles usan un diálogo con motivo; en la SaaS, además, `confirmName`.
- Las acciones de OWNER no se pintan a SUPPORT y usan el `ReauthProvider` que ya existe.
- Token y código se muestran con `OneTimeSecretDialog`; el secreto vive en estado local y se borra al cerrar (sin caché de query).
- Inicio: recuentos de `/overview`. Todo se pinta como texto, sin `dangerouslySetInnerHTML`.

## QA (agente `qa`)
- Unit: transiciones, secretos (longitud y entropía, hash, normalización, caducidad) y validadores (timezone, ventana).
- e2e con Postgres real, siguiendo el patrón de `test/db/`. Ficheros nuevos `clients`, `instances`, `managed-tenants` y `no-secrets` `.e2e-spec.ts`, y ampliación de `db-permissions`. Casos:
  - Matriz OWNER/SUPPORT y reauth.
  - Ids cruzados.
  - Regenerar invalida el hash anterior.
  - El código no se puede regenerar con `ownerActivated` o fuera de `PENDING`.
  - Solo una SaaS, también en carrera.
  - Baja en cascada.
  - Bloqueo de la baja del cliente.
  - Un evento de auditoría por acción.
  - Un recorrido de todos los GET y respuestas que compruebe que no hay claves `*Hash` ni secretos.
  - `platform_runtime` sin `DELETE`/`TRUNCATE` ni `UPDATE` de `id`, `platformRef` o `keyHash`.
- Web (vitest): listados y fichas con estados, acciones ocultas a SUPPORT y el diálogo de secreto que desaparece al cerrar.

## Seguridad (agente `security`, solo lectura, obligatorio)
Revisa el diff: GRANTs, matriz de roles, secretos de un solo uso, ids cruzados, respuestas sin hashes y entrada no confiable. Los P1 y P2 se corrigen (backend o frontend) antes de pasar a la revisión del usuario.

## Docs (yo)
- `docs/architecture/platform.md`: módulos, modelo, estados, roles ampliados y GRANTs.
- `docs/product/features.md` (F-PLATFORM).
- `deployment-models.md`, fila "Alta de talleres".
- SEC-20 en `security.md`: se completa la parte de los DTO del panel.
- `node scripts/docs/generate.mjs` y `--check`.
- El changelog y las decisiones se escriben al cerrar.

## Verificación (yo)
```bash
cd apps/platform-api && pnpm install && pnpm exec prisma generate && pnpm lint && pnpm build && pnpm test && pnpm test:e2e:db
cd apps/platform-web && pnpm install && pnpm lint && pnpm build && pnpm test
node scripts/docs/generate.mjs && node scripts/docs/generate.mjs --check
git status --short   # nada en apps/backend ni apps/frontend
```
Después levanto en local el stack de la plataforma (`docker-compose.platform.yml`, borrando antes lo de la ejecución anterior) y te paso los comandos para el recorrido manual del prompt: cliente → dedicada → token, taller SaaS → código, y suspender, reactivar y dar de baja con SUPPORT y con OWNER.

## Riesgos
- Que el sanitizador de auditoría borre claves con "token" en `after`. Se cubre con la convención `expiresAt` y un test.
- El índice parcial y el CHECK se escriben a mano en el SQL de la migración. Si se toca el schema, Prisma no debe borrarlos (lo cubre un test e2e).
- Carreras en la baja del cliente y en el alta de la SaaS. Se cubren con el bloqueo de fila y P2002 → 409.
