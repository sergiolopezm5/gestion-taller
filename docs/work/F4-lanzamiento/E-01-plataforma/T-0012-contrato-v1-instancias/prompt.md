---
id: T-0012
titulo: Contrato v1 con las instancias (registro, heartbeat y estado deseado firmado)
fase: F4-lanzamiento
tipo: feature
feature: F-PLATFORM
prioridad: P1
estado: preparado
creado: 2026-11-26
afinado: 2026-11-26
epica: E-01
lanzar:
  modelo: opus
  esfuerzo: high
  modo: plan
  comando: claude --model opus --effort high --permission-mode plan
agentes: [backend, frontend, qa, security]
rama: feat/T-0012-contrato-v1-instancias
depende_de: [T-0005]
---

# T-0012 · Contrato v1 con las instancias (registro, heartbeat y estado deseado firmado)

## Cómo lanzarlo

`claude --model opus --effort high --permission-mode plan` desde la raíz del repo y escribe `/ejecutar T-0012`.
¿Por qué esta configuración? Es la frontera de seguridad entre la plataforma y todas las instalaciones: criptografía, entrada no confiable y un host público nuevo. Modo `plan` para aprobar el diseño del contrato antes de escribir; `security` revisa al final (obligatorio).

## Objetivo

Que las instancias puedan hablar con la plataforma (todavía sin agente: ese cliente es T-0008a, que usará las fixtures de esta tarea):

- `POST /v1/register`: token de registro de un solo uso → `instanceId` y clave de instancia; adopta los tenants que ya existen.
- `POST /v1/heartbeat`: estado de la instancia → **estado deseado firmado** (JWS EdDSA con `kid`, `nonce`, `seq`/`iat`).
- `POST /v1/rotate-key`.
- Host público de `/v1`, **separado del panel y sin lista blanca de IP**.
- Clave de firma de la plataforma y llavero.
- Alertas por doble origen o `seq` que retrocede.
- Contrato documentado con fixtures JSON compartidas.

Referencias: [ADR 0004](../../../../decisions/0004-plataforma-contrato-licencias-actualizaciones.md) §1 y §5, [spec](../spec.md) (CU1, CU2, CU6, hallazgos de seguridad de la partición) y `docs/architecture/platform.md` (sección T-0005).

## Qué dejó hecho T-0005 (no rehacer)

- `Client`, `Instance` y `ManagedTenant` ya existen con las columnas que esta tarea escribe: `keyHash`, `previousKeyHash`, `previousKeyExpiresAt`, `keyRotationPending`, `currentVersion`, `lastContactAt`, `lastReportedState`, `desiredSeq` (Instance) y `reportedActiveUsers`, `reportedAt`, `platformRef` único (ManagedTenant). **`platform_runtime` no tiene `UPDATE` sobre ellas todavía** (D-056): se conceden aquí, columna a columna.
- Secretos de un solo uso: `src/lifecycle/secrets.ts` (token de registro 256 bits / 72 h, código de activación 120 bits / 7 d; solo SHA-256 en BD). Estados y transiciones puras en `src/lifecycle/transitions.ts` (con `updateMany` condicionado al estado de partida).
- La **SaaS nace `ACTIVE` y sin token** (D-055) y ningún paso a `ACTIVE` desde `PENDING*` se hace desde el panel (D-057): lo hace el contrato, aquí.
- Queda por resolver: `ManagedTenant.ownerEmail` es obligatorio (la adopción no lo conoce) y `clientId` ya es nullable (adoptados sin cliente en la SaaS).

## Contexto mínimo (leer solo esto)

- `docs/decisions/0004-plataforma-contrato-licencias-actualizaciones.md` §1 (contrato, JSON de ejemplo, anti-replay y reloj) y §5 (clave de instancia, clave de firma, activación, host de administración)
- `docs/work/F4-lanzamiento/E-01-plataforma/spec.md` — CU1, CU2, CU6, "Estados" y la fila T-0005 de "Partición" (requisitos de seguridad)
- `docs/architecture/platform.md` — "Clientes, instancias y talleres (T-0005)", variables de entorno y "Rol `platform_runtime`"
- `apps/platform-api/prisma/schema.prisma` (modelos `Instance`, `ManagedTenant`) y `prisma/migrations/20261126142335_t0005_clients_instances/migration.sql` (`GRANT`s por columna; índice único de una SaaS)
- `apps/platform-api/src/lifecycle/{secrets,transitions}.ts` · `src/instances/instances.service.ts` · `src/managed-tenants/managed-tenants.service.ts` — transiciones, secretos y auditoría transaccional que se reutilizan
- `apps/platform-api/src/config/env.ts` y `src/main.ts`/`app.setup.ts` — validación del entorno (sin valores por defecto) y arranque; aquí se añade el segundo listener
- `apps/platform-api/src/common/decorators/index.ts`, `src/common/guards/` y `src/auth/rate-limit.guard.ts` — guard que deniega por defecto (`@Public`) y rate limit existente
- `docker/platform-proxy/Caddyfile` y `docker-compose.platform.yml` — el sitio de administración y el hueco reservado para el host público (`PLATFORM_PUBLIC_URL`)
- `apps/platform-api/test/db/` — patrón de e2e con Postgres real (`pnpm test:e2e:db`)

