# T-0055 · log

> Lo lee la próxima sesión en lugar del historial de la conversación. Telegráfico. Máx. ~40 líneas por iteración.

## 2026-12-12 · iteración 1 (4 rondas con el usuario) · opus-5.5/high

**Resultado:** hecho — front verificado; qa LISTO en las 3 iteraciones; Docker local probado por el usuario. Cierra E-06. Commit y merge a cargo del orquestador.

**Cambios**
- `features/workOrderServices/components/work-tab.tsx` — pestaña «Trabajos» (sustituye «Servicios»; M.O. y Materiales fuera). Contador = nº de servicios solo con 2 o más (D-348).
- `service-card.tsx` (1885 líneas) partido en `work-tab`, `service-card` (modo single), `service-card-header`, `service-status-select`, `general-section`, `labor-section`, `material-section` (582 líneas, máximo), `section-add-header`, `line-suffix-input`, `service-note`, `service-inspections-section`, `service-time-block`, `delete-service-dialog`, `reorder-services-dialog`, `line-move-menu`.
- Hooks `use-work-lines`, `use-service-patch`, `use-service-inspections`; lib `line-completeness`, `line-field-styles`, `service-labels`; `shared/ui/add-button.tsx`.
- Borrados: `labors-tab`, `work-order-labors-table`, `materials-tab`, `work-order-parts-table`, `work-order-parts-tab`, `labors-table`, `inline-tags-editor`.
- `shared/ui/entity-picker.tsx` — foco directo en la búsqueda (`autoFocusSearch`, input proxy en pointerdown para iOS); flechas desde el buscador (D-354).
- `part-editor-dialog` — buscador → nombre/referencia → cantidad/precio/descuento → inventario → «Más opciones» (D-355, D-356).
- `shared/ui/reorderable-editable-table` — props opcionales `addInSummary`, `addLabelCompact`, `row.menu`, `row.tone`, `row.warning`, `hideHeaderWhenEmpty`; los editores de compras no cambian.
- `work-order-pricing-summary.tsx` — `WorkOrderTotalsBar` con `calculatePricingTotals` (D-350).
- `start-timer-modal` — principal preseleccionado con varios servicios.
- Backend: `deleteWorkOrderServiceRequest` con `moveLinesTo`; `dashboard.widgets`, `users.service`, `time-entries.controller`, PDF `fichajes-<fecha>.pdf` (rename D-347).
- Docs: glossary, features (F-SRV, F-PARTS, F-TIME), design-system (deuda), roadmap, frontend-map.

**Decisiones**
- D-346 a D-356 en `decisions/LOG.md`.
- Sustituye la vista plana sin tarjeta de D-312/D-318 (D-348); la barra fija al pie de D-318 (D-350).

**Verificación**
- frontend: `pnpm build` ✅ · `pnpm test` 566/566 ✅ (~107 nuevos: work-tab 57, part-editor-dialog 11, entity-picker 6, line-completeness, work-order-pricing, work-order-totals-bar, service-status-select, start-timer-modal, purchase-order-lines-editor, work-order-detail-ui) · `pnpm lint` 12 errores + 1 warning preexistentes, idénticos en `dev` (ficheros ajenos).
- backend: `pnpm build` ✅ · `pnpm test` solo los 21 fallos previos (customers ×2, vehicles ×2, capacity, tenant-isolation).
- manual: Docker local probado por el usuario en 4 rondas.

**Pendiente / riesgos**
- iOS: teclado al abrir EntityPicker (input proxy) sin probar en iPhone.
- Arrastre real del diálogo de reordenar: no cubierto por tests; probar en iPhone.
- Vista móvil de líneas: solo verificada por lectura de código.
- `material-section.tsx` en 582 líneas, cerca del límite de 600.
- Código muerto sin borrar: `workOrderParts/components/part-row.tsx`, `add-work-order-part-form.tsx`.
- El editor de solicitudes de compra usa el picker de material sin material temporal.
- Warning jsdom `<div>` dentro de `<tbody>` por DndContext (preexistente).
