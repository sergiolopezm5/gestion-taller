# T-0051 · log

> Lo lee la próxima sesión en lugar del historial de la conversación. Telegráfico. Máx. ~40 líneas por iteración.

## 2026-12-10 · iteración 1 · opus/alto

**Resultado:** hecho — prueba manual en Docker local a cargo del usuario; commit a cargo del usuario.

**Cambios**
- `time-entries/time-entries.service.ts` — `stopEntry` con `assertWorkOrderEditable`.
- `shelves/shelves.service.ts` — `release`, `updateAssignment` y `addPickupNote` dan 409 con OT facturada (D-327).
- `purchase-requests/purchase-requests.service.ts` — `assertWorkOrderLinkable` en create y update, solo si el `workOrderId` de cabecera o de línea es nuevo o cambia. Verifica contra el tenant el `workOrderId` de las líneas (antes no).
- `work-orders/work-orders.service.ts` `invoice()` — una transacción y un único `now`: cierra fichajes abiertos, recalcula, libera estantería, cierra visitas, asigna número y `updateMany` con `invoicedAt: null` (count ≠ 1 → 409, se deshace el número) (D-331).
- `work-slots/close-work-order-slots.ts` (nuevo) — función pura extraída de la rama DONE/DELIVERED de `onWorkOrderStatusChange`, que ahora la usa. Sin cambios de DI (WorkSlotsModule importa WorkOrdersModule).
- `work-slots/work-slots.service.ts` — `startSlot` 409 con OT facturada; `autoPlace` llama a `assertWorkOrderPlannable` (D-330).
- Inspecciones: ya tenían `assertWorkOrderEditable` en sus 9 métodos (el prompt estaba desfasado); solo se añadieron tests.
- Frontend: prop `readOnly` en `ReorderableEditableTable`. Con `useWorkOrderReadOnly` sin controles editables en service-card (celdas en `service-card-read-only-cells.tsx`), services-tab, fichajes, inspection-card, inspection-note-field, tablas de M.O. y material, tarjetas resumen, firma pendiente, solicitud de compra y `AssistantOrderButton`.
- Frontend: diálogo de facturar avisa de fichajes en marcha con `queryKeys.workOrderActiveTimeEntries` y `GET /time-entries?workOrderId&active=true` (D-329). Aviso ámbar pasa a tokens `warning`.

**Decisiones**
- D-327 estantería liberada al facturar — una OT facturada no cambia de estado.
- D-328 fichajes abiertos de OT ya facturadas no se migran; se cierran con `autoStopRunning` — decisión del usuario.
- D-329 aviso con la consulta existente — coste cero en backend.
- D-330 visitas cerradas al facturar; pausar, terminar, quitar y desplanificar siguen permitidos — una visita podía abrir un fichaje en OT facturada (hallazgo de security).
- D-331 escritura atómica de `invoice()` — dos facturaciones simultáneas consumían dos números (SEC-47, cerrada).

**Verificación**
- Backend: build ✅ · 3066 tests ✅ · 21 fallos preexistentes e idénticos en dev (customers, vehicles, capacity, security/tenant-isolation).
- Frontend: build ✅ · 373 tests ✅ (6 nuevos de solo lectura y aviso) · lint 15 previos, ninguno en ficheros de la tarea.
- `security`: APTO. Abre SEC-46 (P3) y anota SEC-04 como parcial.
- Docker local levantado para prueba manual (pendiente del usuario).

**Pendiente / riesgos**
- OT facturadas en producción que aún ocupan estantería: solo se liberan si otra OT la ocupa a la fuerza (`assign` con `force`). Comprobar antes de desplegar: `WorkOrderStagingAssignment` con `releasedAt IS NULL` y OT con `invoicedAt IS NOT NULL`.
- Las M.O. `IN_PROGRESS` no cambian de estado al facturar.
- `service-card.tsx` tiene unas 1800 líneas (se parte en T-0055).
- Duda de UX abierta: el estado del servicio en solo lectura se muestra como texto gris; ¿`StatusBadge`?
- SEC-46 (carrera de milisegundos entre comprobación y facturación): arreglo futuro con `SELECT … FOR UPDATE` de la OT.