## Requisitos / criterios de aceptación

### Contrato y fixtures

- [ ] `docs/architecture/platform-contract.md`: endpoints, campos, errores, frecuencias, reglas de compatibilidad (solo cambios **aditivos**, desconocidos ignorados, `contractVersion`) y la lista de lo que la instancia **nunca** envía (D-025)
- [ ] `contracts/platform/v1/`: fixtures JSON de cada petición y respuesta (registro, heartbeat, rotación), un JWS de ejemplo firmado con una **clave de pruebas** (par público/privado marcado `TEST ONLY`, nunca usada en producción) y esquemas JSON. **Son la fuente común**: T-0008a las usará sin importar código de `platform-api` (D-044)
- [ ] El ADR 0004 §1 se ajusta a lo decidido aquí: `tenants[].ownerActivated` en el heartbeat (para saber cuándo desaparece `owner`) y la respuesta de registro con los `platformRef` de los tenants adoptados. El ADR queda en "aceptada" con la nota del cambio y el ejemplo actualizado

### Host público y arranque

- [ ] La API sirve `/v1/*` en un **listener y puerto propios** (por defecto en el mismo proceso, ver decisión abierta 2), distinto del del panel: el listener público no monta ninguna ruta del panel y el del panel no monta `/v1`. Test de que `/v1` no responde en el puerto del panel y que `/auth/login` no responde en el público
- [ ] Segundo sitio en el `Caddyfile` para `{$PLATFORM_PUBLIC_URL}`: **sin lista blanca de IP**, solo `handle /v1/*` hacia el listener público (el resto, 404), cabeceras de seguridad, `request_body max_size 64KB` y sin `Server`. El sitio de administración sigue como está
- [ ] Variables nuevas **sin valor por defecto**, validadas en el arranque como las demás: `PLATFORM_SIGNING_KEY_FILE` (ruta a la clave privada Ed25519, que debe tener modo `0400` y no ser legible por grupo/otros), `PLATFORM_SIGNING_KID`, `PLATFORM_PUBLIC_PORT`. La API termina con exit ≠ 0 si faltan, si la clave no es Ed25519 o si el `kid` no está en el llavero
- [ ] `docker-compose.platform.yml`: monta la clave **solo** en `platform-api` (solo lectura), publica el sitio público y documenta el registro DNS que hace falta (lo crea el usuario)

### Clave de firma y llavero

- [ ] `pnpm signing:generate`: genera un par Ed25519, escribe la privada con modo `0400` y muestra `kid` y clave pública. Nunca la imprime ni la deja en logs
- [ ] `contracts/platform/keyring.json` (solo claves **públicas**): `kid`, clave pública, estado (`active`/`next`/`revoked`) y fechas. La **clave siguiente** se genera y guarda fuera de línea y está en el llavero **antes** de usarse. Una revocación se publica ahí (la propagación a las instancias por `release.json` es de T-0007)
- [ ] Firma con `node:crypto` (EdDSA puro), `alg` fijo, nunca derivado de la entrada; test con un **verificador independiente** que rechaza `alg: none`, otro `alg`, `kid` desconocido o revocado, firma alterada y `exp` pasado
- [ ] `docs/deployment-vps.md`: guía de generación y rotación de la clave de firma, y qué hacer si se compromete (SEC-16)

### Registro, claves y estado deseado

