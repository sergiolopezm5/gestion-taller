---
id: T-0052
titulo: Cabecera compacta de la OT (móvil y escritorio) con «+ información»
fase: F2-ui
tipo: ui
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
agentes: [frontend, qa]
rama: feat/T-0052-cabecera-compacta-ot
depende_de: [T-0049, T-0050]
---

# T-0052 · Cabecera compacta de la OT

## Cómo lanzarlo

`claude --model opus --effort high --permission-mode plan` desde la raíz del repo y escribe `/ejecutar T-0052`.
¿Por qué esta configuración? Se reescribe un componente central y se quita la lógica de plegado de la página. Hay mucho matiz de UX en móvil y en escritorio.

## Objetivo

Hoy la cabecera de la OT ocupa casi una pantalla en móvil. Los controles parecen puestos de cualquier manera, y en escritorio se pliega sola y mal.

Se sustituye por una cabecera **compacta e igual en móvil y escritorio** (D-315). Conserva toda la versatilidad gracias a un «+ información» que muestra el diseño de tarjetas actual.

## Contexto mínimo (leer solo esto)

- `apps/frontend/src/features/workOrders/components/work-order-detail-header.tsx`: es el componente a reescribir.
  - Chevron de volver en `:149-158`.
  - Acciones en `:175-230`.
  - Fila 2 en `:234-260`.
  - Ciclo de vida en `:118-128` y `:262-263`.
- `features/workOrders/pages/work-order-detail-page.tsx`: lo que hay que eliminar.
  - Plegado: `:57-65`, `:113-117`, `:182-187`, `:197-305`, `:345-351`, `:378-424`.
  - Clases de pestaña repetidas: `:431-483`.
- `work-order-planning-controls.tsx:57-64,133-139`: prioridad y fecha de entrega.
- `work-order-status-menu.tsx:109-124`: estado.
- `features/shelves/components/work-order-shelf-control.tsx:92-110`: estantería.
- Todos estos triggers miden 44 px en móvil (`components/ui/button.tsx:24-28`).
- `work-order-summary-cards.tsx` y `work-order-tags-bar.tsx`: las tarjetas y tags actuales, para la vista ampliada.
- `shared/ui/app-shell/topbar.tsx:87-101`: el botón de volver es `lg:hidden`, con `useCanGoBackWithinApp` y `detailFallback`.
  - `shared/config/app-route-meta.ts:22-28`: metadatos de la ruta.
  - `mobile-detail-topbar.tsx:69-79`: registra el título `#RO26-…` en escritorio y móvil.
- `work-order-info-panel.tsx:197-198`: muestra los enums sin traducir (RECEIVED, LOW). Las etiquetas están en `model/status.ts`.
- Capturas del usuario en la conversación de planificación de E-06: móvil con 4 tarjetas a ancho completo, título «Añadir título» encogido y controles en dos filas.

## Requisitos / criterios de aceptación

**Vista compacta** (por defecto):
- [ ] Fila 1: el título (multilínea, editable) y el botón ⋮. El menú lleva: Asistente, Facturar (si procede), Detalles de la OT (solo sin panel lateral), Solicitud de compra y Eliminar.
- [ ] Fila 2: estado, prioridad y estantería (esta solo si está asignada). En móvil caben los tres en **una línea** a 390 px: triggers compactos con icono y texto corto, `truncate` y sin chip dentro de chip. Táctil ≥ 40 px.
- [ ] Fila 3: la fecha de entrega (solo si hay) y los tags.
- [ ] Línea resumen: cliente · matrícula · VIN, y las notas en una línea truncada.
- [ ] Botón «+ información».

**Vista ampliada** («− información»):
- [ ] En la fila 2 salen todos los controles, aunque estén vacíos: «Sin fecha de entrega», «Sin estantería» y «+ Nuevo tag».
- [ ] La línea resumen **se sustituye** por las tarjetas actuales (`WorkOrderSummaryCards`): no se duplican datos.

**Comportamiento y página**:
- [ ] La preferencia compacta/ampliada se guarda por dispositivo (`localStorage`, `gt:work-order-detail:header-expanded`).
- [ ] «Registrar entrada» y «Entregar vehículo» se eliminan de la cabecera; siguen en las tarjetas del tablero (`workflow/components/today/today-cards.tsx`).
- [ ] Se quita todo el plegado automático: estado, constantes, medición `maxHeight`, botones «Auto» y chevron.
- [ ] La cabecera hace scroll con el contenido y la barra de pestañas queda `sticky top-0` en su zona de scroll: `main` en móvil y el panel izquierdo en `xl`.
- [ ] Las clases de las pestañas quedan en una constante única.
- [ ] El botón de volver sale en el topbar también desde `lg` en las rutas `isDetail`, y se quita de la cabecera de la OT.

**Panel y estilo**:
- [ ] El panel derecho muestra el estado y la prioridad con sus etiquetas en español.
- [ ] Solo tokens y primitivas (regla 4), y el ⋮ es vertical (T-0050).

**Entrega**:
- [ ] Tests (Vitest): render compacto y ampliado, campos opcionales ocultos o visibles, que no se dupliquen cliente ni matrícula, persistencia del toggle y menú ⋮ según rol y facturada.
- [ ] Docs: `design-system.md` §Detalle (cabecera de detalle compacta) y la decisión de quitar el plegado automático.
- [ ] Changelog: «Cabecera de la OT más compacta en móvil y escritorio, con los datos clave a la vista y "+ información" para ver las fichas completas. Facturar y Asistente pasan al menú ⋮ y la flecha de volver al menú superior.»

## Fuera de alcance

- Los avisos amarillos y la firma plegable (T-0053). Aquí la línea resumen solo deja el hueco para el icono de aviso.
- El contenido de las pestañas (T-0055).

## Decisiones abiertas (preguntar al usuario antes de implementar)

- ninguna

## Plan sugerido por agente

1. **frontend**: nueva cabecera, limpieza de la página, topbar e etiquetas del panel.
2. **qa**: tests y recorrido manual a 390 px y en escritorio.

## Verificación

```bash
cd apps/frontend && pnpm lint && pnpm build && pnpm test
```

Manual en Docker local:
- OT RO26-000003 en el iPhone: el título y la fila de controles caben, y «+ información» muestra las tarjetas sin repetir datos.
- Escritorio: sin «Auto» ni chevron, pestañas fijas al hacer scroll y flecha de volver en el topbar.
