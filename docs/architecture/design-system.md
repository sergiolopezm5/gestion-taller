# Sistema de diseño · reglas canónicas

Objetivo: **toda la app se ve y se comporta igual**. Esta es la norma; el código que no la cumple es deuda (lista al final). Dueño: agente `frontend`. Baseline auditado: 2026-11-23.

## Tokens (`apps/frontend/src/index.css` + `tailwind.config.js`)

- Colores semánticos HSL: `background foreground card popover primary secondary muted accent destructive border input ring` (+`-foreground`), `brand`, `cta` (`-hover`, `-active`), `info success warning` (+`-foreground`), `sidebar`, `chart-1..5`, y `tag-1..8` (T-0027b, ver más abajo).
- Marca por tenant: `features/settings/lib/appearance-theme.ts` sobrescribe en runtime `--brand`, `--cta*`, `--primary*`, `--chart-1`. **Nunca hardcodear el azul**: acción principal = `bg-cta`, acento = `text-primary`.
- Radios: `rounded-control` (0.625rem, controles), `rounded-surface` (1rem, tarjetas/paneles). Sombras: `shadow-control`, `shadow-card`, `shadow-focus`.
- Tipografía: Inter Variable. TV usa Barlow y su propio sistema (`features/tv/tv.css`): **aislado a propósito**, no mezclar.
- Modo oscuro: **no existe** (no hay bloque `.dark`). No añadas clases `dark:` sueltas.

### Tokens `--tag-1…8` (datos extraídos de una frase, D-232)

Cada tag son tres variables HSL: `--tag-N` (fondo), `--tag-N-foreground` (texto e icono) y `--tag-N-border`. Tailwind: `bg-tag-N text-tag-N-foreground border-tag-N-border`. Hoy solo están en `index.css` los valores **claros**; los oscuros quedan documentados para cuando exista el modo oscuro. Contraste texto/fondo (WCAG): todos ≥ 7:1 (AAA).

| Token | Color | Claro: fondo / texto / borde | Oscuro: fondo / texto / borde | Contraste claro / oscuro |
|---|---|---|---|---|
| `tag-1` | azul | 214 90% 94% / 214 90% 25% / 214 70% 78% | 214 45% 20% / 214 90% 88% / 214 40% 36% | 9,65 / 9,61 |
| `tag-2` | violeta | 262 80% 94% / 262 80% 25% / 262 70% 78% | 262 45% 20% / 262 90% 88% / 262 40% 36% | 11,83 / 9,69 |
| `tag-3` | verde | 150 70% 94% / 150 70% 22% / 150 70% 78% | 150 45% 20% / 150 90% 88% / 150 40% 36% | 7,07 / 8,85 |
| `tag-4` | cian | 190 85% 94% / 190 85% 22% / 190 70% 78% | 190 45% 20% / 190 90% 88% / 190 40% 36% | 7,36 / 9,08 |
| `tag-5` | naranja | 22 92% 94% / 22 90% 22% / 22 70% 78% | 22 45% 20% / 22 90% 88% / 22 40% 36% | 9,32 / 9,44 |
| `tag-6` | rosa | 332 80% 94% / 332 80% 25% / 332 70% 78% | 332 45% 20% / 332 90% 88% / 332 40% 36% | 9,43 / 9,43 |
| `tag-7` | índigo | 240 75% 94% / 240 75% 25% / 240 70% 78% | 240 45% 20% / 240 90% 88% / 240 40% 36% | 12,67 / 9,70 |
| `tag-8` | pizarra | 215 18% 94% / 215 18% 25% / 215 18% 78% | 215 14% 20% / 215 20% 88% / 215 14% 36% | 9,44 / 9,71 |

### `EntityBadge` y mapa tipo → color (`shared/ui/entity-badge.tsx`, `features/assistant/lib/entity-kinds.ts`)

