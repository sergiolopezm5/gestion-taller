---
id: T-0024
titulo: Backend del asistente de voz: acciones sobre citas existentes
fase: F5-features
tipo: feature
feature: F-VOICE
prioridad: P2
estado: preparado
creado: 2026-12-02
epica: E-02
lanzar:
  modelo: opus
  esfuerzo: high
  modo: plan
  comando: claude --model opus --effort high --permission-mode plan
agentes: [backend, qa]
rama: feat/T-0024-backend-acciones-citas
depende_de: [T-0023]
---

# T-0024 · Backend del asistente de voz: acciones sobre citas existentes

## Cómo lanzarlo

`claude --model opus --effort high --permission-mode plan` desde la raíz del repo y escribe `/ejecutar T-0024`.
¿Por qué esta configuración? Son acciones que **modifican o anulan** datos que ya existen y que otros usuarios ven en la agenda; la primera dificultad es identificar la cita correcta con seguridad. Modo plan para fijar el contrato y los casos límite antes de escribir. La revisión de `security` es la de T-0020, al final de la épica (D-141).

## Objetivo

Que recepción diga «pasa la cita de la 1234 BCD al lunes a las 9», «anula la cita de mañana de la 1234 BCD», «no se presentó», «reactívala», «añade a la cita de la 1234 BCD revisar frenos, media hora» o «la cita de la 1234 BCD, que la haga Juan», y el backend deje un borrador con **la cita correcta identificada**, el cambio resuelto y sus avisos. Al confirmar con un toque se aplica con los servicios de la agenda, como en el modo manual. **Nunca se elimina** una cita (D-140: «Anular» cubre el caso y es reversible). Sin pantallas (T-0025).

Fuente: `docs/work/F5-features/E-02-asistente-voz/ampliacion-paridad-y-citas.md` §2 y el contrato fijado en `T-0023-backend-cita-voz/contrato.md`, que esta tarea **extiende sin romper**.

## Contexto mínimo (leer solo esto)

- `docs/work/F5-features/E-02-asistente-voz/ampliacion-paridad-y-citas.md` §2 (tabla de acciones, roles, «va sola», «fuera de v1») y D-140, D-141, D-150 a D-153 en `docs/decisions/LOG.md`
- `docs/work/F5-features/E-02-asistente-voz/T-0023-backend-cita-voz/contrato.md` y `log.md` — qué dejó T-0023: `spoken-date`, duda `CHOICE` con `defaultOptionId`, huecos con id sintético, `PATCH` de `resolved` (`slotId`, `startAt`, `mechanicId`, `refreshSlots`), revalidación al aplicar y SEC-32
- `apps/backend/src/assistant/assistant-appointment.resolver.ts` (`resolve`/`correct`/`run`; `placeSlot`, `placeChosen`, `placeFromWhen` y `propose` colocan una hora: **se reutilizan** para mover) y `assistant-appointment.applier.ts` (revalidación de hueco y mecánico y `result` idempotente)
- `apps/backend/src/assistant/lib/appointment-slots.ts` (id sintético, bloqueos, etiquetas), `lib/spoken-date.ts` (`parseSpokenWhen`, `resolveSpokenWhen`), `lib/assistant-actions.parser.ts`, `lib/assistant-prompt.ts`, `lib/action-policy.ts` y `lib/redictate.ts` (conservar la elección en «Volver a hablar»)
- `apps/backend/src/appointments/appointments.service.ts:81` (`list` por rango de fechas), `:93` (`get`), `:250` (`update`: `jobs` con los que ya tiene por `id` y los nuevos; rechaza `slots` en citas anuladas o completadas) y `:358` (`setStatus`: `CANCELLED`/`NO_SHOW` liberan los slots, reactivar los devuelve a la agenda; `COMPLETED` y `CONFIRMED` no se permiten)
- `apps/backend/src/work-slots/work-slots.service.ts:400` (`update`: `startAt`, `mechanicId`, `bayId`, `durationMinutes`; no comprueba conflictos, lo hace `checkPlacements`) y `work-slots/job-coverage.ts` (qué trabajos cubre cada visita)
- `apps/backend/src/capacity/capacity.service.ts:705` (`suggest`, con `excludeSlotIds` para ignorar el slot que se mueve) y `:1093` (`checkPlacements`)
- Roles de la agenda: `appointments.controller.ts` y `work-slots.controller.ts` (A, R, AD escriben; SA implícito)

