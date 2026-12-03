---
id: T-0025
titulo: Frontend del asistente de voz: tarjetas de cita y controles editables en todas las acciones
fase: F5-features
tipo: feature
feature: F-VOICE
prioridad: P2
estado: preparado
creado: 2026-12-02
epica: E-02
lanzar:
  modelo: sonnet
  esfuerzo: high
  modo: plan
  comando: claude --model sonnet --effort high --permission-mode plan
agentes: [frontend]
rama: feat/T-0025-frontend-tarjetas-cita
depende_de: [T-0024]
---

# T-0025 · Frontend del asistente de voz: tarjetas de cita y controles editables en todas las acciones

## Cómo lanzarlo

`claude --model sonnet --effort high --permission-mode plan` desde la raíz del repo y escribe `/ejecutar T-0025`.
¿Por qué esta configuración? Una sola capa, con el backend cerrado y dos contratos escritos (`contrato.md` de T-0023 y T-0024), así que basta Sonnet. Esfuerzo alto por el volumen (cinco tarjetas nuevas y la revisión de las cinco existentes) y por la combinación de estados; modo plan para aprobar la estructura de las tarjetas antes de escribir.

## Objetivo

Que se pueda **dictar y corregir citas desde el panel**: tarjetas de crear cita (hueco propuesto, otra hora, mecánico, contacto, trabajos), de mover, de anular o reactivar, de añadir trabajos y de asignar mecánico, y que se vea con claridad **qué cita se va a tocar**. Y, por petición del usuario (D-161), que **todas** las acciones (también fichaje, mano de obra, material y crear OT) muestren controles manuales con sus datos relevantes bajo «Has dicho», para corregir solo lo que haga falta **sin volver a hablar ni reescribir el texto**. Una duda sin control editable («Falta un dato» a secas) no es aceptable.

## Contexto mínimo (leer solo esto)

- `docs/architecture/design-system.md` y `docs/architecture/frontend.md` (reglas 4 y 5 de `CLAUDE.md`: tokens, primitivas, `query-keys.ts`, `httpRequest()`)
- `docs/work/F5-features/E-02-asistente-voz/README.md` §«Requisito para T-0025» (el pedido del usuario, literal) y D-154 a D-161 en `docs/decisions/LOG.md`
- **Contratos del backend (la fuente de esta tarea):** `docs/work/F5-features/E-02-asistente-voz/T-0023-backend-cita-voz/contrato.md` (crear cita: `resolved`, dudas `CHOICE`, `PATCH` con `slotId`, `startAt`, `mechanicId`, `refreshSlots`, `notes`, bloqueos y `FAILED`) y `T-0024-backend-acciones-citas/contrato.md` (mover, estado, trabajos, mecánico, `AppointmentRef`, `candidates`, §«Qué se puede corregir con PATCH», errores de aplicar)
- Estado actual del frontend (`apps/frontend/src/features/assistant/`): `components/action-list.tsx` (qué tarjeta por tipo; los tipos de cita hoy caen en `generic-action-card.tsx`), `action-card-shell.tsx` (marco común), `doubt-picker.tsx` (solo trata `MULTIPLE` y `MISSING`), `create-work-order-action-card.tsx`, `labor-action-card.tsx`, `material-action-card.tsx`, `clock-action-card.tsx`, `vehicle-chooser.tsx`, `jobs-editor.tsx`, `minutes-field.tsx`, `commit-input.tsx`
- `features/assistant/model/types.ts` (`ActionDoubt.kind` no incluye `CHOICE`; `ResolvedPatch`), `lib/draft-edits.ts` (validaciones y construcción del `PATCH`), `lib/draft-rules.ts` (tipos, etiquetas y reglas de confirmar), `hooks/use-draft-editor.ts` (PATCH con recuperación en 409/404) y `hooks/use-assistant.ts:94-112` (`invalidateAfterApply`: **no** invalida la agenda)
- `apps/frontend/src/features/planning/components/visits-editor.tsx:225-270` — cómo la agenda manual pinta día y hora con `Input type="date"`/`type="time"` y `DurationInput`; `features/appointments/components/appointment-form.tsx` para el contacto y los trabajos como referencia de la agenda manual
- `apps/frontend/src/shared/api/query-keys.ts` (`appointments`, `scheduleSlots`, `scheduleAvailability`, `capacityResources`, `capacityDays`) y `GET /capacity/resources` (A, R, AD, M): lista de mecánicos planificables y elevadores para el selector de mecánico
- `apps/frontend/src/features/assistant/lib/privacy.ts` — aviso de privacidad (T-0023 y T-0024 dejaron SEC-32 abierto: hay que añadir que los nombres y teléfonos dichos pueden llegar a la IA si no se detectan)

## Requisitos / criterios de aceptación

