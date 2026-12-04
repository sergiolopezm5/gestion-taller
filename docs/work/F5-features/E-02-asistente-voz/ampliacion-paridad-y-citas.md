# E-02 · Ampliación: paridad con el modo manual y citas por voz

Origen: revisión de T-0019b por el usuario (2026-12-02). Dos análisis de solo lectura (inventario manual frente a asistente y `feature-analyst` para citas). Decisiones D-139 a D-141. Base para `/nuevo-prompt` de T-0022 a T-0025.

Leyenda: R = `apps/backend/src/assistant/assistant-resolver.service.ts`, A = `assistant-applier.registry.ts`. Las líneas son de la fecha y pueden moverse.

## 1. Paridad con el modo manual (T-0022)

Criterio del usuario (D-139): **se igualan los datos, no los permisos**. Siguen D-092 (aprobación de ADMIN), D-093 (crear OT solo R, A y SA) y D-098 (un borrador = una OT).

### Fallos (no decididos por nadie): corregir
1. **Unidad ignorada en líneas de inventario.** El applier no envía `unit` y `WorkOrderPartsService.create` impone `material.unit` sin convertir: «500 ml» de un material en L se guarda como 500 L. Elegir la unidad dictada en la duda no sirve de nada (A:250-259; `work-order-parts.service.ts:195`). Opciones: convertir la cantidad (ml↔L, g↔kg) o, si no hay conversión, no ofrecer la duda y bloquear con motivo. Tiene que llevar un test que lo reproduzca.
2. **Mano de obra sin tarifa.** La línea queda con `subtotalSnapshot` nulo, es decir, sin importe (A:205-215). Decidir de dónde sale la tarifa: la de la plantilla, la del taller o la que se teclea en la tarjeta.
3. **Matrícula sin 4 dígitos.** No se encuentra aunque el vehículo exista (búsqueda `/\d{4}/`, R:847-851). Pasa con extranjeras, ciclomotores o históricas.
4. **Duda de OT limitada a las 10 más recientes** y sin búsqueda (R:134, 335, 1159-1163; `doubt-picker.tsx`).
5. **Se pierden datos dictados:** la `note` de `ADD_LABOR` (parser :161), `notes` del fichaje y el `serviceTemplateId` de los trabajos de una OT nueva (R:961 frente a A:303).
6. **Material sin trabajo:** si el trabajo es ambiguo, o la OT tiene uno solo y no se dicta, la línea va sin trabajo y sin preguntar (en la MO sí pregunta) (R:714-730).
7. **Labores para ADMIN:** solo se ofrecen las asignadas al autor (R:1229-1230, 1294-1300). Además el spec, en la línea 103, está mal: `startOwn` rechaza a un mecánico en una labor sin asignar.

### Trabas de datos del diseño: se quitan (D-139)
- **Crear OT sin vehículo dado de alta:** con matrícula temporal (`vehiclePlateText`) y contacto temporal, como el formulario manual (`work-orders.service.ts:479-517`, `create-work-order-form.tsx`). Deja de existir el bloqueo «Da de alta el vehículo primero».
- **Crear OT sin trabajos**, con el «Servicio» de 0 minutos que crea el backend.
- **Elegir vehículo de una lista** cuando no se dicta matrícula.
- **Criterio de «OT abierta»** igual que en el manual: el backend solo bloquea si `invoicedAt` está relleno, y el modal de fichar oculta DONE y CANCELLED pero muestra DELIVERED. Hay que decidir un criterio único y documentarlo.
- **Trabajos en cualquier estado** como destino de la MO y el material, igual que el manual (valorar que sea solo con aviso).
- Menores: cantidad sin máximo práctico (hoy 9.999) y `laborId` en el material.

### Se quedan (permisos)
D-092, D-093, D-098, D-103 (minutos a `billedMinutes`, MO asignada al mecánico autor), fichar solo a uno mismo, y la plantilla completa (`from-template`) fuera.

## 2. Citas por voz (T-0023 a T-0025)

Decisión D-140, que cambia D-087: las citas entran en la v1. Sin eliminar.

### Acciones
Todas necesitan `voiceAi`. Una cita por borrador, y la acción de cita va sola.

| `type` | Ejemplo | Se aplica con |
|---|---|---|
| `CREATE_APPOINTMENT` | «Cita para la 1234 BCD el jueves a las 10, cambio de aceite, a nombre de Luis, teléfono 600…» / «…en el primer hueco» / «…el viernes por la mañana» | `AppointmentsService.create` (`slots[0]`) |
| `RESCHEDULE_APPOINTMENT` | «Pasa la cita de la 1234 BCD al lunes a las 9» | `WorkSlotsService.update` (`startAt`) |
| `SET_APPOINTMENT_STATUS` | «Anula la cita de mañana de la 1234 BCD» / «no se presentó» / «reactívala» | `AppointmentsService.setStatus` (`CANCELLED`, `NO_SHOW`, `SCHEDULED`) |
| `ADD_APPOINTMENT_JOBS` | «Añade a la cita de la 1234 BCD revisar frenos, media hora» | `AppointmentsService.update` (`jobs`: los que ya tiene con `id` y los nuevos) |
| `ASSIGN_APPOINTMENT_MECHANIC` | «La cita de la 1234 BCD, que la haga Juan» | `WorkSlotsService.update` (`mechanicId`) |

