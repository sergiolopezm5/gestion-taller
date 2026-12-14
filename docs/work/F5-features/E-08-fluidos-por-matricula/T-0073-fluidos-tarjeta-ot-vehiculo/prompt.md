---
id: T-0073
titulo: Fluidos, tarjeta en la OT y en la ficha del vehículo
fase: F5-features
tipo: feature
feature: F-FLUIDS
prioridad: P2
estado: borrador
creado: 2026-12-14
epica: E-08
lanzar:
  modelo: sonnet
  esfuerzo: medium
  modo: plan
  comando: claude --model sonnet --effort medium --permission-mode plan
agentes: [frontend, qa]
rama: feat/T-0073-fluidos-tarjeta-ot-vehiculo
depende_de: [T-0071, T-0072]
---

# T-0073 · Fluidos, tarjeta en la OT y en la ficha del vehículo

> Borrador: se afina con `/nuevo-prompt T-0073` cuando T-0071 y T-0072 estén hechas, con sus endpoints reales.

## Objetivo

Una tarjeta «Fluidos y capacidades» en el panel de vehículo de la OT y en la ficha del vehículo: botón «Consultar fluidos» (con la matrícula del vehículo o la temporal), elegir variante si hay varias, elegir tipo en IADA si el cruce no es único, y ver el resultado (aceite, capacidades con filtro, refrigerante, caja, frenos, dirección) con la fuente de cada dato, la fecha y «Actualizar». Interruptor en Integraciones.

## Contexto mínimo

- `analisis.md` de la épica, sección «Frontend».
- `apps/frontend/src/features/workOrders/components/work-order-info-panel.tsx:269` (sección «Vehículo») y `apps/frontend/src/features/vehicles/pages/vehicle-detail-page.tsx:249`.
- `apps/frontend/src/features/settings/pages/settings-integraciones-page.tsx:45` (interruptor como el de matrícula) y `shared/api/query-keys.ts`.
- `docs/architecture/design-system.md` y `docs/architecture/frontend.md`.

## Requisitos (a concretar)

- Estados: desactivado (sin tarjeta), vacío, consultando, elegir variante, elegir tipo de IADA, resultado, fuente no disponible (con enlace al buscador oficial).
- Solo tokens y primitivas del sistema de diseño; claves en `query-keys.ts`; `httpRequest()`.
- Probar en móvil (iPhone) además de escritorio.
- Changelog para el usuario del taller (Novedades).

## Verificación

```bash
cd apps/frontend && pnpm lint && pnpm build
```
