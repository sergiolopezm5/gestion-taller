# T-0025 · Log

## 2026-12-03 · Sesión 1 (`/ejecutar`)

Rama `feat/T-0025-frontend-tarjetas-cita` desde `dev`.

### Decisiones abiertas del prompt (respuestas del usuario)

1. **Controles bajo «Has dicho»:** resumen de una línea por dato; lo pendiente o con aviso, abierto como control; lo resuelto, plegado tras «Editar datos» en cada tarjeta (un toque lo abre). Mismo patrón en todas las tarjetas.
2. **Selector de mecánico:** `GET /capacity/resources` tal cual, con `useCapacityResources()` de `features/planning/hooks/use-planning.ts`; el hook vive en el selector, que solo se monta en tarjetas de cita.
3. **Pruebas manuales:** con clave de IA real en local.
4. **Puntos de control:** se para con el usuario solo en A (tabla de auditoría) y al final; B y C los revisa el orquestador.

### Punto A

Hecho en `apps/frontend/src/features/assistant/`: `model/types.ts` (5 tipos de cita, `CHOICE` con `defaultOptionId` y `message`, `AppointmentRef`, `AppointmentStatus`, `ResolvedPatch` con `slotId`, `startAt`, `mechanicId: string | null`, `refreshSlots`, `appointmentId`, `newStatus`), `lib/draft-rules.ts` (`ACTION_TYPES`, `isAppointmentAction`, `TYPE_LABELS`, `DOUBT_LABELS` `slot`/`mechanicId`/`appointmentId`, `canConfirm` documentado sin cambio de comportamiento) y `hooks/use-assistant.ts` (`invalidateAfterApply` llama a `invalidatePlanning()` e invalida los prefijos `schedule-slots` y `schedule-availability` si hay alguna acción de cita; `query-keys.ts` no tiene clave de prefijo, se usa el array como hace `invalidatePlanning`). `pnpm build` en verde; `pnpm lint`: 15 errores previos, ninguno en la feature.

Auditoría de las diez acciones. «Admite» = campos que acepta `PATCH /assistant/drafts/:id` (`ResolvedPatchDto` + `assertPatchFields`/`correct*` en `assistant-resolver.service.ts` y `assistant-appointment.resolver.ts`). Todas aceptan además la validación del DTO (límites en el cliente ya alineados para las cinco existentes).

