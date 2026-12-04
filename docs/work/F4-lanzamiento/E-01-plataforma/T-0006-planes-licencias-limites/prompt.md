---
id: T-0006
titulo: "Planes y features de plan (licencia firmada con features)"
fase: F4-lanzamiento
tipo: feature
feature: F-PLATFORM
prioridad: P1
estado: hecho
creado: 2026-11-25
afinado: 2026-11-27
epica: E-01
lanzar:
  modelo: opus
  esfuerzo: high
  modo: plan
  comando: claude --model opus --effort high --permission-mode plan
agentes: [backend, frontend, qa, security]
rama: feat/T-0006-planes-licencias-limites
depende_de: [T-0012]
---

# T-0006 · Planes y features de plan (licencia firmada con features)

> Es la parte **a** de la división que fijó el spec (D-045). La parte **b** (límites, caducidad, renovación, gracia, suspensión y revocación) es **T-0014**.

## Cómo lanzarlo

`claude --model opus --effort high --permission-mode plan` desde la raíz del repo y escribe `/ejecutar T-0006`.
¿Por qué esta configuración? Schema nuevo, un campo nuevo en el estado deseado **firmado** que decidirá qué funciones tiene cada taller y permisos de BD; modo `plan` para aprobar el modelo antes de escribir. `security` revisa al final.

## Objetivo

Que el equipo defina **planes** (qué features incluye cada uno), asigne una **licencia** a cada taller del SaaS o a cada instancia dedicada y pueda **sobrescribir features** por cliente. La plataforma calcula las **features efectivas** y las lleva en el estado deseado firmado (`license`), que es lo que leerá el agente de la app del taller (T-0008a). Sustituye a `pnpm tenant:features`.

**Aún no hay** límites, fechas, gracia ni estados de licencia: llegan con T-0014 como campos aditivos del mismo objeto `license`. En esta tarea la plataforma tampoco aplica nada en la instancia (eso es T-0008a).

Referencias: [spec](../spec.md) (modelo "Plan" y "License", CU3), [ADR 0004](../../../../decisions/0004-plataforma-contrato-licencias-actualizaciones.md) §1 y §2, D-031, D-040, D-043.

## Qué dejaron hecho T-0005, T-0012 y T-0013 (no rehacer)

- `Client`, `Instance`, `ManagedTenant`; estados y transiciones puras en `src/lifecycle/`; auditoría transaccional con `AuditService.record()`; patrón de módulo, DTOs con `Text`, `@Roles`, `@RequireReauth()`.
- Contrato `/v1` con estado deseado firmado: `src/contract/lib/desired-state.ts` (`buildStableState`, que **hoy no lleva `license`** y deja el hueco indicado en su comentario), `heartbeat.service.ts:77-100` (carga los talleres, calcula el hash y sube `seq` solo si cambia el contenido) y fixtures/esquemas en `contracts/platform/v1/`.
- Catálogo de features **ya existente** para el heartbeat: `FEATURES = ['plateLookup', 'aiEstimation']` en `src/contract/dto/enums.ts:30`. Debe ser **la única fuente**: el catálogo de planes la reutiliza, no la duplica.
- Panel: `/instancias/:id` (ficha con secciones), `features/tenants/` y `shared/ui/*` (D-048: design system copiado).

## Contexto mínimo (leer solo esto)

- `docs/work/F4-lanzamiento/E-01-plataforma/spec.md` — "Modelo de datos" (Plan, License), "Roles del equipo" (planes y licencias solo OWNER), CU3 y la fila T-0006a de "Partición"
- `docs/decisions/0004-plataforma-contrato-licencias-actualizaciones.md` §2 (licencia según el modo; la instancia no conoce los planes, solo la lista final firmada) y el ejemplo JSON de §1 (`license` y `tenants[].license`)
- `docs/architecture/platform-contract.md` (sección del estado deseado: hoy dice "No lleva `license`") y `contracts/platform/v1/{desired-state.example.payload.json,schemas/desired-state.schema.json}`
- `apps/platform-api/src/contract/lib/desired-state.ts` y `heartbeat.service.ts:77-100` — dónde se añade `license`
- `apps/platform-api/src/contract/dto/enums.ts:30` — catálogo de features
- `apps/platform-api/prisma/migrations/20261126142335_t0005_clients_instances/migration.sql` — patrón de `GRANT` por columna, `CHECK` y índices parciales
- `apps/platform-api/src/instances/instances.service.ts` y `src/managed-tenants/managed-tenants.service.ts` — patrón de servicio con transacción, bloqueo de filas y auditoría
- `apps/platform-web/src/features/instances/pages/instance-detail-page.tsx`, `features/tenants/pages/tenant-detail-page.tsx` y `src/app/routes.tsx` — dónde se añaden la sección de licencia y la ruta `/planes`

