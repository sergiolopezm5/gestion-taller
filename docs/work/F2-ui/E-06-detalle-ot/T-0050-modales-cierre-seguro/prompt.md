---
id: T-0050
titulo: Drawers y diálogos con cierre explícito, «Descartar cambios» e icono ⋮ en toda la app
fase: F2-ui
tipo: refactor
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
rama: feat/T-0050-modales-cierre-seguro
depende_de: [T-0049]
---

# T-0050 · Drawers y diálogos con cierre explícito y «Descartar cambios»

## Cómo lanzarlo

`claude --model opus --effort high --permission-mode plan` desde la raíz del repo y escribe `/ejecutar T-0050`.
¿Por qué esta configuración? Es un refactor transversal de las primitivas de modal: lo usan más de 50 ficheros.

## Objetivo

Que nadie pierda datos cerrando un formulario sin querer (D-310):

- **Móvil:** los drawers ya no se cierran al deslizar hacia abajo ni al pulsar fuera.
- **Escritorio:** los diálogos ya no se cierran al pulsar fuera.
- **Cómo se cierran:** solo con la X de arriba a la derecha o con los botones inferiores. Escape cuenta como la X.
- **Con cambios sin guardar:** al intentar cerrar sale «¿Descartar cambios?».

Además, el icono de «más acciones» pasa a ser ⋮ (vertical) en toda la app (D-314).

## Contexto mínimo (leer solo esto)

- `docs/architecture/design-system.md`: tabla «Patrones canónicos» (FormModal, AdaptiveDrawer, SidePanel, useAppAlert).
- Primitivas:
  - `apps/frontend/src/components/ui/drawer.tsx`: vaul 1.1.2.
  - `components/ui/dialog.tsx` y `components/ui/sheet.tsx`.
  - `shared/ui/responsive-modal.tsx`: `FormModal` es un alias, en `form-modal.tsx:7`.
  - `shared/ui/adaptive-drawer.tsx`: snap points 0.45 y 1, y `onInteractOutside` en `:141`.
  - `shared/ui/side-panel.tsx`.
- Ejemplo que ya bloquea pulsar fuera y Escape: `shared/ui/app-alert-modal.tsx:125-127`.
- Inventario al planificar (2026-12-10):
  - `FormModal`/`ResponsiveModal`: 34 ficheros.
  - `AdaptiveDrawer`/`SidePanel`: 9.
  - Contenidos sin envolver (`<DialogContent|<DrawerContent|<SheetContent` en `features/` y `shared/`): 18. Recuento con `grep -rlE "<DialogContent|<DrawerContent|<SheetContent" apps/frontend/src/features apps/frontend/src/shared`.
- `assistant-panel.tsx:108` ya intercepta `onInteractOutside`; revisarlo para no romper el asistente.
- `MoreHorizontal`: 4 ficheros (`grep -rl MoreHorizontal apps/frontend/src`), entre ellos `work-order-detail-header.tsx`.

## Requisitos / criterios de aceptación

- [ ] **Drawer (móvil):** `dismissible={false}` por defecto en la primitiva, así no se cierra al deslizar ni al pulsar el overlay.
  - En `AdaptiveDrawer` se sigue pudiendo arrastrar entre 0.45 y 1.
  - Si vaul lo impide con `dismissible={false}`, se resuelve con `handleOnly` o con una prop propia. Hay que documentar cuál se eligió.
- [ ] **Dialog y Sheet (escritorio):** pulsar fuera no cierra (`onPointerDownOutside` y `onInteractOutside` con `preventDefault`). Escape pasa por la misma lógica que la X.
- [ ] **X visible:** todos los drawers y diálogos tienen la X arriba a la derecha.
- [ ] **«Descartar cambios»:** un hook `shared/ui/use-dirty-guard.ts`.
  - El contenido queda «sucio» con cualquier evento `input` o `change` dentro de él. También acepta una prop `isDirty` explícita.
  - La X, «Cancelar» y Escape llaman a `requestClose()`. Si hay cambios, muestra `useAppAlert().confirm({ tone: 'warning', title: '¿Descartar cambios?', description: 'Se perderán los cambios que no has guardado.', confirmAction: { label: 'Descartar' } })`.
  - Cerrar desde código, por ejemplo tras guardar con `open=false`, **no** pregunta.
- [ ] **Dónde se integra:** en `ResponsiveModal` (y por tanto en `FormModal`), `AdaptiveDrawer` y `SidePanel`. Los 18 contenidos sin envolver pasan a las primitivas, o reciben las mismas props.
- [ ] **Paneles con autoguardado** (panel lateral de la OT, que guarda al salir del campo): no muestran la alerta. Lo que ya está guardado no cuenta como cambio.
- [ ] **Icono:** `MoreHorizontal` → `EllipsisVertical` en toda la app.
- [ ] **Tests (Vitest)** sobre `ResponsiveModal` y `AdaptiveDrawer`:
  - pulsar fuera no cierra;
  - X sin cambios cierra;
  - X con cambios muestra la alerta; «Descartar» cierra y «Cancelar» mantiene;
  - Escape con cambios muestra la alerta;
  - guardar cierra sin alerta.
- [ ] **Docs:** reglas nuevas en `design-system.md` (cierre explícito, `use-dirty-guard`, icono ⋮) y la deuda de `DialogContent` crudo actualizada.
- [ ] **Changelog:** «Los formularios y paneles ya no se cierran al deslizar ni al pulsar fuera: solo con la X o con sus botones. Si has cambiado algo, se pide confirmación antes de descartar.»

## Fuera de alcance

- Los diálogos de confirmación de `useAppAlert`: ya son modales.
- Los popovers y desplegables: siguen cerrándose al pulsar fuera.

## Decisiones abiertas (preguntar al usuario antes de implementar)

- ninguna (Escape equivale a la X: D-310)

## Plan sugerido por agente

1. **frontend**: primitivas, `use-dirty-guard`, migración de los contenidos sin envolver e icono.
2. **qa**: tests y recorrido manual en móvil y escritorio por 5 formularios representativos: cliente, vehículo, M.O., material y cita.

## Verificación

```bash
cd apps/frontend && pnpm lint && pnpm build && pnpm test
grep -rl MoreHorizontal src || echo "sin MoreHorizontal"
```

Manual, en Docker local:
- **iPhone:** deslizar un drawer hacia abajo no lo cierra. Escribir en un campo y pulsar la X muestra la alerta.
- **Escritorio:** pulsar fuera de un diálogo no lo cierra. Escape con cambios muestra la alerta. Guardar cierra sin alerta.
