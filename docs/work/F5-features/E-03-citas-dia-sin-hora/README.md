---
id: E-03
titulo: Citas de día sin hora
fase: F5-features
features: [F-APPT, F-AGENDA, F-CAP, F-VOICE]
estado: en-curso
creado: 2026-12-04
---

# E-03 · Citas de día sin hora

## Objetivo

Poder crear una cita para un **día concreto sin hora** cuando el cliente no sabe cuándo vendrá. No es una cita «sin organizar» (la del backlog, sin día): el día está confirmado. La cita **cuenta en la carga de trabajo de ese día**, se ve en el calendario **fuera del horario, en una banda sobre la hora de inicio del día**, y el asistente de voz la crea así cuando no se dice hora. Más tarde se le puede dar una hora y pasa a ser una cita normal.

## Decisiones de partida

- Cita de día sin hora ≠ cita sin organizar: tiene día fijo (D-199 en `docs/decisions/LOG.md`).
- Cuenta para el total de trabajo del día y se muestra encima de la hora de inicio del día, fuera de horario (D-199).
- El asistente crea la cita sin hora cuando el usuario no dice hora (D-199).

## Tareas (en orden)

| Orden | Tarea | Qué entrega | Depende de | Estado |
|---|---|---|---|---|
| 1 | T-0030 · Diseño y backend de la cita de día sin hora | Spec + ADR, schema, API de citas y capacidad (carga del día) | — | hecho |
| 2 | T-0031 · Frontend de la cita de día sin hora | Casilla «Sin hora» en el formulario, banda del día en el calendario y agenda móvil, fijar hora | T-0030 | preparado |
| 3 | T-0032 · Asistente: cita de día sin hora | Crear por voz sin hora, tarjeta editable, pasar a hora concreta | T-0030, T-0031 | borrador |

- `borrador` = la tarea depende del diseño de otra anterior. Antes de lanzarla, se afina con `/nuevo-prompt T-NNNN`.
- Cada tarea tiene su carpeta aquí dentro (`T-NNNN-slug/`) y se lanza sola, en su propia conversación.

## Preguntas abiertas de la épica

Resueltas en el [ADR 0007](../../../decisions/0007-cita-dia-sin-hora.md) (T-0030, D-200 a D-206).

- Modelado: `Appointment.startAt/endAt` son obligatorios y las visitas (`WorkSlot`) pueden tener `startAt` nulo (backlog). ¿Indicador + día en la cita y en la visita, o reutilizar `startAt = inicio del día` con un flag? Lo decide T-0030 (ADR).
- Organizador automático (`shop-day/auto-plan`) y «sugerir hueco»: ¿colocan estas citas o las respetan sin tocar? Propuesta: no las tocan.
- ¿Entran en el aviso de sobrecarga del día (`day-load-bar`) y en la capacidad por elevador/mecánico? Propuesta: cuentan en el total del día; sin elevador ni mecánico hasta que tengan hora.
- Recepción, jornada del taller (`shop-day`), pantallas TV, avisos y recordatorios, importación/exportación de calendario externo: qué hacen con una cita sin hora.
- Fuera de alcance de la épica: citas de varios días, horquillas («por la mañana»).
