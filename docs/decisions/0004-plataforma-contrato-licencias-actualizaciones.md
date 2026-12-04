# 0004 · Plataforma: contrato con las instancias, licencias firmadas, actualizador en el host y releases firmadas

**Fecha:** 2026-11-25 · **Estado:** aceptada (T-0003, revisada por `security`: apto con cambios, incorporados)

Aplica D-016…D-029 y D-030…D-046. Concreta los puntos que el ADR 0003 dejó para la épica. El spec funcional está en `docs/work/F4-lanzamiento/E-01-plataforma/spec.md`.

## Contexto

Una sola plataforma gestiona la instancia SaaS (nuestra, en el VPS) y las dedicadas (en el servidor del cliente o en un PC del taller, con Linux o con Docker Desktop, a menudo detrás de NAT). Las dedicadas pueden ir varias versiones por detrás y su dueño tiene acceso de administrador al host y a la BD. Las actualizaciones no pueden exigir SSH ni código a mano. Un fallo aquí afecta a todos los clientes a la vez: el contrato no se puede romper y una plataforma comprometida no debe poder ejecutar código en las instancias.

## Decisión

### 1. Contrato plataforma↔instancia

- **Pull** (D-020): la instancia siempre inicia la conexión por HTTPS. Nadie abre conexiones hacia las instancias.
- **Versionado:** prefijo `/v1` y `contractVersion` en cada mensaje. Solo cambios **aditivos**: los campos nuevos son opcionales y los desconocidos se ignoran en los dos lados. Un cambio incompatible exige `/v2`, y `/v1` se sirve mientras alguna instancia lo use. Cualquier instancia desde la primera versión con agente debe poder contactar y actualizarse a la última (D-023).
- **Endpoints** (host de API de instancias, separado del panel, §5): `POST /v1/register` (token de registro de un solo uso, 72 h) → `instanceId` + clave de instancia; `POST /v1/heartbeat` (`X-Instance-Id` + `Authorization: Bearer <clave>`); `POST /v1/rotate-key`.
- **Frecuencia:** heartbeat cada **15 min** con ±20 % de variación aleatoria, reintentos con espera exponencial (máx. 1 h) y un heartbeat inmediato tras aplicar un cambio o un paso de actualización.
- **Qué envía la instancia** (D-025): versión, `contractVersion`, modo, salud, último backup, última actualización (con `error` como **código de un enum** y un mensaje sin datos), disco libre y, por tenant, `platformRef`, usuarios activos y features en uso. **Nunca**: nombres, emails, matrículas, clientes, OT, importes, logs, el `tenantId` local ni contenido de la BD. Para la plataforma todo lo que llega es **entrada no confiable**: esquema estricto, longitudes máximas y nada se pinta como HTML (SEC-20).
- **`platformRef`:** uuid **aleatorio** que genera la plataforma, guardado en `Tenant.platformRef`. No es el `tenantId` local. Para adoptar los tenants que ya existen, la instancia los anuncia una sola vez en el registro con un identificador de adopción aleatorio, y la plataforma devuelve su `platformRef`.

```json
// instancia → POST /v1/heartbeat
{ "contractVersion": 1, "nonce": "b64-128bits", "appVersion": "0.5.0", "mode": "dedicated",
  "lastApplied": { "seq": 41, "iat": 1764064800 },
  "health": { "backend": "ok", "db": "ok", "updater": "ok" },
  "backup": { "lastOkAt": "2026-11-25T03:01:00Z" }, "disk": { "freeMb": 41200 },
  "update": { "deploymentId": "d_9", "state": "ROLLED_BACK", "step": "HEALTH", "error": "HEALTH_TIMEOUT" },
  "tenants": [ { "ref": "7a90…", "activeUsers": 6, "featuresInUse": ["plateLookup"], "ownerActivated": true } ] }
```

