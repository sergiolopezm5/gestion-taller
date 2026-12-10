---
id: T-0054
titulo: Servicio principal por defecto, líneas «General de la OT» y M.O. sin nombre (backend)
fase: F2-ui
tipo: feature
feature: F-SRV
prioridad: P1
estado: preparado
creado: 2026-12-10
epica: E-06
lanzar:
  modelo: opus
  esfuerzo: high
  modo: plan
  comando: claude --model opus --effort high --permission-mode plan
agentes: [backend, qa, security]
rama: feat/T-0054-servicio-principal
depende_de: [T-0051]
---

# T-0054 · Servicio principal y líneas «General de la OT» (backend)

## Cómo lanzarlo

`claude --model opus --effort high --permission-mode plan` desde la raíz del repo y escribe `/ejecutar T-0054`.
¿Por qué esta configuración? Cambia el schema, migra datos (también de OT facturadas) y toca reglas de servicios, M.O., material, fichajes y asistente.

## Objetivo

Casi todas las reparaciones tienen un único servicio. Cada OT tendrá un **servicio principal** (`isDefault`) donde va todo por defecto (D-312):

- **Con 1 servicio**, todo va a ese servicio.
- **Con 2 o más servicios**, M.O. y material pueden ir a un servicio o quedar **sin servicio**, en «General de la OT».
- **Nombres.** La M.O. no necesita nombre (es tiempo apuntado). El servicio principal tampoco.
- **Factura.** La futura factura mostrará una lista única (D-313).

Este es el backend. La interfaz es T-0055.

## Contexto mínimo (leer solo esto)

- `apps/backend/prisma/schema.prisma`:
  - `WorkOrderService` (`:1223-1255`): `name` obligatorio.
  - `WorkOrderServiceLabor` (`:1257-1295`): `serviceId?`, `name` obligatorio.
  - `WorkOrderPart` (`:1357-1405`): `serviceId?`, `laborId?`.
  - `TimeEntry` (`:444-473`).
- `work-orders/work-orders.service.ts:379-452`: crea `[{ name: 'Servicio', … }]` si no llegan servicios.
- `appointments/appointments.service.ts:544-576`: crea un servicio por cada trabajo de la cita.
- `work-order-services/work-order-services.service.ts`:
  - `createService` (`:69`) y `applyTemplate` (`:104-279`).
  - `deleteService` (`:407-436`): da 409 si tiene líneas.
  - `createWorkOrderLabor` (`:509`): `serviceId` opcional.
  - `updateWorkOrderLabor` (`:578`): permite mover la línea.
- DTO: `CreateWorkOrderLaborDto` y `CreateWorkOrderServiceLaborDto` llevan `name @IsNotEmpty`. Los de actualización ya aceptan `''`.
- `work-order-parts/work-order-parts.service.ts:817-856` (`validatePartLinks`).
- Fichajes:
  - `time-entries/dto/*`: `workOrderServiceId` obligatorio.
  - `time-entries.service.ts:287` (`startOwn`).
  - `work-slots.service.ts:927-946`.
- `work-order-time-metrics.service.ts`: minutos por servicio y de la OT. La M.O. sin servicio cuenta solo para la estimación de la OT.
- Asistente:
  - `assistant/assistant-applier.registry.ts:94-115,175-310`.
  - `assistant-resolver.service.ts:186` (`DEFAULT_LABOR_NAME`), `:675` (`onlyJob`), `:688-790`, `:922-955` y `:1485-1580`.
- Código que busca el literal «Servicio»:
  - `apps/frontend/src/features/tv/lib/tv-card.ts:37-40`.
  - `features/workflow/components/today/organizer-card.tsx:173-179`.
  - `apps/backend/src/estimations/estimations.service.ts:288-317`: historial por nombre de servicio.
- Decisiones relacionadas en `docs/decisions/LOG.md`: D-103/D-116, D-117, D-139, D-142/D-149 y D-147.

## Requisitos / criterios de aceptación

