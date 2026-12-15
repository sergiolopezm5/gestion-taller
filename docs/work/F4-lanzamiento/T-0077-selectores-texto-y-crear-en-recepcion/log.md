# T-0077 · log

> Lo lee la próxima sesión en lugar del historial de la conversación. Telegráfico. Máx. ~40 líneas por iteración.

## 2026-12-15 · iteración 1 · Opus 5.5/medio

**Resultado:** hecho — lo escrito en un selector se conserva al cancelar el alta; «Recibir vehículo» permite crear cliente y vehículo. Usuario aprobó tras prueba en Docker local.

**Causa**
- A: `EntityPicker` cerraba con `setOpen(false)` al pulsar crear (en línea y en la lista), sin pasar por `onCloseWithSearch`. El texto solo iba a `onCreateNew` y se perdía al cancelar el alta. `appointment-form` ni pasaba el texto al alta de cliente.
- B: `receive-vehicle-dialog` no tenía `onCreateNew` en sus pickers.

**Cambios** (solo frontend)
- `shared/ui/entity-picker.tsx` — `startCreate()` común a crear en línea y en la lista. Con texto y `onCloseWithSearch`: llama a `onCloseWithSearch(texto)` y luego `onCreateNew(texto)`. Sin él: recuerda {texto, valor} y lo pone en la búsqueda al reabrir (si no hay `initialSearch`) mientras el valor no cambie; se olvida al elegir, limpiar o «Sin asignar».
- `features/appointments/components/appointment-customer-picker.tsx` — `onCreateNew` recibe el texto.
- `features/appointments/components/appointment-form.tsx` — altas con lo escrito, teléfono del contacto y matrícula.
- `features/appointments/components/appointment-quick-create-modals.tsx` — props `customerInitialName`, `customerInitialPhone`, `vehicleInitialPlate`.
- `features/appointments/components/receive-vehicle-dialog.tsx` — altas con `CreateWorkOrderQuickCreate` (igual que Nueva OT). Cliente con nombre y teléfono de la cita; vehículo con matrícula, marca y modelo temporales. Sin cliente, pide crearlo antes. Lo creado se añade a la lista y queda elegido. El firmante sugerido pasa al cliente creado. Cancelar no cierra ni vacía el diálogo. No se tocó su `useLayoutEffect` de reinicio (T-0079).
- `features/workOrders/components/create-work-order-quick-create.tsx`, `work-order-quick-create-entity-dialog.tsx` — `initialPhone`, `initialBrand`, `initialModel` opcionales.
- `features/customers/components/create-customer-form.tsx`, `features/customers/model/customer-schema.ts` — `initialPhone`.
- `features/vehicles/components/create-vehicle-form.tsx`, `features/vehicles/model/vehicle-form-schema.ts` — `initialBrand`, `initialModel`.
- `docs/architecture/design-system.md` — fila EntityPicker.

**Decisiones**
- «Crear» en EntityPicker conserva lo escrito (D-446) — cancelar un alta no debe perder lo escrito; los pickers con valor temporal ya saben convertir el texto.

**Verificación**
- Tests nuevos: `shared/ui/entity-picker.test.tsx` (5; 3 fallan con el código anterior); `features/workOrders/components/create-work-order-form.test.tsx` (1234ABC → crear → cancelar → «Temporal · 1234ABC»); `features/appointments/components/receive-vehicle-quick-create.test.tsx` (4: cliente con contacto y elegido; cancelar conserva km y notas; vehículo con matrícula, marca y modelo de la cita; sin cliente → cliente y luego vehículo).
- `pnpm lint` ✅ · `pnpm build` ✅ · `vitest run` 165 ficheros / 1367 tests ✅ (junto con T-0078).
- Docker local: prueba manual aprobada por el usuario.

**Pendiente / riesgos**
- Si el texto coincide exactamente con una entidad existente, `onCloseWithSearch` la elige y el alta se abre igual. Crearla daría duplicado; el servidor lo rechaza.
- Las listas de clientes y vehículos de «Recibir» se refrescan porque las altas invalidan `['customers']` y `['vehicles']`.