> **Ajuste (T-0012, 2026-11-26; el ADR sigue aceptado).** La implementación del contrato concreta tres cosas, detalladas en [`platform-contract.md`](../architecture/platform-contract.md) y en las fixtures de `contracts/platform/v1/`:
> - **Envoltorio**: la respuesta HTTP es `{ "contractVersion": 1, "desiredState": "<JWS>" }`; el JWS lleva `alg: EdDSA`, `typ: JWT` y `kid` en la cabecera, y el `kid` también en el payload. `tenants[].ownerActivated` (heartbeat) permite saber cuándo desaparece `owner`, y `tenants[].owner` lleva `email`, `activationCodeHash` y `activationCodeExpiresAt` solo mientras el taller está `PENDING` sin activar. El estado lista **todos** los talleres de la instancia (también `DELETED` y `ADOPTED`).
> - **Registro**: `POST /v1/register` recibe `{ contractVersion, registrationToken, appVersion?, tenants?: [{ adoptionId, activeUsers? }] }` y devuelve `{ contractVersion, instanceId, instanceKey, tenants: [{ adoptionId, ref }] }` con el `platformRef` de cada taller adoptado (idempotente, ≤ 500). La plataforma no conoce nombre ni email de un adoptado: la instancia usa `tenants[].name` solo al crear un taller y **nunca renombra** uno existente.
> - **Sin `update` real** todavía: `update` y `registryToken` van a `null`.
>
> **Ajuste (T-0006, 2026-11-28).** `license` ya va firmado como `{ plan, features }`, con todas las claves del catálogo. `license: null` = sin licencia: la instancia no cambia nada. `state`, `expiresAt`, `graceDays` y `limits` llegan como campos aditivos con T-0014. Detalle en `platform-contract.md`.

- **Respuesta = estado deseado**: un **JWS nuevo en cada heartbeat**, firmado por la plataforma con `alg` fijo **EdDSA** (Ed25519) y `kid`. Cualquier otro `alg` se rechaza. Lleva el `nonce` del heartbeat, `seq` (sube cuando cambia el contenido) e `iat`.

```json
{ "iss": "platform", "kid": "p-2026-1", "instanceId": "0b8f…", "nonce": "b64…", "seq": 42,
  "iat": 1764065700, "exp": 1766657700, "mode": "dedicated", "suspended": false,
  "license": { "plan": "PRO", "expiresAt": "2027-11-30", "graceDays": 15, "state": "valid",
               "features": { "plateLookup": true, "aiEstimation": false },
               "limits": { "maxUsers": 10, "maxTenants": 1 } },
  "tenants": [ { "ref": "7a90…", "name": "Taller Norte", "status": "ACTIVE",
                 "license": null,
                 "owner": null } ],
  "update": { "deploymentId": "d_9", "targetVersion": "0.6.0", "manifest": "<release.json>",
              "manifestSig": "<cosign>", "deadline": "2026-12-02T03:00:00Z",
              "window": "03:00-05:00", "forced": false },
  "registryToken": "…", "rotateKeyPending": false }
```

- **Licencia según el modo:** en `dedicated` va arriba (`license`, una por instancia); en `saas` va **por taller** (`tenants[].license`) y la de arriba es `null` (D-040).
- **`owner`** (email + hash del código de activación) solo aparece mientras el tenant está `PENDING` y su SUPERADMIN no se ha activado nunca (D-036).
- **Anti-replay y reloj** (D-041): la instancia solo acepta una respuesta con su `nonce`, su `instanceId`, firma válida y `(seq, iat)` mayor que lo último aplicado. Solo eso cuenta como **contacto**. El reloj de referencia para licencia y gracia es el **mayor `iat` firmado visto** (y el reloj local, si va por delante), nunca la cabecera `Date`. `exp` = `iat` + 30 días.

**Alternativas descartadas.** *Push*: exige abrir puertos y no funciona detrás de NAT. *WebSocket/MQTT permanente*: no hace falta inmediatez y es otra pieza más. *mTLS por instancia*: renovar certificados en un PC con Docker Desktop es frágil. *gRPC*: más difícil de depurar y de mantener compatible. *Estado deseado firmado solo cuando cambia*: permite reinyectar una respuesta vieja como "contacto".

