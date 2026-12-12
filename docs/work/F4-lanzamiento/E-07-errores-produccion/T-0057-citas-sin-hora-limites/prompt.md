---
id: T-0057
titulo: Formulario de citas — hora vacía = sin hora, límites de texto y error «slots.0.label»
fase: F4-lanzamiento
tipo: bug
feature: F-APPT
prioridad: P1
estado: preparado
creado: 2026-12-12
epica: E-07
lanzar:
  modelo: sonnet
  esfuerzo: medium
  modo: plan
  comando: claude --model sonnet --effort medium --permission-mode plan
agentes: [frontend, backend, qa]
rama: fix/T-0057-citas-sin-hora-limites
depende_de: []
---

# T-0057 · Formulario de citas: hora vacía = sin hora, límites de texto y error «slots.0.label»

## Cómo lanzarlo

`claude --model sonnet --effort medium --permission-mode plan` desde la raíz del repo y escribe `/ejecutar T-0057`.
¿Por qué esta configuración? Causas conocidas, pero toca back y front y el flujo de crear y editar citas.

## Objetivo

En producción, crear o editar citas falla de tres formas:
- el nombre del servicio deja escribir más de 200 caracteres y luego el servidor lo rechaza;
- si no se pulsa «Sin hora», exige una hora;
- sale un error en inglés, «slots.0.label must be shorter than or equal to 120 characters».

Queda así: si no pones hora, la cita es del día sin hora y no hay interruptor; el nombre del servicio lleva el contador 0/200 y no deja pasar del límite; y nada de lo que se calcula supera el límite del servidor.

## Contexto mínimo (leer solo esto)

- `docs/decisions/0007-cita-dia-sin-hora.md` — modelo de la cita sin hora (`scheduledDate`, `startAt`/`endAt` nulos).
- `apps/frontend/src/features/appointments/components/appointment-form.tsx:101-111,211,249-305,346-348,439` — estado, título calculado, fecha, hora, `Switch` «Sin hora» y envío de las visitas.
- `apps/frontend/src/features/planning/lib/visits.ts:5-25,106-133` — `VisitDraft`, `visitToSyncItem` (con el respaldo `label || fallbackLabel`, l.110) y `validateVisits` (l.126, el error «Elige la hora…»).
- `apps/frontend/src/features/planning/components/visits-editor.tsx:206-215` — nombre de la visita con `maxLength={120}`.
- `apps/frontend/src/features/workOrderServices/components/planned-services-editor.tsx:174-183` — nombre del servicio sin `maxLength`.
- `apps/frontend/src/features/appointments/lib/appointment-display.ts:11-17` — `buildAppointmentTitle` («N servicios: A, B…» sin tope).
- `apps/frontend/src/features/appointments/components/appointment-customer-picker.tsx:69,83` — nombre y teléfono del contacto sin `maxLength` (backend: 200 y 50).
- `apps/backend/src/work-slots/dto/work-slots.dto.ts:22-26` — `label @MaxLength(120)`; `create-appointment.dto.ts:32-34,130-133` y `update-appointment.dto.ts:59-62` — `name` y `title` 200.
- `apps/backend/src/work-slots/slot-timing.ts:51-75` y `appointments/appointments.service.ts:181-184` — reglas de la visita sin hora.

## Requisitos / criterios de aceptación

- [ ] Se quita el interruptor «Sin hora» del formulario de cita. Con fecha y sin hora, la visita se envía como del día sin hora (`scheduledDate`, sin `bayId` ni `startAt`). `dayOnly` pasa a ser implícito (`!time`) o desaparece de `VisitDraft`.
- [ ] El campo de hora tiene un botón para borrarla (accesible, con primitiva compartida). El elevador solo se ofrece si hay hora; al borrar la hora se quita el elevador.
- [ ] `validateVisits` ya no da error por «fecha sin hora». Sigue siendo error no tener fecha.
- [ ] Buscar `dayOnly` y «Sin hora» en el resto del front (recepción, tarjetas de cita del asistente de T-0032, editor de visitas de la OT) y aplicar la misma regla donde haya un interruptor equivalente.
- [ ] Nuevo `shared/ui/char-count.tsx`: «N/200», con tono de aviso al llegar al tope y con `aria-live="polite"` solo cerca del límite. Solo tokens semánticos. Lo usa el nombre del servicio, con `maxLength={200}`. T-0058 lo reutilizará.
- [ ] `buildAppointmentTitle` nunca pasa de 200: recorta con «…».
- [ ] Backend: `WorkSlotInputDto.label` pasa a `@MaxLength(200)` (D-363; sin migración, la columna no tiene límite) y el `maxLength` del nombre de la visita en el front sube a 200.
- [ ] Contacto: `maxLength` 200 en el nombre y 50 en el teléfono.
- [ ] Tests (regla 8):
  - backend: DTO con un `label` de 200 válido y de 201 inválido;
  - front: título con dos servicios de 150 caracteres → ≤ 200; fecha sin hora → `scheduledDate`; con hora → `startAt`; borrar la hora quita el elevador.
- [ ] Docs: ADR 0007 (nota: ya no hay interruptor), `docs/_generated` si cambian los DTO (`node scripts/docs/generate.mjs`).
- [ ] Changelog (Corregido): «Citas: si no pones hora se guarda como cita del día sin hora, el nombre del servicio enseña cuántos caracteres quedan y ya no sale el error "slots.0.label".»

## Fuera de alcance

- Rehacer el formulario con react-hook-form (T-0058), ni el resto de formularios.
- Traducir los mensajes de class-validator (T-0058).

## Decisiones abiertas (preguntar al usuario antes de implementar)

- ninguna (D-362 y D-363)

## Plan sugerido por agente

1. **backend**: `label` a 200 y su test.
2. **frontend**: quitar el interruptor, botón para borrar la hora, `CharCount`, título recortado y `maxLength`.
3. **qa**: tests de `visits.ts`, `appointment-display.ts` y el DTO.

## Verificación

```bash
cd apps/backend && pnpm build && pnpm test -- work-slots appointments
npx eslint src/work-slots/dto/work-slots.dto.ts   # sin --fix
cd ../frontend && pnpm lint && pnpm build && pnpm test
cd ../.. && node scripts/docs/generate.mjs --check
# Docker local: crear una cita sin hora; con dos servicios de nombre largo; editar una con hora y borrarla
```
