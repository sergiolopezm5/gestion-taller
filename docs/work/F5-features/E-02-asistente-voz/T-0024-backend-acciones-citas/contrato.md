# T-0024 · Contrato de las acciones sobre citas existentes (para T-0025)

> Extiende `T-0023-backend-cita-voz/contrato.md` sin romperlo. Completo tras los puntos de control A, B y C (2026-12-03): con lo de aquí T-0025 pinta las tarjetas.

## Decisiones del usuario (2026-12-03)

1. Anular = un toque (reversible con «reactívala»).
2. Reactivar = con aviso (`checkPlacements`), sin bloquear si la hora pasó o choca (C).
3. Añadir trabajos replica la agenda manual: `jobs` con los existentes por `id` más los nuevos, **sin** enviar `slots` ni alargar la visita; aviso «La visita sigue durando X min; amplíala en la agenda si hace falta» (C).
4. Una sola acción por borrador. **Nunca se elimina** una cita (D-140).

## Salida del LLM (esquema v1, aditivo)

`plate` en la raíz (marcador `[MATRICULA_n]`), como siempre. Ninguna acción lleva ids.

```json
{ "type": "RESCHEDULE_APPOINTMENT", "target": { "day": {…}, "time": "HH:MM" } | null,
  "when": { …igual que CREATE_APPOINTMENT… }, "mechanicHint": "Juan" }
{ "type": "SET_APPOINTMENT_STATUS", "target": {…} | null, "status": "CANCELLED" | "NO_SHOW" | "SCHEDULED" }
{ "type": "ADD_APPOINTMENT_JOBS", "target": {…} | null, "jobs": [{ "name": "revisar frenos", "minutes": 30 }] }
{ "type": "ASSIGN_APPOINTMENT_MECHANIC", "target": {…} | null, "mechanicHint": "Juan" }
```

- `target` = cuándo está la cita **ahora**; `day` con la misma forma que `when.day` (`TODAY|TOMORROW|DAY_AFTER|WEEKDAY|DATE|NEXT_WEEK`), `time` «HH:MM». Sin día ni hora → `null`.
- Descarte (la acción entera va a `notUnderstood`): `status` fuera de CANCELLED/NO_SHOW/SCHEDULED (COMPLETED, CONFIRMED, «DELETE»…); `target` roto (día inservible, hora que no es HH:MM, no objeto: ignorarlo ampliaría la búsqueda a otras citas); `ADD_APPOINTMENT_JOBS` sin trabajos; `ASSIGN_APPOINTMENT_MECHANIC` sin mecánico. `RESCHEDULE_APPOINTMENT` con `when` incoherente se conserva con `when: null` (B pregunta cuándo).
- Campos desconocidos (`appointmentId`, `id`, `tenantId`…) se ignoran. Tipos como `DELETE_APPOINTMENT` no existen: `notUnderstood`.
- Cada una va sola en su borrador (la primera gana; el resto, a `notUnderstood`). ≤ 10 trabajos.

## Acción guardada

`input`: `{ plateHint, digitsHint, target, …campos de la acción }` (`target`: `{ day, time } | null` ya validado; `status`; `when`; `jobs`; `mechanicHint`).

### `resolved` común (las cuatro)

| Campo | Tipo | Nota |
|---|---|---|
| `appointmentId` | string \| null | Cita identificada; `null` mientras haya duda |
| `appointment` | `AppointmentRef` \| null | La cita identificada (abajo) |
| `candidates` | `AppointmentRef[]` | Las citas que se ofrecen cuando hay varias (duda `MULTIPLE`, o `CHOICE` tras elegir). `[]` si había una sola |
| `appointmentEdited` | `true` (solo si el cliente la eligió) | Se conserva en los `PATCH` siguientes si sigue siendo candidata |

```ts
interface AppointmentRef {
  id: string; startAt: string; endAt: string;       // ISO UTC
  status: 'SCHEDULED' | 'CONFIRMED' | 'CANCELLED' | 'NO_SHOW';
  title: string; plate: string | null;              // matrícula formateada (vehículo del taller o texto temporal)
  workOrderId: string | null;
  label: string;  // «Viernes 4 de diciembre, 09:00 · 1234 BCD · Frenos» (+ « (anulada)» / « (no se presentó)»)
}
```

Sin datos del cliente final en `resolved`. Campos propios:

