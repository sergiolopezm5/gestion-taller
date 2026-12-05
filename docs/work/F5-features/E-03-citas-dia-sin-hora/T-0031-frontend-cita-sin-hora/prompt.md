---
id: T-0031
titulo: Frontend de la cita de día sin hora
fase: F5-features
tipo: feature
feature: F-APPT
prioridad: P2
estado: preparado
creado: 2026-12-04
epica: E-03
lanzar:
  modelo: sonnet
  esfuerzo: high
  modo: plan
  comando: claude --model sonnet --effort high --permission-mode plan
agentes: [frontend, qa]
rama: feat/T-0031-frontend-cita-sin-hora
depende_de: [T-0030]
---

# T-0031 · Frontend de la cita de día sin hora

## Cómo lanzarlo

`claude --model sonnet --effort high --permission-mode plan` desde la raíz del repo y escribe `/ejecutar T-0031`.
¿Por qué esta configuración? Solo frontend y con el contrato ya cerrado por T-0030 (sonnet); esfuerzo `high` porque hay que revisar unas 20 pantallas donde una cita sin hora saldría a las «00:00»; plan para aprobar antes de escribir.

## Objetivo

Poder crear y gestionar citas de día sin hora desde la interfaz: marcar «Sin hora» y elegir solo el día; verlas en el calendario en la **franja «Día» de FullCalendar, sobre la hora de inicio** (ya existe: `allDaySlot` con `allDayText="Día"` en `full-calendar-shell.tsx:137`); que su duración cuente en la carga del día; y poder darles hora (o quitársela) y que pasen a ser citas normales. **Nunca se pinta «00:00».**

## Contexto mínimo (leer solo esto)

- `docs/decisions/0007-cita-dia-sin-hora.md` y `../T-0030-diseno-backend-cita-sin-hora/spec.md` (contrato API completo; resumen abajo).
- `apps/frontend/src/features/planning/lib/visits.ts:5-21,102-115` — `VisitDraft` (`date`/`time`, hoy «fecha sin hora» es un error en `validateVisits`) y conversión a payload.
- `apps/frontend/src/features/planning/components/visits-editor.tsx:181,243-258,294` — filas de visita (fecha, hora, «sin organizar»); aquí va «Sin hora».
- `apps/frontend/src/features/appointments/components/appointment-form.tsx:97,135,428` — formulario de cita y su `VisitsEditor`.
- `apps/frontend/src/features/schedule/lib/agenda-items.ts:30-60,101` — `slotToAgendaItem` (`allDay: false` fijo, `startAt ?? ''`) y `toCalendarEvents`.
- `apps/frontend/src/features/schedule/components/full-calendar-shell.tsx:72-165` — calendario: `allDaySlot`, `slotMinTime`, `eventDrop`.
- `apps/frontend/src/features/schedule/pages/schedule-page.tsx:190,255,395-430` — `moveItem` (arrastrar), `onSelectRange` con `allDay` (hoy lo trata como evento de todo el día).
- `apps/frontend/src/features/planning/components/day-load-bar.tsx` y `planning/model/types.ts:45-58,195` — carga del día.

## Diseño de T-0030 (ya en el backend, resumen)

Contrato completo en `../T-0030-diseno-backend-cita-sin-hora/spec.md` y porqué en `docs/decisions/0007-cita-dia-sin-hora.md`. Lo que importa al front:

