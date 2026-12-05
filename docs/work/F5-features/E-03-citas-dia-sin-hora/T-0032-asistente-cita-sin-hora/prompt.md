---
id: T-0032
titulo: Asistente: cita de día sin hora
fase: F5-features
tipo: feature
feature: F-VOICE
prioridad: P2
estado: preparado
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
¿Por qué esta configuración? Toca el prompt del LLM, resolvers y appliers del asistente y su tarjeta; riesgo de regresión en un flujo de producción con muchas suites. Plan para aprobar antes de escribir.

## Objetivo

Si al dictar una cita el usuario da **un día y nada más** («el viernes», «el 15»), el asistente la crea como **cita de día sin hora** en vez de proponer 3 huecos. La tarjeta lo deja claro («Viernes 11 · sin hora»), y se puede cambiar a un hueco concreto o volver a sin hora. Mover una cita por voz («pásala a las 10») le da hora a una cita sin hora, y «pásala al viernes» a una con hora la deja con su hora si se dice y, si no, en día sin hora (ver decisión abajo).

## Regla de negocio (D-211, elegida por el usuario)

Sobre `when` (`assistant-prompt.ts:28-34`, `assistant-appointment.resolver.ts:1339-1440`):

| Se dice | `when` hoy | Resultado |
|---|---|---|
| día y hora («el jueves a las 10») | `EXACT` | cita con esa hora (igual que hoy) |
| solo un día concreto («el viernes», «mañana», «el 15») | `ON_DAY`, `partOfDay: ANY`, con `day` salvo `NEXT_WEEK` | **cita de día sin hora** (nuevo) |
| día + parte del día («el viernes por la mañana») | `ON_DAY`, `AM` o `PM` | 3 huecos propuestos (igual que hoy) |
| «la semana que viene» | `ON_DAY`, `NEXT_WEEK` | 3 huecos (no hay día concreto) |
| «en el primer hueco» | `FIRST_FREE` | 3 huecos (igual que hoy) |
| no se dice cuándo | `null` | igual que hoy |

En la tarjeta se puede pasar de «sin hora» a los huecos propuestos (y al revés) sin volver a hablar (D-161). Si el día está cerrado o no se puede, se avisa igual que con hora.

## Contexto mínimo (leer solo esto)

- `docs/decisions/0007-cita-dia-sin-hora.md` y `../T-0030-diseno-backend-cita-sin-hora/spec.md` (contrato) y `../T-0031-frontend-cita-sin-hora/log.md` (lo ya hecho en pantallas).
- `apps/backend/src/assistant/lib/assistant-prompt.ts:22-34` — `when` y ejemplos (no cambia el formato; añadir ejemplo de «solo día» y de «día + mañana»).
- `apps/backend/src/assistant/assistant-appointment.resolver.ts:1339-1440` (`placeFromWhen`, `whenKey`) y `:505-520`, `:1079-1092` — plan de hueco al crear y al mover; `:647-713`, `:774-851` — parches de `RESCHEDULE_APPOINTMENT`.
- `apps/backend/src/assistant/lib/appointment-slots.ts` y `lib/appointment-visits.ts:4-48` — ids de hueco y `mainVisit` (hoy trata la visita sin hora como backlog; usar `timing`/`scheduledDate`).
- `apps/backend/src/assistant/assistant-appointment.applier.ts:62-66,166-210` — crear: exige `startAt` futuro y llama a `checkPlacements` (para sin hora: `CapacityService.checkDayOnly`, `capacity.service.ts:1402`).
- `apps/backend/src/assistant/assistant-existing-appointment.applier.ts:154-180,236-300,335` — mover: exige `startAt` futuro y compara `startAt`.
- `apps/backend/src/assistant/lib/appointment-target.ts:111-170` — `appointmentLabel` imprime `HH:mm` (saldría «00:00») y `matchesTargetTime` compara minutos locales.
- Front: `apps/frontend/src/features/assistant/components/create-appointment-action-card.tsx` (+ `slot-picker`), `reschedule-appointment-action-card.tsx`, `model/types.ts`, `lib/applied-summary.ts`, `lib/draft-rules.ts`.

## Diseño de T-0030 (ya en el backend)

Contrato en `../T-0030-diseno-backend-cita-sin-hora/spec.md` y ADR `docs/decisions/0007-cita-dia-sin-hora.md`. Crear sin hora = `slots: [{ label, durationMinutes, scheduledDate: 'AAAA-MM-DD', mechanicId? }]`, sin `startAt`, sin `autoPlace` y sin `bayId`. Dar hora a una cita existente = `startAt` en su visita.

## Puntos que hoy suponen hora (hallados en T-0030)

- `assistant/lib/appointment-target.ts` · `appointmentLabel` imprime `HH:mm` (saldría «00:00») y `matchesTargetTime` compara minutos locales.
- `assistant-appointment.applier.ts:62-68` exige `startAt` futuro, y `:166-187` llama a `checkPlacements` (para sin hora existe `CapacityService.checkDayOnly`).
- `assistant-appointment.resolver.ts` · `placeFromWhen` (`:1570-1598`): con día sin hora hoy propone 3 huecos. `capacity.suggest` ya salta los días llenos de citas sin hora.
- `lib/appointment-visits.ts` · `mainVisit` trata la visita sin hora como backlog. Usa `timing`/`scheduledDate`.
- `assistant-existing-appointment.applier.ts:154-180` y `:236-260` (mover exige `startAt` futuro).
- Mecánico: se admite en la visita sin hora; el elevador no.

## Requisitos / criterios de aceptación

