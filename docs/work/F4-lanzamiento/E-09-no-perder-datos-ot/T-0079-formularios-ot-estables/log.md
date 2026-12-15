# T-0079 · log

> Lo lee la próxima sesión en lugar del historial de la conversación. Telegráfico. Máx. ~40 líneas por iteración.

## 2026-12-14 · iteración 1 · opus/high (plan) + qa

**Resultado:** hecho — causas 1, 5, 6, 7, 8 y menores de E-09 en el frontend. Falta probar en iPhone.

**Cambios**
- `shared/ui/responsive-modal.tsx` — Drawer/Dialog fijado al abrir (no remonta al girar); banner con errores del cliente (evento DOM); `FormErrorBoundary` en el contenido; prop `guardNavigation`.
- `shared/ui/form-error-boundary.tsx` (nuevo) — error de render local; no tira la app ni el formulario entero.
- `shared/ui/modal-navigation-guard.tsx` (nuevo) — `useBlocker` para gesto atrás (POP) y cambios de ruta con cambios sin guardar.
- `shared/forms/submit.ts` + `shared/forms/describe-errors.ts` (nuevo) — si ningún error es enfocable, aviso en el banner del modal (`fieldLabels` opcional).
- `features/workOrders/components/signature-pad-field.tsx` — `value` controlada; `resetKey` borra solo al cambiar, nunca al montar.
- `features/workOrders/hooks/use-create-work-order-form.ts` (nuevo) — estado de «Nueva OT» por encima del modal, reinicio al abrir. `create-work-order-form.tsx` pasa a presentacional; `workflow-page.tsx` con `isDirty` y `guardNavigation`.
- `features/vehicles/components/vehicle-picker.tsx` — `searchMaxLength` (20 en la OT).
- `features/workOrders/components/work-order-entity-pickers.tsx` — `invalid`/`ariaDescribedBy`, búsqueda 200, teléfono temporal 50, error visible junto al picker.
- `features/appointments/components/receive-vehicle-dialog.tsx` — reset solo al abrir o al cambiar `appointment.id`; firma controlada; `guardNavigation`.
- `features/workflow/components/today/today-view.tsx` + `features/workflow/hooks/use-unavailable-notice.ts` (nuevo) — no cambia de vista con un diálogo abierto.
- Tests nuevos: `shared/forms/describe-errors.test.ts`, `shared/ui/responsive-modal-stability.test.tsx`, `shared/ui/modal-navigation-guard.test.tsx`, `features/workOrders/components/signature-pad-field.test.tsx`, `features/workOrders/components/create-work-order-modal.test.tsx`, `features/appointments/components/receive-vehicle-dialog-stability.test.tsx`, `features/workflow/hooks/use-unavailable-notice.test.tsx`. Adaptado `create-work-order-form.test.tsx`.

**Decisiones**
- D-437 a D-440 (`decisions/LOG.md`). D-440 es el punto donde T-0080 restaurará el borrador.

**Verificación**
- `pnpm lint` ✅ · `pnpm build` ✅
- vitest workOrders, appointments, workflow y shared: 73 ficheros, 661/661 ✅
- suite completa del frontend: 1295/1295 ✅ (qa)
- `node scripts/docs/generate.mjs --check` ✅
- Docker local levantado con la rama.

**Pendiente / riesgos**
- Firma con canvas real solo probada con pad falso (jsdom sin canvas): comprobar en iPhone tras desplegar.
- Al girar, una firma ya hecha puede verse algo estirada si cambia el ancho del pad (ya pasaba antes; no se pierde).
- `WorkflowPage` completa no se monta en tests; se usa un arnés equivalente.
- Commit y merge de `fix/T-0079-formularios-ot-estables`: a cargo del usuario.