**Roles (D-140):** como la agenda. R, AD, A y SA confirman con un toque. MECHANIC ve la acción bloqueada con «Tu rol no gestiona citas». No se cambia ningún endpoint.

**Paridad con la agenda manual:** matrícula y contacto temporales; cliente y vehículo heredados si la matrícula existe; aviso (no bloqueo) si falta contacto; hora que choca = aviso (`checkPlacements`) y se puede confirmar igual; cita de continuación con `workOrderId` si se dicta desde la ficha de OT; minutos dictados o de la plantilla, y si no hay, duda.

**Fuera de v1:** eliminar (es irreversible y «Anular» cubre el caso), partir en otra visita, citas con varias visitas (se mueve o asigna solo la principal, con aviso), consultas («¿qué tengo el jueves?») y recibir el vehículo por voz (D-141; mientras tanto, aviso «Tiene cita hoy: recíbela desde la agenda» al crear una OT).

### Mejor hueco
Ya existe: `CapacityService.suggest(tenantId, { durationMinutes, fromDate, horizonDays, mechanicId, requiresBay, preference, limit })` (`apps/backend/src/capacity/capacity.service.ts:705`) y `checkPlacements`. Se pide con `limit: 3`:
- «primer hueco»: desde hoy, a 21 días;
- «el jueves»: ese día; si no cabe, 3 huecos desde ese día con el aviso «El jueves no cabe»;
- «la semana que viene»: de lunes a domingo;
- «por la mañana» o «por la tarde»: `preference`;
- «con Juan»: `mechanicId`.

Tarjeta: 3 opciones con la primera preseleccionada (acción `READY`) más «Otra hora» (D-141). Hace falta un tipo de duda con valor por defecto. Id sintético `startAt|mechanicId|bayId`, verificado contra el tenant. Al aplicar se repite la comprobación: si el hueco se ha ocupado, `FAILED` y se vuelve a buscar.

### Esquema del LLM, fechas y privacidad
- Tipos nuevos en la lista cerrada (`schemaVersion` 1, aditivo). `when = { mode: EXACT|FIRST_FREE|ON_DAY, day: { kind: TODAY|TOMORROW|DAY_AFTER|WEEKDAY|DATE|NEXT_WEEK, weekday, date "DD-MM" }, time "HH:MM", partOfDay AM|PM|ANY }`. Las acciones sobre una cita existente llevan `target { day, time }` más `plate`.
- **El LLM nunca calcula fechas absolutas ni recibe «hoy»** (D-141). Nuevo `lib/spoken-date.ts` determinista con tests, con `TenantSettings.timeZone` y los helpers de capacidad (`todayInZone`, `zonedToUtc`). Reglas:
  - un día de la semana es la próxima vez que llega, sin contar hoy;
  - «a las 4» sin más: la tarde si la mañana cae fuera de horario, y duda si caben las dos;
  - una hora en el pasado: duda;
  - una fecha sin año: la próxima vez que llega.
- Tokenización (D-097, D-141):
  - `replaceSpokenPhones` para los teléfonos dichos con palabras;
  - heurística «a nombre de / para / cliente X» → `[NOMBRE_n]`, que se reinyecta. El riesgo que quede se documenta y se añade una línea al aviso de privacidad;
  - `mechanicHint` se resuelve en local contra los mecánicos del taller.
- Cita existente: candidatas `SCHEDULED` o `CONFIRMED` desde hoy (y `CANCELLED` o `NO_SHOW` para reactivar), por matrícula (los dos lados normalizados) o por día y hora. Una → esa; varias → duda; ninguna → bloqueada.
- El modelo de amenazas tiene que admitir «modificar y anular citas», siempre con confirmación y nunca borrar.

## 3. Partición propuesta

| Tarea | Tamaño | Entrega | Depende de |
|---|---|---|---|
| T-0022 · Paridad del asistente con el modo manual (back y front) | M | Fallos 1-7 (el de unidades primero, con test) y trabas de datos de §1 | T-0019b |
| T-0023 · Backend: crear cita por voz | M | Parser y prompt de `CREATE_APPOINTMENT`, `spoken-date`, teléfonos y `[NOMBRE_n]`, resolver (vehículo o temporal, contacto, minutos, `suggest`/`checkPlacements`), applier, política, capacidades, ~12 frases | T-0018b, T-0022 |
| T-0024 · Backend: acciones sobre citas existentes | M | Resolver la cita; `RESCHEDULE`, `SET_STATUS`, `ADD_JOBS`, `ASSIGN_MECHANIC`; duda con valor por defecto; volver a hablar; ~12 frases | T-0023 |
| T-0025 · Frontend: tarjetas de cita | M | Tarjeta de crear (trabajos, temporal o vehículo, huecos, «Otra hora», mecánico) y las de mover, estado, trabajos y mecánico; invalidar agenda y capacidad; «Ver en la agenda» | T-0024 |
| T-0020 · Seguridad y regresión | S→M | Pasa al final y lo cubre todo (D-141): tokenización de nombres y teléfonos, roles, aislamiento de `appointmentId`, frases de citas | T-0025 |

### Aparte (fuera de la épica)
- **T-0026 · Bug: RECEPTIONIST y ADMINISTRATION no pueden leer clientes ni vehículos.** `GET /customers` y `GET /vehicles` son solo A y M, pero el formulario manual de citas (`schedule-page.tsx:131-132`) los usa. Para R y AD fallan y solo les quedan los datos temporales. Revisar con `security`.