`EntityBadge`: dato de una frase con icono + texto (nunca solo color). Variante `inline` (en la frase, pequeño) y `row` (fila de lista, `min-h-11` en móvil). Con `onPress` es un `<button>` con `aria-label`, `aria-expanded` y foco visible; sin él (solo lectura) no es botón. Estados: «editado» (lápiz), «deducido» (chispa), duda o aviso (borde `warning` + icono de alerta, independiente del color del tipo; «Elige…» / «Falta…» / «Revisa»). El mapa es cerrado (15 tipos; uno desconocido sale neutro):

| Tipo | Token | Icono lucide | Etiqueta |
|---|---|---|---|
| PLATE, WORK_ORDER | `tag-1` azul | Car, ClipboardList | Matrícula, Orden |
| DAY, TIME | `tag-2` violeta | Calendar, Clock | Día, Hora |
| JOB | `tag-3` verde | Wrench | Trabajo |
| DURATION | `tag-4` cian | Timer | Duración |
| QUANTITY, MATERIAL | `tag-5` naranja | Hash, Package | Cantidad, Material |
| PERSON, PHONE | `tag-6` rosa | User, Phone | Persona, Teléfono |
| MECHANIC | `tag-7` índigo | HardHat | Mecánico |
| STATUS, APPOINTMENT | `tag-8` pizarra | CircleDot, CalendarCheck | Estado, Cita |
| NOTE, RATE | neutro (`muted` + `foreground`, no es tag) | StickyNote, Euro | Nota, Tarifa |

### Prohibido en features

- Colores de paleta Tailwind (`slate-*`, `emerald-*`, `amber-*`, `red-*`, `blue-*`…), hex y `text-[NNpx]`.
- Elementos nativos cuando hay primitiva: `<button>`→`Button`, `<input>`→`Input`, `<select>`→`Select`, `<textarea>`→`Textarea`, `<table>`→`components/ui/table`.
- `window.alert/confirm/prompt` → `useAppAlert()`.
- Formatear fechas/importes con `toLocale*`/`toFixed` → `shared/lib/format.ts` y `shared/lib/date-time.ts`.

## Patrones canónicos