- Vistas de cita y de visita: `scheduledDate` (`AAAA-MM-DD` o null) y `timing` (`TIMED`, `DAY_ONLY` o `UNSCHEDULED`). Una cita `DAY_ONLY` trae `startAt` a las 00:00 locales: **nunca se pinta esa hora**.
- Crear: `slots[].scheduledDate` (sin `startAt`, sin `autoPlace` y sin `bayId`). El mecánico está permitido. Dar hora = `startAt` en el item de `PATCH /appointments/:id` o `PATCH /work-slots/:id`. Quitar la hora = `scheduledDate`. `POST /work-slots/:id/auto-place` busca hueco solo en su día (409 si no cabe).
- Avisos de respuesta: `SHOP_CLOSED`, `DAY_OVERLOADED` y `MECHANIC_ABSENT`.
- Carga: `GET /capacity/days` trae `dayOnlyMinutes` y `totalMinutes`. `loadPercent` y `overbooked` ya incluyen las citas sin hora. `day-plan` trae `load.dayOnlyMinutes` y `dayOnlyItems`.
- Agenda: ítems SLOT con `allDay: true` y `scheduledDate` (la banda del día).
- Jornada y TV: `arrivalsWithoutTime` va aparte de `arrivals` y **se muestra también en la TV** (decisión del usuario), arriba, como «Sin hora».
- Dashboard (hoy y próximas) y `nextSlot` del workflow de OT pueden traer citas o visitas sin hora.
- Fuera: la importación de calendario no cambia (decisión del usuario).

## Ficheros donde una cita sin hora saldría «00:00» (revisar todos)

`planning/lib/visits.ts` (hoy rechaza día sin hora, línea ~104, y crea `startAt` con la zona del navegador), `dashboard/components/dashboard-widgets.tsx`, `tv/components/tv-arrivals-board.tsx`, `workflow/components/today/*` (`today-timeline`, `today-cards`, `today-view`, `my-day-view`, `organizer-card`, `auto-plan-dialog`), `workflow/lib/today-board.ts`, `schedule/pages/schedule-page.tsx`, `schedule/components/agenda-item-sheet.tsx`, `mobile-agenda-view.tsx`, `planning/components/visit-owner-context.tsx`, `planning/hooks/use-visit-conflicts.ts`, `workflow/components/work-order-workflow-card.tsx`, `workOrders/components/work-order-planning-tab.tsx`, `assistant/lib/applied-summary.ts`.

## Requisitos / criterios de aceptación

