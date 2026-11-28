# F-PLATFORM · Plataforma de gestión de clientes, licencias y actualizaciones · spec de la épica E-01

**Veredicto:** hacer ahora (F4.1). Es requisito para vender dedicadas y para dejar de dar altas y actualizar a mano.
**Tamaño:** épica L, partida en 10 tareas S/M (ver al final). **Valor:** alto. **Riesgo:** alto: seguridad, actualizaciones en casa del cliente y un taller real en producción.
**Diseño técnico:** [ADR 0004](../../../decisions/0004-plataforma-contrato-licencias-actualizaciones.md) (aceptado). **Decisiones:** D-016…D-046 (lista al final).

## Problema y usuarios

- **Proveedor y su equipo técnico** (únicos usuarios de la plataforma, D-019). Hoy dan de alta talleres y activan features con `pnpm tenant:create` / `tenant:features` dentro del contenedor (`deployment-vps.md` §5.1) y actualizan el VPS por SSH con `deploy.sh`. No pueden vender dedicadas porque no tienen manera de licenciarlas ni de actualizarlas.
- **SUPERADMIN de cada taller** (dueño, ADR 0003). Hoy no sabe qué versión tiene ni qué trae la siguiente. En una dedicada decide cuándo actualizar, dentro de un plazo (D-022).

## Encaje

- Scope: dentro (F4, `roadmap.md` F4.1). Fuera: facturación, pagos y portal de clientes (F5, D-019), e instalador de dedicadas (F4.3).
- Features: crea **F-PLATFORM**, sustituye a **F-SAAS** (scripts) y amplía:
  - **F-PLATE** y la estimación con IA: su permiso lo da la licencia;
  - **F-AUTH**: modo solo lectura y activación del SUPERADMIN;
  - **F-USERS**: límite de usuarios.
- Conflictos: ninguno. Aplica ADR 0002 y 0003 y los principios 1–9 de `deployment-models.md`.

## Glosario de la épica

| Término | Significado |
|---|---|
| Cliente | Empresa que nos contrata. Tiene una o varias instancias o talleres |
| Instancia | Una instalación de la app del taller: la del SaaS (una sola, con muchos talleres) o cada dedicada |
| Taller gestionado | El reflejo en la plataforma de un `Tenant` de una instancia, enlazado por `platformRef` (uuid aleatorio, no el `tenantId` local) |
| Licencia | Lo contratado: plan, features, límites y caducidad. Va firmada por la plataforma |
| Estado deseado | Documento firmado (JWS) que la plataforma devuelve en cada heartbeat |
| Despliegue | La orden de llevar una instancia a una versión, con su seguimiento |

## Modelo de datos de la plataforma (conceptual)

BD propia (`platform`), sin relación física con la BD de los talleres (ADR 0003).

| Entidad | Campos clave | Relaciones |
|---|---|---|
| **TeamUser** | email, nombre, hash de contraseña, rol (`OWNER`/`SUPPORT`), secreto TOTP (cifrado), último código TOTP usado, códigos de recuperación (hash), intentos fallidos / bloqueado hasta, activo | autor de `AuditEvent` |
| **Client** | nombre comercial, NIF/CIF, contacto, notas, estado (`ACTIVE`/`DELETED`), deletedAt | 1–N `Instance`, 1–N `ManagedTenant`, 1–N `License` |
| **Instance** | nombre, tipo (`SAAS`/`DEDICATED`), estado, hash de la clave (+ hash de la anterior, con su caducidad), rotación pendiente, hash del token de registro + caducidad, versión actual, último contacto, último estado recibido, `desiredSeq`, zona horaria, plazo y ventana de actualización (7 d, 03:00–05:00 por defecto) | N–1 `Client` (null en la SaaS), 1–N `ManagedTenant`, 1–N `Deployment` |
| **ManagedTenant** | nombre, `platformRef`, email del SUPERADMIN inicial, hash del código de activación + caducidad, `ownerActivated`, estado, contadores recibidos | N–1 `Instance`, N–1 `Client`, 0–1 `License` (en SaaS) |
| **Plan** | código, nombre, features incluidas (de `plateLookup`, `aiEstimation`), `maxUsers`, `maxTenants`, activo | 1–N `License` |
| **License** | ámbito (`TENANT` en SaaS / `INSTANCE` en dedicada), plan, sobrescrituras de features y límites, inicio, `expiresAt`, días de gracia (15), suspendida + motivo, revocada | N–1 `Client`, 1–1 `Instance` o `ManagedTenant` |
| **Release** | versión, fecha, digests (backend, frontend, migrate, updater), notas, `contractVersion`, `minFromVersion`, firma verificada, retirada | 1–N `Deployment` |
| **Deployment** | instancia, release, origen (`SUPERADMIN`/`WINDOW`/`FORCED`/`PROVIDER_SAAS`), plazo, forzada, estado, paso, código de error, inicio/fin, versión anterior | N–1 `Instance`, N–1 `Release` |
| **AuditEvent** | fecha, actor, acción, entidad + id, antes/después (sin secretos), IP, user-agent | solo inserción |