- [ ] **`POST /v1/register`**: acepta el token de registro **una sola vez** (consumo atómico: `UPDATE … WHERE hash = $1 AND expira > now()`; dos peticiones simultáneas con el mismo token → solo una gana). Devuelve `instanceId` y la clave de instancia (256 bits, solo se ve ahí; en BD, SHA-256). Instancia `PENDING_REGISTRATION` → `ACTIVE` (transición hecha por el sistema, auditada). Token caducado, usado, de una instancia borrada o inexistente → **misma respuesta 401** sin distinguirlos
- [ ] **Clave de instancia de la SaaS** (nace `ACTIVE` y sin token, D-055): ver decisión abierta 1
- [ ] **`POST /v1/heartbeat`**: autenticación con `X-Instance-Id` + `Authorization: Bearer <clave>`, comparada con el hash en tiempo constante; acepta la clave anterior mientras `previousKeyExpiresAt` no haya pasado (24 h); **401 uniforme** para id desconocido, clave errónea, instancia `DELETED` o sin clave. Una instancia `SUSPENDED` sí recibe respuesta, con `suspended: true`
- [ ] **Respuesta = JWS nuevo en cada heartbeat** con `iss`, `kid`, `instanceId`, el `nonce` recibido, `seq`, `iat`, `exp = iat + 30 d`, `mode`, `suspended`, `tenants[]` (con `ref`, `name`, `status` y `owner` solo mientras el taller está `PENDING` sin activar), `update: null`, `registryToken: null` y `rotateKeyPending`. **No lleva `license`** (llega con T-0006b como campo aditivo: el contrato ya lo permite) ni `update` real (T-0010)
- [ ] `seq` sube **solo cuando cambia el contenido** (hash canónico del estado deseado sin `nonce`/`iat`/`exp`, guardado en la instancia); `iat` es el reloj de la plataforma. La instancia no necesita saber más para aplicar el anti-replay (D-041)
- [ ] El heartbeat actualiza `lastContactAt`, `currentVersion` y `lastReportedState` con **solo los campos validados** (versión, modo, salud, backup, disco, última actualización con `error` como **enum**); nunca se guarda el cuerpo tal cual. Por taller: `activeUsers` y `featuresInUse` (lista cerrada de features) y `ownerActivated`
- [ ] Taller reportado por primera vez: `PENDING` → `ACTIVE` (hecho por el sistema); `ownerActivated=true` borra `owner` y los hashes del código. Una referencia que no pertenece a la instancia se **ignora** y genera alerta `UNKNOWN_TENANT_REF`; nunca se crea ni se toca el taller de otra instancia
- [ ] Concurrencia: el heartbeat bloquea la fila de la instancia (`FOR UPDATE`) para que dos latidos simultáneos no dupliquen `seq` ni se pisen
- [ ] Los heartbeats **no se auditan uno a uno** (volumen); sí el registro, la rotación, la revocación, la adopción, los cambios de estado hechos por el sistema y cada alerta
- [ ] Frecuencia documentada: cada 15 min ±20 %, reintentos con espera exponencial (máx. 1 h) y heartbeat inmediato tras un cambio; el servidor tolera ráfagas con rate limit por IP y por `instanceId` (429 con `Retry-After`)

### Rotación y revocación de clave

- [ ] **`POST /v1/rotate-key`**: solo funciona si `keyRotationPending=true` (lo marca un OWNER desde el panel); devuelve la clave nueva, guarda la antigua como `previousKeyHash` con 24 h de vida y apaga la marca. Sin marca → 403 uniforme
- [ ] **Revocar** una clave (OWNER, con reauth): borra `keyHash` y `previousKeyHash` al momento, emite un **token de registro nuevo** y la instancia vuelve a registrarse con él (sin tocar sus talleres ni su estado de suspensión). Auditado con motivo. Mientras no tenga clave, `/v1/heartbeat` responde 401

### Adopción de tenants existentes

- [ ] El registro admite una lista opcional `tenants: [{ adoptionId, activeUsers? }]` (`adoptionId` = uuid aleatorio generado por la instancia, nunca el `tenantId` local). Por cada uno la plataforma crea un `ManagedTenant` en estado `ADOPTED` con un `platformRef` nuevo y lo devuelve emparejado con el `adoptionId`. Es **idempotente** (mismo `adoptionId` → mismo `platformRef`) y limita la lista (≤ 500)
- [ ] Dedicada: los adoptados heredan el cliente de la instancia. SaaS: quedan **sin cliente** hasta que el equipo los asigna
- [ ] Migración aditiva: `ManagedTenant.ownerEmail` pasa a **nullable** y se añade `adoptionId` único por instancia. La adopción no conoce ni envía datos del taller (nombre, email): el equipo pone el nombre en el panel y la instancia **no cambia ningún dato visible** de un taller adoptado (se documenta en el contrato para T-0008a)
- [ ] `POST /instances/:id/tenants/:tid/assign` (panel; OWNER y SUPPORT): asigna cliente y nombre a un `ADOPTED` → `ACTIVE`, auditado