### 2. Licencias

- **Plan → features + límites por defecto**; la licencia puede **sobrescribir** features y límites. La instancia no conoce los planes: solo recibe la lista final firmada. **Features de plan:** `plateLookup` y `aiEstimation`. TV, compras e inventario van en todos los planes (D-031).
- **Ámbito:** en SaaS, una licencia por taller; en dedicada, una por instancia, que fija `maxTenants`.
- **Límites:** `maxUsers` lo aplica el backend al crear o reactivar usuarios; `maxTenants`, la plataforma. Si se supera (p. ej. tras bajar de plan) **solo se bloquean las altas**: nadie pierde acceso (D-032).
- **Estados:** vigente → en gracia (15 días con aviso, D-021) → caducada = solo lectura · **suspendida = solo lectura** (D-030) · revocada (baja) = solo lectura y, en SaaS, acceso bloqueado.
- **Modo efectivo** = el peor entre la licencia y el contacto (aviso a los 7 días, solo lectura a los 30). **Solo lectura** = guard global que responde `423 LICENSE_READ_ONLY` a todo método no seguro, salvo lo marcado con `@AllowWhenReadOnly` (login, activación, health, agente, "Actualizar ahora"). También lo respetan los procesos en segundo plano que escriben (jobs, sincronización CalDAV). **Fichar también es escribir**, así que en solo lectura no se ficha (D-034). Nunca se borran datos.
- **Dedicada sin licencia** (D-042): con `DEPLOYMENT_MODE=dedicated` y sin licencia firmada válida, la app arranca en **solo lectura** hasta registrarse. Quitar `PLATFORM_URL` no da más margen. Los scripts `tenant:*` se niegan en modo `dedicated`, haya o no vínculo con la plataforma.
- **Contra la manipulación:** solo vale una licencia firmada. La clave pública va dentro de la imagen, que está firmada con cosign. Quien edite la BD no puede fabricar una licencia; si reinyecta una antigua, sin un `nonce` nuevo no cuenta como contacto y caduca a los 30 días.
- **Límite honesto:** quien tiene root en el host puede modificar la imagen o quitar el agente. La licencia en una dedicada es **disuasoria y contractual**, no DRM.

**Alternativas descartadas.** *Flags sin firmar en la BD local* (como `plateLookupAllowed` hoy): un SUPERADMIN se los salta. *Comprobación online en cada petición*: rompe el principio 7. *DRM u ofuscación*: coste alto y se acaba saltando igualmente.

### 3. Actualizador en el host

- **Servicio `updater`** en el compose de cada instancia (también en el VPS SaaS):
  - imagen propia, sin root, `cap_drop: ALL`, `no-new-privileges` y sistema de ficheros de solo lectura (más un volumen `updater_state`);
  - sin puertos publicados;
  - salida a la red solo hacia el registro y la plataforma.
- **Orden** (D-039): pide la orden cada minuto a un **listener interno del backend** en un puerto aparte. Ese puerto no se publica, no pasa por nginx (nginx además bloquea `/api/internal/`) y exige `UPDATER_TOKEN`, comparado en tiempo constante. El backend entrega el **estado deseado firmado tal cual** y el updater verifica la firma por su cuenta. "Actualizar ahora" (`@Roles(SUPERADMIN)`) solo adelanta la actualización: la versión la fija siempre la plataforma.
- **Comprobaciones antes de empezar** (D-046):
  - El manifiesto y su firma cosign viajan con la orden o como artefacto OCI.
  - Debe cumplirse `manifest.version == targetVersion > actual ≥ minFromVersion`. Si la actual es menor, se encadenan releases.
  - El registro va **fijado** en la imagen y en el manifiesto; el estado deseado solo rota el token de acceso (hallazgo 14).