| Acción | Campos que admite el PATCH | Control actual | Hueco a rellenar (D-161) |
|---|---|---|---|
| CLOCK_START | `workOrderId`, `workOrderServiceId`, `workOrderServiceLaborId`, `notes` (≤300) | `notes` con `CommitInput`; OT, trabajo y labor solo como `DoubtPicker` cuando hay duda (OT con buscador) | Cambiar OT, trabajo y labor ya resueltos (hoy solo se ven como texto); no hay «Editar datos» |
| CLOCK_STOP | `timeEntryId` | Solo `DoubtPicker` si hay varios fichajes abiertos | Cambiar el fichaje elegido (resumen del fichaje con OT y trabajo + selector de los abiertos si hay opciones). No admite notas: bien que no haya |
| ADD_LABOR | `workOrderId`, `serviceId`, `newServiceName`, `minutes` (1-2400), `rateSnapshot` (`^\d{1,4}(\.\d{1,2})?$` o null), `note` (≤120) | Minutos (`MinutesField`), tarifa y nota siempre editables; `newServiceName` editable si existe; OT y trabajo solo por duda | Cambiar OT y trabajo resueltos (selector de trabajos de la OT con «Nuevo trabajo»); crear trabajo nuevo cuando no hay duda con opciones (ver problema 3) |
| ADD_MATERIAL | `workOrderId`, `serviceId` (UUID o `'none'`), `inventoryItemId`, `isPlaceholder`, `placeholderLabel`, `quantity` (0,001-9999), `unit` (solo placeholder) | Cantidad siempre; unidad y nombre si es placeholder; «¿Qué material es?» sin artículo; OT, trabajo y artículo solo por duda | Cambiar OT, trabajo (incl. «Sin trabajo concreto») y artículo ya resueltos; buscar otro artículo del inventario (falta endpoint, ver backend); pasar de artículo a «pendiente de pedir» y al revés |
| CREATE_WORK_ORDER | `vehicleId` / `vehiclePlateText` (no juntos), `customerContactName`, `customerContactPhone`, `jobs` (0-10) | Vehículo (`VehicleChooser`, «Cambiar vehículo»), matrícula temporal, contacto (solo con matrícula temporal), `JobsEditor`. `notes` solo lectura (el backend no la admite aquí: correcto) | Contacto también sin vehículo ni matrícula aún; resumen + «Editar datos» (patrón decidido) |
| CREATE_APPOINTMENT | `vehicleId` / `vehiclePlateText`, `customerContactName`, `customerContactPhone`, `jobs`, `slotId`, `startAt`, `mechanicId` (null = sin), `refreshSlots`, `notes` | Ninguno: cae en `GenericActionCard` («Lista») | Todo: vehículo, contacto, trabajos, hueco (`CHOICE`, «Otra hora»), mecánico, notas, «Buscar de nuevo» |
| RESCHEDULE_APPOINTMENT | `appointmentId`, `slotId`, `startAt`, `mechanicId` (null = sin), `refreshSlots` | Ninguno (genérica) | Cita (lista de candidatas), hueco, «Otra hora», mecánico, «Buscar de nuevo» |
| SET_APPOINTMENT_STATUS | `appointmentId`, `newStatus` (`CANCELLED`/`NO_SHOW`/`SCHEDULED`), `refreshSlots` | Ninguno (genérica) | Cita (candidatas) y selector de estado |
| ADD_APPOINTMENT_JOBS | `appointmentId`, `jobs` (sustituye a los nuevos), `refreshSlots` | Ninguno (genérica) | Cita (candidatas), trabajos nuevos con nombre y minutos (duda `jobs[i].estimatedMinutes`) |
| ASSIGN_APPOINTMENT_MECHANIC | `appointmentId`, `mechanicId` (obligatorio; null → 400), `refreshSlots` | Ninguno (genérica) | Cita (candidatas) y selector de mecánico |

Problemas encontrados:

1. **`doubtPatch` ignora en silencio los campos de cita**: `DOUBT_STRING_FIELDS` no incluye `appointmentId` ni `mechanicId`, y la duda de hueco se llama `slot` pero el campo del PATCH es `slotId`. Aunque `DoubtPicker` pintase estas opciones, elegir una no mandaría nada. Hay que mapear `slot` → `slotId` y añadir `appointmentId` y `mechanicId` (Punto B).
2. **Dudas sin control (`doubt-picker.tsx`)**: con `options` vacías y sin buscador, cae en «Falta indicar X. Usa «Volver a hablar»». Casos reales del backend: `inventoryItemId` `MISSING` sin opciones (la tarjeta de material lo cubre con «¿Qué material es?» → placeholder, pero no deja buscar en el inventario), `slot`/`appointmentId`/`mechanicId` `MISSING` o `MULTIPLE` con solo `message` (no se muestra el `message` en ningún sitio), `vehicleId` `MISSING` (cubierto por `VehicleChooser`), `jobs[i].estimatedMinutes` `MISSING` (cubierto por `JobsEditor` en crear OT; falta en añadir trabajos). Además `DoubtPicker` ignora `kind: 'CHOICE'`, `defaultOptionId` y `message`.
3. **ADD_LABOR sin control cuando no hay trabajos en la OT y no se dictó nombre** (`serviceId` `MISSING` con `options: []`): `LaborActionCard` solo pinta el selector si hay opciones y `newServiceName` solo si ya viene resuelto, así que no hay dónde escribir el nombre del trabajo nuevo.
4. **Datos ya resueltos que no se pueden cambiar** (OT, trabajo, labor, fichaje, artículo): el backend sí los admite y el frontend los muestra solo como texto; solo se corrigen cuando hay duda.
5. **Controles que el backend rechazaría**: ninguno detectado en las cinco tarjetas actuales (`notes` solo en CLOCK_START, `unit` solo en placeholder, `rateSnapshot` con el mismo formato). A vigilar en las nuevas: `slotId` y `startAt` juntos (400), `vehicleId` y `vehiclePlateText` juntos (400), `mechanicId: null` en asignar (400), `newStatus: 'COMPLETED'`/`'CONFIRMED'` (400), `notes` en CREATE_WORK_ORDER (400), contacto con vehículo del taller (el backend lo ignora).
6. **Campos que la IA rellena y no se ven**: en cita, todo (la genérica solo dice «Lista»); en crear OT, el contacto dictado solo se ve si hay matrícula temporal; en fichaje, el trabajo y la labor resueltos solo salen como texto.
7. **`ActionCardShell`/`GenericActionCard`**: los tipos de cita hoy muestran «Lista» aunque haya `warnings` o `blockedReason` de cita; `FAILED` de cita se ve sin «Buscar de nuevo».

