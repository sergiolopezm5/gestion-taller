# T-0023 · Contrato de `CREATE_APPOINTMENT` (para T-0024 y T-0025)

> Fijado en el plan de T-0023 (2026-12-02) y ajustado al implementar los puntos B y C (2026-12-03; los ajustes están marcados con «implementación»). Si cambia, se corrige aquí y en `spec.md`.

## Decisiones del usuario (2026-12-02)

1. **Duración** = suma de los minutos de los trabajos, en un solo slot principal. Minutos por trabajo: dictados → `EstimationsService.estimate` (el mismo de la agenda manual: histórico, IA con marca/modelo/año del vehículo, plantilla) → si no hay nada, duda `MISSING`. Se guarda `estimateId`/`estimateSource`/`estimateConfidence` en el trabajo, como la agenda manual.
2. **Fuera de horario o día cerrado = bloqueo** (más estricto que la agenda manual). Códigos de `checkPlacements` que bloquean: `SHOP_CLOSED`, `OUTSIDE_HOURS`, `SPANS_DAYS`. El resto (`MECHANIC_BUSY`, `BAY_BUSY`, `CAPACITY_FULL`, `NO_BAY_FREE`, `MECHANIC_ABSENT`, y `CROSSES_BREAK` informativo) son avisos y se puede confirmar.
   - Hora dictada bloqueada → la acción queda `NEEDS_INPUT` (no `BLOCKED` terminal) con el motivo en `warnings` y 3 huecos de ese día o siguientes como opciones, **sin** preselección.
   - «Otra hora» bloqueada en `PATCH` → 400 con el motivo.
   - Al aplicar, si el hueco ya bloquea o se ha ocupado → `FAILED` con el motivo.
3. **Contacto dictado en `CREATE_WORK_ORDER`**: entra en T-0023.

## Salida del LLM (esquema v1, aditivo)

```json
{ "type": "CREATE_APPOINTMENT",
  "jobs": [{ "name": "cambio de aceite", "minutes": 30 }],
  "when": { "mode": "EXACT|FIRST_FREE|ON_DAY",
            "day": { "kind": "TODAY|TOMORROW|DAY_AFTER|WEEKDAY|DATE|NEXT_WEEK", "weekday": 1-7, "date": "DD-MM" },
            "time": "HH:MM", "partOfDay": "AM|PM|ANY" },
  "contact": { "name": "[NOMBRE_1]", "phone": "[TELEFONO_1]" },
  "mechanicHint": "Juan",
  "note": "..." }
```

- `plate` va en la raíz de la salida, como en el resto de acciones (implementación: el esquema de arriba lo mostraba dentro de la acción por error).
- Va sola en su borrador (D-098); una por borrador; ≤ 10 trabajos. ISO, epoch, años o campos desconocidos en `when` se descartan.
- `contact` solo vale si trae marcadores emitidos por el backend (`[NOMBRE_n]`, `[TELEFONO_n]`) o un texto corto (nombre) / algo con forma de teléfono; un marcador desconocido o un teléfono que no lo parece se descarta. Sin `when` coherente la acción se conserva con `when: null` y la resolución pregunta cuándo (implementación).
- `weekday`: 1 = lunes … 7 = domingo. `date` sin año.
- `CREATE_WORK_ORDER` acepta también `contact { name?, phone? }`.

## Acción guardada

`input`: `{ jobs, when, plateHint, digitsHint, contact, mechanicHint, note }` (textos ya reinyectados).

`resolved`:

| Campo | Tipo | Nota |
|---|---|---|
| `vehicleId`, `vehicleLabel`, `customerId` | string | Vehículo del taller (hereda cliente) |
| `vehiclePlateText` | string | Matrícula temporal (excluye `vehicleId`) |
| `customerContactName`, `customerContactPhone` | string | Contacto temporal (solo sin vehículo) |
| `jobs` | `{ name, minutes: number\|null, source: 'DICTATED'\|'HISTORY'\|'AI'\|'TEMPLATE'\|null, estimateId?, confidence?, requiresBay }[]` | `minutes: null` = duda `MISSING`. Los dictados llevan `requiresBay` por la regla de palabras del estimador |
| `durationMinutes` | number | Suma de `jobs[].minutes` |
| `mechanicId`, `mechanicLabel` | string \| null | Del `mechanicHint` o del `PATCH` |
| `slot` | `{ id, startAt, endAt, mechanicId, bayId, label }` \| null | Hueco elegido (ISO UTC); `mechanicId`/`bayId` son los **asignados** (pueden venir de la capacidad aunque no se pidiera mecánico) |
| `slotSource` | `'EXACT'\|'SUGGESTED'\|'CUSTOM'` \| null | Dictado, propuesto u «Otra hora» |
| `acceptedConflicts` | `string[]` | Códigos de `checkPlacements` que ya eran avisos al elegir el hueco (implementación). Al aplicar, un aviso con otro código = el hueco cambió → `FAILED` |
| `mechanicId`, `mechanicEdited` | | `mechanicId` es el **pedido** (pista o `PATCH`); `mechanicEdited: true` = lo fijó el cliente (también `null`) y manda sobre la pista |
| `jobsEdited`, `contactEdited` | boolean | El cliente corrigió trabajos o contacto: lo corregido manda sobre lo dictado (y un contacto borrado no reaparece) |
| `when` | `{ mode, date, time, partOfDay }` | Pista resuelta (para «Volver a hablar») |
| `workOrderId` | string | Cita de continuación (`contextWorkOrderId`) |
| `notes` | string | |