### Alertas y entrada no confiable

- [ ] Tabla `InstanceAlert` (tipo en enum, instancia, detalle acotado, `createdAt`, `resolvedAt`). `platform_runtime`: `SELECT`, `INSERT` y `UPDATE` solo de `resolvedAt`. Tipos: `SEQ_REGRESSION` (el `lastApplied.seq` o el `iat` que informa la instancia retrocede), `MULTIPLE_ORIGINS` (la misma clave desde dos IP distintas en menos de 5 min; solo `DEDICATED`), `UNKNOWN_TENANT_REF`, `KEY_ROTATION_STALE` (rotación pendiente > 24 h). Una alerta abierta por tipo e instancia (no se duplica)
- [ ] **Esquema estricto en `/v1`** con su propio `ValidationPipe`: tipos, rangos y longitudes máximas en cada campo, `error` y `featuresInUse` como enums, versión semver, arrays acotados, cuerpo ≤ 64 KB. **Los campos desconocidos se ignoran** (compatibilidad hacia delante del contrato: no `forbidNonWhitelisted` aquí, a diferencia del panel). Nada del cuerpo se guarda ni se devuelve sin validar (SEC-20)
- [ ] Mismo código y mensaje de error para fallos de autenticación; los errores de validación no reflejan el valor recibido

### Panel (`apps/platform-web`)

- [ ] Ficha de instancia: último contacto (con estado derivado `sin contacto` si pasan más de 2 heartbeats, ~45 min), versión, modo, salud, backup, disco, última actualización y alertas abiertas con "marcar como resuelta"; todo pintado como **texto**
- [ ] Acciones OWNER (con reauth y motivo): "Marcar rotación de clave" y "Revocar clave" (muestra el nuevo token de registro con `one-time-secret-dialog`); en la SaaS, la acción de decisión abierta 1
- [ ] Ficha de taller: usuarios activos, features en uso y si el dueño activó; los `ADOPTED` salen en una lista "Por asignar" con el formulario de asignación
- [ ] Inicio: instancias sin contacto y alertas abiertas (se suman a los recuentos de T-0005). Se rellenan además `tenantCounts` en la ficha de instancia (pendiente de T-0005)

### Tests y calidad

- [ ] e2e con Postgres real: registro correcto, token reutilizado o caducado, **carrera de dos registros con el mismo token**, heartbeat con clave correcta/errónea/anterior vigente/anterior caducada/de otra instancia, instancia `SUSPENDED` y `DELETED`, `nonce` devuelto, `seq` estable sin cambios y creciente con cambios, `owner` solo en `PENDING` sin activar, referencia de otra instancia ignorada, rotación con y sin marca, revocación y nuevo registro, adopción idempotente, alertas sin duplicar, `platform_runtime` sin `DELETE` y sin más `UPDATE` que los concedidos
- [ ] Unit: firma y verificación (negativos incluidos), hash canónico del estado deseado, validación de DTOs con cuerpos hostiles (tipos erróneos, strings enormes, HTML, controles, `__proto__`), enum de errores
- [ ] Test de contrato: las fixtures de `contracts/platform/v1/` validan contra los esquemas y el JWS de ejemplo verifica con la clave de pruebas
- [ ] Test de que ninguna respuesta ni log de `/v1` contiene la clave de instancia (salvo la de registro/rotación), `keyHash` ni la clave privada de firma
- [ ] `platform-web`: ficha de instancia con alertas, acciones ocultas a SUPPORT, secreto de un solo uso, lista "Por asignar"
- [ ] `pnpm lint` y `pnpm build` de las dos apps sin errores nuevos

### Docs y changelog

- [ ] `docs/architecture/platform.md` (host público, firma, llavero, alertas), `platform-contract.md`, ADR 0004 (nota de ajuste) y `docs/architecture/security.md` (SEC-16: sigue abierto; SEC-20 completada para `/v1`; nuevo hallazgo si aparece); `node scripts/docs/generate.mjs` y `--check` pasan
- [ ] `docs/product/features.md` (F-PLATFORM) y `deployment-models.md` (registro de instancias)
- [ ] Changelog (Interno): "La plataforma ya acepta el registro y el latido de las instalaciones, con estado deseado firmado"

