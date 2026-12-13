# T-0050 · log

> Lo lee la próxima sesión en lugar del historial de la conversación. Telegráfico. Máx. ~40 líneas por iteración.

## 2026-12-10 · iteración 1 · opus-5.5/alto

**Resultado:** hecho — pendiente de prueba manual en iPhone (arrastre y deslizar, no testeables en jsdom).

**Causa**
- vaul y Radix cerraban drawers y diálogos al deslizar o pulsar fuera; se perdían datos.
- vaul 1.1.2 con `dismissible=false` ignora todo cierre de Radix; solo bloquea arrastrar desde el primer snap.

**Cambios**
- `apps/frontend/src/components/ui/{drawer,dialog,sheet}.tsx` — Drawer con `dismissible={false}` por defecto; `DrawerContent` con `onRequestClose` y `showHandle`; Dialog y Sheet bloquean pulsar fuera y tienen `closeOnOutside`, `onRequestClose` (Escape y X).
- `apps/frontend/src/shared/ui/use-dirty-guard.ts` — hook nuevo: `requestClose`, `dirtyProps` (`input`/`change` de captura), `isDirty` explícito.
- `shared/ui/responsive-modal.tsx` (`FormModal`), `adaptive-drawer.tsx`, `side-panel.tsx` — `isDirty?`. AdaptiveDrawer conserva su `onRequestClose` (asistente).
- `shared/ui/entity-picker.tsx` — emite `input` al elegir.
- Diálogos con `useDirtyGuard`: slot-planner, work-order-visits, import-review-dialog, reserve-time-dialog, force-delete-work-order-dialog, tenant-users-manager, card-customize-dialog (rama móvil a `AdaptiveDrawer`), tag-chip.
- `isDirty={false}` en autoguardado: panel lateral de la OT, resumen de precios y los 3 drawers de detalle del fichaje.
- `shared/ui/app-shell/sidebar.tsx` — sidebar móvil con `closeOnOutside`.
- `MoreHorizontal` → `EllipsisVertical` en 4 ficheros.
- Tests (jsdom por fichero): `shared/ui/responsive-modal.test.tsx` (20), `shared/ui/adaptive-drawer.test.tsx` (8); `src/test/setup.ts`; `vite.config.ts` incluye `.test.tsx` y `setupFiles`.
- Deps dev: `jsdom`, `@testing-library/{react,user-event,jest-dom}`.

**Decisiones**
- D-322 Drawer con `dismissible={false}`; Escape y X por `onRequestClose` — vaul ignora cierres de Radix.
- D-323 `useDirtyGuard` con detección por eventos de captura — cubre de golpe los formularios sin tocarlos uno a uno.
- D-324 `closeOnOutside` solo en navegación — un menú no tiene datos que perder.
- D-325 jsdom por fichero (continúa D-209) — los tests de lógica pura siguen en node.
- D-326 sin aviso de descartar en diálogos que guardan al momento o con una sola elección — no hay nada que perder.

**Verificación**
- `pnpm test` ✅ 361/361 (Vitest) + 7/7 (node --test) · `pnpm build` ✅ · eslint de los 29 ficheros tocados ✅ 0 errores · sin `MoreHorizontal` · Docker local levantado.
- `pnpm lint` global ✗ 14 errores en 12 ficheros no tocados (`set-state-in-effect`, `no-explicit-any`): deuda previa.

**Pendiente / riesgos**
- Arrastre entre snaps y deslizar: no testeables en jsdom; prueba manual en iPhone.
- Falso positivo aceptado: escribir en el buscador de un selector marca el formulario como modificado.
- Sin test de `SidePanel` en escritorio (Sheet).
- Sin aviso de descartar (D-326): `agenda-item-sheet` y su diálogo «Anular», `appointment-leftover`, `auto-plan`, `workflow-columns`, panel de pendientes de `schedule-page`. Ya no se cierran al pulsar fuera.
- Lint global del frontend: tarea aparte por crear.
- Commit y merge: a cargo del usuario.