## Requisitos / criterios de aceptación

### Modelo y BD (`apps/platform-api`)

- [ ] Migración **aditiva**:
  - `Plan`: `code` (único, `^[A-Z0-9_]{2,32}$`), `name`, `features` (lista del catálogo), `maxUsers` y `maxTenants` (enteros ≥ 1 o `null` = sin límite; **se guardan y se editan ya, pero no se aplican hasta T-0014**), `active`, fechas
  - `License`: `scope` (`TENANT` en SaaS | `INSTANCE` en dedicada), `planId`, `instanceId` o `tenantId` (**exactamente uno**, `CHECK` según el ámbito), `clientId`, `featureOverrides` (mapa `feature → true|false`), fechas. Único por instancia y único por taller
- [ ] El catálogo de features sale de **una sola constante** compartida con `enums.ts` (`FEATURES`); un test falla si el catálogo de planes y el del contrato difieren
- [ ] Integridad en servicio y con test: una licencia `INSTANCE` solo en instancias `DEDICATED` no borradas; una `TENANT` solo en talleres de la **SaaS** en estado `PENDING`, `ACTIVE` o `SUSPENDED` y con cliente (los `ADOPTED` sin asignar no pueden tener licencia); `clientId` = el del taller o el de la instancia
- [ ] `platform_runtime`: `SELECT`/`INSERT` y `UPDATE` **solo de columnas** (`Plan`: `name`, `features`, `maxUsers`, `maxTenants`, `active`, `updatedAt`; `License`: `planId`, `featureOverrides`, `updatedAt`). **Sin `DELETE` ni `TRUNCATE`** (un plan se desactiva, una licencia se revoca en T-0014). FK `RESTRICT`
- [ ] **Features efectivas** = las del plan con las sobrescrituras encima, en una **función pura** con tests: plan `{plateLookup}` + sobrescritura `aiEstimation:true` → ambas; sobrescritura `plateLookup:false` → ninguna; clave desconocida en la sobrescritura se rechaza al guardar y se ignora al calcular
- [ ] Un plan desactivado **no admite licencias nuevas ni cambios a él**, pero las licencias que ya lo usan siguen funcionando; un plan no se puede dejar sin código ni con features fuera del catálogo

### API (`apps/platform-api`)

- [ ] `GET /plans`, `GET /plans/:id`, `POST /plans`, `PATCH /plans/:id`, `POST /plans/:id/deactivate` y `…/reactivate`: lectura para OWNER y SUPPORT; **escritura solo OWNER con `@RequireReauth()`**
- [ ] `GET/PUT` de la licencia de una instancia dedicada (`/instances/:id/license`) y de un taller SaaS (`/instances/:instanceId/tenants/:id/license`): lectura OWNER y SUPPORT (con las features efectivas calculadas y el origen de cada una: plan o sobrescritura); **crear, cambiar de plan o sobrescribir solo OWNER con reauth** y `reason` obligatorio (3–500)
- [ ] La vista de la licencia nunca incluye nada de la clave ni del JWS; las features se devuelven siempre con **todas** las claves del catálogo (`true`/`false`)
- [ ] Cada cambio genera `AuditEvent` en la **misma transacción** (alta/edición/desactivación de plan con antes/después; alta, cambio de plan y de sobrescrituras de licencia con antes/después y motivo)
- [ ] DTOs con `whitelist`, longitudes máximas y sin HTML; todo id se verifica contra su padre (taller de esa instancia, plan existente y activo, instancia SaaS vs dedicada)