- [ ] **Interpretación**: según la tabla, «el viernes» (sin hora ni parte del día) produce una cita de día sin hora; los demás casos no cambian. La decisión la toma el **backend con el `when` validado**, no el LLM: el prompt solo recibe ejemplos de `ON_DAY` con y sin parte del día. Nunca se pasan fechas absolutas del LLM.
- [ ] **Crear (backend)**: el borrador de `CREATE_APPOINTMENT` lleva una forma «día sin hora» (`scheduledDate` en la zona del taller, duración, mecánico opcional; nunca elevador). Al confirmar se crea con `slots[].scheduledDate`, sin `startAt` ni `autoPlace`. Se reutilizan duración dictada o estimada (D-186: 60 min por defecto si falla la estimación) y los avisos `SHOP_CLOSED`, `DAY_OVERLOADED` y `MECHANIC_ABSENT` (`checkDayOnly`); un día cerrado no es confirmable, igual que hoy con hora fuera de horario. Se revalida al aplicar (día pasado, día cerrado, mecánico).
- [ ] **Tarjeta de crear cita**: muestra «<día> · sin hora» con su duración y avisos; control para elegir un hueco (los 3 propuestos y «Otra hora») y para volver a «Sin hora»; el cambio se guarda en el borrador (patrón de D-161) y la regla de arriba decide cuál es el valor por defecto. Solo tokens y primitivas del design system.
- [ ] **Mover cita por voz**: «pásala a las 10» (`EXACT`) a una cita sin hora le da la hora (`startAt` en su visita) con los mismos controles que hoy; «pásala al viernes» (solo día) deja la cita **sin hora ese día**; mover una cita con hora a «el viernes por la mañana» o «primer hueco» propone huecos como hoy. Cualquier hueco propuesto sigue pasando por `checkPlacements`.
- [ ] **Identificar la cita** (`target`): una cita sin hora se encuentra por matrícula y/o día; el filtro por hora de `target` no la descarta por «00:00», y la etiqueta de candidatas y de resumen dice «sin hora» (nunca `00:00`). `mainVisit`, `ADD_APPOINTMENT_JOBS`, `SET_APPOINTMENT_STATUS` y `ASSIGN_APPOINTMENT_MECHANIC` funcionan con ellas (estado, trabajos y mecánico; el elevador no existe).
- [ ] **Resumen de lo aplicado** (`applied-summary.ts`) y avisos: «Cita creada para el viernes 11 (sin hora)».
- [ ] **Paridad con el modo manual**: lo creado por voz es idéntico a lo creado con «Sin hora» en el formulario (T-0031): `timing = DAY_ONLY`, sale en la franja «Día», cuenta en la carga del día. Prueba de extremo a extremo con el harness del asistente.
- [ ] **Roles y tenant**: sin cambios (R, AD, A, SA); `tenantId` del JWT; el día y el mecánico se verifican contra el tenant.
- [ ] Tests (regresión): `assistant-appointment.spec`, `assistant-appointment-existing.spec`, `assistant-phrases.appointment*.spec` y `testing/phrases.ts` con frases nuevas («cita el viernes para cambio de aceite», «el 15 por la mañana» → huecos, «la semana que viene» → huecos); aplicar con día cerrado, día sobrecargado, mecánico ausente, día pasado; mover de sin hora a hora y de hora a sin hora; etiquetas sin «00:00»; backlog (`UNSCHEDULED`) no se confunde con sin hora; aislamiento por tenant. Frontend (vitest): lógica pura de la tarjeta y del resumen.
- [ ] Docs: `node scripts/docs/generate.mjs`; `product/features.md` F-VOICE y F-APPT; ADR 0005 solo si cambia algo de fondo.
- [ ] Changelog (Sin publicar): «Asistente de voz: si dictas una cita para un día sin decir la hora («cita el viernes»), la crea de día sin hora; puedes elegir un hueco desde la tarjeta o pasarla a una hora diciendo «pásala a las 10»».

## Fuera de alcance

- Cambios en la interfaz de citas fuera del asistente (T-0031, hecha) y en el modelo (T-0030, hecho).
- Horquillas («por la mañana») como dato guardado de la cita: siguen proponiendo huecos.
- Importación y exportación de calendario externo.

## Decisiones abiertas (preguntar al usuario antes de implementar)

- «Pásala al viernes» a una cita **con** hora: propuesta, queda sin hora ese día (coherente con la tabla) y se avisa en la tarjeta; alternativa, mantener la hora y cambiar solo el día. Confirmar en el plan.
- Frase «sin hora» explícita («apúntalo el viernes, sin hora»): propuesta, el mismo resultado que decir solo el día; sin cambio en el prompt más allá de un ejemplo.

## Plan sugerido por agente

1. **backend**: prompt y ejemplos; `placeFromWhen`/`whenKey` y plan de crear y mover con forma «día sin hora»; appliers de crear y de mover; `appointment-target`/`appointment-visits`; revalidación y avisos con `checkDayOnly`; tests.
2. **frontend**: tarjeta de crear y de mover (selector hueco ↔ sin hora), tipos, `draft-rules`, resumen de lo aplicado; tests de lógica pura.
3. **qa**: regresión completa de las suites del asistente y prueba de extremo a extremo en Docker local (levantar los stacks y dar comandos antes de preguntar si se cierra).

## Verificación

```bash
cd apps/backend && pnpm exec prisma generate && pnpm build && pnpm test -- assistant appointments capacity
cd ../frontend && pnpm build && pnpm test
cd ../.. && node scripts/docs/generate.mjs --check
# Manual (Docker local, IA real si hay clave): «cita el viernes para cambio de aceite» → franja «Día»; «pásala a las 10»; «el viernes por la mañana» → 3 huecos
```
