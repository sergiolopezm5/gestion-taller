# 0007 · Cita de día sin hora

**Fecha:** 2026-12-04 · **Estado:** aceptada (T-0030, épica E-03; D-199, D-200 a D-206)

## Contexto
- A veces el cliente sabe el **día** en que traerá el coche, pero no la hora. Hasta ahora una cita necesitaba hora, o se quedaba «sin organizar», sin día.
- La unidad de planificación es la visita (`WorkSlot`). Si tiene `startAt`, ocupa hueco, mecánico y elevador. Si no lo tiene y está en `UNSCHEDULED`, es backlog.
- `Appointment.startAt/endAt` son obligatorios y se derivan de la primera visita con fecha (`work-slots/appointment-window.ts`).
- Todo lo que trabaja con huecos filtra por `startAt`: carga de capacidad, huecos libres, solapes, organizador automático, calendario por rango, jornada y TV. El backlog filtra por `status = UNSCHEDULED`.

## Decisión
1. **Visita sin hora** = `WorkSlot` con `status PLANNED`, `startAt/endAt = null` y la columna nueva **`scheduledDate` (`@db.Date`)**. Invariante: si `scheduledDate` no es nula, `startAt` es nula. El backlog no cambia: sigue siendo `UNSCHEDULED` sin fecha.
2. **Cita**: también lleva `Appointment.scheduledDate`, que solo es no nula cuando la cita es de día sin hora. La ventana de la cita sale de la visita más temprana **por día**, y si en ese día hay una visita con hora, gana esa. Cuando la ventana sale de una visita sin hora, la cita queda así: `startAt` a las 00:00 locales del tenant, `endAt = startAt + duración` y `scheduledDate` con el día.
3. **La API distingue** los tres casos: la vista de cita y la de visita incluyen `scheduledDate` (`AAAA-MM-DD` o null) y `timing`, que vale `TIMED`, `DAY_ONLY` o `UNSCHEDULED`.
4. **Capacidad**:
   - Los minutos de las visitas sin hora se suman al total del día: `dayOnlyMinutes`, `totalMinutes`, y `loadPercent` y `overbooked` calculados sobre ese total.
   - No ocupan hueco, carril, elevador ni mecánico, y nunca generan avisos de solape.
5. **Sugerencias** (`suggest`, `autoPlace`, asistente): se salta el día cuando `reservado + sin hora + duración > disponible`.
6. **Mecánico sí, elevador no**:
   - Una visita sin hora puede llevar mecánico, pero no cuenta en su carga. Si el mecánico falta ese día, se avisa.
   - Un elevador en una visita sin hora → 400.
7. **Organizador y auto-plan**: no mueven ni colocan visitas sin hora. Si el día de una visita sin hora ya ha pasado, cuenta como no presentada (MISSED).
8. **Llegadas**: la jornada y la TV las reciben en una lista aparte, `arrivalsWithoutTime`.
9. **Calendario externo**: sin cambios. Los eventos «de todo el día» importados siguen creando una cita a la hora de apertura. No existe exportación.
10. **Avisos al crear y editar** una visita sin hora: día cerrado, día sobrecargado y mecánico ausente.

11. **Sin interruptor en el front** (D-362, T-0057, 2026-12-12): la hora vacía equivale a solo día. Una visita con fecha y sin hora se manda con `scheduledDate`, sin `startAt` ni `bayId`, y el elevador solo se ofrece si hay hora. El interruptor «Sin hora» se quitó del formulario de cita, del diálogo de planificar visita y de «Otra hora» del asistente; el campo de hora tiene un botón para borrarla.

## Consecuencias
- (+) Lo que trabaja con huecos ignora estas visitas sin cambios, porque no tienen `startAt`. Lo que trabaja con «pendientes» (`PLANNED|UNSCHEDULED`) las incluye: anular, separar trabajos y cerrar OT.
- (+) `GET /appointments?from&to` las lista en su día sin tocar la consulta.
- (+) Migración aditiva de dos columnas nulas, sin backfill.
- (−) Las rutas que deducen el estado de la visita a partir de `startAt` (crear, editar, sincronizar) necesitan la rama «sin hora ⇒ PLANNED».
- (−) Hasta T-0031, el front actual mostraría a las 00:00 una cita sin hora creada por API. Ningún flujo existente las crea.
- (−) Las sugerencias pueden saltarse un día con huecos de reloj libres si las citas sin hora ya lo llenan. Es la decisión del usuario.

## Alternativas descartadas
- **`startAt` a las 00:00 + un flag en la visita**: cada consumidor de huecos (`loadContext`, `findFits`, solapes, TV, auto-plan) la vería ocupando las 00:00. Habría que filtrarla en decenas de consultas.
- **Un estado nuevo en `WorkSlotStatus`**: rompe todos los filtros `PLANNED|UNSCHEDULED` de pendientes, y `ALTER TYPE` complica las migraciones encadenadas.
- **Solo flag en la cita, sin fecha en la visita**: la carga del día y la agenda necesitan el día de la visita, porque una cita puede tener varias.