## Requisitos / criterios de aceptación

**Localizar la cita (la parte crítica)**
- [ ] Las acciones llevan `plate` (en la raíz, como el resto) y/o `target { day, time }` en el esquema del LLM; el LLM no recibe ni devuelve ids y las fechas las calcula `spoken-date` con la zona del taller (D-141)
- [ ] Candidatas en el tenant: citas `SCHEDULED` o `CONFIRMED` desde hoy, por matrícula (los dos lados normalizados, vehículo del taller o `vehiclePlateText`), o por día y hora; para **reactivar**, también `CANCELLED` y `NO_SHOW`. Una → esa; varias → duda `MULTIPLE` con fecha, hora, matrícula y título de cada una; ninguna → bloqueada con motivo; matrícula sin cita pero con otras del día → las ofrece
- [ ] Cita ya recibida (`COMPLETED`) → bloqueada: «El vehículo ya se ha recibido: gestiónalo desde la orden de trabajo». Dictada desde la ficha de OT (`contextWorkOrderId`), prioriza las citas de continuación de esa OT
- [ ] Toda cita, hueco, mecánico y trabajo que llegue al `PATCH` se verifica contra el tenant y contra la cita del borrador (aislamiento)

**Acciones** (lista cerrada, `schemaVersion` 1 aditivo, **una por borrador**; solo con `voiceAi`)
- [ ] `RESCHEDULE_APPOINTMENT` (`when` + opcional `mechanicHint`): reutiliza la colocación de T-0023 con `excludeSlotIds` del slot principal; mismas reglas de fuera de horario, día cerrado y cruce de día (D-151, bloqueo con 3 huecos); la duda `CHOICE` con el primero preseleccionado y «Otra hora». Se aplica con `WorkSlotsService.update` (`startAt`, y `mechanicId`/`bayId` si cambian) con revalidación al aplicar (D-153)
- [ ] `SET_APPOINTMENT_STATUS` (`CANCELLED` «anula», `NO_SHOW` «no se presentó», `SCHEDULED` «reactívala»): `AppointmentsService.setStatus`. Estados no válidos (`COMPLETED`, `CONFIRMED`) nunca salen del parser. Al reactivar, `checkPlacements` de sus visitas con **aviso** si ahora chocan o la hora ya pasó (ver "Decisiones abiertas")
- [ ] `ADD_APPOINTMENT_JOBS` (`jobs[{name, minutes?}]`): `AppointmentsService.update` con los trabajos que ya tiene (con su `id`, sin tocarlos) más los nuevos; minutos dictados o `EstimationsService.estimate` como en D-150; sin minutos, duda. Repite **exactamente** lo que haría la agenda manual con el hueco y la cobertura de los trabajos nuevos (ver "Decisiones abiertas")
- [ ] `ASSIGN_APPOINTMENT_MECHANIC` (`mechanicHint`): se resuelve en local entre los mecánicos planificables (como T-0023), con duda si hay varios; `WorkSlotsService.update` (`mechanicId`) con `checkPlacements` previo (aviso de ocupado o ausente; bloqueo si el mecánico no es planificable)
- [ ] Citas con varias visitas: se mueve o asigna **solo la principal**, con aviso. Cita ya anulada: mover y añadir trabajos bloqueados («reactívala antes»), como `update`
- [ ] Idempotente con `result` (`appointmentId`, y el estado o la hora aplicados). Un reintento tras `FAILED` no duplica nada; si la cita cambió entre el dictado y la confirmación (movida, anulada o recibida por otro usuario) → `FAILED` con el motivo y opción de volver a resolver

**Roles, plan y privacidad**
- [ ] Matriz como la agenda (D-140): R, AD, A y SA con un toque; MECHANIC bloqueado «Tu rol no gestiona citas». Sin cambiar ningún endpoint ni rol existente. Se aplican con el `userId` y rol del JWT
- [ ] Sin `voiceAi` o sin LLM: los mensajes habituales; `capabilities` informa de los cuatro tipos para cada rol
- [ ] El texto al LLM sigue tokenizado (matrícula, teléfono, nombre `[NOMBRE_n]`); no se envía el título, el cliente ni ningún dato de la cita al LLM. «Volver a hablar» conserva la cita y el hueco elegidos si la pista no cambia

