---
id: T-0092
titulo: EntityPicker en táctil: capa a pantalla completa sobre el teclado
fase: F2-ui
tipo: bug
feature: nueva
prioridad: P1
estado: hecho
creado: 2026-12-16
epica: —
lanzar:
  modelo: sonnet
  esfuerzo: high
  modo: plan
  comando: claude --model sonnet --effort high --permission-mode plan
agentes: [frontend, qa]
rama: fix/T-0092-entitypicker-tactil-pantalla-completa
depende_de: []
---

# T-0092 · EntityPicker en táctil: capa a pantalla completa sobre el teclado

## Cómo lanzarlo

`claude --model sonnet --effort high --permission-mode plan` desde la raíz del repo y escribe `/ejecutar T-0092`.
¿Por qué esta configuración? Una sola capa (frontend) y causa conocida, pero con comportamiento delicado de iOS (teclado y visual viewport): esfuerzo alto y modo plan, sin subir de modelo.

## Objetivo

En iPhone (y tablets táctiles) los selectores buscables fallan: al abrir el teclado la lista queda cortada debajo de él, y si se arrastra fuera de la lista la capa sube y baja por encima y por debajo del teclado. Causa: `EntityPicker` es un `DropdownMenu` de Radix anclado al layout viewport, que no sabe del teclado (solo encoge el visual viewport). Con táctil, el selector pasa a ser una **capa modal a pantalla completa** pegada al visual viewport, como un selector nativo de iOS: cabecera, buscador con «+», campos opcionales y una lista que llena el hueco hasta el teclado. Escritorio (puntero fino) no cambia. Misma API para los ~17 usos.

## Decisiones ya tomadas (usuario, 2026-12-16)

- Pantalla completa (no hoja con 4 elementos): la lista llena el hueco hasta el teclado; `maxVisibleItems` no aplica en táctil.
- Dónde: móvil (<768 px) **y** tablets táctiles (`pointer: coarse`). Con ratón, el desplegable actual en cualquier tamaño.

## Contexto mínimo (leer solo esto)

- `docs/architecture/design-system.md` — fila «Selector buscable con alta» y «Formularios en modal que no pierden datos» (D-437: presentación fijada al abrir).
- `apps/frontend/src/shared/ui/entity-picker.tsx:67` — componente; `:122` input proxy de iOS (D-354); `:126-142` `lockedSide`; `:240` `DropdownMenu`; `:298` parche de wheel/touchmove (T-0085).
- `apps/frontend/src/shared/hooks/use-keyboard-inset.ts` — `readLayoutHeight`/`readKeyboardInset`/`useKeyboardInset`: base para medir el visual viewport.
- `apps/frontend/src/shared/hooks/use-media-query.ts` y `use-is-mobile.ts` — detección.
- `apps/frontend/src/shared/ui/responsive-modal.tsx:106` y `adaptive-drawer.tsx` — manejo del teclado ya probado.
- `apps/frontend/src/components/ui/dialog.tsx:34` — `DialogContent` centra y mete padding: usar el primitivo de Radix (`DialogPrimitive`) para la capa.
- `apps/frontend/src/features/vehicles/components/vehicle-picker.tsx` — addons de marca/modelo temporales (`renderSearchAddon`); otros usos con `renderPendingContent`/`renderTemporaryContent`/`onSearchChange`.
- `apps/frontend/src/shared/ui/entity-picker.test.tsx` — 14 tests que deben seguir en verde.

## Requisitos / criterios de aceptación

