---
id: T-0049
titulo: Shell móvil fijo (topbar y barra inferior) y drawers pegados al teclado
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
agentes: [frontend, qa]
rama: fix/T-0049-shell-movil-fijo
depende_de: []
---

# T-0049 · Shell móvil fijo y drawers pegados al teclado

## Cómo lanzarlo

Lanza `claude --model opus --effort high --permission-mode plan` desde la raíz del repo y escribe `/ejecutar T-0049`.
¿Por qué esta configuración? Es un bug de layout en iOS que afecta a toda la app. Las causas están identificadas, pero hay que confirmarlas en el dispositivo.

## Objetivo

En móvil (iOS Safari y PWA), el topbar y la barra inferior tienen que quedarse **siempre visibles y fijos**. Solo hace scroll el contenido: en la OT, la cabecera, las pestañas y el contenido de cada pestaña. Hoy fallan tres cosas:

- **Topbar.** A veces desaparece y aparece un hueco blanco del mismo alto sobre la barra inferior. Suele pasar al enfocar un campo y luego hacer scroll.
- **Final del contenido.** En el detalle de la OT queda tapado por la barra inferior.
- **Drawers con teclado.** Drawers como «Crear cliente», abierto desde la OT, suben al abrirse el teclado y dejan un hueco gris entre el drawer y el teclado.

El arreglo vale para toda la app (D-316).

## Contexto mínimo (leer solo esto)

Causas encontradas al planificar. Son hipótesis fuertes: confírmalas en el iPhone.

- `apps/frontend/src/index.css:90`: `body` lleva `min-h-screen` (100vh). Además, `html` y `#root` no tienen altura, y `overscroll-behavior-y: none` solo se aplica en modo standalone (`:156-160`). Por eso el **documento** puede hacer scroll además de `<main>`.
- `apps/frontend/src/app/layouts/private-layout.tsx:38,52,61-63,69`: la raíz es `h-dvh`, el único scroller previsto es `<main>` y `MobileBottomNav` va aparte. En cuanto `window.scrollY > 0`, el topbar se desplaza con la página y la barra inferior se queda.
  - `shared/ui/app-shell/topbar.tsx:84-85`: el topbar es `sticky` dentro del flujo, no `fixed`.
  - `mobile-bottom-nav.tsx:99-100`: la barra inferior es `fixed`.
- `features/workOrders/pages/work-order-detail-page.tsx:356-358`: `PageContainer` con `h-full` por debajo de `xl`. Lo que desborda es la `section`, no `main`, así que el `padding-bottom` de `.mobile-app-content` (`index.css:132-134`) no cuenta.
- Mismo fichero, `:401-424`: en móvil, la cabecera va envuelta en un `maxHeight` medido que empieza en 0. Quítalo por debajo de `xl` (T-0052 lo elimina del todo).
- `shared/ui/responsive-modal.tsx:53-58`: el `Drawer` móvil usa `repositionInputs` de vaul por defecto. vaul (`node_modules/vaul/dist/index.mjs:1113-1166`) calcula `innerHeight - vv.height` sin restar `vv.offsetTop` y solo escucha `resize`.
- `shared/ui/adaptive-drawer.tsx:72-98`: aquí sí está el cálculo correcto (`innerHeight - vv.height - vv.offsetTop`, con `resize` y `scroll`). Viene de T-0028.
- Drawers apilados (D-231):
  - `shared/ui/entity-picker.tsx:117-122` deja el buscador con foco al abrir el alta rápida.
  - `WorkOrderAssignmentDialogs` se monta dos veces: `work-order-summary-cards.tsx:441` y `work-order-info-panel.tsx:351`, esta segunda dentro del `AdaptiveDrawer` del panel.
- Textareas nativos con `text-sm`: iOS hace zoom y scroll al enfocarlos. Están en `work-order-summary-cards.tsx:367`, `work-order-info-panel.tsx:339` y `work-order-consent-section.tsx:88`. Las primitivas `components/ui/textarea.tsx` e `input.tsx` ya usan `text-base` en móvil.

## Requisitos / criterios de aceptación

- [ ] Ni `html` ni `body` pueden hacer scroll en ninguna pantalla.
  - La raíz del shell es `fixed inset-0`, o equivalente con `html, body, #root { height: 100%; overflow: hidden }`.
  - `<main>` es el único contenedor con scroll, con `overscroll-behavior: contain`.
- [ ] Red de seguridad: un hook en `shared/ui/app-shell/` devuelve `window.scrollY` a 0 cuando iOS lo mueve, en `visualViewport` resize/scroll y en `focusout`.
- [ ] Topbar y barra inferior siempre visibles: al enfocar un campo, hacer scroll y cerrar el teclado, no se mueven y no aparece ningún hueco.
- [ ] El final de cada pestaña de la OT, y de cualquier página larga, queda por encima de la barra inferior.
- [ ] Hook compartido `shared/hooks/use-keyboard-inset.ts` con el cálculo correcto. Lo usan `AdaptiveDrawer` y el `Drawer` de `ResponsiveModal`, este último con `repositionInputs={false}`. El drawer queda pegado al teclado, sin hueco gris.
- [ ] Al pulsar «Crear nuevo» en `EntityPicker`, el buscador pierde el foco antes de abrir el alta.
- [ ] `WorkOrderAssignmentDialogs` se monta una sola vez por página, sin un drawer encima de otro.
- [ ] Los textareas e inputs nativos de la OT pasan a `Textarea`/`Input`.
- [ ] Tests (Vitest): `use-keyboard-inset` con distintos `offsetTop`, y el hook de reset de scroll.
- [ ] Docs: `docs/architecture/frontend.md` (o `design-system.md` §Responsive) con la regla «el documento no hace scroll; `main` es el único scroller; drawers con `use-keyboard-inset`».
- [ ] Changelog: «Móvil: la barra superior y la inferior ya no desaparecen ni dejan huecos al escribir o desplazarse, el final de las pantallas ya no queda tapado y los formularios en panel se quedan pegados al teclado.»

## Fuera de alcance

- Cierre de drawers al deslizar, «Descartar cambios» e icono ⋮ (T-0050).
- Rediseño de la cabecera de la OT (T-0052).

## Decisiones abiertas (preguntar al usuario antes de implementar)

- ninguna

## Plan sugerido por agente

1. **frontend**: confirmar las causas con el iPhone (Safari y PWA) sobre el stack local, aplicar los cambios y migrar los textareas.
2. **qa**: tests de los hooks y recorrido manual en el iPhone.

## Verificación

```bash
cd apps/frontend && pnpm lint && pnpm build && pnpm test
```

Manual, con `docker-compose up` en local desde el iPhone por la LAN, en Safari y en la PWA instalada:
1. OT → enfocar las notas, hacer scroll y cerrar el teclado: ni el topbar ni la barra inferior se mueven.
2. Ir al final de la pestaña Servicios: se ve el último bloque entero.
3. OT → cliente → «Crear nuevo» → enfocar el nombre: el drawer queda pegado al teclado.
4. Repetir el paso 3 en otra pantalla con formulario, por ejemplo Clientes → nuevo.
