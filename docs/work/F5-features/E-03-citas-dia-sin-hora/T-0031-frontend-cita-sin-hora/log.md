# T-0031 · log

> Lo lee la próxima sesión en lugar del historial de la conversación. Telegráfico. Máx. ~40 líneas por iteración.

## 2026-12-05 · iteración 1 · opus/high (plan)

**Resultado:** hecho — frontend de la cita de día sin hora sobre el backend de T-0030. Asistente en T-0032.

**Agentes:** frontend ×2, qa, docs-keeper.

**Cambios** (`apps/frontend/src`)
- Tipos — `scheduledDate` y `timing` en planning, appointments, agenda, workflow (`arrivalsWithoutTime`, `kpis.dayOnlyMinutes`, `WorkflowCard.nextSlot`); capacidad con `dayOnlyMinutes`, `totalMinutes`, `dayOnlyItems`.
- `shared/lib/date-time.ts` — `parseLocalDate`, `isDayOnly`, `formatDayOnly`, `formatSlotWhen`.
- `planning/lib/visits.ts`, `visits-editor.tsx` — interruptor «Sin hora» por visita: oculta la hora, sin elevador, mecánico sí. `appointment-form.tsx` (`defaultDayOnly`), `slot-planner-dialog.tsx`, `day-planner.tsx` (lista `dayOnlyItems`, «Elegir este día»), `day-load-bar.tsx` («· 2 h sin hora»).
- `schedule/lib/agenda-items.ts` — `DAY_ONLY` → `allDay` en la franja «Día», clase `fc-agenda--day-only`.
- `schedule/components/full-calendar-shell.tsx` — estilo primary, icono TimerOff, `initialDate`.
- `schedule/pages/schedule-page.tsx` — arrastres Día↔rejilla dan y quitan hora; Día→Día cambia el día; visita partida o evento interno que cambia de modo se revierte con aviso; backlog soltado en la franja = día sin hora; avisos al guardar; enlace `?date=&appointmentId=` abre el día y la ficha (antes no hacía nada).
- `schedule/components/day-strip-menu.tsx`, `slot-time-actions.tsx` (nuevos) — «Poner hora», «Buscar hueco ese día» (`auto-place`; 409 como aviso), «Quitar hora».
- `schedule/components/agenda-item-sheet.tsx`, agenda móvil — bloque «Sin hora» arriba.
- `planning/api`, `planning/hooks` — `autoPlaceWorkSlotRequest`, `useAutoPlaceWorkSlot`.
- Pantallas sin «00:00»: jornada (`today-board` con «Sin hora» arriba, `today-cards`, `my-day-view`, `today-view`, `organizer-card`, `today-timeline`), TV (`tv/lib/tv-arrivals.ts` nuevo, «SIN HORA / Durante el día» arriba, `tv.css`), dashboard, tarjeta de OT, pestaña de planificación de OT, `visit-owner-context`, `assistant/lib/applied-summary.ts`.
- Vitest 3.2.7 — `vite.config.ts` con TZ `Europe/Madrid`; script `test` = `vitest run` + `node --test server.test.cjs`. 4 ficheros, 46 tests: `date-time`, `visits`, `agenda-items`, `today-board`/`tv-arrivals`.

**Decisiones**
- D-207 — pulsar la franja «Día» abre menú «Cita sin hora» / «Ausencia / cierre» — no se quita el flujo de eventos de todo el día.
- D-208 — cita sin hora con clase `fc-agenda--day-only` y tokens `primary` (fondo suave, borde discontinuo), sin token nuevo — se distingue de importados, ausencias y cierres sin ampliar el design system.
- D-209 — Vitest en el front, solo lógica pura (entorno node, TZ fija); jsdom y Testing Library cuando se testeen componentes.
- D-210 — soltar una visita de «Por organizar» en la franja «Día» le pone ese día sin hora (antes, las 09:00).

**Verificación**
- `pnpm build` ✅ · `pnpm test` 46 ✅ + server 3 ✅ · `node scripts/docs/generate.mjs --check` ✅
- `pnpm lint` 15 errores + 1 warning, todos preexistentes en ficheros ajenos (goodsReceipts, inventory, purchaseOrders, supplierInvoices…); ninguno en ficheros de la tarea.
- Docker local recreado: front (8080) sirve el bundle nuevo; backend sin migraciones pendientes.
- Sin prueba visual automatizada. Recorrido manual a cargo del usuario.

**Pendiente / riesgos**
- Backend: `shop-day` `vehicles[].plannedSlot` solo mira visitas con hora (coche cuyo siguiente trabajo es sin hora sale «Sin planificar»). `arrivalsWithoutTime` sin `mechanicId` («Mis trabajos» compara por nombre). Visitas sin hora fuera de `day.slots` (desde la jornada se abre la agenda, no la hoja).
- UX por confirmar con uso: activar «Sin hora» en una visita con hora la borra del borrador sin confirmar; TV «SIN HORA / Durante el día»; en «Mis trabajos» las sin hora son de solo lectura.
- Heredado de T-0030: `nextSlot` con `take: 10`; `onTimerStarted` no engancha visitas sin hora.
