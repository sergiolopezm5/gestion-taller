# T-0078 · log

> Lo lee la próxima sesión en lugar del historial de la conversación. Telegráfico. Máx. ~40 líneas por iteración.

## 2026-12-15 · iteración 1 · Sonnet/medio (orquestado por Opus 5.5/medio)

**Resultado:** hecho — «Añadir descripción» oculto en servicios de cita (las existentes se siguen viendo); fecha y hora vacías muestran placeholder en iOS. Usuario aprobó tras prueba en Docker local.

**Incidencias**
- El agente se cortó por límite de uso y se reanudó.
- El worktree partía de `main` (a083992), base antigua. El cambio se llevó a `dev` como parche; conflicto trivial en `create-work-order-form.test.tsx` (dos `describe` añadidos al final).

**Cambios** (solo frontend)
- `features/workOrderServices/components/planned-services-editor.tsx` — prop `allowAddDescription` (por defecto `true`). `appointment-form.tsx` la pasa a `false`. Nueva OT no cambia.
- `shared/ui/date-input.tsx` (nuevo) — `DateInput` (`yyyy-mm-dd`); `className` al contenedor, `inputClassName` al input.
- `shared/ui/picker-placeholder.tsx` (nuevo) — texto superpuesto «dd/mm/aaaa» / «--:--»: solo si vacío y en iOS; `pointer-events-none`, `text-muted-foreground`, `aria-hidden`.
- `shared/ui/time-input.tsx` — muestra el mismo placeholder; nueva prop `fieldClassName`.
- Migrados a `DateInput`: `planning/components/visits-editor.tsx` (día de la visita), `assistant/components/slot-picker.tsx`, `calendarIntegrations/components/calendar-migration-panel.tsx` (desde/hasta), `purchaseOrders/components/purchase-order-editor-dialog.tsx`, `goodsReceipts/components/goods-receipt-editor-dialog.tsx`, `supplierInvoices/components/supplier-invoice-header-fields.tsx`, `supplierRectificationInvoices/components/supplier-rectification-invoice-editor-dialog.tsx`.
- `docs/architecture/design-system.md` — fila «Fecha y hora».

**Decisiones**
- iOS se detecta con `CSS.supports('-webkit-touch-callout','none')` en render, sin user agent — solo existe en WebKit de iOS (Safari y PWA), es el criterio del `@supports` de `index.css` y se simula en tests; el CSS puro no se prueba en jsdom. (D-447)
- Descripciones existentes de servicios de cita se siguen viendo y editando (D-428).

**Fuera de alcance (no migrados)**
- `datetime-local` (`receive-vehicle-dialog`, `admin-create-entry-dialog`, `work-order-planning-controls`): no trivial.
- `time-entry-history` (`type="date"` con icono `pl-9`; nunca vacío).
- `weekly-schedule-editor` y `slot-time-actions` (`type="time"` sueltos): `TimeInput` añadiría botón de borrar y cambiaría el diseño.
- `create-vehicle-form` ITV y seguro: van por `TextFormField`, sin variante de fecha.

**Verificación**
- Tests: `shared/ui/date-input.test.tsx` y `shared/ui/time-input.test.tsx` (iOS simulado con `vi.stubGlobal('CSS')`: placeholder si vacío, no con valor, no sin iOS); `appointment-form.test.tsx` (sin «Añadir descripción»; con descripción existente, el textarea se ve); `create-work-order-form.test.tsx` (Nueva OT sigue con el botón).
- `pnpm lint` ✅ · `pnpm build` ✅ · `vitest run` completo con T-0077 + T-0078: 165 ficheros / 1367 tests ✅ · suites afectadas en la rama: 79 ficheros / 639 tests ✅.
- Docker local: prueba manual aprobada por el usuario.

**Pendiente / riesgos**
- Falta comprobar en iPhone real o simulador iOS (Safari y PWA): «dd/mm/aaaa» y «--:--» aparecen con vacío y desaparecen al elegir; Firefox móvil sin duplicados. No disponible en el entorno de la tarea.
- Los campos `datetime-local`, `type="date"` y `type="time"` listados arriba siguen sin placeholder en iOS; tarea aparte si se quieren.
