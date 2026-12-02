---
id: T-0023
titulo: Backend del asistente de voz: crear cita por voz
fase: F5-features
tipo: feature
feature: F-VOICE
prioridad: P2
estado: preparado
creado: 2026-12-02
epica: E-02
lanzar:
  modelo: opus
  esfuerzo: high
  modo: plan
  comando: claude --model opus --effort high --permission-mode plan
agentes: [backend, qa]
rama: feat/T-0023-backend-cita-voz
depende_de: [T-0018b, T-0022]
---

# T-0023 · Backend del asistente de voz: crear cita por voz

## Cómo lanzarlo

`claude --model opus --effort high --permission-mode plan` desde la raíz del repo y escribe `/ejecutar T-0023`.
¿Por qué esta configuración? Es la primera acción nueva desde T-0018b y trae piezas delicadas: fechas habladas calculadas de forma determinista, datos personales nuevos que tokenizar (nombre y teléfono) y reserva de huecos de capacidad. Modo plan para fijar el contrato antes de escribir. La revisión de `security` es la de T-0020, al final de la épica (D-141).

## Objetivo

Que recepción dicte «cita para la 1234 BCD el jueves a las 10, cambio de aceite, a nombre de Luis, teléfono 600 12 34 56» y el backend deje un borrador `CREATE_APPOINTMENT` resuelto: vehículo del taller o matrícula temporal, contacto, trabajos con minutos, y **hora dictada o tres huecos propuestos por la capacidad real** (la primera preseleccionada). Al confirmar con un toque se crea la cita con `AppointmentsService.create`, como en la agenda manual. Sin frontend (T-0025) y sin acciones sobre citas ya existentes (T-0024). Decisiones: D-140 (citas en v1, sin eliminar) y D-141 (nombre tokenizado, 3 huecos con «Otra hora», fechas calculadas por el backend).

Fuente: `docs/work/F5-features/E-02-asistente-voz/ampliacion-paridad-y-citas.md` §2 y §3.

## Contexto mínimo (leer solo esto)

- `docs/work/F5-features/E-02-asistente-voz/ampliacion-paridad-y-citas.md` §2 (acciones, roles, hueco, esquema, fechas, privacidad) y D-139 a D-141 en `docs/decisions/LOG.md`
- `docs/work/F5-features/E-02-asistente-voz/T-0022-paridad-modo-manual/log.md` — lo último que cambió en el módulo (D-142 a D-149: criterio de OT abierta, búsquedas, contacto temporal «dictarlo llega con T-0023», D-145)
- `docs/work/F5-features/E-02-asistente-voz/spec.md` §Esquemas JSON, §Resolución y §Modelo de amenazas (siguen vigentes; se extienden, no se rehacen)
- `apps/backend/src/assistant/lib/assistant-actions.parser.ts` (unión `ParsedAssistantAction`, validación y reinyección), `lib/assistant-prompt.ts` (prompt y reglas), `lib/assistant.types.ts` (`ASSISTANT_ACTION_TYPES`, `AssistantDoubt`, `kind`) y `lib/action-policy.ts` (matriz de roles; `CREATE_WORK_ORDER` es el patrón)
- `apps/backend/src/assistant/assistant-resolver.service.ts` (`resolveCreateWorkOrder`, resolución de vehículo y matrícula temporal; `:1092` y alrededores) y `assistant-applier.registry.ts:312` (applier de crear OT: vehículo o temporal, plantilla por trabajo)
- `apps/backend/src/assistant/assistant-drafts.service.ts:~430-455` (composición del borrador, resolución por tipo, `withOutcome`) y `assistant-interpreter.service.ts:123` (`interpret`: analizador de fichajes primero, LLM después, tokenización)
- `apps/backend/src/estimations/lib/job-text.ts:124` (`tokenizePersonalData`: hoy `[MATRICULA_n]`, `[TELEFONO_n]`, `[CORREO_n]`, `[DNI_n]`; aquí entra `[NOMBRE_n]`) y `assistant/lib/spoken-email.ts` (patrón de normalización previa a la tokenización)
- `apps/backend/src/appointments/appointments.service.ts:102` (`create`: `jobs` con `durationMinutes`, `startAt`/`endAt` o `slots`, `vehiclePlateText`, contacto, `workOrderId`) y `dto/create-appointment.dto.ts`; roles de agenda en `appointments.controller.ts` (`WRITE_ROLES`: A, R, AD)
- `apps/backend/src/capacity/capacity.service.ts:146-196` (`SuggestOptions`, `PlacementCheckItem`), `:705` (`suggest`) y `:1093` (`checkPlacements`: avisos, no bloqueos); `apps/backend/src/common/time/zoned-time.ts` (`todayInZone`, `zonedToUtc`, `utcToZoned`, `addDaysToDateOnly`) y `TenantSettings.timeZone`