**Catálogo de features de plan** (D-031): `plateLookup` y `aiEstimation`. TV, compras e inventario van en todos los planes y no aparecen en la licencia.

### Estados

**Licencia** (la calcula la plataforma y la vuelve a calcular la instancia con la licencia firmada):

| Estado | Condición | Efecto en el taller |
|---|---|---|
| vigente | no suspendida y `ahora < expiresAt` | normal; aviso al SUPERADMIN 30 días antes |
| en gracia | `expiresAt ≤ ahora < expiresAt + 15 d` | normal + banner (D-021) |
| caducada | `ahora ≥ expiresAt + 15 d` | solo lectura |
| suspendida | la suspende el proveedor | **solo lectura** (D-030) |
| revocada | baja del cliente | solo lectura; en SaaS, acceso al tenant bloqueado |

**Contacto** (lo calcula la instancia): `ok` (< 7 d) → `aviso` (7–30 d) → `solo lectura` (≥ 30 d). Solo cuenta un heartbeat cuya respuesta firmada trae el `nonce` enviado (D-041). **Modo efectivo** = el peor de los dos ejes. En `dedicated` sin licencia válida: solo lectura desde el arranque (D-042).

**Instancia:** `PENDING_REGISTRATION` → `ACTIVE` ↔ `SUSPENDED` → `DELETED` (lógico). Estados derivados: `sin contacto` (> 2 heartbeats perdidos) y `sin soporte` (versión anterior a N-2).

**Taller gestionado:** `PENDING` → `ACTIVE` ↔ `SUSPENDED` → `DELETED`. Los tenants que ya existían entran como `ADOPTED` hasta que el equipo los asigna a un cliente.

**Despliegue:** `OFFERED` → `SCHEDULED` → `RUNNING` (`PULL`, `VERIFY`, `STOP`, `BACKUP`, `MIGRATE`, `START`, `HEALTH`) → `SUCCEEDED` | `ROLLED_BACK` | `FAILED` · `CANCELLED`.

## Roles del equipo

| Acción | OWNER | SUPPORT |
|---|---|---|
| Ver todo (clientes, instancias, talleres, licencias, versiones, despliegues y auditoría) | sí | sí |
| Alta y edición de clientes, instancias y talleres; regenerar el token de registro | sí | sí |
| Regenerar el código de activación (solo en `PENDING`) | sí | no |
| Ofrecer una versión a una dedicada (sin forzar) | sí | sí |
| Planes, licencias, sobrescrituras | sí | no |
| Suspender, reactivar, dar de baja, forzar una versión, actualizar el SaaS | sí | no |
| Equipo, rotación o revocación de claves, retirar una release | sí | no |

TOTP obligatorio; las acciones solo de OWNER lo piden otra vez. El primer OWNER se crea por CLI. Todo cambio genera un `AuditEvent`.

## Pantallas de platform-web

Mismo design system que la app del taller, en español. Se sirve en un host de administración propio con lista blanca de IP o VPN.

| Ruta | Contenido |
|---|---|
| `/login`, `/login/2fa`, `/cuenta/2fa` | Acceso, segundo factor, alta de TOTP y códigos de recuperación |
| `/` Inicio | Instancias sin contacto o sin soporte, licencias que caducan en ≤ 30 d o en gracia, despliegues fallidos, alertas de clave |
| `/clientes`, `/clientes/:id` | Lista y ficha con instancias, talleres SaaS y licencias |
| `/instancias`, `/instancias/:id` | Estado, versión, contacto, salud, talleres, licencia, plazo y ventana, despliegues, token de registro, rotación de clave |
| `/instancias/:id/talleres/:tid` | Estado, usuarios activos y límite, features, código de activación (mientras esté `PENDING`) |
| `/planes` · `/versiones` · `/despliegues` · `/equipo` · `/auditoria` | Planes · catálogo y retirada de versiones · ofrecer, forzar y actualizar el SaaS · equipo (OWNER) · auditoría con filtros |

