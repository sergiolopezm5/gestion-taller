# T-0023 · log

> Lo lee la próxima sesión en lugar del historial de la conversación. Telegráfico. Máx. ~40 líneas por iteración.

## 2026-12-03 · T-0023 · iteración 1 · opus-5.5/alto (modo plan; agentes backend ×2, qa, docs-keeper)

**Resultado:** hecho — crear cita por voz en backend (sin pantalla). Aprobado por el usuario.

**Cambios** (`apps/backend/src/assistant/` salvo indicación)
- `lib/spoken-date.ts` (+spec) — `parseSpokenWhen`/`resolveSpokenWhen` deterministas con la zona del taller. Día de la semana: el próximo sin contar hoy. Fecha sin año: la próxima vez. 29-02: siguiente bisiesto. Hora pasada: duda. «A las 4»: una sola hora en horario → esa; dos → duda; sin horario, 1-7 tarde y 8-11 mañana. Hora inexistente en el cambio de marzo: se adelanta. «Semana que viene»: lunes a domingo. `FIRST_FREE` admite `day` de inicio. `day` mal formado anula `when`.
- `lib/spoken-phone.ts` (+spec) — `replaceSpokenPhones` antes de tokenizar (teléfonos de 9 cifras dichos con palabras).
- `estimations/lib/job-text.ts` — `[NOMBRE_n]` en `tokenizePersonalData`. Disparadores: «a nombre de», «cliente», «del cliente», «se llama», «contacto», «para» con mayúscula y sin marcas de coche. De 1 a 4 palabras. Se reinyecta.
- Tipo `CREATE_APPOINTMENT` en parser, prompt, tipos, política (R, AD, A, SA con un toque; MECHANIC bloqueado «Tu rol no gestiona citas») y `capabilities`. Duda `CHOICE` con `defaultOptionId` y `message`. `PATCH` admite `slotId`, `startAt` («Otra hora»), `mechanicId` y `refreshSlots` (`dto/assistant.dto.ts`).
- `assistant-appointment.resolver.ts` — vehículo o matrícula temporal, contacto, minutos (dictados o `EstimationsService.estimate`), mecánico local entre los planificables, cita de continuación, huecos con `checkPlacements`/`suggest` (`limit: 3`).
- `assistant-appointment.applier.ts` — `AppointmentsService.create` con el usuario del JWT. Revalida mecánico, elevador y `checkPlacements` (D-153). Idempotente con `result.appointmentId`.
- `assistant-owner.resolver.ts` — vehículo, matrícula temporal y contacto, compartidos con crear OT.
- `lib/appointment-slots.ts` — id sintético `startAt|mechanicId|bayId`, bloqueos, etiquetas.
- `CREATE_WORK_ORDER` admite `contact` dictado (solo sin vehículo; el borrado a mano no reaparece).
- `lib/redictate.ts` — «Volver a hablar» conserva el hueco si el `when` no cambia y el mecánico si no cambia su pista.
- `lib/clock-parser.ts` y `lib/assistant-notices.ts` — «cita»/«hueco» son acciones de IA; el aviso de plan menciona las citas. `assistant.module.ts` importa Appointments, Capacity y Estimations.
- Tests: `assistant-appointment.spec.ts` (64), `assistant-appointment.qa.spec.ts` (64: privacidad, `RolesGuard` real, aislamiento en `PATCH`, hueco ocupado, concurrencia), `assistant-phrases.appointment.spec.ts` (13 frases), `appointment-slots`, `assistant-actions.appointment`, `assistant.module`, casos en `personal-data` y `clock-parser`.
- Docs: `contrato.md` (contrato para T-0024 y T-0025), `features.md`, `security.md` (SEC-32), `spec.md`.

**Decisiones**
- Minutos de la cita: dictados, o `EstimationsService.estimate` con `estimateId` — D-150
- Fuera de horario, día cerrado o cruce de día: bloqueo (`NEEDS_INPUT` con 3 huecos; «Otra hora» 400; aplicar `FAILED`) — D-151
- Contacto dictado también en `CREATE_WORK_ORDER`, cierra D-145 — D-152
- Revalidación de mecánico, elevador y `checkPlacements` al aplicar — D-153

**Verificación**
- `pnpm build` ✅ · `pnpm test -- assistant appointments job-text estimations spoken work-orders`: 44 suites, 1.323 tests ✅
- `pnpm test` completo: 85 suites ✅, 6 ❌ previas y ajenas (5 sin `PrismaService`: customers ×2, vehicles ×2, tenant-isolation; 1 `capacity.service.spec` con fecha fija 2026-11-23 ya pasada)
- `eslint` sin `--fix` sobre ficheros nuevos ✅ · `generate.mjs --check` ✅
- qa: LISTO tras corregir 2 hallazgos bajos con test (verificación de mecánico y elevador en el applier; aviso de plan para «cita» sin `voiceAi`)
- Docker local desde cero con IA real: frase del prompt → `READY` jueves 10-12 10:00, contacto «Luis / 600 12 34 56» reinyectado, minutos estimados por IA. «primer hueco» → 3 opciones `CHOICE`; confirmar crea la cita (`SCHEDULED`, matrícula temporal, `estimateSource` AI)

**Pendiente / riesgos**
- SEC-32: nombre sin disparador, «para» en minúsculas o más de 4 palabras llegan en claro al LLM. El nombre del mecánico llega al LLM.
- ADMINISTRATION dicta citas pero no usa `GET /assistant/lookup/vehicles` (D-146): T-0026 y T-0020.
- Sin e2e con `CapacityService` y `AppointmentsService` reales; el cambio de hora solo lo cubre `spoken-date.spec`.
- Deuda: `pnpm lint` del backend lleva `--fix` (reformatea ~125 ficheros; restaurados). Propuesta: `chore` aparte. `backend.md` y `testing.md` solo listan el comando: sin advertencia. `capacity.service.spec` depende de la fecha.
- Aviso de privacidad en la UI: lo actualiza T-0025.
- Siguiente: T-0024 (acciones sobre citas existentes), en borrador → `/nuevo-prompt T-0024`.