## Fuera de alcance

- El **cliente** del contrato (agente en la app del taller, verificación en la instancia, anti-replay del lado de la instancia, `PlatformLink`): T-0008a
- Licencia en el estado deseado (T-0006b) y planes (T-0006a); `update`/`registryToken` reales (T-0007 y T-0010)
- Catálogo de versiones y el estado derivado `sin soporte` (T-0007); propagación de claves revocadas por `release.json`
- Mudar la plataforma a otro VPS y **rotar la clave de firma al mudarla** (tarea F4 aparte, D-028). Aquí solo se entrega el mecanismo y se deja que el usuario genere la clave de producción
- Cambios en `apps/backend` y `apps/frontend`

## Decisiones abiertas (preguntar al usuario antes de implementar)

1. **Clave de instancia de la SaaS.** Nace `ACTIVE` y sin token (D-055), así que necesita otra forma de obtener su clave. Por defecto: el OWNER (con reauth) puede **emitir un token de registro para la SaaS mientras no tenga clave** (misma pantalla que "Revocar clave"), y la SaaS se registra con él como una dedicada. Alternativa: acción "Generar clave de la SaaS" que la muestra directamente. Importa porque la SaaS en producción tiene que adoptar su taller real
2. **Un proceso con dos listeners (por defecto) o dos procesos.** Un único `platform-api` con puerto de panel y puerto público comparte BD, firma y código; dos procesos aísla más, pero duplica despliegue y secretos. Confirmar con `security` en el plan
3. **JWS con `node:crypto` (por defecto, como el TOTP) o con la librería `jose`.** Sin dependencias nuevas frente a una librería auditada; decidir en el plan
4. **Regla de `MULTIPLE_ORIGINS`.** Por defecto, dos IP distintas con la misma clave en 5 min en una dedicada (la SaaS puede tener varios nodos legítimos). Si genera ruido en pruebas, ajustar sin cambiar el contrato
5. **Si no cabe en una conversación:** cortar el **panel** (alertas, adopción, ficha ampliada) a una tarea S aparte (T-0013), manteniendo en esta el contrato, la firma, el registro, el heartbeat, la rotación y la adopción por API

## Plan sugerido por agente

1. **backend**: migración (grants por columna, `ownerEmail` nullable, `adoptionId`, `InstanceAlert`, hash del estado deseado), módulo `contract` (listener público, guards de instancia, DTOs estrictos), firma y llavero, `register`, `heartbeat`, `rotate-key`, revocación, adopción, alertas, auditoría; Caddy y compose
2. **backend**: `platform-contract.md`, fixtures, esquemas y clave de pruebas; ajuste del ADR 0004; guía de claves en `deployment-vps.md`
3. **frontend**: ficha de instancia y de taller, alertas, rotación y revocación, "Por asignar", Inicio
4. **qa**: e2e con Postgres real, carrera del token, verificador independiente y test de contrato
5. **security** (solo lectura, obligatorio): entrada no confiable, comparación de claves, enumeración, firma y llavero, listeners separados, permisos de BD, secretos en respuestas y logs; los P1/P2 se corrigen antes de cerrar

## Verificación

```bash
cd apps/platform-api && pnpm install && pnpm exec prisma generate && pnpm lint && pnpm build && pnpm test
cd apps/platform-api && pnpm test:e2e:db           # Postgres real (incluye la carrera del token de registro)
cd apps/platform-web && pnpm install && pnpm lint && pnpm build && pnpm test
node scripts/docs/generate.mjs && node scripts/docs/generate.mjs --check
docker compose -f docker-compose.platform.yml --env-file .env.platform.example config >/dev/null
git status --short   # sin cambios en apps/backend ni apps/frontend; la clave privada de firma no está en el árbol

# a mano con el stack local (docs/architecture/platform.md):
cd apps/platform-api && pnpm signing:generate      # clave de desarrollo
# alta de instancia dedicada en el panel → token → registro con curl
curl -s -X POST https://localhost:<puerto-publico>/v1/register -H 'Content-Type: application/json' -d @contracts/platform/v1/register.request.json
# heartbeat → JWS; se comprueba con el verificador de los tests y con clave errónea → 401 uniforme
curl -si -X POST https://localhost:<puerto-publico>/v1/heartbeat -H "X-Instance-Id: <id>" -H "Authorization: Bearer <clave>" -d @contracts/platform/v1/heartbeat.request.json
# el panel no responde en el puerto público y /v1 no responde en el del panel
```
