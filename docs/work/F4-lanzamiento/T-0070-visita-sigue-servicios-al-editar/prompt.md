---
id: T-0070
titulo: Agenda — la visita sigue a los servicios al editar la cita, y el detalle de la cita no despliega «Mecánico» al abrirse en iPhone
fase: F4-lanzamiento
tipo: bug
feature: F-APPT
prioridad: P1
estado: preparado
creado: 2026-12-14
epica: —
lanzar:
  modelo: sonnet
  esfuerzo: medium
  modo: acceptEdits
  comando: claude --model sonnet --effort medium --permission-mode acceptEdits
agentes: [frontend, qa]
rama: fix/T-0070-visita-sigue-servicios-al-editar
depende_de: []
---

# T-0070 · Agenda: la visita sigue a los servicios al editar y el detalle no abre «Mecánico» en iPhone

## Cómo lanzarlo

`claude --model sonnet --effort medium --permission-mode acceptEdits` desde la raíz del repo (rama desde `dev`, no desde `main`) y escribe `/ejecutar T-0070`.
¿Por qué esta configuración? Dos bugs de la agenda, solo frontend y con la causa localizada. La parte A tiene una trampa de implementación, descrita abajo.

## Objetivo

Dos bugs de la agenda vistos tras publicar v0.6.0. Son independientes; se entregan juntos.

### A · Editar cita: la visita no sigue a los servicios

Reportado tras publicar v0.6.0. Al **editar** una cita (p. ej. una importada de un `.ics`, con un servicio y una visita de 30 min) y añadir servicios o cambiar su tiempo, la visita de «¿Cuándo?» no cambia. Captura del usuario: servicios 1 h + 1 h, y el editor dice «Servicios 2 h · Visitas 30 min · faltan 1 h 30», con la visita en 30 min y el planificador buscando huecos «Para 30 min». Al guardar, la cita ocupa 30 min.

Al **crear** funciona (verificado con un test desechable: 60+60 → visita de 2 h, y 60+180 → 4 h). Solo falla al editar. Resultado esperado: al cambiar los servicios en una cita existente, la visita crece o se reduce en la misma cantidad, igual que al crear.

### B · iPhone: al abrir el detalle de una cita se despliega «Mecánico»

En la agenda, en el iPhone, al pulsar una cita se abre su detalle (panel lateral) y el selector «Mecánico» recibe el foco y **se despliega solo** («Sin asignar / Paco» encima de todo). Es muy molesto: hay que cerrarlo antes de hacer nada. Resultado esperado: el detalle se abre sin desplegar ni enfocar ningún campo; el foco queda en el panel (accesible) y el selector se abre solo si se toca.

## Causa A (confirmada)

- `apps/frontend/src/features/appointments/lib/appointment-form-model.ts:132-138` — `withDerivedFirstVisitDuration` solo recalcula la primera visita si `!visit.id && !visit.durationTouched`.
- `apps/frontend/src/features/planning/lib/visits.ts:60-70` — `visitFromSlot` marca toda visita existente con `id` y `durationTouched: true`. Al editar, ninguna visita se recalcula nunca.
- `apps/frontend/src/features/planning/components/visits-editor.tsx:138,178-182` — el aviso «faltan X» es pasivo (no hay acción), y el botón «Ajustar a los servicios» (l.359) exige `!visit.id`, así que tampoco sale al editar.
- La lógica de creación no cambió con T-0058 y T-0059 (misma regla que en `v0.5.0`), así que no es una regresión de la migración a RHF: el hueco existía antes, y se ve ahora porque se editan más citas importadas.

## Causa B (confirmada)

- `apps/frontend/src/components/ui/sheet.tsx:43-104` — `SheetContent` deja el foco automático de Radix al abrir (`onOpenAutoFocus` por defecto: el primer elemento enfocable). La X se pinta **después** de `children` (l.95-101), así que en el detalle el primer enfocable es el `<Select>` nativo.
- `apps/frontend/src/features/schedule/components/agenda-item-sheet.tsx:105-160` — `AgendaItemSheet` (`SheetContent` en l.106); el selector «Mecánico» (`<Select>` nativo, l.147-160) es lo primero enfocable. En iOS, enfocar un `<select>` abre su selector del sistema (y enfocar un `<input>` abriría el teclado).

## Contexto mínimo (leer solo esto)