### `SET_APPOINTMENT_STATUS`
`newStatus` (`CANCELLED|NO_SHOW|SCHEDULED`), `previousStatus`. Siempre `READY` si la cita está identificada (un toque; anular es reversible con «reactívala»). Al reactivar, `warnings` con los choques de `checkPlacements` de sus visitas anuladas (mecánico/elevador ocupado, capacidad, fuera de horario…) y «La hora de la cita ya ha pasado», más «Se reactiva igualmente: puedes moverla a otra hora después». Nunca bloquea.

### `RESCHEDULE_APPOINTMENT`
Visita principal = la primera visita no anulada con fecha por `startAt` (la que usa la agenda para la fecha de la cita; si ninguna tiene fecha, la primera).

| Campo | Nota |
|---|---|
| `visit` | `{ id, label, startAt\|null, endAt\|null, durationMinutes, mechanicId, bayId, requiresBay, status }` de la principal |
| `visitCount` | Visitas no anuladas; si > 1, aviso «La cita tiene N visitas: solo se cambia la principal» |
| `slot`, `slotSource`, `when`, `acceptedConflicts` | Igual que `CREATE_APPOINTMENT` (T-0023): id sintético, `EXACT|SUGGESTED|CUSTOM`, avisos aceptados |
| `mechanicId`, `mechanicLabel`, `mechanicEdited` | El **pedido** (pista o `PATCH`); sin pedir ninguno se conserva el de la visita (`slot.mechanicId`). `null` en `PATCH` = sin mecánico |
| `durationMinutes` | La de la visita: no cambia |

Misma colocación que crear (D-151: fuera de horario, día cerrado o cruce de día bloquean → `NEEDS_INPUT` con 3 huecos y sin preselección; «Otra hora» bloqueada → 400; duda `CHOICE` con el primero elegido y «Otra hora»), con la propia visita fuera de los choques (`excludeSlotIds`). Se conserva el elevador de la visita en hora dictada u «Otra hora»; las propuestas traen el suyo. Visita `IN_PROGRESS` o `DONE` → `BLOCKED` «La visita ya ha empezado: gestiónala desde la agenda». Mismo hueco y mecánico → aviso «La cita ya está a esa hora».

### `ASSIGN_APPOINTMENT_MECHANIC`
`visit`, `visitCount` (como arriba), `mechanicId`, `mechanicLabel`, `mechanicEdited`, `acceptedConflicts`. Solo mecánicos planificables del taller. Una coincidencia → resuelto; varias → `{ field: 'mechanicId', kind: 'MULTIPLE', options }`; ninguna → `MULTIPLE` con **todos** los planificables y `message` «No encuentro a ningún mecánico llamado «X». Elige uno». Con la visita ya fechada, `checkPlacements` previo (la visita excluida): ocupado/ausente = `warnings` (no bloquea; sus códigos van a `acceptedConflicts`). Ya la tenía → aviso «La cita ya la tiene asignada X».

### `ADD_APPOINTMENT_JOBS`
`jobs` (como T-0023: `{ name, minutes\|null, source, estimateId?, confidence?, requiresBay }`, solo los **nuevos**), `jobsEdited`, `durationMinutes` (suma de los nuevos), `existingJobIds` (los de la cita al dictar, en orden). Minutos dictados o `EstimationsService.estimate` con el vehículo del taller (D-150); sin minutos y sin estimación → `{ field: 'jobs[i].estimatedMinutes', kind: 'MISSING' }` (`NEEDS_INPUT`). Replica la agenda manual: **no** se envían `slots` ni se alarga la visita; `warnings`: «La visita sigue durando X min; amplíala en la agenda si hace falta» (X = duración de la visita principal).

## Localizar la cita (dudas)

Candidatas: citas del tenant desde el principio de hoy (zona del taller) por matrícula (normalizada a los dos lados: `vehicle.plate` o `vehiclePlateText`), por solo dígitos y/o por `target` (día → rango de días; hora → «a las 9» admite 09:00 y 21:00). Estados elegibles: `SCHEDULED`/`CONFIRMED`; para `SET_APPOINTMENT_STATUS` con `SCHEDULED` (reactivar), solo `CANCELLED`/`NO_SHOW`. Máximo 10 opciones (si hay más, mensaje para afinar).