- **Flujo** (reanudable, con el estado en `updater_state`):
  1. Comprobaciones previas: disco libre ≥ tamaño de las imágenes + 2× la BD; salud actual.
  2. **Pull por digest** y **verificación cosign** de cada imagen y del manifiesto. Sin firma, se rechaza.
  3. **Parar** backend y frontend.
  4. **Backup** con `pg_dump` en un contenedor efímero, en un volumen `backups` al que **no accede el backend**. Se comprueba que el volcado se puede leer y no está vacío.
  5. `migrate deploy` → arrancar → **salud** durante 2 min (`/health` y versión informada = objetivo).
  6. **Vuelta atrás:** si falla antes de migrar, se arranca la imagen anterior. Si falla en o después de migrar, se restaura el backup y se arranca la imagen anterior → `ROLLED_BACK`. Si la vuelta atrás falla → `FAILED`: la app queda parada y la plataforma lo ve por la falta de heartbeat.
  7. **Anti-downgrade:** nunca se baja de versión salvo en la vuelta atrás de esta misma ejecución.
- **Auto-actualización del updater:** con un contenedor auxiliar de un solo uso (misma verificación) que sustituye al updater y termina.
- **Ventana** (D-022, D-033): plazo por defecto de **7 días**; al vencer, se aplica en la ventana de **03:00 a 05:00** hora local de la instancia. Las dos cosas se pueden ajustar por instancia. `forced` la lleva a la siguiente ventana, o al momento si el OWNER lo marca. En el SaaS la lanza el proveedor (D-016). `deploy.sh` y `rollback.sh` quedan de respaldo manual.
- **docker.sock** (D-038): el updater **no** monta el socket. Habla con un **proxy de socket propio**, en una red interna solo con el updater, que **inspecciona el cuerpo** de cada llamada:
  - imágenes: solo `<registro fijado>/taller-*@sha256:…` y `postgres@sha256:…`;
  - rechaza `Privileged`, `CapAdd`, `Devices`, namespaces del host (`pid`/`ipc`/`network`/`userns`=host), *binds* o rutas absolutas del host y `DriverOpts` de volúmenes;
  - solo actúa sobre contenedores con la etiqueta del proyecto;
  - deniega `exec`, `build`, `swarm`, `plugins`, `secrets`, `system`, `auth` y `PUT /containers/*/archive`.
  - **Explícito:** un `POST /containers/create` sin filtrar equivale a **root en el host**. Mientras no exista el proxy que inspecciona el cuerpo, SEC-15 es P1.
- **Docker Desktop (D-027):** la ruta `/var/run/docker.sock` existe también dentro de la VM de Desktop (Windows y macOS), así que el compose es el mismo. Limitaciones y mitigación:
  - **Sin sesión iniciada** Desktop no arranca → el instalador (F4.3) configura el inicio automático. Si a la hora de la ventana el motor no está, se reintenta la noche siguiente y se avisa en la plataforma.
  - **Auto-actualización de Desktop** → se desactiva al instalar; el estado reanudable cubre un reinicio a mitad.
  - **Suspensión del PC** → se desaconseja; si ocurre, el updater retoma desde su estado.
  - **Rutas de Windows** → solo volúmenes con nombre.
  - **Reloj de WSL2** desfasado → tolerancia de 5 min y reloj de referencia según §1.

**Alternativas descartadas.** *Watchtower*: no hace backup, migración ni vuelta atrás, ni verifica firmas. *Cron en el host*: no es portable a Windows y exige SSH. *Que el backend controle Docker*: daría el socket a la app expuesta. *Proxy de socket genérico que filtra por ruta*: no impide crear un contenedor privilegiado. *Backup antes de descargar*: alarga la parada y deja el backup accesible al backend.

### 4. Releases