### Estado deseado firmado (contrato v1, cambio aditivo)

- [ ] `buildStableState` añade `license`: en una **dedicada**, `license: { plan, features }` arriba; en la **SaaS**, `license: null` arriba y `tenants[].license: { plan, features }` por taller (D-040). `features` incluye **todas** las claves del catálogo con `true`/`false`; `plan` es el `code`
- [ ] **Sin licencia** → `license: null`. El contrato queda documentado así: *un taller o instancia con `license: null` no cambia nada en la instancia mientras no exista licencia* (el agente conservará los indicadores locales; esto protege al taller en producción). Se escribe en `platform-contract.md` y se aplica en T-0008a
- [ ] Cambiar un plan, una sobrescritura o la licencia de **cualquier taller de la instancia** altera el hash y sube `seq` en el siguiente latido; si nada cambia, `seq` no se mueve (test)
- [ ] `heartbeat.service.ts` carga licencias y planes **en la misma transacción** que los talleres (sin N+1: una consulta por entidad) y respeta que el estado deseado sigue siendo determinista
- [ ] `contracts/platform/v1/`: se actualizan el payload de ejemplo, el esquema `desired-state.schema.json` (campo opcional, desconocidos ignorados) y se regenera el JWS de ejemplo con la clave de pruebas (`generate-example.mjs`). `contract-fixtures.spec.ts` sigue en verde
- [ ] `docs/architecture/platform-contract.md`: se sustituye "No lleva `license` todavía" por la forma real y la nota de que `state`, `expiresAt`, `graceDays` y `limits` llegan **aditivos** con T-0014; un agente que no conozca esos campos los ignora

### Panel (`apps/platform-web`)

- [ ] `/planes` (visible a OWNER y SUPPORT; los botones de crear, editar y desactivar solo al OWNER con reauth): listado, formulario con código, nombre, features marcadas del catálogo y límites (con la nota "se aplican desde la siguiente versión"), desactivar/reactivar
- [ ] Ficha de instancia dedicada y ficha de taller SaaS: sección **"Licencia"** con el plan, cada feature con su valor efectivo y su origen ("del plan" o "sobrescrita"), y las acciones del OWNER: crear licencia (elige plan), cambiar de plan, sobrescribir una feature (heredar / activar / desactivar) con motivo y reauth. En SUPPORT solo se lee
- [ ] Aviso visible **"Sin licencia"** en la ficha de un taller activo de la SaaS o de una dedicada sin licencia, con el texto de qué implica ("no cambia lo que ya tiene el taller" / "arrancará en solo lectura cuando el agente esté activo", D-042). En Inicio, tarjeta "Sin licencia" con el recuento de instancias dedicadas y talleres activos sin ella
- [ ] Un taller `ADOPTED` sin asignar no ofrece licencia: indica que primero hay que asignarlo a un cliente
- [ ] Todo el texto de plan, nombre y motivo se pinta como texto; solo tokens y primitivas del design system copiado; claves de datos en `query-keys.ts`

### Tests y calidad

- [ ] Unit: features efectivas (todas las combinaciones), validación de códigos y features, catálogo único, hash del estado con y sin licencia
- [ ] e2e con Postgres real (`pnpm test:e2e:db`): matriz OWNER/SUPPORT en cada ruta nueva; licencia en taller de otra instancia, en `ADOPTED` sin cliente, en instancia SaaS o `DELETED` rechazada; plan desactivado; una licencia por entidad (carrera de dos altas simultáneas: una gana); `seq` sube al cambiar una feature y no sube sin cambios; el JWS verificado con un verificador independiente trae `license` correcto en dedicada y en SaaS (por taller); `platform_runtime` sin `DELETE` ni `UPDATE` de columnas no concedidas; auditoría en cada acción
- [ ] `platform-web`: `/planes`, sección de licencia (crear, cambiar de plan, sobrescribir), acciones ocultas a SUPPORT, aviso "Sin licencia", tarjeta de Inicio, texto hostil en el nombre de un plan
- [ ] `pnpm lint` y `pnpm build` de las dos apps sin errores nuevos; los tests existentes siguen en verde

### Docs y changelog