- Los ficheros de arriba, más `apps/frontend/src/features/appointments/components/appointment-form.tsx:88-135` (`useWatch`, `setValues`, `setJobs`, `setVisits`, `effectiveVisits`) y `:239` (`buildVisitSlots(effectiveVisits, …)`).
- `apps/frontend/src/features/appointments/lib/appointment-form-model.ts:55-110` (`buildAppointmentDefaults` en edición: `jobs` de la cita y visitas con `visitFromSlot`).
- `apps/frontend/src/features/planning/lib/visits.ts:76-79` (`isVisitLocked`: `IN_PROGRESS` o `DONE`).
- `apps/frontend/src/features/appointments/components/appointment-form.test.tsx` (arnés `setup()`, que ya mockea `DayPlanner` y `useVisitConflicts`).
- `apps/backend/src/appointments/appointments.service.ts:208-262` — el servidor toma las duraciones de los `slots` que envía el cliente; **no hay que tocar el backend**.

## Requisitos / criterios de aceptación

### A

- [ ] En edición, cuando el usuario cambia el total de los servicios (añadir, borrar, cambiar el tiempo), la duración de la visita aumenta o disminuye en esa **diferencia** (nunca por debajo de 5 min), y el aviso «faltan X» desaparece.
  - A qué visita se aplica: la **única** visita no bloqueada (ni `IN_PROGRESS`/`DONE`, ni cancelada) cuya duración no se haya editado a mano en esta sesión. Es el caso de una cita importada de ICS.
  - Con **varias visitas editables** no se reparte solo (la persona decide cuál crece): el aviso «faltan X» lleva un botón «Añadir X a la visita N» que lo aplica a la primera visita no bloqueada.
  - Si la visita fue editada a mano en la sesión, no se toca y sale el aviso con el botón.
- [ ] **No hay cambios al abrir.** Una cita que ya tenía servicios y visitas que no cuadran sigue igual al abrirla y al guardarla sin tocar nada; el aviso «faltan X» lo deja a la vista y ofrece el botón.
- [ ] Crear una cita sigue igual (derivada de la suma, `withDerivedFirstVisitDuration`); sus tests existentes siguen en verde.
- [ ] El botón «Ajustar a los servicios (X)» (`visits-editor.tsx:359`) también sale al editar (cuando la visita se ha editado a mano o no cuadra) y deja la visita en la suma de los servicios.
- [ ] El planificador «Agenda del día» y los avisos de conflicto usan la duración nueva (ya leen la duración de la visita; comprobarlo con la visita ampliada: «Para 2 h», y «Fuera del horario de trabajo» se evalúa con la duración nueva).
- [ ] El payload de guardar envía la duración nueva en `slots[i].durationMinutes` (cita existente: `SlotSyncItem` con su `id`).
- [ ] Tests (regla 8), en `appointment-form.test.tsx` modo `edit` con una cita de 1 servicio de 30 min y 1 visita de 30 min:
  1. añadir un servicio de 1 h → la visita pasa a 1 h 30 y el resumen dice «Servicios 1 h 30 · Visitas 1 h 30»;
  2. cambiar ese servicio a 2 h → 2 h 30; quitarlo → vuelve a 30 min;
  3. con la duración de la visita editada a mano → añadir un servicio no la cambia y aparece el botón «Añadir X a la visita 1»;
  4. visita `IN_PROGRESS` → no cambia y no ofrece el botón sobre ella;
  5. con dos visitas editables → no cambia ninguna y el botón actúa sobre la primera;
  6. abrir y guardar sin tocar → `slots[0].durationMinutes` sin cambios.
### B

- [ ] Al abrir `AgendaItemSheet` no se enfoca ningún control de formulario: el foco va al propio panel (`onOpenAutoFocus` con `preventDefault` y foco al contenido, que Radix ya marca con `tabIndex=-1`), así que lectores de pantalla y teclado siguen dentro del diálogo.
- [ ] Hacerlo **en `SheetContent`** (prop por defecto, p. ej. `autoFocus = 'content'`, con `'first'` como opción para quien quiera enfocar el primer campo), no solo en este panel. Revisar con `grep` los demás `SheetContent`, `ResponsiveModal` y `AdaptiveDrawer` de la app: los paneles de detalle no deben abrir teclado ni selector al aparecer en móvil. Los formularios que hoy dependan de enfocar el primer campo en escritorio lo piden explícitamente (`'first'`) o solo con puntero fino (`matchMedia('(pointer: fine)')`); decidir y anotar en el log.
- [ ] El foco vuelve al elemento que abrió el panel al cerrarlo (comportamiento de Radix, no se rompe).
- [ ] Tests (regla 8, jsdom): al abrir `AgendaItemSheet` con mecánicos, `document.activeElement` no es el `<select>` y sí está dentro del panel; en un `SheetContent` con `autoFocus='first'` el primer campo recibe el foco.

