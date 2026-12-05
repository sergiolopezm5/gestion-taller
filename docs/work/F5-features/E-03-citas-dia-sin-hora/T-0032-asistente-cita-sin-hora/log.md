# T-0032 · log

> Lo lee la próxima sesión en lugar del historial de la conversación. Telegráfico. Máx. ~40 líneas por iteración.

## 2026-12-05 · iteración 1 · opus/high (plan)

**Resultado:** hecho — asistente crea citas de día sin hora y las edita (sin hora ↔ hueco, dar hora por voz). Cierra E-03.

**Agentes:** backend, frontend, qa, docs-keeper.

**Cambios** (`apps/backend/src/assistant`)
- `lib/appointment-slots.ts` — `buildDaySlotId` (`AAAA-MM-DD|mecánico|`), `parseSlotId` como unión TIMED|DAY (rechaza elevador y día imposible), `isValidDateOnly`, `longDayLabel`, `dayOnlyLabel`.
- `lib/appointment-visits.ts` (nuevo) — `scheduledDate`, `isDayOnlyVisit`, `activeVisits`/`mainVisit(slots, tz)` con el orden de `pickWindowVisit`; el backlog va al final.
- `lib/appointment-target.ts`, `assistant-appointment-target.resolver.ts` — `scheduledDate` en `AppointmentRef`, etiqueta «· sin hora», nunca 00:00. Una hora dictada no elige sola una cita sin hora.
- `lib/assistant-prompt.ts` — ejemplos «el viernes», «apúntalo el viernes, sin hora», «el 15 de enero por la mañana».
- `dto/assistant.dto.ts`, `lib/assistant.types.ts` — PATCH `scheduledDate`.
- `assistant-appointment.resolver.ts` — `placeDayOnly` con `checkDayOnly` (CHOICE con sin hora por defecto y hasta 3 huecos del día; SHOP_CLOSED → MULTIPLE con huecos); `placeChosen` con id de día; `rescheduleWhen` (D-212, D-213); `resolveAssign` y reactivar con `checkDayOnly`.
- Appliers de crear y mover — rama sin hora con revalidación (día pasado, cerrado o aviso nuevo → 409; elevador → 400). Crear usa `slots[].scheduledDate`; mover usa `workSlots.update({ scheduledDate })`.

**Cambios** (`apps/frontend/src/features/assistant`)
- `lib/appointment-edits.ts` — SlotView nullable con `scheduledDate`, `scheduledDatePatch`, `validateOtherDay`, `formatDayShortName`, `slotSourceText` y `statusSentence` sin hora.
- `components/slot-picker.tsx` — título «Cuándo» y casilla «Sin hora» (Switch) en «Otra hora» con «Usar este día».
- `components/reschedule-appointment-action-card.tsx` — «Ahora está el viernes 11 · sin hora».
- `lib/applied-summary.ts` — «Cita creada para el viernes 11 (sin hora)».

**Tests**
- Nuevo `lib/appointment-visits.spec.ts`; ampliados `assistant-appointment.spec`, `assistant-appointment-existing.spec`, `lib/appointment-slots.spec`, `lib/appointment-target.spec` y `testing/phrases.ts`. `testing/harness.ts` simula `getTimeZone` y `checkDayOnly`.
- Ajustados 2 existentes: ON_DAY que no cabe pasa a AM; `parseSlotId` lleva `kind`.
- Front (Vitest): `appointment-edits.test.ts` (11) y `applied-summary.test.ts` (4).

**Decisiones**
- D-212 — «pásala al viernes» conserva la hora de una cita con hora; una cita sin hora sigue sin hora ese día — elección del usuario.
- D-213 — «pásala a las 10» sin día es a esa hora del día de la cita si es sin hora (salvo día pasado); con hora sigue siendo hoy — una cita sin hora ya tiene día.
- D-214 — «sin hora» explícito equivale a solo día; casilla «Sin hora» en la tarjeta (PATCH `scheduledDate`) — igual que en T-0031.
- D-215 — «sin hora» es una opción más de la duda `slot` (id `AAAA-MM-DD|mecánico|`) — reutiliza el PATCH `slotId` de D-161, sin campos nuevos en el borrador.
- Sin ADR nuevo: ADR 0007 vigente; el ADR 0005 del asistente no cambia de fondo.

**Verificación**
- Backend: `pnpm build` ✅ · `jest src/assistant src/appointments src/work-slots` 56 suites / 1883 tests ✅.
- Suite completa backend: 6 suites / 21 tests fallan, previos y ajenos (`capacity.service.spec` con fecha fija 2026-11-23 ya pasada; `customers/*`, `vehicles/*`, `security/tenant-isolation`).
- Frontend: `pnpm build` ✅ · Vitest 61 ✅ · server 3 ✅ · eslint de `features/assistant` sin errores.
- `generate --check` ✅. Docker local recreado: front en 8080; backend sin migraciones pendientes.
- Prettier revirtió 8 ficheros sin cambio real.

**Pendiente / riesgos**
- Prueba manual con voz e IA real a cargo del usuario.
- Suites rotas (21 tests): tarea propia.
- La visita se crea con `label` = etiqueta del hueco, no con el título de los trabajos como en el formulario; heredado, fuera de alcance.
- Una cita sin hora de día pasado no se localiza por voz (el localizador busca desde hoy); la excepción de D-213 no se alcanza de punta a punta.
- Sin test de integración con BD real (paridad comprobada por payload) ni tests de componentes en el front.