## Casos de uso principales

**CU1 · Alta de un taller en el SaaS.** El equipo crea el cliente y el taller con su plan y el email del dueño. La plataforma genera un **código de activación** (≥ 100 bits, un solo uso, 7 días) que se muestra una vez. En el siguiente heartbeat, la instancia crea el `Tenant` con su `platformRef` y el SUPERADMIN pendiente de activar. El dueño entra en `/activar` y elige su contraseña (D-036).
- [ ] El taller aparece en ≤ 1 heartbeat; el SUPERADMIN no entra hasta activarse.
- [ ] Una vez activado, `owner` desaparece del estado deseado; si la plataforma lo reenvía, la instancia lo ignora y no cambia ni el email ni la contraseña.
- [ ] `/activar`: rate limit, bloqueo y la misma respuesta con un código válido o inválido.

**CU2 · Alta de una dedicada.** Se crean cliente + instancia + licencia y se obtiene un **token de registro** (un solo uso, 72 h) para el instalador o el `.env`. La instancia arranca en solo lectura hasta que se registra; después, CU1.
- [ ] Un token reutilizado o caducado se rechaza.

**CU3 · Cambiar el plan o las features** (sustituye a `tenant:features`).
- [ ] Con `plateLookup` o `aiEstimation` desactivadas en la licencia, no funcionan aunque la BD local diga lo contrario.

**CU4 · Límites.** Al llegar a `maxUsers`, crear o reactivar un usuario falla con "Tu plan permite N usuarios". Superar el límite tras bajar de plan solo bloquea las altas (D-032).

**CU5 · Caducidad y renovación.** 15 días de gracia con banner y después solo lectura; renovar lo levanta en el siguiente heartbeat.
- [ ] Tests con reloj simulado de cada transición.

**CU6 · Sin contacto.** La instancia sigue con la última licencia firmada: aviso al día 7 y solo lectura al 30.
- [ ] Test con la plataforma caída y test con una respuesta antigua reinyectada (no cuenta como contacto).

**CU7 · Suspender o reactivar** un taller o una instancia → solo lectura (D-030), en ≤ 1 heartbeat, auditado con motivo.

**CU8 · Publicar una versión.** Tag → aprobación del usuario en el Environment `release` → imágenes firmadas en GHCR → catálogo. Una release sin firma válida no se puede ofrecer.

**CU9 · Actualizar el SaaS.** El OWNER lo lanza y lo aplica el updater del VPS. `deploy.sh` queda de respaldo.

**CU10 · Ofrecer o forzar una versión a dedicadas.** Plazo de **7 días** y ventana de **03:00 a 05:00** hora local, ajustables por instancia (D-033). El SUPERADMIN puede aplicarla antes con "Actualizar ahora"; forzar la lleva a la siguiente ventana o la aplica al momento.
- [ ] Estado paso a paso en la plataforma; si falla, `ROLLED_BACK` con su código de error y la versión anterior funcionando.

**CU11 · Instancia sin soporte** (más antigua que N-2): banner y marca en la plataforma; la siguiente actualización salta directamente a la última.

**CU12 · Baja de un cliente** (D-026, D-035). Borrado lógico en la plataforma.
- Dedicada: licencia revocada → solo lectura.
- Taller SaaS: acceso bloqueado (`Tenant.status=DELETED`, comprobado en cada petición y en las pantallas TV), datos conservados.
- Exportación: volcado SQL del tenant, como procedimiento manual documentado.
- Borrado físico: manual, a petición (RGPD).

## Cómo se aplica en la app del taller

- **Agente** (`platform-agent`): activo si `PLATFORM_URL` está definida; sin URLs en el código. Envía un `nonce` en cada heartbeat; el reloj de referencia es el mayor `iat` firmado visto.
- **`DEPLOYMENT_MODE=saas|dedicated`** (principio 2). En `dedicated` sin licencia válida: solo lectura desde el arranque.
- **Migración aditiva:**
  - `Tenant.platformRef` (nullable, único) y `Tenant.status` (`ACTIVE`/`SUSPENDED`/`DELETED`);
  - `User.activationCodeHash` + caducidad + intentos;
  - `PlatformLink`: una fila, cifrada con `PLATFORM_LINK_ENCRYPTION_KEY`;
  - `UpdateRun`: historial de actualizaciones.
