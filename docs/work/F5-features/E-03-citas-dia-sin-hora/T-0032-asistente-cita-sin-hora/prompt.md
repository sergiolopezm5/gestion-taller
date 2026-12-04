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

## Depende de

T-0030 y T-0031. Sin detalle técnico hasta afinarla.
