# T-0057 · log

> Lo lee la próxima sesión en lugar del historial de la conversación. Telegráfico. Máx. ~40 líneas por iteración.

## 2026-12-12 · iteración 1 · Opus 5.5/medio

**Resultado:** hecho — sin interruptor «Sin hora»: hora vacía = cita del día sin hora; nombre de servicio y etiqueta de visita con tope 200 (contador 0/200); el error «slots.0.label … 120» ya no sale. Sin commit ni merge.

**Cambios**
- `apps/backend/src/work-slots/dto/work-slots.dto.ts` — `WorkSlotInputDto.label` y `UpdateWorkSlotDto.label` de `@MaxLength(120)` a 200 (Update también: el diálogo de visita usa PATCH). Sin migración: la columna no tiene límite.
- `apps/backend/src/work-slots/dto/work-slots.dto.spec.ts` (nuevo) — 200 válido / 201 inválido en `WorkSlotInputDto`, `SlotSyncItemDto`, `UpdateWorkSlotDto` y `SyncWorkSlotsDto` anidado.
- `features/planning/lib/visits.ts` — sale `dayOnly` de `VisitDraft`; solo día = fecha sin hora. `isVisitDated/isVisitDayOnly/isVisitPlaced` reescritos; `validateVisits` ya no exige hora; «Falta la fecha.» si hay hora sin fecha. Nuevo `clearVisitTime()` (quita hora y elevador, conserva `requiresBay`). `VISIT_LABEL_MAX = 200`; `splitVisit` recorta para que « (1/2)» no pase de 200.
- `features/planning/components/visits-editor.tsx` — fuera el Switch «Sin hora»; hora con `TimeInput` (✕ para borrarla); Elevador deshabilitado sin hora; nombre de visita con `maxLength` 200.
- `features/planning/components/day-planner.tsx` — fuera el modo `dayOnly`; hueco y «Buscar primer hueco» siempre pulsables; botón secundario «Solo este día (sin hora)».
- `features/planning/components/slot-planner-dialog.tsx`, `features/appointments/components/appointment-form.tsx` — Guardar solo exige fecha; sin `dayOnly`.
- `features/assistant/components/slot-picker.tsx` — «Otra hora» sin Switch; día solo = hora vacía; `TimeInput`.
- `features/workOrderServices/components/planned-services-editor.tsx` — nombre del servicio con `maxLength` 200 y `CharCount`.
- `features/appointments/lib/appointment-display.ts` — `buildAppointmentTitle` recorta a 200 con «…» (`APPOINTMENT_TITLE_MAX`); «...» → «…».
- `shared/ui/entity-picker.tsx` — prop nueva `searchMaxLength`; `features/appointments/components/appointment-customer-picker.tsx` — nombre 200, teléfonos 50.
- `shared/ui/char-count.tsx` y `shared/ui/time-input.tsx` (nuevos, con tests).

**Decisiones**
- D-362 — hora vacía = cita del día sin hora; sin interruptor. Por qué: obligar a pulsar el interruptor daba error y frustraba.
- D-363 — `WorkSlot.label` a 200, como el nombre del trabajo; título calculado recortado a 200. Por qué: la primera visita sin nombre usaba el título calculado, que podía pasar de 120.

**Verificación**
- Back: `pnpm build` ✅ · `pnpm test -- work-slots appointments` ✅ 13 suites / 189 tests · eslint del spec nuevo limpio (el dto.ts tiene 2 avisos de prettier previos en líneas no tocadas)
- Front: `pnpm build` ✅ · `pnpm test` ✅ 68 ficheros / 593 tests + server 7/7 · eslint de los ficheros cambiados limpio · `pnpm lint` global: 12 errores + 1 aviso previos (`react-hooks/set-state-in-effect`) en ficheros no tocados
- `node scripts/docs/generate.mjs` regenerado · Docker local levantado · manual: aprobado por el usuario

**Pendiente / riesgos**
- Lint global del front con 12 errores previos: lo tocarán T-0058 a T-0061.
- Validar en producción reprogramar visitas de OT solo con día.
- Commit y merge: a cargo del usuario.