Backend: no falta nada para las tarjetas de cita (los contratos T-0023/T-0024 cubren el PATCH). Anotado para tarea aparte, sin tocarlo: **no hay búsqueda de artículos del inventario** (`/assistant/lookup` solo sirve `work-orders` y `vehicles`), así que en material solo se puede elegir entre las opciones de la duda o dejar «pendiente de pedir»; y `GET /assistant/lookup/vehicles` sigue sin admitir ADMINISTRATION (T-0026).

Alcance de D-161 decidido por el usuario tras la auditoría (2026-12-03):

5. **Datos ya resueltos de fichaje, MO y material:** la OT se cambia con el buscador existente (`/assistant/lookup/work-orders`); el trabajo y la labor, desde el detalle de la OT (`GET /work-orders/:id`, cualquier rol); el fichaje que se para, solo entre las opciones que dé el backend.
6. **Artículo del inventario en material:** `GET /inventory/search` solo para ADMIN y MECHANIC (los roles que lo admiten); RECEPTIONIST y ADMINISTRATION ven solo «pendiente de pedir». Se propone una tarea de backend con un `lookup` de artículos propio del asistente.

### Punto B

Hecho en `apps/frontend/src/features/assistant/`:
- `lib/appointment-edits.ts` (lógica pura): lectura de `resolved` de cita (`slot`, `appointment`, `candidates`, `visit`, `visitCount`, mecánico, trabajos, notas), «Otra hora» (`validateOtherTime`: día y hora, cuartos de hora, no pasada; `zonedToUtcIso`, `isoToZoned`, `formatZonedWhen` con `Intl` y la zona `CapacityResources.timeZone`), builders de PATCH que solo mandan lo cambiado (`slotPatch`, `startAtPatch`, `mechanicPatch` sin `null` en asignar, `appointmentPatch`, `appointmentJobsPatch`, `appointmentNotesPatch`, `REFRESH_PATCH`) y textos. `draft-edits.ts`: `doubtPatch` mapea `slot` → `slotId` y admite `appointmentId` y `mechanicId`; `validateJobs` acepta un mínimo.
- Piezas: `choice-list`, `edit-details` (resumen de una línea + «Editar datos», abierto si hay algo pendiente), `slot-picker`, `mechanic-select`, `appointment-candidates`, `contact-fields` (extraído de crear OT, que ya lo usa), `refresh-button` («Buscar de nuevo»).
- Tarjetas: `create-appointment-action-card`, `reschedule-appointment-action-card`, `assign-mechanic-action-card`, registradas en `action-list.tsx`. `ActionCardShell` enseña «Ver en la agenda» (`/schedule`) al aplicarse una acción de cita. `JobsEditor` con `minJobs` (1 en citas) y `VehicleChooser` con ayuda propia y aviso si el rol no puede buscar.
- Error de «Otra hora»: `useDraftEditor.run`/`patch` aceptan `onInlineError`; un 400 va ahí y no al error general (409 y 404 no cambian). `PatchHandler` (en `types.ts`) = `onPatch` con un tercer argumento opcional; el flujo del panel y el detalle de la bandeja lo pasan tal cual.
- Zona horaria: se toma de `useCapacityResources().data.timeZone` (la del taller); se calcula el desfase con `Intl.DateTimeFormat.formatToParts` en dos pasadas y se comprueba la ida y vuelta; una hora inexistente (salto de primavera) da error al usuario.
- Pendiente para C: tarjetas de estado y de añadir trabajos (siguen en la genérica), revisión D-161 de las existentes.