`mechanicHint` se resuelve en local contra los **mecánicos planificables** del taller (`User.isSchedulable`, la misma lista de la agenda y de `suggest`; `User` no tiene «activo») y no sale del backend (implementación: el contrato decía «usuarios MECHANIC»).

Id sintético de hueco: `` `${startAtISO}|${mechanicId ?? ''}|${bayId ?? ''}` ``. Se verifica contra el tenant (mecánico y elevador existen y están activos) y con `checkPlacements` al corregir y al aplicar.

## Duda con valor por defecto

```ts
type AssistantDoubtKind = 'MULTIPLE' | 'MISSING' | 'CHOICE';
interface AssistantDoubt { field: string; kind; options?; defaultOptionId?: string; message?: string }
```

- `kind: 'CHOICE'` **no** impide `READY`: la opción por defecto ya está en `resolved.slot`. El cliente puede cambiarla.
- Huecos: `{ field: 'slot', kind: 'CHOICE', options: [3 huecos], defaultOptionId: options[0].id }`.
- Sin huecos (nada en 21 días, hora pasada, fuera de horario): `{ field: 'slot', kind: 'MULTIPLE' | 'MISSING', message }` → `NEEDS_INPUT`.
- Hueco bloqueado, hora de varias interpretaciones o hueco conservado: `EXACT` bloqueado → `MULTIPLE` con 3 huecos y **sin** `defaultOptionId`, motivo en `warnings`; «a las 9» ambiguo → `MULTIPLE` con las dos horas (solo las que caben); hora pasada o día ambiguo → `MISSING` con `message`.
- Mecánico ambiguo: `{ field: 'mechanicId', kind: 'MULTIPLE', options }`.

## `PATCH /assistant/drafts/:id` (`resolved` de `CREATE_APPOINTMENT`)

| Campo | Efecto |
|---|---|
| `slotId` | Elige una opción (id sintético). Verificado contra el tenant y `checkPlacements` |
| `startAt` | «Otra hora» (ISO). No en el pasado; bloqueos → 400; avisos → `warnings` |
| `mechanicId` | Mecánico del tenant; `null` = sin mecánico. Vuelve a comprobar el hueco |
| `refreshSlots: true` | Vuelve a pedir 3 huecos (tras `FAILED` por hueco ocupado: la acción vuelve a `READY`/`NEEDS_INPUT`; `update` ya permite corregir acciones `FAILED`, no hace falta nada más). Sin `when` coherente pide el primer hueco |
| `vehicleId`, `vehiclePlateText`, `customerContactName`, `customerContactPhone`, `jobs[{name, estimatedMinutes}]` | Como `CREATE_WORK_ORDER`; cambiar trabajos recalcula la duración y los huecos |

Detalles (implementación):
- `slotId` y `startAt` a la vez → 400. Un `slotId` mal formado, con mecánico o elevador que no existen **en el tenant**, en el pasado o bloqueado → 400 y no se guarda nada. `startAt` (CUSTOM) no lleva elevador; el mecánico es el pedido.
- Un hueco ya elegido se vuelve a comprobar en cada `PATCH`; si ya no vale (pasó, taller cerrado…) **no** da 400: se descarta y se recalcula desde el `when`. Cambiar `jobs` o `mechanicId` recalcula (un hueco CUSTOM conserva su hora).
- Elegir de la lista (`slotId`) devuelve la duda `CHOICE` con las alternativas recalculadas y `defaultOptionId` = el elegido.
- Los minutos ya estimados no se vuelven a estimar al corregir otra cosa; si cambia el vehículo se vuelven a estimar los que no eran dictados. (El estimador guarda una fila `JobEstimate` por llamada, como la agenda manual.)

