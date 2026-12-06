# Spec · Cita de día sin hora (E-03 / T-0030)

Diseño aprobado por el usuario el 2026-12-04. El porqué está en el ADR [0007](../../../../decisions/0007-cita-dia-sin-hora.md).

## Modelo
- `WorkSlot.scheduledDate DateTime? @db.Date` y `Appointment.scheduledDate DateTime? @db.Date`, con índices `[tenantId, scheduledDate]`.
- Visita sin hora: `status PLANNED`, `startAt = endAt = null` y `scheduledDate = día`. Si se le pone hora, `scheduledDate` se borra. Si se le quita la hora, se borran `startAt`, `endAt` y `bayId`.
- Cita (`syncAppointmentWindow`): se toma la visita no anulada más temprana por día, y en el mismo día gana la que tiene hora.
  - Si esa visita no tiene hora: `startAt` a las 00:00 locales, `endAt = startAt + duración` y `scheduledDate = día`.
  - Si tiene hora: como hasta ahora, y `scheduledDate = null`.

## Contrato API
| Endpoint | Cambio |
|---|---|
| `POST /appointments` | `scheduledDate?: 'AAAA-MM-DD'`, alternativa a `startAt` cuando no hay `slots`. `slots[].scheduledDate?`. En cada visita, como mucho uno de `startAt`, `scheduledDate` o `autoPlace`, y la principal necesita uno de los tres. `scheduledDate` + `bayId` → 400 |
| `PATCH /appointments/:id` (`slots`) | `scheduledDate` en cada item. **Dar hora** = `startAt`. **Quitar hora** = `scheduledDate`. `requireDated` admite `scheduledDate` |
| `PATCH /work-slots/:id` | `scheduledDate?: string \| null`, con las mismas reglas |
| `POST /work-slots/:id/auto-place` | En una visita sin hora busca hueco solo en su día. Si no cabe → 409 |
| `POST /work-slots/:id/unschedule` | Borra también `scheduledDate` |
| `POST /work-slots/:id/start` | `startAt = ahora` y borra `scheduledDate` |
| Vistas de cita y de visita | `scheduledDate` (`AAAA-MM-DD` o null) y `timing` (`TIMED`, `DAY_ONLY` o `UNSCHEDULED`) |
| `GET /capacity/days` | Por día, `dayOnlyMinutes` y `totalMinutes`. `loadPercent` y `overbooked` sobre el total |
| `GET /capacity/day-plan` | `load` con `dayOnlyMinutes` y `totalMinutes`, y la lista `dayOnlyItems` |
| `GET /capacity/suggestions` | Se salta el día si `reservado + sin hora + duración > disponible` |
| `GET /shop-day`, `GET /display/:token/today` | `arrivalsWithoutTime`. Los KPI incluyen los minutos sin hora. `unscheduledSlots` no los cuenta |
| `/agenda` | La visita sin hora sale como ítem SLOT con `allDay: true` y `scheduledDate` |
| Dashboard (hoy y próximas) | Incluye las citas sin hora y usa la zona del tenant |
| Workflow de OT | `nextSlot` tiene en cuenta las visitas sin hora |
| Avisos al crear y editar | `SHOP_CLOSED`, `DAY_OVERLOADED` y `MECHANIC_ABSENT` en visitas sin hora. Nunca solapes |

## Reglas de negocio
- Una visita sin hora **puede** llevar mecánico, pero no cuenta en su carga ni en su carril. **No** puede llevar elevador. `requiresBay` se conserva.
- El organizador y el auto-plan no las mueven ni las colocan. Si su día ya ha pasado, la visita cuenta como MISSED.
- Recibir el vehículo, anular, «no se presentó», reactivar y separar trabajos funcionan igual que con una cita con hora.
- OT en espera de piezas o de aprobación: si la visita sin hora es de hoy o de un día futuro, pasa a backlog. Al cerrar la OT, una visita de un día pasado pasa a `DONE`.
- No hay cambios en el calendario externo ni en el asistente (T-0032).

## Criterios de aceptación
Los del `prompt.md`. Las decisiones abiertas de la épica quedan cerradas en el ADR 0007.
