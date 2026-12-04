# T-0024 · log

> Lo lee la próxima sesión en lugar del historial de la conversación. Telegráfico. Máx. ~40 líneas por iteración.

## 2026-12-03 · iteración 1 · opus-5.5/alto (modo auto; agentes backend ×3, qa, docs-keeper)

**Resultado:** hecho — acciones sobre citas existentes en el backend, sin pantalla (T-0025). Pendiente de tu OK para commit y merge.

**Cambios** (`apps/backend/src/assistant/` salvo indicación)
- `assistant-appointment-target.resolver.ts` y `lib/appointment-target.ts` — localizan la cita: candidatas del tenant desde hoy por matrícula normalizada, día y hora (`spoken-date`) u OT de contexto. Una → esa; varias → duda `appointmentId`; ninguna o recibida → bloqueada. Reactivar solo busca `CANCELLED` y `NO_SHOW`. `target` ilegible → acción descartada.
- `lib/appointment-visits.ts` — visita principal (primera con fecha no anulada, como `syncAppointmentWindow`).
- `assistant-appointment.resolver.ts` — mover (colocación de T-0023 con `excludeSlotIds`), estado, añadir trabajos y asignar mecánico. `PATCH` admite `appointmentId`, `newStatus` y `notes`, también en `CREATE_APPOINTMENT`.
- `assistant-existing-appointment.applier.ts` — `setStatus`; `AppointmentsService.update` solo con `jobs`; `WorkSlotsService.update`. Relee la cita y, si cambió, `FAILED`. Idempotente.
- Parser, prompt, tipos, `lib/action-policy.ts` (R, AD, A y SA con un toque; MECHANIC «Tu rol no gestiona citas»), `dto/assistant.dto.ts` y `lib/redictate.ts`.
- `lib/spoken-plate.ts` (`findNonStandardPlates`), `estimations/lib/job-text.ts` (`extraPlates`), `assistant-interpreter.service.ts` y `assistant-owner.resolver.ts` — matrícula sin formato español tras disparador se tokeniza; si no existe, matrícula temporal con aviso, en crear cita y crear OT. Corrige el fallo de la revisión: «vehículo 7777 AA» pedía vehículo.
- Tests: `assistant-appointment-target.spec.ts`, `assistant-appointment-existing.spec.ts`, `lib/appointment-target.spec.ts`, `lib/assistant-actions.existing.spec.ts`, `lib/spoken-plate.nonstandard.spec.ts`, `assistant-plate-nonstandard.spec.ts` (implementador) · `assistant-appointment-existing.qa.spec.ts` (qa, 156 casos) · `assistant-phrases.appointment-existing.spec.ts` (19 frases, `testing/phrases.ts`).
- Docs: `contrato.md` de T-0024 y sección de matrícula en el de T-0023, `spec.md`, `features.md`, `security.md` (SEC-33 nuevo; SEC-31 mitigado en parte), README de la épica (requisito para T-0025).

**Decisiones**
- D-154 · anular por voz es un toque, sin segunda confirmación — reversible con «reactívala»; los slots no se pierden (usuario)
- D-155 · reactivar avisa (`checkPlacements`, hora pasada) y nunca bloquea; solo entre `CANCELLED`/`NO_SHOW` desde hoy (usuario)
- D-156 · añadir trabajos: `update` solo con `jobs`, sin `slots` ni alargar la visita, con aviso (usuario)
- D-157 · una sola acción de cita por borrador, sin aplicación parcial (usuario; como D-140)
- D-158 · localizar la cita: varias → duda; nunca se elige sola si no hay cita; `target` ilegible descarta; mover y asignar solo la visita principal — no modificar la cita equivocada
- D-159 · al aplicar se relee y compara con lo resuelto; si cambió → `FAILED`; idempotente — otro usuario puede cambiarla entre dictar y confirmar (seguridad)
- D-160 · matrícula sin formato español tras disparador → `[MATRICULA_n]` y matrícula temporal con aviso — paridad con el manual (usuario); reduce SEC-31
- D-161 · el borrador mostrará controles editables para **todas** las acciones (T-0025); el backend ya permite corregir por `PATCH` — corregir sin volver a hablar (usuario)

**Verificación**
- `pnpm build` ✅ · `pnpm test -- assistant appointments work-slots capacity job-text estimations work-orders`: 56 suites, 1.716 tests ✅. Fallan 3 de `capacity.service.spec` (`getDayPlan`), previos, por fecha fija.
- `generate.mjs --check` ✅ · qa: LISTO.
- Docker local con IA real: mover con duda entre dos citas, mover, anular, mover una anulada (bloqueada), reactivar, añadir trabajos (con aviso de duración), asignar mecánico, MECHANIC bloqueado. Frase con «7777 AA» → `READY` y cita creada sin contacto. `PATCH newStatus=COMPLETED` → 400. Segunda confirmación → 409. La BD lo confirma.
- El proveedor de IA dio 503 o timeout de forma intermitente; no es del código.

**Pendiente / riesgos**
- Sin e2e con BD real ni con `AppointmentsService` y `CapacityService` reales (mockeados).
- Revisión de `security` en T-0020.
- Matrícula rara en minúsculas o sin disparador no se detecta (SEC-31).
- Cita anulada cuya fecha ya pasó no se reactiva por voz.
- `getResources` se llama por resolución solo para la zona horaria (pesado).
- Conversión de trabajos a DTO duplicada con `CREATE_APPOINTMENT`.
- `assistant-upload.http.spec` falló una vez bajo carga.
- Deuda previa: `pnpm lint --fix`, prettier de ficheros existentes, `capacity.service.spec` con fecha fija.
- Citas de prueba 9999 KLM y 7777 AA en la BD de desarrollo.
- Siguiente: T-0025 (`/nuevo-prompt T-0025`).