**Calidad**
- [ ] Tests: identificar la cita (una, varias, ninguna, anulada, recibida, de otro tenant), cada acción y su aplicación, `FAILED` por cambio concurrente, reactivar con y sin conflicto, añadir trabajos con y sin minutos, asignar mecánico ambiguo o ausente, matriz de roles con `RolesGuard` real, aislamiento de `appointmentId` y de ids en el `PATCH`, parser con salidas hostiles (estado no permitido, ids, borrar), idempotencia
- [ ] ~12 frases de acciones sobre citas en `testing/phrases.ts` (con el LLM simulado); las existentes siguen en verde
- [ ] Docs: `node scripts/docs/generate.mjs`; `features.md` F-VOICE; **`contrato.md` de esta tarea** (extensión del de T-0023 para T-0025, con los tipos nuevos, la lista de citas candidatas y los campos de `resolved`/`PATCH`); `spec.md` y `security.md` si cambia el modelo de amenazas («modificar y anular citas», siempre con confirmación y nunca borrar)
- [ ] Changelog: Interno: el asistente de voz mueve, anula, reactiva y asigna mecánico o trabajos a citas en el backend (sin pantalla todavía)

## Fuera de alcance

- Pantallas y tarjetas (T-0025) y la revisión final de `security` con el juego de 30 frases (T-0020)
- **Eliminar citas**, partir en otra visita, citas con varias visitas (solo la principal), consultas («¿qué tengo el jueves?»), recibir el vehículo por voz y cambiar datos del cliente o del vehículo de una cita
- Fichar a otro mecánico, cambiar roles o endpoints de la agenda y el bug de lectura de clientes y vehículos (T-0026)

## Decisiones abiertas (preguntar al usuario antes de implementar)

- **Anular con un toque.** Recomendación: un toque, como el resto de citas, porque es reversible con «reactívala» y los slots no se pierden; la tarjeta (T-0025) lo muestra con claridad («Anular la cita de Luis, jueves 10:00»). Alternativa: una segunda confirmación solo para anular
- **Reactivar una cita cuya hora ya pasó o que ahora choca.** Recomendación: reactivar con aviso (`checkPlacements`) en lugar de bloquear, igual que el modo manual, y ofrecer «Mover» como siguiente paso
- **Añadir trabajos:** qué hace hoy `AppointmentsService.update` con trabajos nuevos sin visita (¿quedan «por organizar» o alargan la principal?). Recomendación: **replicar exactamente el comportamiento manual**, verificándolo en el plan y anotándolo en el contrato, sin decidir otra cosa
- **Una o varias acciones por borrador.** Recomendación: una sola (como D-140); «añade X y que la haga Juan» sería dos borradores. Alternativa: permitir `ADD_APPOINTMENT_JOBS` más `ASSIGN_APPOINTMENT_MECHANIC` en el mismo, a costa de la aplicación parcial

## Plan sugerido por agente

1. **backend**, punto de control A: localizar la cita (candidatas, dudas, bloqueos y aislamiento), con parser, prompt, tipos y política de los cuatro tipos; parar y mostrar antes de seguir
2. **backend**, punto de control B: `RESCHEDULE_APPOINTMENT` reutilizando la colocación de T-0023, y `ASSIGN_APPOINTMENT_MECHANIC`
3. **backend**, punto de control C: `SET_APPOINTMENT_STATUS` y `ADD_APPOINTMENT_JOBS`, «Volver a hablar», idempotencia y fallos por cambio concurrente; contrato para T-0025
4. **qa**: tablas y tests a la vez que cada punto de control y las ~12 frases

## Verificación

```bash
cd apps/backend
pnpm exec prisma generate
pnpm build
pnpm test -- assistant
pnpm test -- appointments
pnpm test -- work-slots
pnpm test -- capacity
cd ../.. && node scripts/docs/generate.mjs --check
# Manual con el stack local (voiceAi activado, POST /assistant/drafts con JSON), con una cita creada antes:
# "pasa la cita de la 1234 BCD al lunes a las 9" → RESCHEDULE_APPOINTMENT READY; confirmar la mueve en la agenda
# "anula la cita de la 1234 BCD" → SET_APPOINTMENT_STATUS CANCELLED; "reactívala" → vuelve a SCHEDULED
# con dos citas de la misma matrícula → duda con las dos opciones; con una de otro taller → no aparece
```