- [ ] Con `pointer: coarse` o ancho <768 px, pulsar el selector abre una capa modal (`role="dialog"`, `aria-modal`) y no el `DropdownMenu`. Con puntero fino y ancho ≥768 px, todo igual que hoy. La presentación se fija al abrir (D-437): girar el móvil con la capa abierta no la remonta.
- [ ] La capa es `position: fixed` pegada al visual viewport (`top = offsetTop`, `height = height`, recalculado en `resize` y `scroll` del `visualViewport`): con el teclado abierto no hay nada bajo él y arrastrar fuera de la lista no mueve nada. Tras el ✓ de iOS (teclado cerrado) la capa se amplía hasta abajo.
- [ ] Estructura: cabecera fija (título del campo y ✕/←) → buscador con «+» y `renderSearchAddon` fijos → lista con scroll (`flex-1 overflow-y-auto overscroll-contain`) → pie con «Crear nuevo», contenido pendiente y temporal si los hay. El fondo queda inerte (sin scroll ni toques). En tablet ≥768 px, mismo contenedor con ancho limitado (`max-w-lg`) y fondo oscurecido.
- [ ] El teclado se abre al pulsar en iOS (input proxy en el gesto, `preventScroll: true`) y el buscador tiene ≥16 px de fuente (sin zoom). Sin `autoFocusSearch` no se abre el teclado.
- [ ] Se cierra al elegir, con ✕/←, con Escape y con «atrás» (sin cerrar el modal padre ni disparar `ModalNavigationGuard` de forma errónea).
- [ ] Se conserva todo el comportamiento: `onCloseWithSearch` y Enter, «crear» sin perder lo escrito (D-446), `clearOptionLabel`, `listFooter`, `loading`, búsqueda en servidor (`onSearchChange`), flechas, y el evento `input` al elegir que avisa a `useDirtyGuard` (D-323) aunque la capa viva en otro portal.
- [ ] Dentro de un `Drawer` de vaul (p. ej. «Nueva cita») la capa se apila encima, no cierra el drawer y no choca con su bloqueo de scroll.
- [ ] Lógica común (estado, filtrado, selección, crear) compartida entre las dos presentaciones; sin duplicar el cuerpo. API pública de `EntityPicker` sin cambios.
- [ ] Tests: `entity-picker.test.tsx` en verde; nuevos con `matchMedia` táctil: abre la capa, elige y cierra, Enter → temporal, crear conserva el texto, se emite `input` para el dirty guard, Escape/← cierra sin cerrar el padre; y uno que reproduce el bug (la capa se ajusta al rect de un `visualViewport` simulado con teclado).
- [ ] Docs: fila «Selector buscable con alta» de `design-system.md` (presentación táctil y criterio de detección); `node scripts/docs/generate.mjs` si procede.
- [ ] Changelog: «Los selectores de vehículo, cliente y material se abren a pantalla completa en el móvil y la tablet, por encima del teclado, y la lista ya no se queda tapada ni se mueve al arrastrar.»

## Fuera de alcance

- Cambiar la API de `EntityPicker` o tocar los ~17 usos (salvo un ajuste mínimo si alguno depende del desplegable).
- Rediseñar el desplegable de escritorio.
- Otros selectores (`Select` de Radix, `DateInput`, `TimeInput`).

## Decisiones abiertas (preguntar al usuario antes de implementar)

- Ninguna. Si el título de la cabecera no sale del `label`/`placeholder` actual, proponer una prop opcional `title` en el plan.

## Plan sugerido por agente

1. **frontend**: separar el cuerpo común de `EntityPicker`; crear `shared/ui/entity-picker-sheet.tsx` con el primitivo de Radix y `useVisualViewportRect` en `use-keyboard-inset.ts`; hook `useCoarsePointer` (o `useMediaQuery('(pointer: coarse)')`); selección de presentación fijada al abrir; ajustar el cierre con «atrás».
2. **qa**: tests nuevos y regresión del bug; revisar el apilado con Drawer y el dirty guard.

## Verificación

```bash
cd apps/frontend && pnpm lint && pnpm build && pnpm test
cd ../.. && node scripts/docs/generate.mjs --check
```

Manual en iPhone real y iPad con el stack Docker local (levantarlo borrando la ejecución anterior): «Nueva cita» → Vehículo y Cliente, «Nueva OT» → material (búsqueda en servidor). El teclado sube, se ven buscador, marca/modelo y la lista entera; arrastrar fuera no mueve nada; el ✓ de iOS deja la lista a pantalla completa; elegir cierra y vuelve al formulario. En escritorio el desplegable se ve como antes.