**Tipos y datos**
- [ ] Tipos de acción nuevos (`CREATE_APPOINTMENT`, `RESCHEDULE_APPOINTMENT`, `SET_APPOINTMENT_STATUS`, `ADD_APPOINTMENT_JOBS`, `ASSIGN_APPOINTMENT_MECHANIC`), duda `CHOICE` con `defaultOptionId` y `message`, `AppointmentRef`, y `ResolvedPatch` ampliado con los campos de los contratos (`slotId`, `startAt`, `mechanicId`, `refreshSlots`, `appointmentId`, `newStatus`, `notes`, `jobs`, contacto). Un tipo desconocido sigue cayendo en la tarjeta genérica
- [ ] Mecánicos y elevadores de `GET /capacity/resources` con su clave en `query-keys.ts` y caché razonable
- [ ] Tras aplicar una acción de cita se invalidan la agenda, las visitas y la capacidad (`appointments`, `scheduleSlots`, `scheduleAvailability`, `capacity*`), además de lo que ya se invalidaba; la bandeja y el contador siguen igual

**Tarjetas de cita** (solo tokens y primitivas; texto en español claro, sin ids ni términos técnicos)
- [ ] **Crear cita:** vehículo (el del taller con su matrícula y modelo, o matrícula temporal editable, con el buscador de vehículos como en crear OT), contacto (nombre y teléfono, opcionales, sin cliente si hay vehículo), trabajos (nombre y minutos, 1 a 10, como `jobs-editor`), **hueco** y **mecánico**, y notas. Aviso (no bloqueo) si falta contacto; estados `READY`, `NEEDS_INPUT`, `FAILED` y `APPLIED` (con enlace «Ver en la agenda», `/schedule`)
- [ ] **Hueco:** la duda `CHOICE` como lista de las 3 opciones con la primera marcada, cambiable con un toque (`slotId`); «Otra hora» con día y hora (`Input type="date"` y `type="time"` con paso de 15 min, validando que no sea pasado; envía `startAt` ISO en la zona del taller) y los avisos de `checkPlacements` que devuelve el backend. Un 400 de «Otra hora» (fuera de horario, día cerrado, cruza de día) se muestra junto al control y no rompe el panel. Con `MULTIPLE` o `MISSING` sin preselección (hora bloqueada, ambigua o pasada), el `message` del backend y las opciones; nunca «Falta un dato»
- [ ] **Mecánico:** selector con los mecánicos planificables y «Sin asignar» (`mechanicId`, `null` permitido en crear y mover; en asignar es obligatorio). La duda `mechanicId` `MULTIPLE` se resuelve con el mismo selector
- [ ] **Mover cita:** enseña la cita identificada (`AppointmentRef.label`), la hora actual, el hueco nuevo con las mismas piezas que crear, y el aviso de varias visitas («solo se cambia la principal»). Bloqueada con el motivo si la visita ya empezó o la cita está anulada o recibida
- [ ] **Anular, «no se presentó» y reactivar:** tarjeta muy explícita («Anular la cita de la 1234 BCD · jueves 10:00»), con un solo toque (D-154) y un selector entre los tres estados (`newStatus`), con aviso al reactivar (hora pasada o choques, D-155). La acción de anular usa estilo destructivo coherente con el sistema de diseño
- [ ] **Añadir trabajos:** los trabajos nuevos (nombre y minutos editables, la duda de minutos `MISSING` como campo, no como texto) y el aviso «La visita sigue durando X min; amplíala en la agenda» (D-156)
- [ ] **Asignar mecánico:** la cita identificada y el selector de mecánico, con los avisos de ocupado o ausente
- [ ] **Localizar la cita:** duda `appointmentId` (`MULTIPLE`, `CHOICE` y `MISSING`) como lista de `AppointmentRef.label` con el `message` del backend; al elegir otra se pierden hueco, mecánico y minutos y la tarjeta se refresca. Sin candidatas: el motivo del bloqueo, no una lista vacía
- [ ] `FAILED` por cambio concurrente o hueco ocupado: el motivo en español y un botón «Buscar de nuevo» que manda `refreshSlots` (o vuelve a elegir la cita); el borrador no se pierde

**Controles editables en todas las acciones (D-161)**
- [ ] **Auditoría primero:** una tabla (en el `log.md`) con, para cada una de las diez acciones, los campos que el backend deja corregir con `PATCH` y qué control hay hoy. Se rellenan los huecos de **fichaje** (OT, trabajo, labor, notas), **mano de obra**, **material** y **crear OT**: nada de «Falta un dato» sin control, y ningún control que el backend rechace
- [ ] Bajo «Has dicho» cada tarjeta muestra los datos relevantes como controles (los pendientes, abiertos; los ya resueltos, visibles y editables con un toque), con validación en cliente igual que el backend, `commit` al salir del campo o con Intro, y la `revision` correcta (409 y 404 se recuperan solos, como ya hace `use-draft-editor`)
- [ ] Ningún control exige volver a dictar; «Volver a hablar» y «Corregir texto» siguen disponibles

