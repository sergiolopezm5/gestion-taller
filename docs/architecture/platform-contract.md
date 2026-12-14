# Contrato v1 plataforma ↔ instancia

Frontera entre la plataforma del proveedor y las instalaciones (SaaS y dedicadas). Decisión: [ADR 0004](../decisions/0004-plataforma-contrato-licencias-actualizaciones.md) §1 y §5. Implementación: `apps/platform-api/src/contract/`. **Fuente común**: `contracts/platform/v1/` (fixtures, esquemas JSON y clave de pruebas). El cliente (T-0008a) usa esas fixtures y **no importa código de `platform-api`** (D-044).

La instancia siempre inicia la conexión (pull, HTTPS). El host público de `/v1` no tiene lista blanca de IP y solo sirve `/v1/*`; el panel está en otro host.

## Compatibilidad

- Prefijo `/v1` y `contractVersion` (entero) en cada petición y respuesta. Solo cambios **aditivos**: un campo nuevo es opcional y **los desconocidos se ignoran en los dos lados** (la plataforma los descarta sin error). Un cambio incompatible exige `/v2`; `/v1` se sirve mientras alguna instancia lo use.
- Todo lo que llega de la instancia es **entrada no confiable** (SEC-20): esquema estricto, longitudes máximas, enums cerrados, cuerpo ≤ 64 KB.

## Endpoints

Todas las respuestas correctas son `200` con JSON. `Content-Type: application/json`.

### `POST /v1/register`

Sin cabeceras de autenticación: el token de registro (72 h, un solo uso) va en el cuerpo.

Petición (`register.request.json`):

| Campo | Tipo | Notas |
|---|---|---|
| `contractVersion` | int 1–1000 | opcional |
| `registrationToken` | string ≤ 256 | obligatorio |
| `appVersion` | semver ≤ 40 | opcional |
| `tenants` | array ≤ 500 de `{ adoptionId, activeUsers? }` | opcional. `adoptionId`: uuid v4 **en minúsculas generado al azar por la instancia** (nunca el `tenantId` local); `activeUsers` 0–100000 |

Respuesta (`register.response.json`): `{ contractVersion, instanceId, instanceKey, tenants: [{ adoptionId, ref }] }`.

- `instanceKey`: 256 bits en base64url (43 caracteres). **Solo se ve aquí**; la plataforma guarda su SHA-256.
- `tenants[].ref`: el `platformRef` del taller adoptado. **Idempotente**: el mismo `adoptionId` devuelve siempre el mismo `ref`. Los adoptados nacen `ADOPTED`; en una dedicada heredan el cliente de la instancia y en la SaaS quedan sin cliente hasta que el equipo los asigna.
- Una instancia `PENDING_REGISTRATION` pasa a `ACTIVE`. Una instancia suspendida que se vuelve a registrar (tras una revocación) conserva su estado y sus talleres.
- Token inexistente, caducado, usado o de una instancia borrada: **el mismo 401**.

### `POST /v1/heartbeat`

Cabeceras: `X-Instance-Id: <uuid>` y `Authorization: Bearer <instanceKey>`. Cuerpo siempre `Content-Type: application/json` (otro tipo, 415).