## Aplicar

`AppointmentsService.create(tenantId, userId del JWT, { jobs, startAt, slots: [{ startAt, durationMinutes, mechanicId, bayId, requiresBay }], vehicleId | vehiclePlateText, contacto, workOrderId?, notes })`. Antes, `checkPlacements` otra vez: bloqueo u ocupado → `FAILED` con motivo. Idempotente con `result.appointmentId` (`{ appointmentId, startAt }`). Criterio: bloqueo → `El hueco ya no es posible: …`; aviso con código no aceptado en `acceptedConflicts` → `El hueco se ha ocupado: …`; hora ya pasada → `La hora de la cita ya ha pasado…`. Los avisos ya aceptados no frenan. Con vehículo del taller, el cliente se lee otra vez del tenant (y la agenda valida OT y recursos). Cada trabajo se guarda con `estimateSource` (`MANUAL` si fue dictado) y `estimateId`/`estimateConfidence` si vienen del estimador, para que se enlacen como en la agenda manual. OT cerrada (facturada, anulada o entregada) → bloqueada en la resolución con el mismo motivo que `create`.

## Roles y plan

R, AD, A y SA: `TAP`. MECHANIC: `BLOCKED` «Tu rol no gestiona citas». Requiere `voiceAi` y LLM configurado.

## Notas de implementación

- Código: `assistant-appointment.resolver.ts` (resolución y `PATCH`), `assistant-appointment.applier.ts` (se registra solo en el registro de appliers), `assistant-owner.resolver.ts` (vehículo y contacto, compartido con crear OT), `lib/appointment-slots.ts` (id sintético, bloqueos, mecánico, etiquetas) y `lib/spoken-date.ts` (fechas).
- `AssistantResolverService` delega en el resolutor de citas con `useAppointments` (sin dependencias circulares y sin cambiar su constructor).
- `CREATE_WORK_ORDER` también acepta `contact`; sigue valiendo solo sin vehículo y el `PATCH` manda.
- Deuda para T-0026: `GET /assistant/lookup/vehicles` solo admite ADMIN y RECEPTIONIST, así que ADMINISTRATION (que sí puede dictar citas) no puede usar el buscador de la duda de vehículo.

## Vehículo: matrícula sin formato español (cambio de T-0024, 2026-12-03)

La agenda manual acepta cualquier texto como matrícula temporal; el asistente también.
- **Detección local antes del LLM** (`findNonStandardPlates`, `lib/spoken-plate.ts`): se reconoce una matrícula escrita sin formato español cuando la precede un disparador y se tokeniza como `[MATRICULA_n]` (no llega al LLM).
  - Disparadores fuertes: «matrícula», «vehículo», «coche», «furgoneta», «furgón», «moto», «camión», «turismo» (admiten «es», «de», «del», «con» detrás). Pide ≥ 3 cifras.
  - Disparadores débiles: «la», «el». Piden ≥ 4 cifras.
  - Forma: de 1 a 3 grupos alfanuméricos **en mayúsculas** separados por espacio o guion; 4 a 10 caracteres, cifras y letras mezcladas, ≤ 6 cifras.
  - Aceptadas: «vehículo 7777 AA», «coche AB 123 CD», «la matrícula es 7777-AA», «matrícula 12345 XY9», «matrícula 7777AA». Si hay cola en mayúsculas («7777 AA CAMBIO») se recorta.
  - Rechazadas: horas («a las 9», «10:30»), teléfonos, minutos («30 minutos»), cantidades («2 litros», «15 KG»), fechas («el 15»), OT («OT-1234», «la OT 1234 AB»), siglas (AM, PM, KM, ITV…), viscosidades («el 5W30»), motores («el 206 HDI»), minúsculas («la 7777 aa»), sin disparador y las españolas completas (las trata el tokenizador de siempre).
- Si el LLM no devuelve el marcador y hay una sola detectada, se usa la local. `input.plateText` lleva el texto dictado («7777 AA») y `plateHint` la normalizada.
- **Resolución** (`resolveOwner`, compartido por `CREATE_APPOINTMENT` y `CREATE_WORK_ORDER`): si coincide con un vehículo del taller, ese vehículo; si no, `vehiclePlateText` = el texto dictado y los avisos «La matrícula X no está dada de alta…» y, si no tiene formato `1234BCD` o `M1234AB`, «La matrícula X no tiene el formato habitual: compruébala». Sin matrícula, la duda `vehicleId MISSING` se mantiene. El contacto solo avisa.
- `CREATE_APPOINTMENT` admite ahora también `PATCH notes` (vacío la borra).
