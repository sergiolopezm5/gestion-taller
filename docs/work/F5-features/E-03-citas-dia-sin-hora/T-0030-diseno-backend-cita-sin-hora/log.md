# T-0030 · log

> Lo lee la próxima sesión en lugar del historial de la conversación. Telegráfico. Máx. ~40 líneas por iteración.

## 2026-12-05 · iteración 1 · opus/high (plan)

**Resultado:** hecho — backend de la cita de día sin hora (ADR 0007). Pantallas en T-0031; asistente en T-0032.

**Agentes:** Explore ×2, backend, qa, docs-keeper.

**Cambios**
- `apps/backend/prisma/schema.prisma` + `migrations/20261204120000_appointment_day_only` — columna `scheduledDate DATE` nula en `Appointment` y `WorkSlot`, índices `[tenantId, scheduledDate]` (aditiva).
- `common/time/zoned-time.ts` — `dateOnlyToDb` / `dbToDateOnly`.
- `work-slots/slot-timing.ts` (nuevo) — `slotTiming` / `appointmentTiming`: TIMED, DAY_ONLY o UNSCHEDULED.
- `work-slots/appointment-window.ts`, `work-slots.service.ts`, `work-slot-view.ts`, `dto/work-slots.dto.ts`, `job-coverage.ts`, `owner-jobs.ts` — ventana, dar y quitar hora, vistas con `scheduledDate` y `timing`.
- `capacity/capacity.service.ts` + `capacity/lib/day-load.ts` (nuevo) — carga del día con `dayOnlyMinutes` y `totalMinutes`; las visitas sin hora no entran en `ctx.slots`.
- `appointments/appointments.service.ts` + `dto/create-appointment.dto.ts` — crear sin hora; 400 si lleva elevador.
- `shop-day/shop-day.service.ts`, `shop-day/organizer.service.ts` — `arrivalsWithoutTime`; el organizador no las toca.
- `display-screens/display-screens.service.ts` — TV con `arrivalsWithoutTime`.
- `dashboard/dashboard.service.ts`, `agenda/agenda.service.ts`, `work-orders/workflow/work-order-workflow.service.ts` — adaptados a `timing`.
- Tests nuevos: ~16 specs `*.day-only*` y `capacity/lib`; con los de QA suman 103.

**Decisiones**
- D-200 — visita sin hora = `WorkSlot` PLANNED con `startAt/endAt` nulos y `scheduledDate`; cita con `scheduledDate` = sin hora — los consumidores de huecos la ignoran solos (ADR 0007).
- D-201 — vistas exponen `scheduledDate` y `timing`; cita sin visitas fechadas vivas = UNSCHEDULED — front y asistente no deducen del `startAt`.
- D-202 — suma al total del día sin ocupar hueco, carril, elevador ni mecánico (desarrolla D-199).
- D-203 — la sugerencia de hueco salta un día si no cabe (elección del usuario).
- D-204 — puede llevar mecánico, no elevador (elección del usuario).
- D-205 — jornada y TV devuelven `arrivalsWithoutTime`; día pasado ⇒ MISSED.
- D-206 — importación de calendario sin cambios; sin exportación ni recordatorios.

**Verificación**
- `pnpm build` ✅ · `node scripts/docs/generate.mjs --check` ✅
- `pnpm test` 2294 ✅ / 21 fallos — los 21 ya fallaban en `dev` antes de la tarea (comprobado con stash): customers, vehicles, security/tenant-isolation, y 3 de `capacity.service.spec` por fecha.
- Humo en Docker local: crear sin hora (00:00 Madrid, DAY_ONLY) · carga del día (`dayOnlyMinutes` 90, sin hueco) · 400 con elevador · dar y quitar hora · `arrivalsWithoutTime` · desplanificar → UNSCHEDULED.

**Incidencias**
- El agente backend lanzó `pnpm lint` (con `--fix`) y reformateó 118 ficheros ajenos; revertidos con permiso del usuario. Ver deuda en `architecture/backend.md`.
- QA halló que una cita sin visitas fechadas seguía DAY_ONLY. Corregido: `appointment-window` limpia `scheduledDate`; `appointmentTiming` mira las visitas. Con test.

**Pendiente / riesgos**
- `nextSlot` del tablero de OT usa `take: 10`: con más de 10 visitas con hora, una visita sin hora más próxima puede quedar fuera.
- `onTimerStarted` no engancha visitas sin hora de hoy.
- Hasta T-0031, el front mostraría 00:00 si se crea una cita sin hora por API.
- `suggest` puede saltar un día con huecos de reloj libres si los llenan las citas sin hora (D-203, decisión del usuario).
- Tests sin BD real ni cambio de hora (DST).
