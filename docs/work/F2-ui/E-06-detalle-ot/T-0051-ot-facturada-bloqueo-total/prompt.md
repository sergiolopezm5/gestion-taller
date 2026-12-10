---
id: T-0051
titulo: OT facturada totalmente bloqueada y cierre de fichajes en marcha al facturar
fase: F2-ui
tipo: bug
feature: F-WO
prioridad: P1
estado: preparado
creado: 2026-12-10
epica: E-06
lanzar:
  modelo: opus
  esfuerzo: high
  modo: plan
  comando: claude --model opus --effort high --permission-mode plan
agentes: [backend, frontend, qa, security]
rama: fix/T-0051-ot-facturada-bloqueo-total
depende_de: []
---

# T-0051 · OT facturada totalmente bloqueada

## Cómo lanzarlo

Lanza `claude --model opus --effort high --permission-mode plan` desde la raíz del repo y escribe `/ejecutar T-0051`.
¿Por qué esta configuración? Toca backend y frontend sobre datos facturados, incluida una escritura en la transacción de facturar.

## Objetivo

Una OT facturada tiene que quedar **totalmente bloqueada** (D-311):
- No se crea, edita ni borra nada: servicios, líneas de M.O. o material, fichajes, inspecciones, firma, tags, notas, km, solicitudes de compra…
- Si al facturar hay fichajes en marcha:
  - el diálogo de facturar lo avisa;
  - la facturación los cierra automáticamente.

Hoy el panel lateral sí se bloquea, pero el principal no: las capturas muestran notas, km, M.O. y material editables en una OT facturada.

## Contexto mínimo (leer solo esto)

**Guarda backend**
- `apps/backend/src/work-orders/lib/work-order-edit-guard.ts:17-31` (`assertWorkOrderEditable`, 409).
- Ya la usan: PATCH de la OT, firma, check-in, tags, estado, servicios, M.O., material, fichajes (salvo `stopEntry`, `time-entries.service.ts:388`), visitas y estanterías.
- **Sin guarda**: `inspections/work-order-inspections.service.ts` entero. Solo usa `ensureWorkOrderExists` (`:463-472`), así que `applyTemplate`, `applyTemplateToService`, `unlink`, `remove`, `update`, `updateItem`, `resetItem`, `complete` y `uncomplete` funcionan en una OT facturada.
- Tampoco tienen guarda la liberación de estantería ni la creación de solicitudes de compra con `workOrderId`: revisar.

**Facturar**
- `work-orders.service.ts:639-667`: solo asigna el número y pone `invoicedAt`.

**Contexto de solo lectura (frontend)**
- `apps/frontend/src/features/workOrders/model/work-order-read-only-context.tsx` (`useWorkOrderReadOnly`).
- Lo respetan: el panel lateral, la barra de tags, `work-order-tab-toolbar.tsx` y la pestaña Planificación.

**Lo que NO lo respeta (frontend)**
- `work-order-summary-cards.tsx`: notas, km, combustible, cliente y vehículo temporales, diálogos.
- `workOrderServices/components/service-card.tsx`:
  - nombre `:1290-1336`, estado `:1340-1389`, menú `:1390-1417`, nota `:1445-1463`;
  - «Añadir M.O.» `:1505-1512`, fichajes `:1556-1565`, «Añadir material» `:1613-1621`, inspecciones `:1673-1750`.
- `reorderable-editable-table.tsx:209-312`: no tiene prop `readOnly`.
- `services-tab.tsx`: reordenar `:315-338`, borrar `:270-279`, `createDefaultServiceMutation` `:127-139`.
- `workOrderInspections/components/inspection-card.tsx:82,208,215`.
- Borrado de filas: `work-order-parts-table.tsx:141-143` y `work-order-labors-table.tsx:152-154`.
- `timeEntries/components/work-order-time-entries-tab.tsx:115-135,159-192`.
- `work-order-consent-section.tsx:100-106`.
- Solicitud de compra: en `work-order-procurement-tab.tsx:152-157` y en el menú de `work-order-detail-header.tsx:210-215`.

**Diálogo de facturar**
- `features/workOrders/components/invoice-work-order-dialog.tsx`.

## Requisitos / criterios de aceptación

**Backend**
- [ ] `assertWorkOrderEditable` en todos los métodos de escritura de inspecciones, en `stopEntry`, en la liberación de estantería y en las solicitudes de compra con `workOrderId` de una OT facturada.
- [ ] `invoice()` en una sola transacción:
  1. Cierra los fichajes en marcha de la OT (`endedAt = now`).
  2. Recalcula los minutos trabajados del servicio y de la OT con el servicio de métricas existente.
  3. Factura.
- [ ] El frontend puede saber si hay fichajes en marcha y de quién: un campo en el detalle de la OT, o la consulta de fichajes existente con un filtro de abiertos. Elegir la opción más barata y documentarla.

**Frontend**
- [ ] Con la OT facturada no hay **ningún** control editable en el detalle: todo lo listado arriba se oculta o se deshabilita. `ReorderableEditableTable` recibe una prop `readOnly`.
- [ ] La firma pendiente de una OT facturada no se puede recoger.
- [ ] El diálogo de facturar muestra un aviso en tono `warning`: «Hay N fichajes en marcha (mecánico · desde hh:mm). Se cerrarán al facturar.»

**Tests (regla 8)**
- [ ] Backend:
  - 409 en cada método de inspecciones y en `stopEntry` sobre una OT facturada;
  - facturar con fichajes en marcha los cierra y recalcula minutos;
  - aislamiento: no se cierran fichajes de otro tenant.
- [ ] Frontend: render del detalle facturado sin controles editables (tarjetas, servicio, fichajes, inspecciones).

**Docs y changelog**
- [ ] Docs: `docs/product/features.md` (F-WO: bloqueo al facturar) y, si aplica, la línea de la guarda en `docs/architecture/backend.md`.
- [ ] Changelog: «Una OT facturada queda totalmente bloqueada (también inspecciones y fichajes). Al facturar se avisa de los fichajes en marcha y se cierran automáticamente.»

## Fuera de alcance

- El borrado forzado de una OT facturada por SUPERADMIN: se mantiene.
- Rediseñar el diálogo de facturar.

## Decisiones abiertas (preguntar al usuario antes de implementar)

- ninguna

## Plan sugerido por agente

1. **backend**: guardas, cierre de fichajes en `invoice()` y dato de fichajes en marcha.
2. **frontend**: aplicar el solo lectura a todos los componentes y el aviso del diálogo.
3. **qa**: tests de backend y frontend.
4. **security**: revisar la transacción de facturar y el tenant.

## Verificación

```bash
cd apps/backend && npx eslint <ficheros tocados> && pnpm build && pnpm test
cd ../frontend && pnpm lint && pnpm build && pnpm test
cd ../.. && node scripts/docs/generate.mjs --check
```

Manual en Docker local:
1. Iniciar un fichaje en una OT.
2. Facturar: aparece el aviso y el fichaje queda cerrado.
3. En la OT facturada: no se puede editar ni borrar nada en ninguna pestaña.
