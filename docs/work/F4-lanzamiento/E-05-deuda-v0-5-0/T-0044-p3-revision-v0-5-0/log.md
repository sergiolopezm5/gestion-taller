# T-0044 · log

> Lo lee la próxima sesión en lugar del historial de la conversación. Telegráfico. Máx. ~40 líneas por iteración.

## 2026-12-13 · iteración 1 · Opus 5.5/esfuerzo alto (orquestador, sin subagentes de código)

**Resultado:** hecho. SEC-51 cerrado. Sin commit ni merge (lo hace el usuario).

**Cambios**
- `apps/backend/src/dashboard/dashboard.service.ts` — `getWorkflowAlerts`: `orderBy [statusChangedAt asc, id asc]` + `take` `WORKFLOW_ALERTS_SCAN_LIMIT` (200, exportada) y total con `workOrder.count` del mismo `where`, en `Promise.all`. El widget sigue enseñando 8 (`WORKFLOW_ALERTS_ITEMS`).
- `apps/backend/src/common/validators/single-line-text.validator.ts` (nuevo) — `SINGLE_LINE_TEXT = /^\P{Cc}*$/u` y `@IsSingleLineText()` (mensaje «$property no admite saltos de línea ni caracteres de control»).
- DTOs `vehicleBrandText` / `vehicleModelText` con el decorador: `work-orders/dto/create-work-order.dto.ts`, `update-work-order.dto.ts`, `appointments/dto/create-appointment.dto.ts`, `update-appointment.dto.ts` y `assistant/dto/assistant.dto.ts` (`ResolvedPatchDto`, antes `/^[^\r\n]*$/`).
- Tests nuevos: `common/validators/single-line-text.validator.spec.ts` (regex; 5 DTOs × 2 campos aceptan válidos y vacío, rechazan `\n`, `\r`, `\t`, NUL, DEL y C1 con `matches`; `ValidationPipe` da 400 con el mensaje).
- `dashboard/dashboard.service.spec.ts` — test con 350 OT (más que el tope): `take` 200, `orderBy`, `count` con mismo `where` y tenant, total 350, mismos 8 items. El test existente simula `count`.
- `docs/architecture/security.md` — SEC-37 (nombre del mecánico en la TV aceptado) y SEC-51 (P3 cerrados).

**Decisiones**
- D-405 — la TV pública sigue mostrando el nombre del mecánico también en llegadas sin hora — coherente con el resto de la TV, es nombre de personal sin datos de clientes; decisión del usuario.
- D-406 — textos cortos de una línea se validan con `@IsSingleLineText()`, que rechaza todo `\p{Cc}` (tabulador incluido), no regex sueltas por DTO — un solo criterio para listas, TV y PDF.

**Verificación**
- `pnpm lint` ✅ · `pnpm build` ✅ · `pnpm exec jest src/dashboard src/display-screens src/work-orders src/appointments src/assistant src/common` ✅ 76 suites / 2845 tests.
- Docker local: `docker-compose up -d --build`; el backend arranca.

**Pendiente / riesgos**
- OT o cita guardada con carácter de control en marca o modelo: 400 al editarla hasta corregir el campo (improbable: inputs de una línea).
- Otros textos libres: fuera de alcance.
- Con más de 200 OT pasadas de límite, los 8 mostrados salen de las 200 más antiguas, no necesariamente de las más pasadas (aceptable).