**Pie y flujo**
- [ ] «Confirmar» solo si ninguna acción está en `NEEDS_INPUT`; una acción de cita en `READY` con `CHOICE` sí se puede confirmar (la opción por defecto ya está resuelta). Botones y mensajes de espera para citas, y el aviso que dice qué roles no pueden (MECHANIC, «Tu rol no gestiona citas») sale del backend, no se reescribe
- [ ] Aviso de privacidad (`lib/privacy.ts` y el de Ajustes) actualizado: «Antes de enviar el texto a la IA, la app quita matrículas, teléfonos, correos y, cuando los detecta, el nombre del cliente. Si dictas un nombre sin decir “a nombre de” o similar, puede llegar a la IA» (redacción final a juicio del plan, sin alarmar)

**Calidad**
- [ ] Solo tokens semánticos y primitivas (`Input`, `Select`, `DurationInput`, `EntityPicker`, `Button`, `Dialog`/`FormModal` si hace falta): sin colores de paleta, hex, `text-[Npx]` ni nativos con primitiva
- [ ] Móvil primero: panel usable con una mano, botones grandes y selectores táctiles; la lista de huecos legible en 360 px
- [ ] La lógica pura nueva (validar «Otra hora», construir `PATCH`, qué se puede confirmar, texto de huecos y estados) en `features/assistant/lib/`, lista para probarse cuando haya Vitest (D-132); no se añade runner
- [ ] `pnpm build` en verde y `pnpm lint` sin errores nuevos en los ficheros de la feature (los 15 previos siguen fuera)
- [ ] Docs: `node scripts/docs/generate.mjs` (frontend-map), fila F-VOICE de `features.md`, `architecture/frontend.md` si hay patrón nuevo
- [ ] Changelog: Nuevo: el asistente de voz crea, mueve, anula y reactiva citas, añade trabajos y asigna mecánico; y todas sus tarjetas se pueden corregir sin volver a hablar

## Fuera de alcance

- Cambios en el backend (si falta algo, se anota y se propone tarea; los contratos de T-0023 y T-0024 son la fuente) y la revisión de `security` con el juego de 30 frases (T-0020)
- Eliminar citas, consultas de agenda, partir en otra visita, citas con varias visitas (solo la principal) y recibir el vehículo por voz
- Probar en Chrome Android y Safari iOS (esperan a HTTPS, T-0021), Vitest (F2) y el bug de lectura de clientes y vehículos para R y AD (T-0026), salvo para el buscador de vehículos de ADMINISTRATION: si el backend lo bloquea, la tarjeta cae a matrícula temporal con el motivo

## Decisiones abiertas (preguntar al usuario antes de implementar)

- **Cómo se pintan los controles bajo «Has dicho».** Las cinco tarjetas actuales ya son largas en móvil. Recomendación: un resumen en una línea por dato, con el control editable **abierto** solo en lo pendiente o con aviso, y el resto plegado detrás de «Editar datos» en cada tarjeta; así lo correcto no estorba y todo se puede corregir. Alternativa: todo abierto siempre
- **Selector de mecánico en crear y mover.** `GET /capacity/resources` lo permite a A, R, AD y M, pero solo R, AD y A confirman citas. Recomendación: usarlo tal cual y cargarlo solo cuando hay una tarjeta de cita en pantalla
- **Probar con citas reales.** Hace falta `voiceAi` activo y una clave de IA para dictar con frases libres. Sin clave, se prueba con borradores de cita creados por texto (el analizador de citas sí necesita el LLM: sin él, se verifican las tarjetas con borradores sembrados en la base de datos de pruebas) y queda anotado

## Plan sugerido por agente

1. **frontend**, punto de control A: tipos, API, claves e invalidación; auditoría de los diez tipos (tabla en el `log.md`); parar y mostrar antes de seguir
2. **frontend**, punto de control B: piezas comunes (lista de huecos con «Otra hora», selector de mecánico, lista de citas candidatas, bloque de contacto) y las tarjetas de **crear cita**, **mover** y **asignar mecánico**
3. **frontend**, punto de control C: tarjetas de **estado** y de **añadir trabajos**, recuperación de `FAILED` y enlace a la agenda; y la revisión de las tarjetas existentes con los controles editables de D-161
4. **frontend**, cierre: aviso de privacidad, docs, `build` y `lint`

## Verificación

```bash
cd apps/frontend
pnpm build
pnpm lint
cd ../.. && node scripts/docs/generate.mjs --check
# Manual con el stack local (`docker-compose up`, `pnpm tenant:features --tenant <id> --voice-ai on`, clave de IA):
# 1) RECEPTIONIST: "cita para la 1234 BCD el jueves a las 10, cambio de aceite, a nombre de Luis" → tarjeta con hueco, contacto y trabajos editables; confirmar → la cita aparece en /schedule
# 2) "primer hueco" → 3 opciones con la primera marcada; cambiar a la segunda y a «Otra hora»; una hora fuera de horario muestra el motivo
# 3) "pasa la cita de la 1234 BCD al lunes a las 9" con dos citas → elegir cuál; mover; "anula esa cita" y "reactívala"
# 4) "añade revisar frenos, media hora" y "que la haga Juan" sobre una cita
# 5) MECHANIC: la tarjeta de cita sale bloqueada con «Tu rol no gestiona citas»
# 6) En cualquier tarjeta (fichaje, mano de obra, material, crear OT) corregir un dato sin volver a hablar
```
