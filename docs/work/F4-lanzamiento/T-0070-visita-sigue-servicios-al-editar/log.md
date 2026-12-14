# T-0070 · log

> Lo lee la próxima sesión en lugar del historial de la conversación. Telegráfico. Máx. ~40 líneas por iteración.

## 2026-12-14 · iteración 1 · Opus 5.5/medio

**Resultado:** hecho — A (la visita sigue a los servicios al editar) y B (el detalle de cita no despliega «Mecánico» en iPhone). Pendiente: commit y merge del usuario.

**Cambios**
- `apps/frontend/src/features/planning/lib/visits.ts` — `visitFromSlot` ya no marca `durationTouched: true` (significa «cambiada a mano en esta sesión»); nuevo `followMinutes` (duración sin el mínimo de 5 min mientras sigue a los servicios).
- `apps/frontend/src/features/appointments/lib/appointment-form-model.ts` — `followServicesDelta(visits, delta)`.
- `apps/frontend/src/features/appointments/components/appointment-form.tsx` — `setJobs` en edición calcula el total antes/después y parchea una vez la visita; `withDerivedFirstVisitDuration` solo al crear.
- `apps/frontend/src/features/planning/components/visits-editor.tsx` — «faltan X» + «Añadir X a la visita N» (primera no bloqueada); «sobran X» + «Quitar X de la visita N» por visita (min(sobran, duración−5)); «Ajustar a los servicios» también al editar.
- `apps/frontend/src/components/ui/sheet.tsx` — prop `initialFocus: 'content' | 'first'` (por defecto `content`): `onOpenAutoFocus` con preventDefault y foco al panel.
- Tests: `appointment-form.test.tsx` (9 de edición), `appointment-form-model.test.ts` (nuevo, 5), `components/ui/sheet.test.tsx` (nuevo, 3), `features/schedule/components/agenda-item-sheet.test.tsx` (nuevo, 1). Verificado que fallan sin el arreglo.
- Docs: `architecture/design-system.md` (foco al abrir), `_generated/frontend-map.md`.

**Decisiones**
- D-408 — con varias visitas editables, «faltan X» añade a la primera no bloqueada — suele ser la de llegada, igual que «Ajustar a los servicios» (usuario).
- D-409 — «sobran X» con «Quitar X de la visita N» por visita no bloqueada — el usuario quiere elegir de qué visita se quita (usuario).
- D-410 — al editar, la visita sigue a los servicios en `setJobs`, nunca como derivado — `VisitsEditor` escribe lo que pinta; un derivado aplicaría la diferencia dos veces.
- D-411 — `durationTouched` = «cambiada a mano en esta sesión» — distinguir «ya existía» de «editada» tocando lo mínimo.
- D-412 — `SheetContent` enfoca el panel al abrir; `'first'` solo si se pide — en iOS un `<select>` se despliega y un `<input>` abre el teclado.

**Verificación**
- `pnpm lint` ✅ · `pnpm build` ✅ · `pnpm test` ✅ 138 ficheros / 1180 tests · `node scripts/docs/generate.mjs --check` ✅
- Docker local levantado (stack del taller, sin volúmenes `-v`).
- Revisión de paneles: ningún `SheetContent` actual necesita `'first'` (detalle de agenda, «Por organizar», sidebar, asistente y `SidePanel` en escritorio). Los `Drawer` de vaul 1.1.2 ya no enfocan (`autoFocus=false`).

**Pendiente / riesgos**
- Prueba manual en iPhone real del detalle de cita y de «¿Cuándo?»: la hace el usuario.
- Aviso «Fuera del horario de trabajo (08:00–08:30)» de la captura sin tocar (fuera de alcance); lo evalúa el planificador con la duración nueva.
- Fuera de alcance: diálogos de visitas de la OT (no pasan `servicesMinutes`, no ven estos controles).
- `prompt.md` indica `sonnet/medium` como lanzamiento; la ejecución real fue Opus 5.5/medio.