### Punto C

Hecho en `apps/frontend/src/features/assistant/` (y `canSearchInventory` en `features/auth/lib/permissions.ts`):
- Tarjetas nuevas: `appointment-status-action-card` (frase explícita con matrícula y hora en la zona del taller, selector Anular / No se presentó / Reactivar, estilo destructivo en anular y «no se presentó») y `add-appointment-jobs-action-card` (cita + `JobsEditor` con `minJobs` 1; el minuto que falta es un campo abierto). La genérica queda solo para tipos desconocidos.
- Pie: el botón principal sale con variante `destructive` cuando lo único aplicable es anular o «no se presentó» (`isDestructiveOnly`); textos «Confirmar» y «Aplicando…» sin cambios; el motivo de MECHANIC sale de `blockedReason` (`BlockedNotice`).
- `DoubtPicker`: sin «Usa Volver a hablar»; muestra el `message` del backend, marca la opción de una `CHOICE`, y si no hay opciones ni buscador, `message` + «Corrígelo con «Corregir texto» o «Volver a hablar».». Mismo texto para `appointmentId` `MISSING` sin opciones.
- Fichaje, mano de obra, material y crear OT con resumen + «Editar datos» (abierto si hay duda o falta algo). Piezas: `job-select`, `clock-target-select`, `material-chooser`, `hooks/use-work-order-targets.ts`, `hooks/use-inventory-search.ts`, `lib/target-edits.ts`.
- `lib/privacy.ts` (lo usan el panel y Ajustes): añade lo del nombre del cliente.

Qué hace el backend al cambiar la OT (`assistant-resolver.service.ts`): en fichaje descarta trabajo y labor y los vuelve a elegir (duda si hay varios); en mano de obra descarta `serviceId` y `newServiceName`; en material descarta `serviceId`. Por eso al cambiar de OT el cliente manda solo `workOrderId`. Cambiar de trabajo en fichaje descarta la labor (se vuelve a elegir sola). `CLOCK_STOP` nunca tiene dudas: toma el fichaje en marcha del usuario.

Endpoints que usa el frontend (nuevos en el asistente): `GET /work-orders/:id/services` y `GET /work-orders/:id/labors` (ADMIN, MECHANIC, RECEPTIONIST, ADMINISTRATION; los de la ficha de la OT, misma caché), `GET /inventory/search` (solo ADMIN y MECHANIC; SUPERADMIN implica ADMIN), `GET /capacity/resources` (punto B).

Auditoría: control final por acción.

| Acción | Control final |
|---|---|
| CLOCK_START | Resumen; en «Editar datos»: OT (buscador), trabajo y labor (de la OT; un mecánico solo ve sus labores) y notas. Dudas con `DoubtPicker` |
| CLOCK_STOP | Resumen del fichaje en marcha. Sin controles: el backend lo toma solo y nunca da dudas |
| ADD_LABOR | Resumen; OT (buscador), trabajo de la OT o «Nuevo trabajo…» con nombre, tiempo, tarifa y nota. Abierto si falta trabajo, tiempo o tarifa |
| ADD_MATERIAL | Resumen; OT, trabajo o «Sin trabajo concreto», artículo (buscador de inventario para ADMIN, SUPERADMIN y MECHANIC; todos pueden escribir «pendiente de pedir»), cantidad y unidad |
| CREATE_WORK_ORDER | Resumen; vehículo, matrícula temporal, contacto (siempre que no haya vehículo del taller), trabajos |
| CREATE_APPOINTMENT | Hueco a la vista + «Otra hora»; resumen y vehículo, contacto, trabajos, mecánico y notas (punto B) |
| RESCHEDULE_APPOINTMENT | Cita, hora actual, hueco, «Otra hora», mecánico (punto B) |
| SET_APPOINTMENT_STATUS | Frase explícita, cita (candidatas) y selector de estado |
| ADD_APPOINTMENT_JOBS | Cita (candidatas) y trabajos nuevos con nombre y minutos |
| ASSIGN_APPOINTMENT_MECHANIC | Cita (candidatas) y mecánico obligatorio (punto B) |

