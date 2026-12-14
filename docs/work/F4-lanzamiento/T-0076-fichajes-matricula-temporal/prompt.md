---
id: T-0076
titulo: Fichajes — mostrar la matrícula y el vehículo temporal de la OT
fase: F4-lanzamiento
tipo: bug
feature: F-TIME
prioridad: P2
estado: preparado
creado: 2026-12-14
epica: —
lanzar:
  modelo: sonnet
  esfuerzo: medium
  modo: acceptEdits
  comando: claude --model sonnet --effort medium --permission-mode acceptEdits
agentes: [frontend, qa]
rama: fix/T-0076-fichajes-matricula-temporal
depende_de: []
---

# T-0076 · Fichajes: mostrar la matrícula y el vehículo temporal de la OT

## Cómo lanzarlo

`claude --model sonnet --effort medium --permission-mode acceptEdits` desde la raíz del repo (rama desde `dev`) y escribe `/ejecutar T-0076`.
¿Por qué esta configuración? Bug acotado, solo frontend, con la causa localizada.

## Objetivo

Reportado en v0.6.1: en los formularios de fichajes, el selector y la tarjeta solo muestran la matrícula cuando el vehículo está dado de alta. Si la OT tiene un **vehículo temporal** (matrícula, marca y modelo guardados en la OT), solo se ve «— · #123». Resultado esperado: siempre se ve la matrícula (real o temporal) con la marca y el modelo, y se puede buscar por ellos.

## Causa (confirmada)

El backend ya envía los datos: `GET /work-orders` devuelve `vehiclePlateText`, `vehicleBrandText` y `vehicleModelText`, y `ENTRY_INCLUDE` de `time-entries.service.ts:26-45` los incluye. Tres componentes solo leen `vehicle?.plate`:
- `apps/frontend/src/features/timeEntries/components/start-timer-modal.tsx:117-120` (`getWoLabel`), `:150-152` (texto de búsqueda) y `:155` (`renderItem`).
- `apps/frontend/src/features/timeEntries/components/admin-create-entry-dialog.tsx:159` (etiqueta) y `:161` (búsqueda).
- `apps/frontend/src/features/timeEntries/components/active-timer-widget.tsx:41` (tarjeta «Fichaje activo»).

Viene de T-0029, que añadió marca y modelo al vehículo temporal y no actualizó estos componentes. No es una regresión de v0.6.1.

## Contexto mínimo (leer solo esto)

- `apps/frontend/src/features/workOrders/lib/work-order-display.ts:21-30`: ya existen `getWorkOrderVehiclePlate` y `getWorkOrderVehicleBrandModel` (tipo estructural `WorkOrderDisplaySource`).
- `apps/frontend/src/features/timeEntries/lib/time-entry-display.ts`: repite la lógica a mano (`getTimeEntryVehicleLabel`).
- Misma pauta fuera de fichajes: `apps/frontend/src/features/customers/pages/customer-detail-page.tsx:323`.

## Requisitos / criterios de aceptación

- [ ] Un helper en `work-order-display.ts`, `getWorkOrderVehicleLabel(order, fallback)`, que devuelva «matrícula · marca modelo» (real o temporal). Opcionalmente, `getWorkOrderSearchText(order)` con número de OT, matrícula, marca, modelo y cliente.
- [ ] `time-entry-display.ts` delega en el helper; no queda lógica duplicada.
- [ ] `start-timer-modal`, `admin-create-entry-dialog` y `active-timer-widget` usan el helper. En los dos selectores, la etiqueta y la búsqueda incluyen los datos temporales; en la lista, la marca y el modelo van en la línea secundaria.
- [ ] `customer-detail-page.tsx:323` pasa al mismo helper.
- [ ] Tests (regla 8):
  - `start-timer-modal` y `admin-create-entry-dialog`, con una OT `vehicle: null, vehiclePlateText: '1234ABC', vehicleBrandText: 'Seat'`: se ve la matrícula y se encuentra buscando «1234» o «Seat»;
  - `active-timer-widget` con un fichaje de esa OT;
  - test unitario del helper (real, temporal, vacío).
- [ ] Docs: ninguna (si `frontend-map` cambia, regenerar).
- [ ] Changelog (Correcciones): «Fichajes: el selector de OT y el fichaje activo vuelven a mostrar la matrícula y el vehículo aunque el vehículo no esté dado de alta.»

## Fuera de alcance

- Backend.
- Unificar las demás copias de la lógica (`workflow/model/card-display.ts:8`, `shelves/components/work-order-shelf-control.tsx:26`, `work-order-info-panel.tsx:205`). Anotarlas en el log como deuda.

## Decisiones abiertas (preguntar al usuario antes de implementar)

- ninguna

## Plan sugerido por agente

1. **frontend**: helper, los tres componentes y la ficha del cliente.
2. **qa**: los tests de arriba y la suite de `timeEntries`.

## Verificación

```bash
cd apps/frontend && pnpm lint && pnpm build && pnpm test -- timeEntries workOrders/lib customers
cd ../.. && node scripts/docs/generate.mjs --check
# Docker local: crear una OT con vehículo temporal (matrícula 1234ABC, Seat Ibiza) → Fichajes → Iniciar fichaje: se ve «1234ABC · Seat Ibiza · #N» y se encuentra buscando «1234»; iniciar → la tarjeta «Fichaje activo» enseña la matrícula
```
