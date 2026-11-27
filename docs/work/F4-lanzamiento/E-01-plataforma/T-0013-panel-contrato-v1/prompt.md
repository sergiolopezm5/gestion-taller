---
id: T-0013
titulo: "Panel del contrato v1: ficha de instancia, alertas, claves y talleres por asignar"
fase: F4-lanzamiento
tipo: feature
feature: F-PLATFORM
prioridad: P1
estado: preparado
creado: 2026-11-27
afinado: 2026-11-27
epica: E-01
lanzar:
  modelo: sonnet
  esfuerzo: medium
  modo: plan
  comando: claude --model sonnet --effort medium --permission-mode plan
agentes: [frontend, qa, security]
rama: feat/T-0013-panel-contrato-v1
depende_de: [T-0012]
---

# T-0013 · Panel del contrato v1: ficha de instancia, alertas, claves y talleres por asignar

## Cómo lanzarlo

`claude --model sonnet --effort medium --permission-mode plan` desde la raíz del repo y escribe `/ejecutar T-0013`.
¿Por qué esta configuración? Solo `apps/platform-web` y sobre endpoints que ya existen y están probados (T-0012): el qué está claro, así que basta Sonnet. Modo `plan` porque toca varias pantallas. `security` hace una revisión corta y de solo lectura al final, porque se pintan datos que envían las instancias (SEC-20) y secretos de un solo uso.

## Objetivo

Que el equipo vea y opere desde `apps/platform-web` lo que la plataforma ya recibe de las instancias: estado y salud, alertas abiertas, acciones de clave y talleres adoptados pendientes de asignar. **Solo UI:** los endpoints ya existen (T-0012). Si falta o falla algo en `platform-api`, se anota y se reabre T-0012, no se arregla aquí.

## Contexto mínimo (leer solo esto)

- `docs/architecture/platform-contract.md` — qué es cada campo del estado que informa la instancia y de las alertas
- `docs/architecture/platform.md` — "Clientes, instancias y talleres" y el host público: estados y endpoints del panel
- `docs/_generated/platform-api-endpoints.md` — rutas `/instances/:id/key/rotation|revoke`, `/instances/:id/alerts`, `/instances/:id/alerts/:alertId/resolve` y `/instances/:instanceId/tenants/:id/assign`
- `apps/platform-api/src/instances/instances.service.ts:25-66` — forma real de la vista de instancia (`hasKey`, `openAlerts`, `keyRotationPending`, `keyRotationRequestedAt`, `lastContactAt`, `lastContactIp`, `lastReportedState`, `currentVersion`; el **listado** no trae `lastContactIp` ni `lastReportedState`) y `:75-81` (alerta: `id`, `type`, `detail`, `createdAt`, `resolvedAt`)
- `apps/platform-api/src/contract/lib/reported-state.ts` — forma de `lastReportedState`: `reportedAt`, `contractVersion`, `appVersion`, `mode`, `lastApplied{seq,iat}`, `health{backend,db,updater}`, `backup.lastOkAt`, `disk.freeMb`, `update{deploymentId,state,step,error}`; los enums están en `src/contract/dto/enums.ts`
- `apps/platform-api/src/overview/overview.service.ts` — `/overview` ya devuelve `instancesWithoutContact` (> 45 min) y `openAlerts`
- `apps/platform-web/src/features/instances/` (`pages/instance-detail-page.tsx`, `model/types.ts`, `hooks/use-instances.ts`, `api/instances-api.ts`) y `features/tenants/` (`components/tenants-section.tsx`, `pages/tenant-detail-page.tsx`, `model/types.ts`) — **los tipos actuales no tienen los campos de T-0012** y hay que ampliarlos
- `apps/platform-web/src/features/home/pages/home-page.tsx` — recuentos de Inicio
- `apps/platform-web/src/shared/ui/{lifecycle-actions,one-time-secret-dialog,detail-list,status-badge,data-list}.tsx`, `shared/api/{query-keys,invalidate-inventory}.ts` y el patrón `withReauth` de `use-instances.ts` — piezas que se reutilizan (los secretos usan `gcTime: 0` y `reset()`)
- `apps/platform-web/src/features/instances/inventory.test.tsx` y `src/test/render-app.tsx` — patrón de tests (`mockApi`, `renderApp`)

