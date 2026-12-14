# T-0076 · log

> Lo lee la próxima sesión en lugar del historial de la conversación. Telegráfico. Máx. ~40 líneas por iteración.

## 2026-12-14 · iteración 1 · Opus 5.5/bajo

**Resultado:** hecho — fichajes muestran matrícula y vehículo temporal de la OT, buscables. Usuario aprobó prueba manual en Docker local.

**Causa**
- `start-timer-modal`, `admin-create-entry-dialog` y `active-timer-widget` leían solo `vehicle?.plate`. Con vehículo temporal (`vehiclePlateText/BrandText/ModelText`, T-0029) salía «— · #N» y no se podía buscar.
- No es regresión de v0.6.1. El backend ya enviaba los datos.

**Cambios** (solo frontend)
- `features/workOrders/lib/work-order-display.ts` — `getWorkOrderVehicleLabel(order, fallback='Sin matrícula')` («1234ABC · Seat Ibiza») y `getWorkOrderSearchText(order)` (nº OT, matrícula, marca, modelo, cliente real o de contacto).
- `features/timeEntries/lib/time-entry-display.ts` — delega en el helper.
- `start-timer-modal.tsx`, `admin-create-entry-dialog.tsx` — etiqueta y búsqueda con el helper; en «Iniciar fichaje», marca/modelo y cliente en la línea secundaria.
- `timeEntries/components/active-timer-widget.tsx` — usa `getWorkOrderVehicleLabel`.
- `customers/pages/customer-detail-page.tsx` — columna Vehículo de la tabla de OTs con `getWorkOrderVehicleLabel`.

**Decisiones**
- Ninguna.

**Verificación**
- Tests nuevos: `work-order-display.test.ts` (real, temporal, sin marca/modelo, vacío; texto de búsqueda), `active-timer-widget.test.tsx`; casos T-0076 en `start-timer-modal.test.tsx` y `admin-create-entry-dialog.test.tsx` (OT con `vehicle: null`, `vehiclePlateText: '1234ABC'`, `vehicleBrandText: 'Seat'`: se ve y se encuentra por «1234» y «Seat»). Los 3 de componente fallan con el código anterior.
- `pnpm lint` ✅ · `pnpm build` ✅ · `vitest run` 163 ficheros / 1349 tests ✅
- `generate.mjs` regeneró `frontend-map.md` (solo recuentos).
- Docker local reconstruido (`docker-compose up -d --build`) para prueba manual; usuario aprobó.

**Pendiente / riesgos**
- Deuda fuera de alcance: copias de la lógica de matrícula en `features/workflow/model/card-display.ts:8`, `features/shelves/components/work-order-shelf-control.tsx:26` y `work-order-info-panel.tsx:205`.
- `active-timer-widget.tsx` usa colores de paleta (green-*, amber-700, sombra con rgba) en vez de tokens semánticos.
