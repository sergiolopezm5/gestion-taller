# T-0092 · log

> Lo lee la próxima sesión en lugar del historial de la conversación. Telegráfico. Máx. ~40 líneas por iteración.

## 2026-12-16 · iteración 1 · opus/medio (modo plan, sin subagentes)

**Resultado:** hecho. Pendiente: prueba manual en iPhone y iPad reales tras desplegar, commit y merge.

**Causa**
- `EntityPicker` es un `DropdownMenu` de Radix anclado al layout viewport: con el teclado de iOS la lista queda tapada y, al arrastrar fuera de ella, la capa sube y baja.

**Cambios**
- `apps/frontend/src/shared/ui/entity-picker-sheet.tsx` (nuevo) — `@radix-ui/react-dialog` con Overlay (bloquea scroll del fondo); capa a pantalla completa pegada al visual viewport; cabecera con título (`label ?? placeholder`) y X; buscador con «+» y addons; lista que llena el hueco; pie con crear, pendiente y temporal (máx. 40 %). Tablet: columna `max-w-lg` sobre fondo oscurecido; pulsar a los lados cierra.
- `apps/frontend/src/shared/hooks/use-keyboard-inset.ts` — `useVisualViewportRect` (`useLayoutEffect`, escucha `resize` y `scroll`).
- `apps/frontend/src/shared/ui/entity-picker.tsx` — un único `handleOpenChange` y `renderBody('dropdown'|'sheet')` común a las dos presentaciones. API pública sin cambios; ningún uso tocado. Escritorio igual. Inputs a 16 px también en `lg` (sin zoom en iOS).
- `apps/frontend/src/shared/ui/entity-picker.test.tsx` — 10 tests nuevos en táctil: capa en móvil y con `pointer: coarse`, foco, sin `autoFocusSearch`, Enter → temporal, crear conserva texto, `input` llega al contenedor por el portal, presentación fijada al abrir, X y Escape dentro de ResponsiveModal móvil sin cerrarlo ni preguntar, regresión del bug con `visualViewport` simulado.
- `docs/architecture/design-system.md`, `docs/_generated/frontend-map.md` — métricas y mapa.

**Decisiones**
- D-507 (capa a pantalla completa en táctil, no hoja de 4 elementos), D-508 (criterio móvil <768 px o `pointer: coarse`; presentación fijada al abrir), D-509 (cierre con X, Escape, al elegir o pulsando a los lados; sin entrada de historial para el «atrás» del sistema por choque con `ModalNavigationGuard`; lo decidió el usuario).

**Desviación del plan**
- No se paró la propagación de pointer/touch en la capa para vaul: vaul ya ignora toques fuera de su DOM (`drawerRef.contains`) y pararla rompía el bloqueo de scroll de Radix (react-remove-scroll escucha en `document`).

**Foco**
- Input proxy (D-354) → buscador; al cerrar vuelve al disparador.

**Verificación**
- `pnpm lint` ✅ · `pnpm build` ✅ · `pnpm test` ✅ 175 ficheros / 1520 tests (`entity-picker.test.tsx` 24).
- `node scripts/docs/generate.mjs --check` ✅.
- Docker local relanzado para prueba manual.

**Pendiente / riesgos**
- Validar en iPhone y iPad reales: apertura del teclado al pulsar dentro del FocusScope de Radix en iOS, sin zoom, «Nueva cita» → Vehículo/Cliente, «Nueva OT» → material.
