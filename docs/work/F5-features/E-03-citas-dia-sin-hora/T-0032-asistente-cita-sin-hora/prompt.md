---
id: T-0032
titulo: Asistente: cita de día sin hora
fase: F5-features
tipo: feature
feature: F-APPT
prioridad: P2
estado: borrador
creado: 2026-12-04
epica: E-03
lanzar:
  modelo: opus
  esfuerzo: high
  modo: plan
  comando: claude --model opus --effort high --permission-mode plan
agentes: [backend, frontend, qa]
rama: feat/T-0032-asistente-cita-sin-hora
depende_de: [T-0030, T-0031]
---

# T-0032 · Asistente: cita de día sin hora

## Cómo lanzarlo

`claude --model opus --effort high --permission-mode plan` desde la raíz del repo y escribe `/ejecutar T-0032`.
Antes de ejecutarla: `/nuevo-prompt T-0032` para afinarla con T-0030 y T-0031.

## Objetivo

Si al dictar una cita el usuario da el día pero **no la hora**, el asistente la crea como cita de día sin hora (hoy propone 3 huecos de la capacidad u «Otra hora»). La tarjeta lo deja claro, se puede añadir una hora a mano y el movimiento de citas por voz («pásala a las 10») le da hora a una cita sin hora.

## Entrega

`CREATE_APPOINTMENT` y `RESCHEDULE_APPOINTMENT` (`assistant-appointment.resolver.ts` y `.applier.ts`), esquema y prompt del LLM, tarjeta `create-appointment-action-card.tsx` y resumen de lo aplicado; tests de regresión del asistente y paridad con el modo manual.

## Diseño de T-0030 (ya en el backend)

Contrato en `../T-0030-diseno-backend-cita-sin-hora/spec.md` y ADR `docs/decisions/0007-cita-dia-sin-hora.md`. Crear sin hora = `slots: [{ label, durationMinutes, scheduledDate: 'AAAA-MM-DD', mechanicId? }]`, sin `startAt`, sin `autoPlace` y sin `bayId`. Dar hora a una cita existente = `startAt` en su visita.

## Puntos del asistente que hoy suponen hora (hallados en T-0030)

- `assistant/lib/appointment-target.ts` · `appointmentLabel` imprime `HH:mm` (saldría «00:00») y `matchesTargetTime` compara minutos locales.
- `assistant-appointment.applier.ts:62-68` exige `startAt` futuro, y `:166-187` llama a `checkPlacements` (para sin hora existe `CapacityService.checkDayOnly`).
- `assistant-appointment.resolver.ts` · `placeFromWhen` (`:1570-1598`): con día sin hora hoy propone 3 huecos. `capacity.suggest` ya salta los días llenos de citas sin hora.
- `lib/appointment-visits.ts` · `mainVisit` trata la visita sin hora como backlog. Usa `timing`/`scheduledDate`.
- `assistant-existing-appointment.applier.ts:154-180` y `:236-260` (mover exige `startAt` futuro).
- Mecánico: se admite en la visita sin hora; el elevador no.

## Depende de

T-0030 (hecha) y T-0031.
