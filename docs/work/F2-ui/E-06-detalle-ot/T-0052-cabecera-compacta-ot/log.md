# T-0052 · log

> Lo lee la próxima sesión en lugar del historial de la conversación. Telegráfico. Máx. ~40 líneas por iteración.

## 2026-12-10 · iteración 1 · opus/alto

**Resultado:** hecho — revisado por el usuario en móvil (390 px) en Docker local; commit y merge a cargo del usuario.

**Cambios**
- `workOrders/components/work-order-detail-header.tsx` — reescrito. Fila 1: título + ⋮ ghost (Asistente, Facturar, Detalles, Solicitud de compra, Eliminar). Escritorio (≥768): estado, prioridad, estantería y entrega siempre en una línea; tags siempre con «Nuevo tag». Móvil: triggers compactos en una línea; en ampliada, todos y la presencia antes de las tarjetas. Compacta: 3 líneas con icono (cliente · teléfono; matrícula · marca modelo · VIN; notas si hay). Ampliada: tarjetas en lugar de esas líneas. Toggle «Más/Menos información» guardado en `localStorage` `gt:work-order-detail:header-expanded`. Fuera «Registrar entrada», «Entregar vehículo» y la flecha atrás.
- `pages/work-order-detail-page.tsx` — eliminado el plegado automático (constantes, estados, medición de `maxHeight`, `ResizeObserver`, botones Auto/chevron). Pestañas `sticky top-0` (`main` en móvil, panel izquierdo en xl); constante `TAB_TRIGGER_CLASS`.
- `workOrders/components/work-order-status-menu.tsx`, `work-order-planning-controls.tsx`, `shelves/components/work-order-shelf-control.tsx` — variante `compact`, `className`, `hideWhenEmpty` (estantería); sin chip dentro de chip.
- `workflow/components/tag-chip.tsx` — `AddTagMenu size="control"`; `work-order-tags-bar.tsx` lo usa.
- `workOrders/components/work-order-info-panel.tsx` — estado y prioridad en español; campo «Vehículo» con la presencia («En el taller desde…»). `workOrders/lib/work-order-display.ts` — `getWorkOrderPresence`. `shared/lib/date-time.ts` — `formatShortDeadline`.
- `workOrders/components/fuel-level-selector.tsx` — tramos llenos en `warning/20`, el primero en `destructive/15`; solo tokens.
- `workOrders/components/work-order-title-editor.tsx` — sin prop `collapsed`.
- `shared/ui/app-shell/topbar.tsx` — flecha de volver también desde `lg` en rutas `isDetail`. Quitadas las flechas propias de Cliente, Vehículo y Material (`customer-detail-page`, `vehicle-detail-page`, `inventory-item-detail-page`).
- Tests nuevos: `work-order-detail-header.test.tsx` (escritorio, móvil, persistencia, ⋮ por rol y facturada), `topbar.test.tsx`, `fuel-level-selector.test.tsx`; casos de `formatShortDeadline` en `date-time.test.ts`.
- Docs: `design-system.md` (fila Detalle y §Cabecera de detalle compacta), `_generated/frontend-map.md`.

**Decisiones**
- D-332 — la flecha de volver va en el topbar también en escritorio (≥lg) en todas las rutas `isDetail`; se quitan los botones propios de Cliente, Vehículo y Material. Los «Volver a …» de los detalles de Proveedores se mantienen (acciones con texto). Porqué: una sola flecha en el mismo sitio en toda la app.
- D-333 — ajustes de D-315 tras probarlo: móvil y escritorio difieren en la cabecera. Escritorio: todo visible en una línea. Móvil: controles compactos, vacíos solo en ampliada; presencia del vehículo en el panel «Orden» (y en móvil, en ampliada). Porqué: en escritorio sobra espacio; en móvil hay que caber en 390 px.

**Verificación**
- `pnpm build` ✅ · `pnpm test` ✅ 44 ficheros / 396 tests · node:test del server ✅.
- `pnpm lint` 15 problemas, idénticos a los de `dev` (ninguno nuevo, ficheros ajenos).
- `node scripts/docs/generate.mjs --check` ✅.
- Docker local levantado; revisión manual del usuario en móvil.

**Pendiente / riesgos**
- La firma sin recoger ocupa mucho espacio bajo la cabecera. T-0053 la hace plegable; la cabecera deja el hueco `summaryAddon` para el aviso amarillo.
- Tablet (768–1279 px) usa la variante de escritorio; fuera de la épica (E-06).
- El lint global de `dev` falla con 15 errores previos (deuda, ver STATUS).