**Schema y backfill**
- [ ] Migración aditiva: `WorkOrderService.isDefault Boolean @default(false)`, con índice si hace falta.
- [ ] Backfill en SQL dentro de la migración, para todos los tenants y también para las OT facturadas:
  - `isDefault = true` en el servicio de menor `position` de cada OT. Si se llama «Servicio», su nombre pasa a `''`.
  - Si la OT tiene 1 servicio, sus líneas sin servicio pasan a ese servicio.
  - Si la OT no tiene ningún servicio, se crea uno principal.
  - Después, `prisma generate`.

**Regla del servicio principal**
- [ ] Cada OT tiene exactamente un principal:
  - `create` lo crea con nombre `''`.
  - Al crear la OT desde una cita, el primer trabajo de la cita es el principal.
  - El principal no se puede borrar (409 con un mensaje claro).

**Líneas sin servicio**
- [ ] Si la OT tiene 1 servicio, la M.O. o el material que llegan sin `serviceId` se asignan al principal.
- [ ] Si tiene 2 o más, `serviceId = null` es válido y significa «General de la OT».
- [ ] Mover líneas con PATCH `serviceId` (a otro servicio, o a `null` si hay 2 o más) se mantiene, validando el tenant.

**Borrar un servicio**
- [ ] Recibe `moveLinesTo: 'default' | 'general'` en lugar de dar 409. Las piezas ligadas a la M.O. se mueven con ella.
- [ ] Si tras el borrado queda 1 solo servicio, las líneas de General pasan al principal.

**Fichajes**
- [ ] `workOrderServiceId` es opcional en `StartOwnEntryDto` y `AdminCreateEntryDto`. Si falta, se usa el principal.
- [ ] General no admite fichajes.

**Nombres**
- [ ] El `name` de la M.O. es opcional al crear (se guarda `''`). También el del servicio principal.
- [ ] El asistente:
  - no inventa «Mano de obra» si no se le dicta nombre;
  - sin pista de trabajo, usa el principal y no crea servicios nuevos;
  - con pista que no coincide, se comporta como hoy.

**Otros**
- [ ] TV, organizador y estimaciones reconocen el principal por `isDefault` o por el nombre vacío, no por el literal.
- [ ] Respuestas de la API: los servicios devuelven `isDefault`. Regenerar la documentación.

**Tests (backend)**
- [ ] Crear una OT, y crear una OT desde una cita.
- [ ] Reglas con 1 y con 2 o más servicios.
- [ ] Borrar un servicio con cada destino, y el 409 al borrar el principal.
- [ ] Fichaje sin servicio.
- [ ] M.O. sin nombre.
- [ ] Asistente sin pista.
- [ ] Aislamiento por tenant.
- [ ] Backfill sobre datos de ejemplo.

**Docs y changelog**
- [ ] Docs: `glossary.md` (servicio principal, General de la OT), `features.md` (F-SRV y F-TIME), `docs/_generated/` y las decisiones D-312 y D-313 ya anotadas.
- [ ] Changelog: «Cada OT tiene un servicio principal donde va todo por defecto: ya no hace falta elegir servicio para apuntar mano de obra, material o fichajes. Con varios servicios se pueden apuntar líneas generales de la OT.»

## Fuera de alcance

- La interfaz (T-0055).
- La factura y el PDF de OT: solo se anota D-313.

## Decisiones abiertas (preguntar al usuario antes de implementar)

- ninguna. El nombre «General de la OT» se confirma en T-0055 y no afecta a la API.

## Plan sugerido por agente

1. **backend**: migración y backfill, reglas, DTO, fichajes, asistente y consumidores del literal.
2. **qa**: tests.
3. **security**: revisar el backfill (tenant, OT facturadas) y que se valide `serviceId` contra la OT y el tenant al mover líneas.

## Verificación

```bash
cd apps/backend && pnpm exec prisma migrate dev --name servicio_principal && pnpm exec prisma generate
npx eslint <ficheros tocados> && pnpm build && pnpm test
cd ../.. && node scripts/docs/generate.mjs && node scripts/docs/generate.mjs --check
```