- [ ] **Tipos**: `scheduledDate`, `timing` (`TIMED | DAY_ONLY | UNSCHEDULED`), `dayOnlyMinutes`, `totalMinutes`, `dayOnlyItems` y `arrivalsWithoutTime` en los modelos de `appointments`, `planning`, `schedule`, `workflow`, `tv` y `dashboard`. Ningún componente deduce «sin hora» de `startAt`.
- [ ] **Formulario de cita** (`VisitsEditor`): interruptor «Sin hora» por visita (primitiva `Switch`/checkbox del design system); con él se oculta la hora, se exige solo el día y se manda `slots[].scheduledDate` (sin `startAt`, sin `autoPlace`, sin `bayId`; el elevador se deshabilita; el mecánico sigue permitido). Quitar el interruptor devuelve a pedir hora o a «pulsa un hueco libre». La validación ya no trata «fecha sin hora» como error cuando el interruptor está activo.
- [ ] **Avisos de respuesta** `SHOP_CLOSED`, `DAY_OVERLOADED` y `MECHANIC_ABSENT` se muestran con el mismo patrón de avisos que las citas con hora (confirmación o aviso, según lo que ya haga el flujo).
- [ ] **Calendario de escritorio**: las citas y visitas `DAY_ONLY` salen en la franja «Día» de su fecha (evento `allDay`), con un estilo propio por token (distinto de los eventos de todo el día importados y de ausencias/cierres) y con su título, matrícula y duración (p. ej. «1 h 30 min»). `slotMinTime` y la rejilla no cambian. En la vista de mes también salen ese día.
- [ ] **Dar y quitar hora en el calendario**: arrastrar un evento de la franja «Día» a la rejilla le da hora (`startAt` por `PATCH /work-slots/:id`; si no cabe, el 409 de `auto-place` se muestra como aviso y se deshace el movimiento); arrastrar de un día a otro dentro de la franja cambia `scheduledDate`; arrastrar un evento con hora a la franja «Día» le quita la hora (`scheduledDate`). Los eventos importados y las ausencias de todo el día siguen sin cambios. Sin permiso de edición (MECHANIC) nada se arrastra.
- [ ] **Crear desde el calendario**: pulsar la franja «Día» de un día abre el formulario con ese día y «Sin hora» activado (hoy abre un evento interno de todo el día; mantener esa opción donde ya existía, decidir en el plan cómo convivir).
- [ ] **Hoja de la cita** (`agenda-item-sheet.tsx`): muestra «Día X · sin hora» en lugar de una hora, y los botones «Poner hora» (selector de hora + `auto-place` en su día) y «Quitar hora» (en citas con hora). Sin «00:00» en ningún texto.
- [ ] **Agenda móvil** (`mobile-agenda-view.tsx`, `mobile-agenda-event-card.tsx`): bloque «Sin hora» al principio de cada día, con las mismas acciones de la hoja.
- [ ] **Carga del día**: `DayLoadBar` usa `totalMinutes` y enseña también los minutos sin hora («2 h sin hora»); el porcentaje y el aviso de sobrecarga ya vienen del backend con ellas incluidas. El planificador del día (`day-planner.tsx`) lista `dayOnlyItems` aparte de los huecos.
- [ ] **Pantallas que no deben decir «00:00»** (revisar todas las de la lista de abajo): jornada del taller (`workflow/components/today/*`, `today-board.ts`: `arrivalsWithoutTime` en una sección «Sin hora»), TV (`tv-arrivals-board.tsx`: «Sin hora» arriba, D-205), dashboard (hoy y próximas), tarjeta de OT y pestaña de planificación, `visit-owner-context`, `use-visit-conflicts` (no hay solape con ellas), resumen de lo aplicado del asistente.
- [ ] **Backlog**: sigue siendo «sin organizar» (sin día); una cita `DAY_ONLY` no sale ahí.
- [ ] Todo con tokens semánticos y componentes compartidos (`docs/architecture/design-system.md`); claves de `query-keys.ts`; peticiones por `httpRequest()`; invalidar agenda, capacidad, jornada y backlog tras crear, mover, dar o quitar hora.
- [ ] Tests (el front solo tiene `node:test` en `server.cjs`; ver `docs/architecture/testing.md`): lógica pura con tests unitarios si la infraestructura lo permite (`slotToAgendaItem` de `DAY_ONLY` → `allDay`, `validateVisits` con «Sin hora», payload de `visitsToPayload`, formateo «sin hora»). Si no hay runner, anotarlo en el log y cubrir con la prueba manual de abajo.
- [ ] Docs: `node scripts/docs/generate.mjs`; fila F-APPT/F-AGENDA de `product/features.md`; glosario («cita de día sin hora»).
- [ ] Changelog (Sin publicar): «Citas de día sin hora: si el cliente no sabe la hora, crea la cita solo para el día. Sale en la franja «Día» del calendario, cuenta en la carga del día y se le puede poner hora arrastrándola o desde su ficha».

## Fuera de alcance

- Backend (T-0030, hecho) y asistente de voz (T-0032).
- Citas de varios días y horquillas («por la mañana»).
- Importación y exportación de calendario externo (D-206).

## Decisiones abiertas (preguntar al usuario antes de implementar)

- Pulsar la franja «Día» del calendario: hoy crea un evento interno de todo el día. Propuesta: preguntar con un menú de dos opciones («Cita sin hora» / «Evento interno») en lugar de cambiar el comportamiento.
- Estilo de la banda: propuesta, un token nuevo en el design system solo si ninguno de los existentes sirve; anotarlo en el plan.

## Plan sugerido por agente

1. **frontend**: tipos y `agenda-items`; `VisitsEditor` y formulario; calendario (franja «Día», arrastres, creación) y hoja de la cita; agenda móvil; `DayLoadBar` y planificador; revisión de las pantallas de la lista (jornada, TV, dashboard, OT, asistente) para que no salga «00:00».
2. **qa**: tests unitarios de lo puro, `pnpm build` y recorrido manual en Docker local (levantar los stacks y dar comandos antes de preguntar si se cierra).

## Verificación

```bash
cd apps/frontend && pnpm lint && pnpm build && pnpm test
cd ../.. && node scripts/docs/generate.mjs --check
# Manual (Docker local): crear cita sin hora → franja «Día»; arrastrar a la rejilla (hora), de vuelta a la franja (quita hora); carga del día sube; móvil; TV; jornada
```