## Requisitos / criterios de aceptación

**Fechas habladas** (`assistant/lib/spoken-date.ts`, funciones puras con tests; el LLM nunca calcula fechas ni recibe «hoy», D-141)
- [ ] El LLM devuelve `when = { mode: EXACT|FIRST_FREE|ON_DAY, day: { kind: TODAY|TOMORROW|DAY_AFTER|WEEKDAY|DATE|NEXT_WEEK, weekday, date "DD-MM" }, time "HH:MM", partOfDay AM|PM|ANY }` y el backend lo convierte con la zona horaria del taller. Se valida con la misma disciplina que el resto del esquema (campos desconocidos descartados, rangos, textos cortos)
- [ ] Reglas: un día de la semana es la próxima vez que llega, **sin contar hoy**; «a las 4» sin más es la tarde si la mañana cae fuera de horario y duda si caben las dos; una hora en el pasado es duda; una fecha sin año es la próxima vez que llega; «la semana que viene» va de lunes a domingo. Tests con una tabla de casos y un reloj fijo, incluidos cambio de hora, fin de mes y de año

**Privacidad** (D-097, D-141)
- [ ] `tokenizePersonalData` pasa a sustituir el nombre del cliente («a nombre de / para / cliente X») por `[NOMBRE_n]`, que se reinyecta tras la respuesta; los teléfonos dichos con palabras se normalizan antes de tokenizar (`replaceSpokenPhones`, como `spoken-email`). El texto que sale al LLM no contiene el nombre, el teléfono ni la matrícula del juego de pruebas
- [ ] Riesgo residual (nombre dicho de forma que la heurística no detecte) documentado en `architecture/security.md` y una línea más en el aviso de privacidad (`docs/work/.../spec.md` §Proveedores STT; el texto de la UI lo añade T-0025)
- [ ] `mechanicHint` («que la haga Juan») no se manda como nombre: se resuelve en local contra los mecánicos del taller

**Acción `CREATE_APPOINTMENT`** (lista cerrada, `schemaVersion` 1 aditivo)
- [ ] Parser y prompt con el tipo nuevo: `{ type, jobs[{name, minutes?}], when, plate?, contact{ name?, phone? }, mechanicHint?, note? }`; va **sola** en su borrador (D-098); una cita por borrador; hasta 10 trabajos
- [ ] Vehículo: el del taller si la matrícula existe (hereda cliente) o matrícula temporal (`vehiclePlateText`) y contacto temporal, igual que la agenda manual. Sin matrícula: duda con buscador (`/assistant/lookup/vehicles`) o texto temporal. Aviso (no bloqueo) si falta contacto
- [ ] Minutos: dictados o de la `ServiceTemplate` que encaje por `normalizeJobName`; si no hay, duda `MISSING` como en crear OT
- [ ] **Hueco:** `EXACT` comprueba la hora con `checkPlacements` y deja los conflictos como **avisos** (se puede confirmar igual); `FIRST_FREE`, `ON_DAY` y `NEXT_WEEK` piden `CapacityService.suggest` con `limit: 3` (primer hueco desde hoy a 21 días; el día dictado y, si no cabe, 3 desde ese día con el aviso «El jueves no cabe»; mañana o tarde como `preference`; mecánico del `mechanicHint` como `mechanicId`). Id sintético de cada opción (`startAt|mechanicId|bayId`) **verificado contra el tenant** al corregir y al aplicar
- [ ] Nuevo tipo de duda con **valor por defecto** (`kind: 'CHOICE'`, `defaultOptionId`): la acción queda `READY` con el primer hueco preseleccionado y se puede cambiar; `PATCH` de `resolved` admite elegir otra opción, una **hora propia** («Otra hora», ISO validado y comprobado con `checkPlacements`) y cambiar mecánico. Contrato documentado para T-0025
- [ ] Cita de continuación: con `contextWorkOrderId` (dictada desde la ficha de OT) se crea con `workOrderId`, como la agenda manual; con una OT facturada, cancelada o entregada, bloqueada con motivo (misma regla que `AppointmentsService.create`)
- [ ] Applier con `AppointmentsService.create` con el `userId` y rol **del JWT**; al aplicar se vuelve a comprobar el hueco y, si se ocupó entre medias, la acción queda `FAILED` con el motivo y se puede volver a buscar. Idempotente con `result.appointmentId`