- **`tenant:create` / `tenant:features`:** se niegan en `dedicated` siempre, y en `saas` si existe `PlatformLink`. Quedan para desarrollo y para el SaaS antes de vincularlo.
- **`plateLookupAllowed`:** con el agente activo, la fuente es la licencia firmada (también para `aiEstimation`). La columna queda como espejo y se retira más adelante. `plateLookupEnabled` no cambia.
- **Adopción del taller en producción:** en el registro, la instancia anuncia sus tenants con identificadores de adopción aleatorios; el equipo los asigna a un cliente; el `plateLookupAllowed` actual **no se importa** (D-072, T-0006): el OWNER crea la licencia con las features que ya tiene, y mientras `license: null` la instancia conserva lo local. Nada cambia para el taller.
- **Solo lectura:** guard global `423 LICENSE_READ_ONLY` con `@AllowWhenReadOnly` (login, activación, health, agente, "Actualizar ahora"). Cubre también jobs y sincronización CalDAV. Fichar también se bloquea (D-034). En el front, banner y botones de escritura desactivados mediante un hook común.
- **Aislamiento SaaS** (D-040): la licencia va por taller; ningún endpoint devuelve el JWS ni `PlatformLink`; vista y banners filtrados por el tenant del JWT.
- **Listener interno** para el updater en un puerto aparte, no publicado; nginx bloquea `/api/internal/` (D-039).
- **Vista "Plan y actualizaciones"** en Ajustes (SUPERADMIN):
  - plan, features, límites y caducidad;
  - versión actual y versión ofrecida con sus notas (sin "Interno"), y el plazo;
  - "Actualizar ahora" (`@Roles(SUPERADMIN)`, solo en dedicada) e historial.

  En SaaS, la misma vista sin el botón.

## Impacto técnico (resumen)

- **Nuevo:** `apps/platform-api` y `apps/platform-web` (D-029), `docker-compose.platform.yml` en el VPS Arsys con subdominios propios para la API de instancias y para el panel (D-028).
- **Contrato:** `docs/architecture/platform-contract.md` + `contracts/platform/v1/*.json` (D-044).
- **App del taller:** `platform-agent`, guard de solo lectura, límite de usuarios, activación, `Tenant.status` en `TenantGuard` y en el token TV, listener interno, vista de Ajustes.
- **Releases e updater:** workflow con Environment `release`, GHCR, `docker-compose.instance.yml` solo con imágenes, `taller-updater` y un proxy de socket propio.
- **Riesgos:** SEC-15…SEC-21 en `security.md`.

## Partición

Tamaños: S < 1 día, M 1–3 días. Las letras a/b son provisionales: los IDs definitivos se asignan al afinar cada tarea con `/nuevo-prompt`. **Revisión de `security` obligatoria** en las marcadas con [sec] (T-0005, T-0007, T-0008a, T-0008b y T-0009a).