### Común

- [ ] Docs: `docs/product/features.md` (F-APPT) solo si describe la regla de A; ADR 0007 no cambia. `docs/architecture/design-system.md`: una línea sobre el foco al abrir paneles (contenido por defecto, primer campo solo si se pide).
- [ ] Changelog (Correcciones): «Editar una cita: al añadir o cambiar servicios, la duración de la visita en «¿Cuándo?» se actualiza con la suma de los tiempos, y se avisa si faltan minutos.» y «Agenda en el móvil: al abrir el detalle de una cita ya no se despliega solo el selector de mecánico.»

## Trampa de implementación (leer antes de programar)

`VisitsEditor` recibe `effectiveVisits` y su `update()` escribe de vuelta ese array completo en el estado del formulario, es decir, **hornea en el estado la duración derivada** (`visits-editor.tsx:99-100`). Si en edición se usa un valor derivado `duración + (total − totalInicial)` calculado en un `useMemo`, la diferencia se aplica dos veces en cuanto el usuario toca cualquier campo de la visita (hora, día, elevador).
Hacerlo como **cambio de estado puntual**: en `setJobs`, cuando `mode === 'edit'`, calcular el total antes y después con `appointmentTitleAndMinutes(buildAppointmentJobs(...))` y, si cambia, parchear **una vez** la duración de la visita destino en el estado (con `setVisits`). Nada de derivados en edición. La derivación de `withDerivedFirstVisitDuration` queda solo para crear.
Además hay que distinguir «editada a mano en esta sesión» de «ya existía» (hoy ambos son `durationTouched: true`): p. ej. un campo `durationEdited` que pone `true` solo `DurationInput` de la visita, o cargar las visitas existentes con `durationTouched: false` y condicionar por `!isVisitLocked(visit)` en lugar de `!visit.id`. Elegir lo que toque menos código.

## Fuera de alcance

- Backend y cualquier cambio de modelo de datos.
- Repartir automáticamente el tiempo entre varias visitas, o dividir una visita larga (`split`) al crecer.
- La OT y los diálogos de visitas de la OT (`work-order-visits-dialog`, `slot-planner-dialog`), que no pasan `servicesMinutes`.
- En la captura, la visita de 30 min de las 8:00 sale «Fuera del horario de trabajo (08:00–08:30)». Puede ser un ajuste legítimo de la agenda del taller y no es de esta tarea; **anotarlo en el log** si, con la duración corregida, el aviso resulta confuso.

## Decisiones abiertas (preguntar al usuario antes de implementar)

- Con varias visitas editables, ¿el botón «Añadir X a la visita N» debe ir a la primera o a la última visita no bloqueada? Propuesta por defecto: la primera.
- Si se **reducen** los servicios por debajo de la suma de varias visitas, se mantiene el aviso (no hay «sobran X»). ¿Se quiere un aviso equivalente («sobran X»)? Propuesta por defecto: sí, solo informativo.

## Plan sugerido por agente

1. **frontend**: A — `setJobs` en modo `edit`, campo «editada a mano», botón del aviso y condición del «Ajustar a los servicios» en `visits-editor.tsx`. B — foco al abrir en `SheetContent` y revisión de los demás paneles.
2. **qa**: los 6 tests de A, los de B y una pasada de las suites de `appointments`, `planning` y `schedule`.

## Verificación

```bash
cd apps/frontend && pnpm lint && pnpm build && pnpm test -- appointments planning schedule components/ui
npx eslint src/features/appointments src/features/planning src/features/schedule src/components/ui/sheet.tsx   # sin errores nuevos
cd ../.. && node scripts/docs/generate.mjs --check
# Docker local: importar un .ics (o abrir una cita existente de 30 min) → Editar → añadir dos servicios de 1 h → «¿Cuándo?» muestra 2 h 30 y «Agenda del día: Para 2 h 30» → guardar → la cita ocupa 2 h 30 en el calendario
# iPhone (o Safari iOS en el simulador / modo móvil): agenda → pulsar una cita → el detalle se abre sin desplegar «Mecánico»; tocar el selector sí lo abre
```
