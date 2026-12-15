---
id: T-0082
titulo: Fluidos, estructura de la interfaz y acceso rápido desde la OT
fase: F5-features
tipo: ui
feature: F-FLUIDS
prioridad: P2
estado: preparado
creado: 2026-12-15
epica: E-10
lanzar:
  modelo: sonnet
  esfuerzo: high
  modo: plan
  comando: claude --model sonnet --effort high --permission-mode plan
agentes: [frontend, qa]
rama: feat/T-0082-fluidos-ui-estructura-acceso-rapido
depende_de: [T-0073]
---

# T-0082 · Fluidos, estructura de la interfaz y acceso rápido desde la OT

## Cómo lanzarlo

`claude --model sonnet --effort high --permission-mode plan` desde la raíz del repo, en `dev`, y escribe `/ejecutar T-0082`.
¿Por qué esta configuración? Solo frontend y con la API ya hecha; modo plan para aprobar el boceto de las secciones y del drawer antes de escribir.

## Objetivo

Reorganizar lo que ya existe (T-0073) sin tocar el backend: «Fluidos y capacidades» como sección propia del sidebar de la OT, sin buscador, cada tipo de fluido colapsable (solo el aceite de motor abierto), con el producto recomendado primero y las alternativas en una lista colapsable, y un botón de acceso rápido en la tarjeta de vehículo del panel principal que abre un drawer con los fluidos.

## Contexto mínimo (leer solo esto)

- `docs/work/F5-features/E-10-fluidos-mejoras/README.md` y `docs/work/F5-features/E-08-fluidos-por-matricula/T-0073-fluidos-tarjeta-ot-vehiculo/log.md` (D-430 a D-434; D-431 se sustituye por D-448).
- `apps/frontend/src/features/workOrders/components/work-order-info-panel.tsx:268-325` (sección «Vehículo» con `FluidsSection` dentro, en dos sitios: vehículo bloqueado y editable; D-431).
- `apps/frontend/src/features/workOrders/components/work-order-summary-cards.tsx:300-308` (tarjeta de vehículo del panel principal; título = matrícula).
- `apps/frontend/src/features/vehicleFluids/components/fluids-section.tsx`, `vehicle-fluids-card.tsx` y `fluids-result.tsx:106` (el `Input type="search"` «Filtrar fluidos…» que se quita).
- `apps/frontend/src/features/vehicleFluids/lib/group-components.ts` (agrupación por tipo).
- `apps/frontend/src/shared/ui/collapsible-section.tsx` (con `open`/`defaultOpen`/`action`), `components/ui/sheet.tsx` y `components/ui/drawer.tsx` (decidir cuál usa el resto de la OT para paneles laterales; en móvil, casi pantalla completa), `docs/architecture/design-system.md`.
- `apps/frontend/src/features/vehicles/pages/vehicle-detail-page.tsx` (el `Panel` de la ficha no cambia de sitio).

## Requisitos / criterios de aceptación

- [ ] **Sidebar partido (D-448)**: en `work-order-info-panel.tsx`, «Vehículo» y «Fluidos y capacidades» son dos `CollapsibleSection` hermanas (icono de gotas para la segunda). Se quitan los dos `FluidsSection` que hay dentro de «Vehículo». La sección de fluidos solo se pinta si la tarjeta lo haría hoy (función permitida o perfil guardado); no queda un hueco ni una cabecera vacía. Cerrada por defecto, con el resumen (p. ej. «Motor 6,1 L») en la cabecera si hay perfil guardado.
- [ ] **Sin buscador (D-449)**: se elimina el filtro de `fluids-result.tsx` y su estado.
- [ ] **Tipos colapsables (D-449)**: cada grupo de `group-components.ts` (aceite de motor, refrigerante, caja, frenos, dirección, otros) es colapsable; por defecto solo «Aceite de motor» abierto. La cabecera de cada tipo muestra la capacidad (`capacityText`) para verla sin abrir.
- [ ] **Recomendado y alternativas (D-449)**: dentro de cada tipo, el primer producto se muestra como recomendado (insignia «Recomendado», hoy es `note: 'Recomendado'`); si hay más, una lista colapsable «Alternativas (N)» cerrada por defecto. Debe funcionar con los datos actuales (primer producto = recomendado) y, cuando T-0081 esté, usando `role`. Un tipo sin productos no pinta lista.
- [ ] **Acceso rápido (D-448)**: botón con icono de gotas arriba a la derecha de la tarjeta de vehículo del panel principal (`work-order-summary-cards.tsx`), con `aria-label` «Fluidos y capacidades»; abre un drawer propio con la misma tarjeta (mismo componente y mismos hooks, sin duplicar lógica ni peticiones). Solo aparece si la sección de fluidos aparecería. En móvil, drawer a pantalla casi completa con cabecera fija y scroll interno; con el teclado del iPhone abierto no tapa los selectores.
- [ ] Un solo estado de la consulta: abrir el drawer y el sidebar a la vez no lanza dos consultas ni dos diálogos (la consulta vive en un único sitio, p. ej. contexto o clave de TanStack Query compartida; las claves salen de `shared/api/query-keys.ts`).
- [ ] Solo tokens semánticos y primitivas del sistema de diseño; accesible con teclado y lector (foco al abrir el drawer, `Esc`, foco de vuelta al botón).
- [ ] Tests: sección propia visible/oculta según permisos; solo «Aceite de motor» abierto al inicio; alternativas colapsadas y contadas; sin campo de búsqueda; botón de acceso rápido abre y cierra el drawer y comparte estado con el sidebar; la ficha del vehículo sigue mostrando la tarjeta.
- [ ] Docs: `node scripts/docs/generate.mjs` y fila F-FLUIDS en `docs/product/features.md`.
- [ ] Changelog: `- AAAA-MM-DD · T-0082 · F-FLUIDS · Mejora: «Fluidos y capacidades» es una sección propia de la OT, con cada fluido plegable, el producto recomendado primero y sus alternativas aparte; y un botón de acceso rápido en la tarjeta del vehículo.`

## Fuera de alcance

- Selector de proveedor con logos y categoría de IADA (T-0083) e imágenes de botes (T-0085).
- Cambios en el backend.

## Decisiones abiertas (preguntar al usuario antes de implementar)

- Ninguna (el drawer propio y el sidebar partido ya están decididos, D-448).

## Plan sugerido por agente

1. **frontend**: secciones, tipos colapsables, recomendado y alternativas, drawer y botón.
2. **qa**: tests y revisión en móvil con el stack local.

## Verificación

```bash
cd apps/frontend && pnpm lint && pnpm test && pnpm build
cd ../.. && node scripts/docs/generate.mjs --check
# Manual en local (docker-compose up, pnpm tenant:features --fluids-lookup on): OT con 5502NCV y 1234BCD; sidebar, drawer y móvil (iPhone).
```
