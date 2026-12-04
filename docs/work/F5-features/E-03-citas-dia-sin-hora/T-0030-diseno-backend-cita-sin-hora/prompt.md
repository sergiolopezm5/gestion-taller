---
id: T-0030
titulo: Diseño y backend de la cita de día sin hora
fase: F5-features
tipo: feature
feature: F-APPT
prioridad: P2
estado: preparado
creado: 2026-12-04
epica: E-03
lanzar:
  modelo: opus
  esfuerzo: high
  modo: plan
  comando: claude --model opus --effort high --permission-mode plan
agentes: [feature-analyst, backend, qa]
rama: feat/T-0030-diseno-backend-cita-sin-hora
depende_de: []
---

# T-0030 · Diseño y backend de la cita de día sin hora

## Cómo lanzarlo

`claude --model opus --effort high --permission-mode plan` desde la raíz del repo y escribe `/ejecutar T-0030`.
¿Por qué esta configuración? Hay que decidir el modelo de datos y su efecto en capacidad, organizador y recepción antes de programar; schema y capas.

## Objetivo

Una cita puede tener **día pero no hora**. Backend y diseño: cómo se guarda, cómo cuenta en la carga del día y qué hacen con ella el organizador, la capacidad, la jornada y la recepción. Debe quedar listo para que T-0031 (pantallas) y T-0032 (asistente) solo consuman la API. No es una cita «sin organizar» (backlog, sin día): el día es firme.

## Contexto mínimo (leer solo esto)

- `docs/_generated/api-endpoints.md` bloques `/appointments`, `/work-slots`, `/shop-day`, `/capacity`; `docs/product/features.md` filas F-APPT, F-AGENDA, F-CAP.
- `apps/backend/prisma/schema.prisma:650` (`Appointment`: `startAt`/`endAt` obligatorios) y `:825` (`WorkSlot`: `startAt`/`endAt` nulos = backlog, `durationMinutes`).
- `apps/backend/src/work-slots/appointment-window.ts` — la ventana de la cita sale de su primera visita con fecha; ojo con citas sin visitas con fecha.
- `apps/backend/src/appointments/appointments.service.ts:127-172` y `dto/create-appointment.dto.ts:83-87` — creación; `startAt`/`endAt` hoy obligatorios.
- `apps/backend/src/capacity/capacity.service.ts:577` (`getDays`) y `capacity.engine.ts` — carga y huecos; `shop-day/organizer.service.ts` y `work-slots.service.ts` (backlog, `auto-place`, `unschedule`).
- `apps/backend/src/assistant/assistant-appointment.resolver.ts` y `.applier.ts` — consumen la creación de citas (no se cambia aquí, pero hay que no romperlo).
- `docs/architecture/backend.md`, `security.md` (tenant) y `deployment-models.md`.

## Requisitos / criterios de aceptación

- [ ] **Spec y ADR** (`feature-analyst`): modelado elegido (con alternativas descartadas), reglas de negocio y respuesta a las «Preguntas abiertas» de `E-03/README.md`. Se aprueba antes de programar.
- [ ] **Schema**: migración aditiva y `prisma generate`; las citas existentes no cambian de comportamiento.
- [ ] **API**: crear y actualizar cita admite «día sin hora» (día + duración o trabajos, sin hora); se puede **dar hora** después y también **quitarla**; los datos devueltos distinguen sin hora, sin organizar y con hora. Validación con class-validator, `tenantId` solo del JWT, ids verificados contra el tenant.
- [ ] **Capacidad**: la duración de la cita cuenta en el total de trabajo de su día (`GET /capacity/days` y el plan del día) sin ocupar hueco, elevador ni mecánico; no aparece como conflicto por solapamiento.
- [ ] **Organizador y sugerencias**: comportamiento definido en el ADR (propuesta: no las mueve ni las coloca) y cubierto por test.
- [ ] **Recepción y estados**: recibir el vehículo, anular, no se presentó y convertir a orden funcionan con una cita sin hora; la jornada (`shop-day`) y los avisos no fallan con `startAt` ausente.
- [ ] **Calendario externo**: la exportación/importación definida en el ADR (propuesta: evento de todo el día) y probada, o anotado como fuera de alcance.
- [ ] Tests: crear sin hora, darle hora, quitarle la hora, carga del día con y sin estas citas, organizador, recepción, aislamiento entre tenants, y que el comportamiento de citas con hora no cambia.
- [ ] Docs: `node scripts/docs/generate.mjs`; ADR en `docs/decisions/`; fila F-APPT en `product/features.md`; afinar los prompts T-0031 y T-0032 con el diseño si cambia algo.
- [ ] Changelog (Sin publicar): «Interno: las citas pueden guardarse para un día sin hora (API y capacidad); las pantallas llegan en la siguiente versión».

## Fuera de alcance

- Pantallas (T-0031) y asistente (T-0032).
- Citas de varios días y horquillas («por la mañana»).
- Cambios en el backlog de visitas sin organizar.

## Decisiones abiertas (preguntar al usuario antes de implementar)

- Las de «Preguntas abiertas» de la épica que el ADR no pueda cerrar solo (organizador, calendario externo, TV).

## Plan sugerido por agente

1. **feature-analyst**: spec de la épica y ADR; propone el modelado y responde las preguntas abiertas. Pausa para aprobación.
2. **backend**: migración, DTOs, servicios de citas y visitas, capacidad, organizador, recepción y vistas.
3. **qa**: tests de regresión y de aislamiento por tenant.

## Verificación

```bash
cd apps/backend && pnpm exec prisma generate && pnpm build && pnpm test -- appointments work-slots capacity shop-day assistant
cd ../.. && node scripts/docs/generate.mjs --check
```