Petición (`heartbeat.request.json, todo opcional salvo `nonce`):

| Campo | Tipo |
|---|---|
| `contractVersion` | int |
| `nonce` | `^[A-Za-z0-9_-]{16,64}$` (≥ 128 bits aleatorios, nuevo en cada petición) |
| `appVersion` | semver |
| `mode` | `dedicated` \| `saas` |
| `lastApplied` | `{ seq, iat }` del último estado deseado aplicado |
| `health` | `{ backend, db, updater }`, cada uno `ok` \| `degraded` \| `down` \| `unknown` |
| `backup` | `{ lastOkAt }` (ISO 8601) |
| `disk` | `{ freeMb }` |
| `update` | `{ deploymentId, state, step, error }`; `state`: `PENDING DOWNLOADING APPLYING SUCCEEDED ROLLED_BACK FAILED`; `step`: `DOWNLOAD VERIFY BACKUP MIGRATE SWITCH HEALTH CLEANUP`; `error`: **enum** `HEALTH_TIMEOUT MIGRATION_FAILED BACKUP_FAILED VERIFY_FAILED DOWNLOAD_FAILED DISK_FULL UNKNOWN` (nunca texto libre) |
| `tenants` | array ≤ 500 de `{ ref (uuid en minúsculas), activeUsers?, featuresInUse? (enum: plateLookup, aiEstimation, voiceAi, fluidsLookup), ownerActivated? }` |

Respuesta (`heartbeat.response.json`): `{ contractVersion: 1, desiredState: "<JWS>" }`. Un JWS **nuevo en cada latido**.

- Cabecera JWS: `{ "alg": "EdDSA", "typ": "JWT", "kid": "<kid>" }`. Payload (`desired-state.example.payload.json`): `iss: "platform"`, `kid`, `instanceId`, `mode`, `suspended`, `license`, `tenants[]`, `update: null`, `registryToken: null`, `rotateKeyPending`, `nonce` (el recibido), `seq`, `iat` y `exp = iat + 30 d`. Todavía sin `update` real (T-0010). El ejemplo de la SaaS está en `desired-state.saas.example.payload.json`.
- **`license`** (T-0006):
  - **Forma:** `{ plan: "<code del plan>", features: { plateLookup: bool, aiEstimation: bool, voiceAi: bool, fluidsLookup: bool } }` o `null`. `features` trae **siempre todas** las claves del catálogo: son las features efectivas (las del plan con las sobrescrituras de la licencia aplicadas). La instancia no conoce los planes.
  - **Dónde va:** en `dedicated`, arriba, y `tenants[].license` es siempre `null`. En `saas`, la de arriba es `null` y cada taller lleva la suya en `tenants[].license` (D-040).
  - **`license: null` = sin licencia: la instancia no cambia nada** en ese taller o instancia mientras no la tenga y conserva sus indicadores locales. Esto protege al taller en producción y lo aplica T-0008a.
  - **Campos futuros:** `state`, `expiresAt`, `graceDays` y `limits` llegarán como campos **aditivos** con T-0014. Un agente que no los conozca, o que reciba una feature nueva, los ignora; el esquema los permite (`additionalProperties`).
  - **Retirar** una feature del catálogo (`FEATURES`) **no es aditivo**: el esquema v1 exige las claves actuales en `features` (`required`). Exige un contrato v2, o mantener la clave con valor `false`.
- `tenants[]`: `{ ref, name, status, owner }` para **todos** los talleres de la instancia, incluidos `DELETED` y `ADOPTED` (la instancia debe bloquear las bajas). `status`: `PENDING ACTIVE SUSPENDED DELETED ADOPTED`. `owner` es `{ email, activationCodeHash, activationCodeExpiresAt }` solo mientras el taller está `PENDING` y su dueño no se activó; después es `null`.
- `seq` sube **solo si cambia el contenido** (hash canónico del estado sin `nonce`, `seq`, `iat` ni `exp`); `iat` es el reloj de la plataforma. Una instancia `SUSPENDED` recibe respuesta con `suspended: true`.
- Efectos en la plataforma: actualiza último contacto, IP, versión y `lastReportedState` (reconstruido campo a campo de los valores validados). Un taller reportado por primera vez pasa de `PENDING` a `ACTIVE`; `ownerActivated: true` borra el código de activación. Una `ref` que no es de la instancia **se ignora** y genera la alerta `UNKNOWN_TENANT_REF`. Los latidos no se auditan uno a uno.

### `POST /v1/rotate-key`

Mismas cabeceras que el latido, con la clave **actual** (la anterior no vale). Petición opcional `{ contractVersion }` (`rotate-key.request.json`). Respuesta `{ contractVersion, instanceKey }` (`rotate-key.response.json`). Solo funciona si el OWNER marcó la rotación y `rotateKeyPending` llegó `true` en el estado deseado; sin marca, **403**. La clave anterior sigue valiendo 24 h.

## Errores

Cuerpo uniforme `{ statusCode, error, message, fields?, retryAfter? }` (fixtures en `errors/`, esquema `error.schema.json`). `message` va en español y **nunca refleja valores recibidos**; `fields` solo trae rutas de campos.

| HTTP | `error` | Cuándo |
|---|---|---|
| 400 | `INVALID_REQUEST` | validación o JSON roto (`fields`: campos inválidos) |
| 401 | `UNAUTHORIZED` | **uniforme**: id desconocido, clave errónea o caducada, instancia `DELETED`, sin clave, token de registro no válido |
| 403 | `FORBIDDEN` | `rotate-key` sin marca de rotación |
| 404 | `NOT_FOUND` | ruta inexistente |
| 405 | `METHOD_NOT_ALLOWED` | reservado (hoy un método no previsto da 404) |
| 413 | `PAYLOAD_TOO_LARGE` | cuerpo > 64 KB |
| 415 | `UNSUPPORTED_MEDIA_TYPE` | cuerpo que no es `application/json` (urlencoded, texto, multipart...) |
| 429 | `RATE_LIMITED` | límite superado; cabecera `Retry-After` y `retryAfter` en segundos |
| 500 | `INTERNAL_ERROR` | error del servidor, sin detalle |

El conjunto de `error` es **cerrado**: cualquier otro 4xx se devuelve como `400 INVALID_REQUEST` y cualquier 5xx como `500 INTERNAL_ERROR`. **Decide siempre por el código HTTP**: el proxy (Caddy) puede responder por su cuenta, p. ej. un `413` por superar 64 KB, **sin cuerpo JSON**, y un 502/503/504 si la API no está. Si el cuerpo no es JSON, no lo interpretes.

## Frecuencia y límites

- **Latido cada 15 min ±20 %** (aleatorio). Ante error o sin red, **reintentos con espera exponencial, máximo 1 h**. **Latido inmediato** tras aplicar un cambio o un paso de actualización.
- Rate limit (ventana de 15 min, en memoria): `register` 10 por IP; el resto 120 por IP y 30 por `instanceId`. Respeta `Retry-After` en un 429.

## Anti-replay y reloj (D-041)

La instancia solo da por bueno un estado deseado si cumple **todo**:

1. firma EdDSA válida con un `kid` del llavero (no revocado) y `alg` exactamente `EdDSA` (rechazar `none` y cualquier otro);
2. `nonce` igual al que envió en **ese** latido;
3. `instanceId` igual al suyo;
4. `(seq, iat)` **mayor** que lo último aplicado;
5. `exp` no vencido respecto al reloj de referencia.

Solo eso cuenta como **contacto**. El reloj de referencia es el mayor `iat` firmado visto (y el reloj local si va por delante), nunca la cabecera `Date`. La plataforma alerta si `lastApplied` retrocede (`SEQ_REGRESSION`).

## Claves

- **Clave de instancia**: la guarda la instancia cifrada (`PlatformLink`); la plataforma, solo su SHA-256. **Rotación**: solo si hay marca (ver arriba). Si la instancia pierde la respuesta de `rotate-key`, la nueva clave se pierde y la actual ya no vale: el OWNER **revoca** la clave desde el panel y la instancia se **registra de nuevo** con el token nuevo (conserva sus talleres y su estado de suspensión; el `seq` continúa creciendo).
- **Clave de firma de la plataforma**: Ed25519 con `kid`. El llavero (`contracts/platform/keyring.json`) trae las públicas con estado `active`/`next`/`revoked`. Las instancias llevan el llavero y reciben las revocaciones por `release.json` (T-0007).
- **El cliente debe rechazar cualquier `kid` `test-only-*` en producción** (T-0008a): `test-only-1` es la clave de pruebas de `contracts/platform/v1/test-keys/`, su privada está en el repositorio. No va en el llavero de producción y la plataforma tampoco arranca con ella (salvo `PLATFORM_ALLOW_TEST_SIGNING_KEY=1`, solo tests).

## Reglas para el cliente (T-0008a)

- El nombre de un taller (`tenants[].name`) solo se usa **al crear** el taller en la instancia. **Nunca se renombra** un taller existente, y un `ADOPTED` no cambia ningún dato visible: el equipo pone el nombre en el panel.
- Al adoptar los talleres existentes, enviar un `adoptionId` aleatorio por taller en el registro y guardar el `ref` devuelto. Nunca derivar el `adoptionId` ni el `ref` del `tenantId` local.
- Para un taller con `owner` (PENDING): crear el SUPERADMIN con ese email y comprobar el código con su hash; informar `ownerActivated: true` cuando se active.
- Un taller `DELETED` o suspendido en el estado deseado se bloquea en la instancia. Ignorar los campos desconocidos y los `tenants[].ref` que no se conocen.
- Tras un cambio local relevante, latido inmediato; si falla, backoff exponencial hasta 1 h.

## Lo que la instancia NUNCA envía (D-025)

Nombres, emails, matrículas, clientes, órdenes de trabajo, importes, logs, el `tenantId` local ni contenido de la BD. Solo: versión, `contractVersion`, modo, salud, último backup, disco libre, última actualización (con `error` como código de enum), y por taller `ref`, usuarios activos y features en uso. El `adoptionId` es un uuid aleatorio sin relación con ningún dato local.

## Alertas

Abiertas por la plataforma (una por tipo e instancia hasta que el equipo la resuelve): `SEQ_REGRESSION` (el `lastApplied` informado retrocede respecto al **máximo** `(seq, iat)` ya visto, o es mayor que lo emitido: `seq` > último `seq` de la plataforma o `iat` > hora de la plataforma + 5 min), `MULTIPLE_ORIGINS` (la misma clave desde dos IP en < 5 min; solo dedicadas), `UNKNOWN_TENANT_REF`, `KEY_ROTATION_STALE` (rotación marcada > 24 h sin ejecutar). No cambian la respuesta al latido.

## Fixtures y verificación

`contracts/platform/v1/`: `*.request.json`, `*.response.json`, `errors/`, `desired-state.example.jws` y su `.payload.json` (firmados con la clave `TEST-ONLY` de `test-keys/`; se regeneran con `node contracts/platform/v1/generate-example.mjs`), `schemas/*.schema.json` (JSON Schema draft-07) y `test-keys/keyring.test.json`. El test de contrato de `platform-api` valida cada fixture contra su esquema, verifica el JWS con un verificador independiente (`jose`) y comprueba que las respuestas reales casan con los esquemas.