## Requisitos / criterios de aceptación

### Ficha de instancia (`/instancias/:id`)

- [ ] Sección "Estado": último contacto (fecha y "hace X"), **estado derivado "Sin contacto"** si pasan más de 45 minutos con la instancia registrada, versión actual, `mode`, salud (`backend`, `db`, `updater`: `ok`/`degraded`/`down`/`unknown`), último backup, disco libre, última actualización (`state`, `step`, `error`), `lastApplied` y `contractVersion`. Si aún no hay ningún latido, texto "Aún no ha contactado". La IP de último contacto se muestra solo en la ficha
- [ ] Etiquetas en español para cada enum (salud, estado y paso de actualización, error, modo, alerta), con un valor desconocido pintado tal cual como texto neutro (compatibilidad hacia delante del contrato)
- [ ] Clave: "Con clave" / "Sin clave", rotación pendiente (con la fecha en que se pidió) y token de registro vigente, sin mostrar nunca hashes
- [ ] **Alertas abiertas** (`openAlerts`): lista de `GET /instances/:id/alerts?open=true` con tipo, detalle, fecha y botón "Marcar como resuelta" (OWNER y SUPPORT; refresca ficha y contador). Interruptor para ver también las resueltas
- [ ] Acciones OWNER, ocultas a SUPPORT y con re-autenticación TOTP (`withReauth`) y motivo obligatorio:
  - "Marcar rotación de clave" (solo si hay clave y no hay rotación ya pendiente)
  - "Revocar clave" → muestra el **token de registro nuevo una sola vez** con `OneTimeSecretDialog`. En la **SaaS** pide además escribir el nombre de la instancia (`confirmName`)
  - En una instancia **sin clave** (la SaaS recién creada o una dedicada revocada) el mismo endpoint solo emite el token: el botón se llama "Emitir token de registro" y la ayuda lo explica
  - No se ofrecen en instancias `DELETED` ni `PENDING_REGISTRATION`
- [ ] `tenantCounts` de la ficha (pendiente de T-0005): recuento de talleres por estado

### Talleres

- [ ] La lista de talleres de la ficha se muestra **también en las dedicadas** (hoy solo en la SaaS), sin botón de alta (`canCreate` solo en la SaaS)
- [ ] Bloque **"Por asignar"** encima de la lista: talleres `ADOPTED` de esa instancia (filtro `status=ADOPTED`) con formulario de asignación (`name` ≤ 120 + selector de cliente). En una dedicada el cliente es el de la instancia y va fijo; en la SaaS el selector lista clientes activos y es obligatorio. Al asignar el taller pasa a `ACTIVE` y sale del bloque
- [ ] `ownerEmail` es ahora **nullable** (adoptados): la lista y la ficha no muestran "null" ni rompen; texto "Sin dueño asignado"
- [ ] Ficha de taller: `ownerActivated`, usuarios activos (`reportedActiveUsers`, `reportedAt`), **features en uso** (`reportedFeatures`: `plateLookup`, `aiEstimation`, con etiqueta en español) y `adoptionId` solo para los adoptados
- [ ] El estado `ADOPTED` ya existe en `TENANT_STATUS`; el nombre `Taller adoptado · <ref8>` se pinta como texto y se indica que es un marcador hasta asignarlo

### Inicio

- [ ] Dos tarjetas nuevas: "Sin contacto" (`instancesWithoutContact`) y "Alertas abiertas" (`openAlerts`), con enlace a `/instancias`; si es 0, estado vacío positivo. Resaltan con el tono de aviso cuando hay > 0

### Seguridad y UI