| Necesidad | Usa | Referencia |
|---|---|---|
| Página | `PageContainer` → `ListPageHeader` o `PageToolbar` → contenido | `features/customers/pages/customers-page.tsx` |
| Título de página | Topbar vía `shared/config/app-route-meta.ts` (sin `<h1>` en página) | — |
| Lista | Móvil: tarjetas `rounded-surface border bg-card shadow-card`; escritorio: tabla en `overflow-x-auto rounded-surface border bg-card`, cabecera `bg-muted/40` | `features/customers/components/customer-list.tsx` |
| Detalle | `PageContainer` + `useMobileDetailTopbar`. La flecha de volver la pone el topbar en las rutas `isDetail` (móvil y escritorio); la página no lleva botón propio (los «Volver a …» con texto de Proveedores son acciones, se quedan) | `features/customers/pages/customer-detail-page.tsx` |
| Formulario / alta / edición | `FormModal` (Drawer en móvil, Dialog en escritorio, fijado al abrir; footer Cancelar/Guardar; `errorMessage`; `isDirty?`; `guardNavigation?`) | 43 usos en 34 ficheros |
| Panel lateral / detalle flotante | `AdaptiveDrawer`; panel sin formulario: `SidePanel` (`shared/ui/side-panel.tsx`; AdaptiveDrawer en móvil, Sheet en escritorio) | work-order detail; asistente |
| Confirmación / aviso | `useAppAlert().confirm/alert` (tonos info/warning/danger/success) | — |
| Aviso no invasivo (se va solo) | `useToast()` de `shared/ui/use-toast.ts`: `toast({ title, tone: 'success' \| 'info', action?: { label, to } | { label, onClick }, persistent? })`. `ToastProvider` (`shared/ui/toast.tsx`, sobre `@radix-ui/react-toast`) está montado en `private-layout`; dura 4 s (salvo `persistent`, p. ej. «Hay una versión nueva · Actualizar»), `aria-live` polite, con botón de cerrar. Para confirmar un resultado sin cortar el flujo; los errores y las decisiones siguen en `useAppAlert` o en línea | `features/assistant/hooks/use-assistant-flow.ts` |
| Tarjeta plegable / sección con avisos | `CollapsibleSection` (`shared/ui/collapsible-section.tsx`): cabecera-botón con icono, título, descripción o `warning` (icono y texto en `text-warning`, visible aunque esté plegada), flecha arriba/abajo, `aria-expanded`/`aria-controls`; el contenido solo se monta abierto; `action` va fuera del botón; `bare` quita la tarjeta para apilar varias secciones en una sola con `divide-y` (Vehículo + Fluidos en la OT). Datos que faltan en la OT: `getWorkOrderMissingInfo` + `formatMissingInfo` (D-317, D-334) | firma pendiente y panel derecho de la OT |
| Carga / vacío / error | `LoadingState` / `EmptyState` / `ErrorState` de `shared/ui/states.tsx` | — |
| Selector buscable con alta | `EntityPicker`. Al pulsar crear (en línea o en la lista), lo escrito no se pierde si el alta se cancela (T-0077): con `onCloseWithSearch` se avisa con el texto **antes** de `onCreateNew(texto)`, así queda como valor temporal (la entidad creada lo reemplaza); sin él, el picker lo recuerda y lo pone en la búsqueda al reabrir, hasta que se elija algo o cambie el valor. **Táctil (T-0092, D-507 a D-509):** con ancho <768 px o `pointer: coarse` (tablets) no abre el desplegable sino `EntityPickerSheet`, una capa modal a pantalla completa pegada al visual viewport (`useVisualViewportRect`), por lo que queda siempre encima del teclado: cabecera con el título (`label` o `placeholder`) y X, buscador con «+» y addons, lista que llena el hueco (`maxVisibleItems` no aplica) y pie con crear, pendiente y temporal; en tablet, columna `max-w-lg` sobre fondo oscurecido. Se cierra al elegir, con la X o con Escape (el «atrás» del sistema no se intercepta). La presentación se fija al abrir (D-437); con ratón, el desplegable en cualquier tamaño. Las altas rápidas de cliente y vehículo son `CreateWorkOrderQuickCreate` («Nueva OT», «Recibir vehículo») | `features/appointments/components/receive-vehicle-dialog.tsx` |
| Duración | `DurationInput` | — |
| Fecha y hora | `DateInput` (`yyyy-mm-dd`) y `TimeInput` (`HH:mm`, con botón para borrar) de `shared/ui`, no `<Input type="date"/"time">`. En iOS/WebKit móvil, que no pinta placeholder en los vacíos, superponen «dd/mm/aaaa» / «--:--» (`picker-placeholder.tsx`, detección con `CSS.supports('-webkit-touch-callout','none')`). `datetime-local` aún usa `Input` | `features/planning/components/visits-editor.tsx` |
| Ajustes | `SectionWithSubnavLayout` | `/settings/*` |
| Crear desde móvil | intent `?create=<x>` (`shared/hooks/use-create-intent.ts`, `shared/config/create-actions.ts`). Con el asistente activo, el «+» va en el topbar móvil (`shared/ui/app-shell/create-action-button.tsx`) y el centro de la barra inferior es el micrófono; con el asistente desactivado, el «+» vuelve al centro | — |
| Dato extraído de una frase | `EntityBadge` (`inline` en la frase, `row` en la lista) con los tokens `tag-*`; control del dato abierto en acordeón bajo su fila, con «Listo» y Escape | `features/assistant/components/entity-list.tsx` |
| Asistente de voz | Móvil: micrófono en el centro de la barra inferior. Escritorio: botón cta «Asistente» encima de «Inicio» en el sidebar (≥lg), sidebar móvil (md–lg) y entrada «Asistente» en el ⋮ de la cabecera de la OT. Panel: `SidePanel` (AdaptiveDrawer en móvil, Sheet en escritorio) | `features/assistant/` | — |