| Caso | Resultado |
|---|---|
| Una candidata | `appointment` identificada; sin duda |
| Varias | `NEEDS_INPUT`; `{ field: 'appointmentId', kind: 'MULTIPLE', options: [{ id, label }], message? }` |
| Elegida con `PATCH` entre varias | `{ field: 'appointmentId', kind: 'CHOICE', options, defaultOptionId: elegida }` (se puede cambiar) |
| Sin pistas (ni matrícula, ni día, ni hora, ni OT) | `NEEDS_INPUT`; `{ field: 'appointmentId', kind: 'MISSING', message: 'Indica la matrícula o el día de la cita' }` |
| Ninguna | `BLOCKED`: «No encuentro ninguna cita pendiente de la 1234 BCD» (o «…con la matrícula que acaba en 1234», «…en ese momento») |
| Matrícula con citas, pero no en ese día/hora | `MULTIPLE` con las de la matrícula (aunque sea una) y `message` «No hay ninguna cita de la … en ese momento. Estas son las que tiene». Nunca se elige sola |
| Matrícula sin ninguna cita, pero hay citas ese día/hora | `MULTIPLE` con las de ese día y `message` «No encuentro citas de la … Estas son las de ese momento» |
| Anulada/no presentada (mover, añadir trabajos, asignar) | `BLOCKED`: «La cita está anulada: reactívala antes» |
| Anular/no se presentó sobre una ya anulada | `BLOCKED`: «La cita ya está anulada o marcada como no presentada» |
| Reactivar una activa | `BLOCKED`: «La cita ya está activa» |
| `COMPLETED` (cualquier acción) | `BLOCKED`: «El vehículo ya se ha recibido: gestiónalo desde la orden de trabajo» |
| `contextWorkOrderId` | Si alguna candidata tiene `workOrderId` = esa OT, solo se consideran esas. Sin ninguna otra pista, candidatas = las citas de esa OT («Esta orden no tiene citas pendientes» si no hay) |

## `PATCH /assistant/drafts/:id` (acciones sobre citas)

| Campo | Efecto |
|---|---|
| `appointmentId` (UUID) | Elige la cita entre las candidatas. Se recalculan las candidatas con las pistas de `input` (mismo tenant, mismo estado elegible) y el id debe estar entre ellas: un id de otro tenant, inexistente o que no era elegible (otra matrícula, pasada, recibida, anulada para mover…) → **400** «La cita indicada no es una de las candidatas para esta acción» y no se guarda nada. Con la acción bloqueada o sin pistas no hay candidatas: cualquier id → 400 |
| `slotId`, `startAt` | Solo `RESCHEDULE_APPOINTMENT`; como T-0023 (400 si bloquea, pasó o es de otro tenant; juntos → 400) |
| `mechanicId` (UUID\|null) | `RESCHEDULE_APPOINTMENT` (null = sin mecánico) y `ASSIGN_APPOINTMENT_MECHANIC` (null → 400). Debe ser planificable del tenant, si no 400 |
| `jobs[{name, estimatedMinutes}]` | Solo `ADD_APPOINTMENT_JOBS`: sustituye a los nuevos; no se vuelven a estimar |
| `newStatus` | Solo `SET_APPOINTMENT_STATUS`: `CANCELLED`, `NO_SHOW` o `SCHEDULED` (otro valor → 400, también por validación del DTO). Cambia la elegibilidad (anular ↔ reactivar): se recalculan las candidatas y la cita elegida a mano se descarta si ya no vale. `resolved.statusEdited: true` y se conserva en los `PATCH` siguientes |
| `refreshSlots: true` | Todas: vuelve a resolver contra la agenda actual (tras `FAILED`). En mover pide el primer hueco si no hay `when` |

Al elegir **otra** cita (`appointmentId` distinto del anterior) se descartan el hueco, el mecánico y los minutos ya resueltos.

Cualquier otro campo → 400 «Ese campo no se puede corregir en esta acción» (`CREATE_APPOINTMENT` tampoco admite `appointmentId`). Lo elegido se conserva en los `PATCH` siguientes; si deja de ser candidata (otro usuario la anuló o recibió) se descarta y se vuelve a preguntar.

## Aplicar (`confirm`)

Con el `userId` y el rol del JWT; los servicios de la agenda validan otra vez. Antes de tocar nada se vuelve a leer la cita **del tenant** y se compara con lo resuelto. Idempotente con `result.appointmentId`; si el cambio ya está hecho (respuesta perdida, otro usuario) devuelve el resultado sin repetirlo.

| Acción | Servicio | `result` |
|---|---|---|
| `SET_APPOINTMENT_STATUS` | `AppointmentsService.setStatus` | `{ appointmentId, status }` |
| `RESCHEDULE_APPOINTMENT` | `WorkSlotsService.update(visita principal, { startAt, mechanicId?, bayId? })` (los dos últimos solo si cambian) | `{ appointmentId, workSlotId, startAt }` |
| `ASSIGN_APPOINTMENT_MECHANIC` | `WorkSlotsService.update(visita principal, { mechanicId })` | `{ appointmentId, workSlotId, mechanicId }` |
| `ADD_APPOINTMENT_JOBS` | `AppointmentsService.update(id, { jobs: [existentes con id y sus campos tal como están, nuevos] }, userId)`, sin `slots` | `{ appointmentId, addedJobs, jobCount }` |