- [ ] **Todo lo que viene de una instancia se pinta como texto** (React, nunca `dangerouslySetInnerHTML`, nada de enlaces construidos con esos valores): `detail` de las alertas, `appVersion`, `deploymentId`, nombres de taller, enums desconocidos. Se trunca visualmente con `break-words`/`truncate` sin romper el layout
- [ ] Los secretos (token de registro) viven solo en estado local y la mutación se resetea (`gcTime: 0` y `reset()`), como en T-0005
- [ ] Solo tokens y primitivas del design system copiado en `platform-web` (sin colores de paleta, hex, `text-[Npx]` ni elementos nativos con primitiva); fechas con `shared/lib/format.ts`/`date-time.ts`; claves de datos en `query-keys.ts` y peticiones por `httpRequest`
- [ ] Responsive: la ficha y las alertas se leen en móvil sin scroll horizontal de página

### Tests y calidad

- [ ] Vitest + Testing Library con `mockApi`/`renderApp` (patrón de `inventory.test.tsx`): estado de la instancia con y sin latido, "Sin contacto", alertas (listar y resolver), rotación y revocación con re-autenticación y secreto de un solo uso (aparece y desaparece al cerrar), `confirmName` en la SaaS, botón "Emitir token" cuando no hay clave, acciones ocultas a SUPPORT, "Por asignar" (asignar en dedicada y en SaaS), `ownerEmail` null, features en uso, tarjetas de Inicio
- [ ] **Test de textos hostiles:** un `detail` de alerta, un `appVersion` y un nombre de taller con `<img src=x onerror=…>`, `<script>`, `javascript:` y secuencias bidi/anchura cero se muestran como texto literal y no crean nodos
- [ ] Los **32 tests actuales siguen en verde**
- [ ] `pnpm lint` y `pnpm build` sin errores nuevos

### Docs y changelog

- [ ] `docs/architecture/platform.md`: sección de vistas del panel (ficha, alertas, claves, por asignar, Inicio) y qué acción exige OWNER y reauth
- [ ] `docs/product/features.md` (F-PLATFORM: panel del contrato hecho) y `docs/architecture/security.md` (SEC-20: nota de que el panel pinta las entradas de las instancias como texto, con test)
- [ ] `node scripts/docs/generate.mjs --check` pasa
- [ ] Changelog (Interno): "El panel muestra el estado de cada instancia, sus alertas y sus talleres por asignar, y permite rotar y revocar claves."

## Fuera de alcance

- Cualquier cambio en `apps/platform-api` (si hay un bug, se anota y se reabre T-0012) y en `apps/backend` / `apps/frontend`
- El agente de la instancia (T-0008a) y la verificación del JWS en la instancia
- Planes, features de plan y licencias (T-0006) y despliegues/actualizaciones (T-0007, T-0010): la parte "update" del estado reportado se muestra solo como lectura
- Notificaciones por email o push de las alertas
- Generar la clave de firma de producción y el DNS del host público (pasos manuales de `deployment-vps.md` §11.2b)

## Decisiones abiertas (preguntar al usuario antes de implementar)

- Ninguna. Si el plan ve que el umbral de "Sin contacto" debería poder configurarse, se deja fijo en 45 min (el mismo que usa `/overview`) y se anota para más adelante

## Plan sugerido por agente

1. **frontend**: ampliar los tipos y la capa de API/hooks (alertas, rotación, revocación, asignación), ficha de instancia (estado, clave, alertas), lista de talleres en dedicadas, "Por asignar", ficha de taller, tarjetas de Inicio
2. **qa**: tests de la lista de criterios, incluidos los de textos hostiles y la reautenticación
3. **security** (solo lectura, revisión corta): que nada de lo que llega de una instancia se interpreta como HTML ni forma URLs, que los secretos no quedan en caché ni en el DOM tras cerrar y que las acciones del OWNER no se ofrecen a SUPPORT. Los P1/P2 se corrigen antes de cerrar

## Verificación

```bash
cd apps/platform-web && pnpm install && pnpm lint && pnpm build && pnpm test
node scripts/docs/generate.mjs --check
git status --short   # solo apps/platform-web y docs; sin cambios en platform-api, backend ni frontend
# a mano con el stack local (docs/architecture/platform.md): registrar una instancia con curl (ver platform-contract.md),
# enviar un heartbeat y comprobar la ficha → forzar una alerta (dos IP o un lastApplied que retrocede) y resolverla →
# marcar rotación y revocar con TOTP → asignar un taller adoptado
```