Pendiente: (1) tarea de backend: buscador de citas para el asistente (`appointmentId` `MISSING` sin opciones solo puede corregirse con «Corregir texto» o «Volver a hablar»); (2) el botón «Aprobar» del detalle de la bandeja no usa variante destructiva; (3) falta probar en navegador con IA real (móvil y escritorio) y `node scripts/docs/generate.mjs`, fila F-VOICE, `architecture/frontend.md` y changelog en el cierre; (4) los selectores de trabajo y labor no filtran por estado en mano de obra y material (el backend acepta cualquiera), sí en fichaje (sin terminados ni cancelados).

Correcciones tras QA (punto C): «Otra hora» queda deshabilitada sin zona del taller (con aviso si falló la carga) y ya no cae en la del navegador; día y hora de «Otra hora» se resincronizan con el hueco resuelto salvo mientras se editan; con la duda `mechanicId` abierta el selector muestra «Elige el mecánico…» y «Sin asignar» manda `mechanicId: null` aunque coincida (crear y mover); el fichaje ya no repite como lista las dudas de trabajo y labor que cubre `ClockTargetSelect`; quitado `readVisitCount`.

## 2026-12-03 · Cierre (`/cerrar-tarea`) · Opus 5.5 orquestador; agentes frontend y qa con modelo heredado

**Resultado:** hecho — cinco tarjetas de cita (crear, mover, estado, añadir trabajos, asignar mecánico) y controles editables en las diez acciones (D-161). Aprobado por el usuario el 2026-12-03.

**Cambios** (detalle en puntos A, B y C)
- `apps/frontend/src/features/assistant/` — tarjetas y piezas comunes de cita, controles editables, «Otra hora» en la zona del taller, error 400 junto al control, invalidación de agenda y capacidad, botón destructivo si solo se anula, aviso de privacidad con el nombre del cliente.
- `apps/frontend/src/features/auth/lib/permissions.ts` — `canSearchInventory`.
- Docs ya actualizados en la sesión: `product/features.md` (F-VOICE), `architecture/frontend.md`, `_generated/frontend-map.md`.

**Decisiones:** D-162 a D-167 en `decisions/LOG.md` (origen T-0025).

**Verificación**
- `pnpm build` ✅ · `pnpm lint`: 15 errores y 1 warning previos, ninguno en la feature.
- `node scripts/docs/generate.mjs --check` ✅.
- Conversión de zona horaria de «Otra hora» comprobada con cambios de hora.
- QA: LISTO; 4 hallazgos menores corregidos.
- Stack local reiniciado. Prueba en navegador con IA real: la hace el usuario, no verificada por nosotros.

**Pendiente / riesgos**
- Propuesta backend (sin carpeta, «Siguiente» de STATUS): buscador de citas para el asistente (`appointmentId` `MISSING` sin candidatas).
- Propuesta backend (sin carpeta): `lookup` de artículos del inventario para el asistente, R y AD.
- Botón «Aprobar» de la bandeja no destructivo (menor; las citas no pasan por aprobación).
- Selectores de trabajo y labor en MO y material no filtran por estado (el backend acepta cualquiera).
- Prueba en móvil real pendiente de HTTPS (T-0021).