- **Tag `vX.Y.Z` en `main`** → GitHub Actions construye `taller-backend`, `taller-frontend` (con la conf de nginx dentro: el compose de instancia no depende de ficheros del repo), `taller-migrate` (con el CLI de Prisma) y `taller-updater`. Las firma con **cosign**, las sube a **GHCR privado** (D-024) y publica `release.json` (versión, digests, `contractVersion`, `minFromVersion`, claves revocadas, notas) firmado con `cosign sign-blob`.
- **Cadena protegida** (D-037):
  - la clave cosign vive en un **GitHub Environment `release`** con **aprobación obligatoria del usuario**, restringido a tags `v*`;
  - un *ruleset* protege los tags `v*`;
  - las actions van fijadas por SHA y no se usa `pull_request_target`;
  - 2FA obligatorio en toda cuenta con escritura;
  - en el VPS, la *deploy key* es de **solo lectura** (obligatoria).
- > **Nota (T-0007).** D-037 se ejecuta con un **runner self-hosted** y `workflow_dispatch` como aprobación humana, no con Environment ni ruleset (un repo privado del plan gratuito no los tiene): la clave cosign vive fuera de GitHub (D-081). Las firmas van **sin Rekor** (D-083) y `release.json` se publica también como artefacto OCI `taller-release:vX.Y.Z` (D-084). El `updater` no está en esta entrega. Detalle y riesgo residual: `docs/architecture/release-chain.md`.
- **Notas** desde `CHANGELOG.md`: Novedades, Mejoras, Correcciones y Seguridad se muestran al taller; Interno no.
- **Catálogo:** la plataforma sincroniza las GitHub Releases cada hora o a mano, verifica la firma del manifiesto y lo guarda. Una release se puede **retirar**.
- **Migraciones aditivas y encadenadas** (principio 5); **N-2 minor** (D-023). El CI prueba en cada release la migración desde un volcado de N-2. El VPS SaaS pasa a imágenes; `deploy.sh --image-tag` conserva el build como respaldo.

**Alternativas descartadas.** *Construir en el servidor del cliente*: necesita el código en el cliente. *Docker Hub*: límites de descarga y otra cuenta más. *GPG o imágenes sin firma*: cosign es el estándar para OCI. *Webhook del CI a la plataforma*: obliga a guardar una credencial de la plataforma en GitHub. *Firma sin aprobación humana*: un tag malicioso publicaría código en todos los clientes.

### 5. Seguridad

- **Clave de instancia:** 256 bits aleatorios; en la plataforma, solo su hash SHA-256. En la instancia, `PlatformLink` va cifrado con su propia variable (`PLATFORM_LINK_ENCRYPTION_KEY`, no `JWT_SECRET`).
  - **Rotación:** solo si la plataforma la marcó como pendiente; la clave antigua vale 24 h más.
  - **Alertas:** misma clave usada desde dos orígenes, o un `seq`/`iat` que retrocede.
  - El OWNER puede revocarla al momento; la instancia vuelve a registrarse con un token nuevo.
- **Clave de firma de la plataforma** (Ed25519, `kid`):
  - fichero `0400` montado solo en `platform-api`;
  - la **clave siguiente** se genera y guarda **fuera de línea** y las instancias la llevan en su llavero desde antes de usarla;
  - para revocar una clave, se publica en `release.json` (firmado con cosign).
  - La firma de releases (cosign) es **otra clave**, solo en GitHub.
- **Activación del SUPERADMIN** (D-036, SEC-18):
  - código ≥ 100 bits de un solo uso que solo se aplica a tenants `PENDING` cuyo SUPERADMIN no se activó nunca;
  - después, la plataforma **no puede** cambiar el email ni la contraseña del SUPERADMIN: la recuperación se hace en la instancia;
  - regenerar el código: solo en `PENDING`, solo el OWNER y queda auditado;
  - `owner` desaparece del estado deseado tras activar;
  - `/activar` con rate limit, bloqueo y respuesta idéntica tanto si el código es válido como si no.