### Cabecera de detalle compacta (D-315, D-333, D-335, T-0052, T-0053)

Referencia: `features/workOrders/components/work-order-detail-header.tsx`. Móvil = `useIsMobile()` (<768 px).

- **Fila 1:** título multilínea editable + ⋮ `variant="ghost"` (sin recuadro), alineado con la primera línea del título (`-my-2` hasta `lg`, donde el botón mide 44 px). En el ⋮ van todas las acciones, también las principales (Facturar, Asistente).
- **Fila 2, controles:**
  - Escritorio: todos siempre, en una línea, con texto («Sin estantería», «Sin fecha de entrega» si faltan).
  - Móvil: triggers `compact` en **una línea** a 390 px: estado con texto recortado, prioridad solo con la bandera de color (sin estantería ni fecha, con su texto si cabe y no le quita el sitio a los tags), estantería con icono y código (sin recortar) y entrega con icono + hora (hoy) o día (`formatShortDeadline`). Sin chevrons. En compacta, los opcionales vacíos no se pintan; en ampliada salen todos.
  - Todos `size="sm"` (44 px en móvil, 30 px desde `lg`), y «+ Nuevo tag» con el mismo tamaño pero estilo de «añadir»: borde discontinuo primario y fondo `primary/5` (`AddTagMenu size="control"`). Los botones «+ Añadir …» de listas y tablas usan `AddButton` (`shared/ui/add-button.tsx`), con ese mismo estilo (T-0055).
- **Tags:** en escritorio y en móvil ampliado van en la **misma fila que los controles**, detrás de la entrega, y saltan de línea si no caben (`WorkOrderTagsBar variant="flow"`). En móvil compacto (D-335) se mide la línea de estado antes de pintar (`useCompactHeaderLayout` + `computeCompactHeaderLayout`, en `features/workOrders/hooks` y `lib`). Las reglas, por orden de preferencia:
  - **Tags:** chips de solo lectura (se borran en la ampliada). Sin fecha, suben a la línea de estado si caben todos; si no caben, o si hay fecha, van en su propia línea, que salta si hace falta.
  - **Texto de la prioridad:** solo si cabe después de los tags.
  - **«Nuevo tag»:** nunca abre una línea. Va detrás de los tags, o en la línea de estado si no hay tags ni fecha, y solo si cabe en esa línea. Los chips de la cabecera usan `TagChip size="control"`: mismo alto y letra que los botones `sm`; el kanban sigue con `chip`.
- **Datos:** en compacta, líneas con icono `text-primary` (como las tarjetas) y `truncate`: cliente · teléfono y matrícula · marca modelo · VIN (en escritorio, en una fila al 50 %: `md:grid-cols-2`), y debajo las notas (solo si hay, a todo el ancho). Si falta: «Cliente sin asignar» / «Vehículo sin asignar». Si al bloque le falta algo (D-317), el icono va `text-warning` con el aviso en `title` y `sr-only`; los km no salen aquí. En ampliada se **sustituyen** por las tarjetas completas: nunca se muestran los mismos datos dos veces.
- **Presencia** («En el taller desde…»): en el panel «Orden»; en móvil también en la ampliada, entre los tags y las tarjetas.
- **Firma pendiente:** tarjeta `CollapsibleSection` plegada (`WorkOrderConsentSection`) justo **encima** del toggle; no sale en una OT facturada.
- **Toggle:** `ChevronDown` + «Más información» / `ChevronUp` + «Menos información», en `text-primary`, con `aria-expanded`; 44 px táctiles con `-my-2` para no romper el ritmo.
- **Ritmo vertical:** `flex flex-col gap-3` (12 px) entre bloques, sin márgenes sueltos. La preferencia se guarda por dispositivo en `localStorage` (`gt:<pantalla>:header-expanded`).
- **Sin plegado automático:** la cabecera hace scroll con el contenido y la barra de pestañas va `sticky top-0` en su contenedor de scroll (`main` en móvil y tablet; el panel izquierdo en `xl`). Las clases de las pestañas, en una constante.
- Sin flecha de volver en la cabecera: está en el topbar.