### `FAILED` (el borrador sigue `OPEN`, `error` en español; se corrige con `PATCH` `refreshSlots` o `appointmentId`)

| Motivo (`error`) | Cuándo |
|---|---|
| «La cita ya no existe» (404) | Borrada |
| «El vehículo ya se ha recibido: gestiónalo desde la orden de trabajo» | Pasó a `COMPLETED` |
| «La cita se ha movido desde que se dictó: vuelve a resolverla» | `startAt` de la cita distinto del resuelto |
| «La cita ha cambiado de estado desde que se dictó: vuelve a resolverla» | `SET_APPOINTMENT_STATUS`: estado distinto de `previousStatus` (y distinto del pedido) |
| «La cita está anulada: reactívala antes de cambiarla» | Mover, mecánico o trabajos y la anularon |
| «La visita de la cita ha cambiado…» / «…se ha movido desde que se dictó…» | La visita principal ya no es la resuelta (id u hora) |
| «La visita ya ha empezado: gestiónala desde la agenda» | Visita `IN_PROGRESS`/`DONE` |
| «La hora de la cita ya ha pasado: busca otro hueco» | Mover |
| «El hueco ya no es posible: …» / «El hueco se ha ocupado: …» | Mover: bloqueo, o aviso con código no aceptado en `acceptedConflicts` |
| «El mecánico ya no está disponible: vuelve a elegirlo» / «El mecánico ya no está libre a esa hora: …» | Asignar o mover |
| «Los trabajos de la cita han cambiado desde que se dictó: vuelve a resolverla» | Añadir trabajos: los ids actuales no son `existingJobIds` (si los nuevos ya están al final = ya aplicado, no es fallo) |
| Mensaje del servicio de la agenda | Cualquier otra excepción en español; si no, «No se pudo aplicar la acción» |

Un reintento tras `FAILED` nunca duplica: `update` es una sola transacción y la comprobación de `existingJobIds` detecta que ya estaban añadidos.

## «Volver a hablar»

Se conserva la cita elegida (`appointmentEdited`), el hueco y el mecánico si la pista es la misma: misma matrícula, mismo `target` y mismo `status` (otro `target` o `status` = otra acción, no se conserva nada); el hueco solo si el `when` no cambió, el mecánico solo si su pista no cambió. `ADD_APPOINTMENT_JOBS`: los minutos dictados cuentan en la pista.

## Roles y plan

R, AD, A y SA: `TAP`. MECHANIC: `BLOCKED` «Tu rol no gestiona citas». Requiere `voiceAi` y LLM. `capabilities` informa de los cuatro tipos con la misma política que `CREATE_APPOINTMENT` (los appliers están registrados).

## Fuera de alcance

Eliminar citas, partir en otra visita, varias visitas (solo la principal), consultas y recibir el vehículo por voz. Sin endpoint para buscar citas: T-0025 usa `resolved.candidates`.

## Qué se puede corregir con `PATCH` (para los controles de «Has dicho», T-0025)

| Acción | Campos |
|---|---|
| `CREATE_APPOINTMENT` | `vehicleId` / `vehiclePlateText`, `customerContactName`, `customerContactPhone`, `jobs`, `slotId`, `startAt`, `mechanicId`, `refreshSlots`, **`notes`** (nuevo: sustituye a la nota dictada; vacío la borra; `resolved.notesEdited`) |
| `RESCHEDULE_APPOINTMENT` | `appointmentId`, `slotId`, `startAt`, `mechanicId`, `refreshSlots` |
| `SET_APPOINTMENT_STATUS` | `appointmentId`, `newStatus`, `refreshSlots` |
| `ADD_APPOINTMENT_JOBS` | `appointmentId`, `jobs`, `refreshSlots` |
| `ASSIGN_APPOINTMENT_MECHANIC` | `appointmentId`, `mechanicId`, `refreshSlots` |

## Matrícula sin formato español (cita y OT)

Ver `T-0023-backend-cita-voz/contrato.md` §Vehículo. Efecto aquí: las cuatro acciones reciben `plateHint` (normalizada) y, si la matrícula no era española, `input.plateText` con el texto dictado; la búsqueda de la cita compara normalizado a los dos lados, así que «vehículo 7777 AA» localiza una cita guardada con matrícula temporal «7777 AA».
