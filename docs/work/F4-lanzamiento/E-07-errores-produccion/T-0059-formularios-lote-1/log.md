# T-0059 · log

> Lo lee la próxima sesión en lugar del historial de la conversación. Telegráfico. Máx. ~40 líneas por iteración.

## 2026-12-12 · iteración 1 · Opus 5.5 (orquestador)

**Resultado:** hecho — 20 formularios del taller diario en RHF + zod, límites en 16 DTO del backend y 4 compartidos nuevos; 4 bugs corregidos con test. Pendiente: sin E2E en navegador real.

**Modelo:** Opus 5.5 (orquestador); agentes backend, frontend ×2 y qa.

**Plan aprobado:** backend (límites + spec por DTO) → `model/limits.ts` por feature (orquestador) → frontend A (OT) y B (resto) en paralelo → qa → verificación + Docker.

**Decisiones**
- D-380 · Límites nuevos (usuario: notas y descripciones largas a 2000, no 4000): nombres 200, notas/descripciones 2000, referencia/unidad/categoría 60, matrícula 20, teléfono 50, marca/modelo/motor 60, VIN 40, color 40. Columnas `text`: sin migración. `CreateWorkOrderDto` recibe los mismos que `UpdateWorkOrderDto`.

- D-381 · Ediciones inline: un `useForm` por bloque, `trigger(campo)` al salir y se guarda solo ese campo; diálogos con `useDirtyGuard` con el `useForm` en el mismo componente (isDirty de RHF); `FormEntityPicker` para pickers en campos.

**Progreso por fichero** (los agentes marcan lo hecho)
- backend: DTO con @MaxLength + specs ✅
- front B: vehicles/components/create-vehicle-form.tsx ✅ (+ model/vehicle-form-schema.ts, shared/forms/number-fields.ts)
- front A: workOrders/components/create-work-order-form.tsx ✅ (+ model/create-work-order-schema.ts)
- front A: workOrderServices/components/service-editor-dialog.tsx ✅ (+ model/service-form-schema.ts)
- front B: agenda/components/agenda-event-form.tsx ✅ (+ model/agenda-event-form-schema.ts; schedule-page pasa onServerError y relanza el error)
- front A: workOrderServices/components/labor-editor-dialog.tsx ✅ (+ model/labor-form-schema.ts, shared/forms/decimal-fields.ts)
- front B: appointments/components/receive-vehicle-dialog.tsx ✅ (+ model/receive-vehicle-form-schema.ts; receive-vehicle-flow pasa onServerError y ya no captura el error; el aviso «sin contacto» no existe en este diálogo, es de la cita)
- front A: workOrderParts/components/part-editor-dialog.tsx ✅ (+ model/part-form-schema.ts, shared/ui/number-form-field.tsx)
- front B: workflow/components/today/reserve-time-dialog.tsx ✅ (+ workflow/model/reserve-time-form-schema.ts)
- front B: timeEntries/components/start-timer-modal.tsx ✅ (+ model/start-timer-form-schema.ts; el botón ya no se desactiva sin OT: el error sale en el campo)
- front A: delete-service-dialog.tsx, reorder-services-dialog.tsx (+ model/service-dialogs-schema.ts), invoice-work-order-dialog.tsx ✅
- front B: timeEntries/components/admin-create-entry-dialog.tsx ✅ (+ model/admin-entry-form-schema.ts; fin > inicio con el error en el campo de fin)
- front B: assistant/components/reject-draft-modal.tsx ✅ (+ model/limits.ts, model/reject-draft-form-schema.ts)
- front A: work-order-title-editor.tsx, service-note.tsx ✅ (+ model/work-order-inline-schemas.ts, serviceNoteSchema)
- front A: work-order-info-panel.tsx, work-order-consent-section.tsx ✅ (grupo A completo)
- front B: planning/components/slot-planner-dialog.tsx ✅ (+ planning/model/visits-form-schema.ts; VisitsEditor gana prop `labelErrors` y contador del nombre)
- front B: planning/components/work-order-visits-dialog.tsx ✅ (mismo esquema; `slots.i.*` → `visits.i`)
- front A: create-work-order-form dividido (create-work-order-quick-create.tsx); build y tests OK
- front A: info-panel: errores del servidor a su campo con savePatchOrThrow (nuevo en use-work-order-assignment; savePatch intacto); sin campo, alert
- front B (ronda 2): visitas con useDirtyGuard en el componente del form (isDirty de RHF, DayPlanner marca sucio por onChange del Controller), VisitsEditor.onRowBlur (trigger visits.N + visits.N.label, test visits-form-schema.test.tsx), shared/ui/form-entity-picker.tsx (aria-invalid/describedby) en vehículo, recepción, fichajes ✅
- qa: 15 ficheros de test nuevos y 5 ampliados (create-work-order-form, service-editor, create-vehicle, agenda-event-form, receive-vehicle, admin-create-entry, work-order-visits, slot-planner, reserve-time, title-editor, service-note, service-dialogs, reject-draft, consent-form; ampliados labor, part, start-timer, info-panel, invoice). Front 812/812 (92 ficheros), eslint de tests limpio, lint global 12 errores + 1 aviso previos sin ninguno en ficheros de la tarea, build OK. Arreglos de una línea con test: (1) fieldMap de agenda/recepción/fichajes devolvía `path` para campos desconocidos y el error se perdía sin banner → `undefined`; (2) `revalidateEnd`/`revalidateFinish` leían `formState.touchedFields` (copia de React, vacía en el handler) → `getFieldState(...)`. BUG ABIERTO: start-timer-modal.tsx:184, el selector de servicio no está en un FormField, el error `workOrderServiceId`→`serviceId` no se ve (test `it.fails` que se quita al arreglarlo). Límites front = @MaxLength de los DTO en todos los features.
- orquestador: bug abierto de qa corregido (selector de servicio de start-timer-modal en FormField + FormEntityPicker; si no se ve, `workOrderServiceId` va al banner); `.fails` quitado. Esc en work-order-title-editor ya no guarda aunque el navegador dispare el blur al desmontar (fallo previo de dev, test que falla en dev y pasa ahora). Nota en `docs/architecture/frontend.md` (inline, sin `<form>`, FormEntityPicker, intString/decimalString).

**Verificación (orquestador)**
- Backend: `pnpm build` ✅ · `pnpm test` 3326 ✅ / 21 fallan en las mismas 6 suites que en dev (deuda previa) · `lote-1-limits.spec.ts` 103 ✅.
- Frontend: `pnpm build` ✅ · Vitest 92 ficheros / 813 ✅ · `pnpm lint` 12 errores + 1 aviso, los mismos de dev (ninguno en ficheros de la tarea).
- `node scripts/docs/generate.mjs --check` ✅ (frontend-map regenerado) · sin `hasAttemptedSubmit` en el alcance.
- Docker local recreado: plate de 21 → 400 `plate` «Máximo 20 caracteres»; OT con notas 2001 y trabajo 201 → `notes` y `services.0.name`.

**Cambios de UX menores (fuera del error)**: «Iniciar» del fichaje habilitado sin OT (el error sale en el campo); nota de la OT nueva en textarea; «Cancelar» en visitas pregunta «¿Descartar cambios?» si hay cambios; el panel de información avisa si un guardado inline falla (antes revertía en silencio); el nombre de visita lleva contador (también en la cita).