**Roles y plan** (D-140)
- [ ] Matriz: R, AD, A y SA confirman con un toque; MECHANIC la ve bloqueada con «Tu rol no gestiona citas». No se cambia ningún endpoint ni rol existente
- [ ] Solo con la feature `voiceAi` y LLM configurado: sin ellas, el mensaje habitual («no incluido en el plan» o «Falta configurar la IA del taller»), y `capabilities` informa del tipo nuevo para cada rol
- [ ] «Volver a hablar» conserva el hueco o la hora elegidos si la pista (día y hora) no cambia, como con el material

**Contacto temporal al crear OT** (D-145, pendiente de T-0022)
- [ ] `CREATE_WORK_ORDER` acepta también `contact{ name?, phone? }` con las mismas reglas de tokenización y lo deja en `customerContactName` y `customerContactPhone` de la OT temporal; si ocupa demasiado, se anota y se deja para T-0024 (decisión del plan)

**Calidad**
- [ ] Tests: `spoken-date` (tabla), tokenización de nombres y teléfonos hablados, parser con salidas hostiles (campos extra, ids, fechas ISO que no deben aceptarse, inyección), resolución por modo, huecos (con `CapacityService` simulado y uno real si hay e2e), aplicar con hueco ocupado, matriz de roles con `RolesGuard` real, aislamiento (vehículo, OT y mecánico de otro tenant en `PATCH`), voz conservada en «Volver a hablar»
- [ ] ~12 frases de citas añadidas a `testing/phrases.ts` (con el LLM simulado) y las 41 existentes siguen en verde
- [ ] Docs: `node scripts/docs/generate.mjs`; `features.md` F-VOICE (citas); `spec.md` o la ampliación con el contrato nuevo; `security.md` (riesgo residual del nombre)
- [ ] Changelog: Interno: el asistente de voz crea citas en el backend (sin pantalla todavía)

## Fuera de alcance

- Frontend y tarjetas de cita (T-0025) y acciones sobre citas existentes: mover, anular, «no se presentó», reactivar, añadir trabajos y asignar mecánico (T-0024)
- Eliminar citas, partir en otra visita, citas con varias visitas, consultas y recibir el vehículo por voz (D-141)
- Cambiar roles o endpoints de la agenda, y el bug de lectura de clientes y vehículos para R y AD (T-0026)
- La revisión final de `security` y el juego de 30 frases (T-0020) y las matrículas extranjeras dictadas

## Decisiones abiertas (preguntar al usuario antes de implementar)

- **Duración y fin de la cita.** `AppointmentsService.create` admite `startAt`/`endAt` o `slots`. Recomendación: duración = suma de los minutos de los trabajos y un solo slot principal, como la agenda manual; si no hay minutos dictados ni plantilla, duda en lugar de inventar uno
- **Horario cerrado.** Una hora dictada fuera del horario del taller o en un día cerrado: recomendación, aviso de `checkPlacements` y se puede confirmar (como manual), pero sin ofrecer ese hueco por iniciativa propia
- **Contacto dictado en `CREATE_WORK_ORDER`** (último requisito de contacto): recomendación, incluirlo aquí porque comparte la tokenización; se mueve a T-0024 solo si el plan lo ve demasiado

## Plan sugerido por agente

1. **backend**, punto de control A: `spoken-date` y `replaceSpokenPhones`/`[NOMBRE_n]` con sus tests (piezas puras, sin tocar el resto); parar y mostrar antes de seguir
2. **backend**, punto de control B: tipo `CREATE_APPOINTMENT` en parser, prompt y tipos; resolución (vehículo o temporal, contacto, minutos) y política de roles y plan
3. **backend**, punto de control C: huecos con `suggest` y `checkPlacements`, duda con valor por defecto, `PATCH` de hueco y «Otra hora», applier y «Volver a hablar»; contacto de `CREATE_WORK_ORDER`
4. **qa**: tablas y tests a la vez que cada punto de control y las ~12 frases

## Verificación

```bash
cd apps/backend
pnpm exec prisma generate
pnpm build
pnpm test -- assistant
pnpm test -- appointments
pnpm test -- capacity
pnpm test -- job-text
cd ../.. && node scripts/docs/generate.mjs --check
# Manual con el stack local (voiceAi activado, POST /assistant/drafts con JSON):
# "cita para la 1234 BCD el jueves a las 10, cambio de aceite, a nombre de Luis, teléfono 600 12 34 56"
#   → CREATE_APPOINTMENT READY con el jueves a las 10 y avisos si choca; el nombre y el teléfono no aparecen en el texto enviado al LLM
# "cita en el primer hueco, revisión de frenos" → 3 huecos con el primero preseleccionado; confirmar crea la cita en la agenda
```