### Cierre de modales, drawers y paneles (D-310, T-0050)

- **Solo se cierran de forma explícita:** con la X de arriba a la derecha, con sus botones (Cancelar, Guardar) o con Escape. Nunca al deslizar el drawer ni al pulsar fuera: `Drawer` va con `dismissible={false}` y `DialogContent`/`SheetContent` bloquean `onPointerDownOutside`/`onInteractOutside`.
- **Cambios sin guardar:** `useDirtyGuard({ open, onOpenChange, isDirty?, onCancel? })` (`shared/ui/use-dirty-guard.ts`) devuelve `{ requestClose, dirtyProps, isDirty }`. La X, Cancelar y Escape llaman a `requestClose()`, que pregunta «¿Descartar cambios?» si el usuario ha tocado algo (eventos `input`/`change` sobre el cuerpo vía `dirtyProps`; `EntityPicker` emite un `input` al elegir). Cerrar desde código (`open=false` tras guardar) no pregunta.
- **`isDirty` explícito** manda sobre la detección automática: `false` en paneles con autoguardado o de solo lectura (panel lateral de la OT, fichajes), o un valor calculado si un control no emite `input`/`change`. `ResponsiveModal`/`FormModal`, `AdaptiveDrawer` y `SidePanel` lo aceptan; `AdaptiveDrawer`/`SidePanel` conservan `onRequestClose` (confirmación propia que sustituye a la alerta, como el asistente).
- **Atrás y cambios de ruta (T-0079, D-438):** `guardNavigation` en `ResponsiveModal`/`FormModal` (formularios largos: nueva OT, recibir vehículo). Con el modal abierto y con cambios, monta `ModalNavigationGuard` (`shared/ui/modal-navigation-guard.tsx`, `useBlocker`), que pregunta «¿Descartar cambios?» ante el gesto atrás (POP) o un cambio de ruta. No bloquea la ida a `/login` ni los cambios de búsqueda en la misma ruta (quitar `?create=` al cerrar). Se monta solo mientras hace falta: React Router atiende a un único blocker.
- **Contenido crudo:** con `DialogContent`/`SheetContent`/`DrawerContent` propios, pasa `onRequestClose={guard.requestClose}` y `{...guard.dirtyProps}`. En drawers los botones de cierre llevan `onClick`, no `DrawerClose` (vaul ignora los cierres de Radix con `dismissible={false}`).
- **`closeOnOutside`** en `DialogContent`/`SheetContent`: solo para superficies de navegación (sidebar móvil), nunca para formularios.
- **Foco al abrir (T-0070):** `SheetContent` enfoca el propio panel (`initialFocus='content'`, por defecto), nunca un campo: en iOS enfocar un `<select>` lo despliega y un `<input>` abre el teclado. `initialFocus='first'` solo si se pide expresamente. Los `Drawer` de vaul ya no enfocan nada (`autoFocus=false`); `DialogContent` (escritorio) mantiene el primer campo (D-412).
- **Icono de «más acciones»:** `EllipsisVertical` (⋮), no `MoreHorizontal` (D-314).

Responsive: `useIsMobile()` (<768px). Controles `h-11` en móvil, 30px desde `lg`. En móvil los modales son drawers inferiores.

### Formularios en modal que no pierden datos (T-0079)