| Tarea | Entrega verificable | Depende de | Riesgos y requisitos de seguridad |
|---|---|---|---|
| **T-0004** Esqueleto (M) | `platform-api` + `platform-web`, BD `platform`, login con TOTP obligatorio, OWNER/SUPPORT, `AuditEvent`, compose + backup propio, desplegable en el VPS | T-0003 | Host de administración con lista blanca de IP/VPN; guard que deniega por defecto; primer OWNER por CLI; TOTP de nuevo en acciones sensibles y sin reutilizar códigos; bloqueo con espera creciente; cookie HttpOnly + SameSite=Strict; CSP; auditoría sin `UPDATE`/`DELETE`: la migración es dueña de las tablas y el rol de BD del runtime solo tiene `INSERT`/`SELECT` sobre `AuditEvent`, con copia de la auditoría fuera del host (hallazgos 9, 16, 20). Si el despliegue no cabe, pasa a una S aparte |
| **T-0005** [sec] Clientes, instancias, talleres + contrato v1 (M) | CRUD con estados; token de registro; `/v1/register`, `/v1/heartbeat` (JWS EdDSA con `kid`, `nonce`, `seq`/`iat`) y `/v1/rotate-key`; `platformRef` aleatorio y adopción; código de activación; `platform-contract.md` + fixtures | T-0004 | Esquema estricto de la entrada de las instancias y nada pintado como HTML (SEC-20); `error` como enum; rotación solo si está pendiente; alertas por doble origen o por `seq` que retrocede; reglas de activación (D-036); llavero con la clave siguiente fuera de línea; suspender la instancia SaaS (bloquea a todos los talleres) pide doble confirmación (hallazgos 8–10, 15, 23) |
| **T-0006a** Planes y features (S) | Planes, catálogo (`plateLookup`, `aiEstimation`), sobrescrituras, features efectivas en el estado deseado | T-0005 | Bajo |
| **T-0006b** Licencias (M) | Límites, caducidad, renovación, suspensión, revocación; licencia por taller (SaaS) o por instancia (dedicada) firmada; avisos en Inicio; tests con reloj simulado | T-0006a | Fechas y zonas horarias; mismas fixtures en los dos lados |
| **T-0007** [sec] Releases (M) | Workflow por tag: 4 imágenes + `release.json` firmados (cosign) en GHCR; Environment `release` con aprobación; ruleset de tags; actions por SHA; compose de instancia solo con imágenes (nginx dentro); catálogo; `deploy.sh --image-tag`; prueba de migración desde N-2 | T-0004 | Cadena de CI (SEC-19, D-037); cuenta de máquina para GHCR (SEC-17); deploy key de solo lectura; el primer paso de producción de build a imágenes se prueba antes en local |
| **T-0008a** [sec] Agente (M) | Registro, heartbeat con `nonce`, verificación (EdDSA, `kid`, revocaciones), anti-replay, tenants (alta, suspensión, baja), features, activación, `PlatformLink` cifrado, `DEPLOYMENT_MODE`, adopción, `tenant:*` bloqueados, listener interno | T-0005, T-0006a | Activación y `/activar` (≥ 100 bits, rate limit, respuesta idéntica, SEC-18); `Tenant.status` en `TenantGuard` y token TV; listener aparte y nginx bloqueando `/api/internal/` con token en tiempo constante (SEC-21); la adopción no puede cambiar nada visible (hallazgos 11, 12) |
| **T-0008b** [sec] Licencia aplicada (M) | Modo efectivo, guard 423 con `@AllowWhenReadOnly` (también jobs y CalDAV), solo lectura en `dedicated` sin licencia, límite de usuarios, banners, vista "Plan" | T-0006b, T-0008a | Test de aislamiento A/B en SaaS: ningún endpoint devuelve el JWS ni `PlatformLink`; lista blanca con tests; `maxUsers` comprobado dentro de una transacción para evitar carreras (hallazgos 13, 21) |
| **T-0009a** [sec] Updater en Linux (M) | `taller-updater` endurecido + proxy de socket que inspecciona el cuerpo; orden firmada; pull/verificar → parar → backup (volumen sin acceso del backend) → migrar → salud → vuelta atrás; auto-actualización con un contenedor auxiliar; pruebas: éxito, fallo de migración y salto desde N-2 | T-0007, T-0008a | SEC-15: tests del proxy con cuerpos maliciosos (privilegiado, bind de `/`, imagen ajena, `archive`); restauración contra una copia de producción (hallazgos 17, 18) |
| **T-0009b** Updater en Docker Desktop y en el VPS SaaS (S) | Validación en Windows y macOS con las mitigaciones del ADR; updater en el VPS SaaS con `deploy.sh` de respaldo; guía para cuando queda `FAILED` | T-0009a | Necesita máquinas reales; Desktop sin sesión iniciada |
| **T-0010** Despliegues y vista de actualizaciones (M) | Pantalla de despliegues (ofrecer, forzar, SaaS, plazo y ventana por instancia), estado por pasos; vista del SUPERADMIN con notas, "Actualizar ahora" e historial; e2e con una instancia de prueba | T-0009a, T-0008b | e2e con Docker en CI: si no es viable, e2e local documentado |

**Por qué se dividen.**
- T-0006 junta el catálogo con las reglas de fechas, que tienen otro riesgo.
- T-0008 era L: el agente y la aplicación de la licencia se prueban por separado.
- Docker Desktop necesita otro entorno de prueba y no debe frenar el updater en Linux, que es el que usa el SaaS.

**Orden:** T-0004 → T-0005 → T-0006a → T-0006b · T-0007 en paralelo tras T-0004 · T-0008a tras T-0005 + T-0006a → T-0008b · T-0009a tras T-0007 + T-0008a → T-0009b · T-0010 al final.

**Pendiente fuera de la épica:** mudar la plataforma a un VPS aparte antes de lanzar a clientes, rotando su clave de firma (D-028, cierra SEC-16). Hay que crear la tarea en F4.

## Decisiones para `LOG.md`