- **Aislamiento en SaaS** (D-040): ningún endpoint devuelve el JWS ni `PlatformLink`. La vista y los banners filtran por el tenant del JWT. Test de aislamiento A/B. `Tenant.status` se comprueba en cada petición (`TenantGuard` y token TV).
- **Panel del equipo:**
  - host de administración **separado** de `/v1`, con lista blanca de IP o VPN;
  - guard que deniega por defecto; el primer OWNER se crea por CLI;
  - TOTP obligatorio, que se pide **otra vez** en acciones sensibles; un código TOTP no se puede reutilizar;
  - bloqueo con espera creciente tras fallos;
  - sesión en cookie HttpOnly + SameSite=Strict, revocable en la BD (8 h);
  - CSP estricta y nada de la instancia se pinta como HTML;
  - `AuditEvent` de solo inserción: el usuario de BD no tiene `UPDATE`/`DELETE` sobre esa tabla.
- **TLS:** obligatorio. El agente rechaza `http://` salvo `PLATFORM_ALLOW_INSECURE=true` (solo desarrollo).
- **Token de GHCR** (SEC-17): de una **cuenta de máquina** con solo lectura de los paquetes `taller-*`. Es compartido entre instancias y rotable vía el estado deseado. Si se filtra, se expone el código de las imágenes, no datos.
- **Host compartido** (D-028, **SEC-16**). Quien comprometa el VPS Arsys obtiene:
  - **todos los datos de todos los talleres SaaS** (misma máquina);
  - la BD de la plataforma (contactos de clientes, hashes y secretos TOTP del equipo);
  - la clave de firma de la plataforma, con la que puede **suspender o cambiar licencias de todas las dedicadas** (dejarlas en solo lectura), retener actualizaciones de seguridad o rotar el token de GHCR;
  - el token de GHCR.

  **No puede:** publicar código (cosign está fuera del servidor y requiere aprobación), bajar versiones (anti-downgrade) ni borrar datos de las dedicadas.

  **Mitigación:** compose, BD, red y usuario de sistema separados; la plataforma se **mueve a un VPS aparte antes de lanzar a clientes**, y al mudarla se rota su clave de firma.

### 6. Sin conexión, gracia y borrado

- Sin contacto válido (§1): aviso desde el día 7 y solo lectura a los 30 (D-021). Licencia caducada: 15 días de gracia y luego solo lectura. Nunca se borra nada.
- **Borrado** (D-026): solo lógico en la plataforma.
  - Dedicada: licencia revocada → solo lectura; nunca se borra nada en remoto.
  - Taller SaaS dado de baja: `status=DELETED` → se bloquea el acceso y los datos se conservan.
  - **Exportación:** volcado SQL del tenant, como procedimiento manual documentado (D-035).
  - Borrado físico: manual, a petición (RGPD), auditado.

### 7. Nombres y stack

- `apps/platform-api` (NestJS 10 + Prisma 5 + PostgreSQL, BD `platform`) y `apps/platform-web` (React 19 + Vite + TanStack Query + Tailwind/Radix), D-029: misma pila, sin motivo para cambiarla.
- `docker-compose.platform.yml` propio. URLs solo por entorno: `PLATFORM_PUBLIC_URL`, `PLATFORM_ADMIN_URL` y, en las instancias, `PLATFORM_URL`. El propietario de las imágenes va por variable del CI.
- Contrato: `docs/architecture/platform-contract.md` + fixtures en `contracts/platform/v1/*.json`, que usan los tests de los dos lados (D-044).

## Consecuencias

- (+) Ninguna instancia abre puertos; vale para el SaaS, para un servidor del cliente y para un PC detrás de NAT.
- (+) Una plataforma comprometida no puede ejecutar código en las instancias ni bajarles la versión.
- (+) Las licencias de las dedicadas no se pueden falsificar desde la app ni desde la BD.
- (−) Claves que custodiar y rotar: firma de la plataforma (y la siguiente), cosign y token de GHCR.
- (−) Hay que escribir y mantener un proxy de socket propio; hasta entonces, SEC-15 es P1.
- (−) Docker Desktop depende de que haya una sesión iniciada en el PC.
- (−) Cada release necesita la aprobación del usuario y una prueba de migración desde N-2.