- **Modo fijo al abrir (D-437):** `ResponsiveModal` decide Drawer o Dialog al abrirse y no cambia mientras siga abierto. Girar el móvil o cruzar los 767 px volvería a montar los hijos. Cerrado, sigue a `useIsMobile()`.
- **Estado por encima del modal (D-440):** en los formularios largos, `useForm` y el estado de interfaz viven en quien abre el modal, no en sus hijos (`useCreateWorkOrderForm` en `workflow-page`; `ReceiveVehicleDialog` crea el formulario fuera de `FormModal`). «Nueva OT» se reinicia **al abrir**, no al crear: tras guardar se cierra con los datos a la vista.
- **`FormErrorBoundary`** (`shared/ui/form-error-boundary.tsx`) envuelve el contenido de `ResponsiveModal`. Un error de render muestra «Algo ha fallado en este formulario» con «Reintentar» dentro del modal, sin tumbar la página.
- **Errores sin campo (D-439):** si al enviar ningún error se puede enfocar, `formSubmitHandler` emite el evento DOM `FORM_CLIENT_ERROR_EVENT` (`shared/forms/describe-errors.ts`). El `ResponsiveModal` que lo contiene lo pinta en su banner («No se puede guardar. Revisa: …»). `errorMessage` del servidor tiene prioridad.
- **`SignaturePadField`:** con `value` (dataURL) es controlado. Lo pinta al montarse y sigue sus cambios (un `reset` lo vacía), así que volver a montarse no borra la firma. `resetKey` solo vacía cuando **cambia**, nunca al montarse. El documento no hace scroll y los drawers siguen al teclado: ver «Shell móvil y teclado» en `frontend.md`.

## Copy (UX writing)

- Todo en español, con tildes. Nada de "Dashboard"/"Workflow"/"Items" en UI nueva (decisión pendiente para los existentes, ver roadmap).
- Botones con verbo: "Guardar", "Crear OT", "Anular cita". Errores accionables, sin códigos HTTP.
- Fechas `dd/mm/aaaa`, moneda `es-ES EUR` (vía formatters).

## Componentes que faltan (crear antes de migrar)

`StatusBadge` hecho en `shared/ui/status-badge.tsx` (T-0033; tonos neutral/info/success/warning/danger sobre tokens). `FormField` hecho en `components/ui/form.tsx` (T-0058, ADR 0009): etiqueta, control, error, descripción y contador enlazados con `aria-describedby`; para texto, `TextFormField`. Error = `border-destructive` y anillo de foco destructive con `aria-invalid`, mensaje `text-xs text-destructive` bajo el campo y error general arriba del modal con `role="alert"`. Faltan: `DataList` (tarjetas móvil / tabla escritorio) · `SectionHeader` · escala tipográfica (`text-2xs`).

## Deuda medida (2026-11-23) — reducir, nunca aumentar

| Métrica | Valor | Comando de recuento |
|---|---|---|
| Colores de paleta en features | 257 (T-0073; T-0055: 298; T-0053: 326 en 48 ficheros; T-0022: 372 en 53) | `grep -rEo "(slate|gray|zinc|emerald|amber|red|blue|rose|green)-[0-9]{2,3}" apps/frontend/src/features \| wc -l` |
| `<table>` nativas | 31 | `grep -rc "<table" apps/frontend/src/features` |
| `<button>` nativos | 84 | `grep -rc "<button" apps/frontend/src/features` |
| `text-[Npx]` | 86 | `grep -rEo "text-\[[0-9]+px\]" apps/frontend/src \| wc -l` |
| `DialogContent`/`DrawerContent`/`SheetContent` crudo en features | 14 ficheros (T-0050; todos cierran sin perder datos: los formularios con `useDirtyGuard`, el resto sin campos) | `grep -rlE "<DialogContent\|<DrawerContent\|<SheetContent" apps/frontend/src/features` |
| Estados vacíos/carga a mano | ~25 / 9 ficheros | — |
| Ficheros >600 líneas | 7 (T-0055: `service-card.tsx` partido; peores `schedule-page.tsx` 738 y `tenant-users-manager.tsx` 733) | — |

Peores ficheros por colores: `workOrderInspections/model/ui.ts`, `workflow/model/tag-colors.ts`, `purchaseRequests/model/status.ts`, `inventory/pages/inventory-item-detail-page.tsx`.
