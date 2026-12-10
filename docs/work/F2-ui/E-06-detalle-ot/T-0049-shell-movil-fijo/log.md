# T-0049 · log

> Lo lee la próxima sesión en lugar del historial de la conversación. Telegráfico. Máx. ~40 líneas por iteración.

## 2026-12-10 · iteración 1 · opus-5.5/alto

**Resultado:** hecho — validado por el usuario en la PWA instalada (iPhone).

**Causa**
- iOS: el documento hacía scroll además de `<main>`. El topbar (`sticky`) se iba con la página y dejaba un hueco blanco.
- `PageContainer` `h-full` de la OT desbordaba la `section`, no `main`: el final quedaba tapado por la barra inferior.
- vaul recolocaba los drawers sin restar `vv.offsetTop`.

**Cambios**
- `apps/frontend/src/index.css` — `html.app-shell-locked`; barra inferior oculta con teclado; `body` con `min-h-dvh`.
- `apps/frontend/src/app/layouts/private-layout.tsx` — raíz fija con `bottom: var(--keyboard-inset)`; `main` con `overscroll-contain`.
- `apps/frontend/src/shared/ui/app-shell/use-lock-document-scroll.ts` — reset de scroll, shell con teclado y `computeRevealScrollTop`.
- `apps/frontend/src/shared/hooks/use-keyboard-inset.ts` — `computeKeyboardInset`, `readLayoutHeight` y `useKeyboardInset`.
- `shared/ui/adaptive-drawer.tsx` y `responsive-modal.tsx` — usan el hook, `repositionInputs={false}` y `noBodyStyles`.
- `shared/ui/entity-picker.tsx` — blur del buscador antes de «Crear nuevo».
- Detalle de OT (`features/workOrders/`): `xl:h-full`; `maxHeight` de la cabecera solo en escritorio partido; `work-order-assignment-provider.tsx` y `work-order-assignment-context.ts` (una sola instancia de asignación; diálogos montados una vez fuera del drawer del panel); notas a `Textarea` y firmante a `Input` (sale un `bg-white` prohibido).
- Tests nuevos: `shared/hooks/use-keyboard-inset.test.ts`, `shared/ui/app-shell/use-lock-document-scroll.test.ts`.

**Decisiones**
- D-319 (bloqueo solo en el shell privado), D-320 (teclado: shell encogido, barra oculta, campo a la vista), D-321 (medida de drawers y vaul). Ver `decisions/LOG.md`.

**Iteración** (prueba en iPhone, dos fallos corregidos en la segunda vuelta)
- Quedaba el hueco gris del drawer en Safari → `readLayoutHeight` en lugar de `innerHeight`.
- El campo enfocado quedaba bajo el teclado → `computeRevealScrollTop` dentro de `<main>`.

**Verificación**
- `pnpm build` ✅ · `pnpm test` ✅ 333/333 (23 nuevos de los hooks) · eslint de los ficheros tocados ✅ limpio.
- `pnpm lint` global: 15 problemas, todos previos en `dev` (que tenía 16); esta rama quita uno (`entity-picker`).
- Prueba manual: iPhone (PWA instalada) ✅ validada por el usuario.

**Pendiente / riesgos**
- Safari sin instalar puede dejar el hueco de la pastilla de la URL (interfaz del navegador, no corregible desde la app).
- `Drawer` directos de `workflow/tag-chip.tsx` y `card-customize-dialog.tsx` no usan el hook: no tienen formularios.
- Sin tests de integración de los hooks (no hay jsdom).
- Lint global del frontend con deuda previa (15).
- Commit y merge: a cargo del usuario.
