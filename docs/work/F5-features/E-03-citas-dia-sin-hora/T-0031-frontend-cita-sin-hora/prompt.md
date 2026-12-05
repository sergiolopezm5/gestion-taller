---
id: T-0031
titulo: Frontend de la cita de día sin hora
fase: F5-features
tipo: feature
feature: F-APPT
prioridad: P2
estado: borrador
creado: 2026-12-04
epica: E-03
lanzar:
  modelo: sonnet
  esfuerzo: medium
  modo: plan
  comando: claude --model sonnet --effort medium --permission-mode plan
agentes: [frontend, qa]
rama: feat/T-0031-frontend-cita-sin-hora
depende_de: [T-0030]
---

# T-0031 · Frontend de la cita de día sin hora

## Cómo lanzarlo

`claude --model sonnet --effort medium --permission-mode plan` desde la raíz del repo y escribe `/ejecutar T-0031`.
Antes de ejecutarla: `/nuevo-prompt T-0031` para afinarla con el diseño de T-0030.

## Objetivo

En el formulario de cita, poder marcar «Sin hora» y elegir solo el día. En el calendario (`/schedule`, vista de escritorio y agenda móvil) esas citas salen en una **banda fuera del horario, encima de la hora de inicio del día**, y su duración cuenta en la carga del día. Se les puede dar hora (arrastrando a la rejilla o editando) y pasan a ser citas normales.

## Entrega

Casilla «Sin hora» en `appointments/components/appointment-form.tsx`; banda del día en `schedule/components/full-calendar-shell.tsx` y `mobile-agenda-view.tsx`; carga del día en `planning/components/day-load-bar.tsx`; hoja de la cita (`agenda-item-sheet.tsx`) con «Poner hora». Solo tokens y primitivas del design system.

## Diseño de T-0030 (ya en el backend)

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

## Depende de

T-0030 (hecha: modelo y API).