Ya tomadas con el usuario (D-016…D-019 ya están en el LOG):
- **D-020** Comunicación *pull*: la instancia inicia siempre la conexión (registro con clave de instancia, heartbeat, estado deseado).
- **D-021** Sin contacto: aviso desde el día 7 y solo lectura a los 30. Licencia caducada: 15 días de gracia y luego solo lectura. Nunca se borran datos.
- **D-022** Dedicadas: el proveedor asigna la versión objetivo; el SUPERADMIN la aplica dentro de un plazo; si vence, se aplica sola en la ventana nocturna; el proveedor puede forzarla. El SaaS lo actualiza el proveedor.
- **D-023** Versiones soportadas: N-2 minor. Una instancia más antigua queda "sin soporte" y salta a la última; el contrato es compatible desde la primera versión con agente.
- **D-024** GHCR privado con token de solo lectura entregado y rotado por la plataforma; firma cosign con la clave del proveedor; el updater rechaza imágenes sin firma.
- **D-025** La instancia envía solo lo mínimo y operativo (versión, modo, salud, backup, actualización, disco; por tenant, usuarios activos y features en uso). Sin datos personales ni de negocio.
- **D-026** Borrado solo lógico desde la plataforma; el físico, manual a petición (RGPD). En dedicadas se revoca la licencia y nunca se borra nada en remoto.
- **D-027** Dedicada en PC local: Docker Desktop (Windows/macOS) soportado, además de Linux con Docker Engine.
- **D-028** La plataforma va de momento en el VPS Arsys (subdominio, compose y BD propios) y se mueve a un VPS aparte antes de lanzar a clientes.
- **D-029** `apps/platform-api` y `apps/platform-web`, con la misma pila que la app del taller.

Nuevas en T-0003:
- **D-030** Suspender por el proveedor = solo lectura, no bloqueo total.
- **D-031** Features de plan: `plateLookup` y `aiEstimation`. TV, compras e inventario en todos los planes.
- **D-032** Superar un límite (p. ej. tras bajar de plan) solo bloquea las altas; nadie pierde acceso.
- **D-033** Plazo para aplicar una versión en una dedicada: 7 días; ventana de 03:00 a 05:00 hora local de la instancia; las dos cosas ajustables por instancia.
- **D-034** En solo lectura no se ficha: fichar también es escribir.
- **D-035** Exportación de un taller SaaS dado de baja: volcado SQL del tenant, como procedimiento manual documentado, sin desarrollo en la épica (decisión del orquestador).
- **D-036** Activación del SUPERADMIN: código de un solo uso (≥ 100 bits), solo para tenants `PENDING` nunca activados. Después, la plataforma no puede cambiar el email ni la contraseña; regenerar el código solo en `PENDING`, solo el OWNER y queda auditado.
- **D-037** Cadena de releases: clave cosign en el Environment `release` con aprobación del usuario y limitado a tags `v*`; ruleset de tags; actions por SHA; sin `pull_request_target`; 2FA obligatorio; deploy key del VPS de solo lectura.
- **D-038** Proxy de socket propio que inspecciona el cuerpo de las llamadas; updater sin root, sin capacidades, con FS de solo lectura y salida limitada.
- **D-039** Endpoints internos del updater en un listener aparte no publicado; nginx bloquea `/api/internal/`; token comparado en tiempo constante.
- **D-040** SaaS: licencia por taller (`tenants[].license`); ningún endpoint devuelve el JWS ni `PlatformLink`; todo se filtra por el tenant del JWT.
- **D-041** Cada heartbeat recibe un JWS nuevo con el `nonce` enviado y `(seq, iat)` creciente; solo eso cuenta como contacto; el reloj de referencia es el mayor `iat` firmado.
- **D-042** `DEPLOYMENT_MODE=dedicated` sin licencia firmada válida = solo lectura desde el arranque; `tenant:*` se niegan siempre en `dedicated`.
- **D-043** Con el agente activo, la licencia firmada es la fuente de verdad de las features; `plateLookupAllowed` queda como espejo hasta retirarse.
- **D-044** Contrato en `platform-contract.md` + fixtures JSON compartidas, sin paquete común; `platformRef` aleatorio, nunca el `tenantId` local.
- **D-045** Partición: T-0006, T-0008 y T-0009 se dividen en a/b; `security` revisa obligatoriamente T-0005, T-0007, T-0008a/b y T-0009a.
- **D-046** El updater solo ejecuta órdenes firmadas por la plataforma, con imágenes por digest de un registro fijado, verificadas con cosign y sin bajar de versión (`version == target > actual ≥ minFromVersion`). Orden del flujo: pull/verificar → parar → backup → migrar.