- [ ] `docs/architecture/platform.md` (planes, licencias, features efectivas, roles ampliados y regla de `license: null`) y `platform-contract.md`; `node scripts/docs/generate.mjs` y `--check` pasan
- [ ] `docs/product/features.md` (F-PLATFORM: planes y features) y `docs/architecture/deployment-models.md` (fila de licencia)
- [ ] Changelog (Interno): "La plataforma ya gestiona planes y features por taller o instancia y las firma en el estado deseado."

## Fuera de alcance

- **Límites aplicados, caducidad, renovación, gracia, suspensión y revocación de licencias, estado de licencia y avisos de caducidad: T-0014**
- Que la app del taller lea la licencia, deje de usar `plateLookupAllowed` o quede en solo lectura: T-0008a y T-0008b
- Importar de forma automática el `plateLookupAllowed` actual del taller en producción (ver decisión abierta 1)
- Facturación, precios o pagos (F5) y cualquier cambio en `apps/backend` o `apps/frontend`

## Decisiones abiertas (resueltas el 2026-11-28, ver log.md)

> **Resueltas:** 1 → no se importa nada. 2 → la migración precarga `BASE` y `COMPLETO`, sin predeterminado. 3 → `null` = sin límite. 4 → **sí** hay licencia automática: `Plan.isDefault` (como mucho uno, ninguno al principio). Se aplica en las 3 altas (dedicada, taller SaaS y asignación de un adoptado de la SaaS), con un selector de plan; un plan distinto del predeterminado exige OWNER + reauth.


1. **Taller en producción al activar el agente.** Hoy `plateLookupAllowed` vive en la BD del taller y D-043 hará que la licencia mande. Por defecto: la plataforma **no importa nada**; antes de activar el agente en producción el OWNER asigna el taller adoptado a su cliente y le crea una licencia con las features que ya tenía, y mientras `license: null` el agente conserva lo local (regla de arriba). Alternativa: ampliar `/v1/register` con las features actuales de cada taller adoptado para precargar la sobrescritura (cambia el contrato y los datos que envía la instancia: lo decidiría el usuario)
2. **Planes de partida.** Por defecto, ninguno precargado: el OWNER crea los que quiera. Sugerencia para la documentación: `BASE` (sin features) y `COMPLETO` (`plateLookup` + `aiEstimation`). ¿Hay nombres o combinaciones definitivas?
3. **`null` = sin límite** en `maxUsers`/`maxTenants` del plan (por defecto) frente a obligar siempre un número
4. **Licencia automática:** al asignar un taller adoptado o crear una dedicada, por defecto **no** se crea licencia sola; el aviso "Sin licencia" lo recuerda

## Plan sugerido por agente

1. **backend**: migración (con `GRANT`s y `CHECK`), constante única del catálogo, función pura de features efectivas, módulos `plans` y `licenses`, auditoría transaccional, `license` en `buildStableState` y carga en `heartbeat.service.ts`, fixtures y esquemas del contrato
2. **frontend**: `/planes`, sección "Licencia" en las fichas, avisos y tarjeta de Inicio
3. **qa**: unit, e2e con Postgres real (incluido el JWS con verificador independiente) y web
4. **security** (solo lectura, obligatorio): permisos de BD, matriz de roles, ids cruzados entre instancias, que el estado firmado no filtre licencias de otras instancias, compatibilidad hacia atrás del contrato y entrada no confiable; P1/P2 se corrigen antes de cerrar

## Verificación

```bash
cd apps/platform-api && pnpm install && pnpm exec prisma generate && pnpm lint && pnpm build && pnpm test
cd apps/platform-api && pnpm test:e2e:db       # Postgres real
cd apps/platform-web && pnpm install && pnpm lint && pnpm build && pnpm test
node scripts/docs/generate.mjs && node scripts/docs/generate.mjs --check
git status --short   # sin cambios en apps/backend ni apps/frontend
# a mano con el stack local (docs/architecture/platform.md): crear plan COMPLETO → licencia a una dedicada → heartbeat con curl
# → decodificar el JWS (payload) y ver license.features → sobrescribir aiEstimation=false → nuevo heartbeat: seq sube y la feature cambia
# → heartbeat sin cambios: seq igual
```
