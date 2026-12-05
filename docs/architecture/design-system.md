# Sistema de diseño · reglas canónicas

Objetivo: **toda la app se ve y se comporta igual**. Esta es la norma; el código que no la cumple es deuda (lista al final). Dueño: agente `frontend`. Baseline auditado: 2026-11-23.

## Tokens (`apps/frontend/src/index.css` + `tailwind.config.js`)

- Colores semánticos HSL: `background foreground card popover primary secondary muted accent destructive border input ring` (+`-foreground`), `brand`, `cta` (`-hover`, `-active`), `info success warning` (+`-foreground`), `sidebar`, `chart-1..5`.
- Marca por tenant: `features/settings/lib/appearance-theme.ts` sobrescribe en runtime `--brand`, `--cta*`, `--primary*`, `--chart-1`. **Nunca hardcodear el azul**: acción principal = `bg-cta`, acento = `text-primary`.
- Radios: `rounded-control` (0.625rem, controles), `rounded-surface` (1rem, tarjetas/paneles). Sombras: `shadow-control`, `shadow-card`, `shadow-focus`.
- Tipografía: Inter Variable. TV usa Barlow y su propio sistema (`features/tv/tv.css`): **aislado a propósito**, no mezclar.
- Modo oscuro: **no existe** (no hay bloque `.dark`). No añadas clases `dark:` sueltas.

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
| Detalle | `PageContainer` + `useMobileDetailTopbar` | `features/customers/pages/customer-detail-page.tsx` |
| Formulario / alta / edición | `FormModal` (Drawer en móvil, Dialog en escritorio; footer Cancelar/Guardar; `errorMessage`) | 41 usos |
| Panel lateral / detalle flotante | `AdaptiveDrawer`; panel sin formulario: `SidePanel` (`shared/ui/side-panel.tsx`; AdaptiveDrawer en móvil, Sheet en escritorio) | work-order detail; asistente |
| Confirmación / aviso | `useAppAlert().confirm/alert` (tonos info/warning/danger/success) | — |
| Aviso no invasivo (se va solo) | `useToast()` de `shared/ui/use-toast.ts`: `toast({ title, tone: 'success' \| 'info', action?: { label, to } })`. `ToastProvider` (`shared/ui/toast.tsx`, sobre `@radix-ui/react-toast`) está montado en `private-layout`; dura 4 s, `aria-live` polite, con botón de cerrar. Para confirmar un resultado sin cortar el flujo; los errores y las decisiones siguen en `useAppAlert` o en línea | `features/assistant/hooks/use-assistant-flow.ts` |
| Carga / vacío / error | `LoadingState` / `EmptyState` / `ErrorState` de `shared/ui/states.tsx` | — |
| Selector buscable con alta | `EntityPicker` | — |
| Duración | `DurationInput` | — |
| Ajustes | `SectionWithSubnavLayout` | `/settings/*` |
| Crear desde móvil | intent `?create=<x>` (`shared/hooks/use-create-intent.ts`, `shared/config/create-actions.ts`). Con el asistente activo, el «+» va en el topbar móvil (`shared/ui/app-shell/create-action-button.tsx`) y el centro de la barra inferior es el micrófono; con el asistente desactivado, el «+» vuelve al centro | — |
| Asistente de voz | Móvil: micrófono en el centro de la barra inferior. Escritorio: botón cta «Asistente» encima de «Inicio» en el sidebar (≥lg), sidebar móvil (md–lg) y botón en la cabecera de la OT. Panel: `SidePanel` (AdaptiveDrawer en móvil, Sheet en escritorio) | `features/assistant/` | — |

Responsive: `useIsMobile()` (<768px). Controles `h-11` en móvil, 30px desde `lg`. En móvil los modales son drawers inferiores.

## Copy (UX writing)

- Todo en español, con tildes. Nada de "Dashboard"/"Workflow"/"Items" en UI nueva (decisión pendiente para los existentes, ver roadmap).
- Botones con verbo: "Guardar", "Crear OT", "Anular cita". Errores accionables, sin códigos HTTP.
- Fechas `dd/mm/aaaa`, moneda `es-ES EUR` (vía formatters).

## Componentes que faltan (crear antes de migrar)

`StatusBadge` hecho en `shared/ui/status-badge.tsx` (T-0033; tonos neutral/info/success/warning/danger sobre tokens). Faltan: `DataList` (tarjetas móvil / tabla escritorio) · `FormField` (Label + control + error) · `SectionHeader` · escala tipográfica (`text-2xs`).

## Deuda medida (2026-11-23) — reducir, nunca aumentar

| Métrica | Valor | Comando de recuento |
|---|---|---|
| Colores de paleta en features | 372 en 53 ficheros (T-0022; antes 404 en 55) | `grep -rEo "(slate|gray|zinc|emerald|amber|red|blue|rose|green)-[0-9]{2,3}" apps/frontend/src/features \| wc -l` |
| `<table>` nativas | 31 | `grep -rc "<table" apps/frontend/src/features` |
| `<button>` nativos | 84 | `grep -rc "<button" apps/frontend/src/features` |
| `text-[Npx]` | 86 | `grep -rEo "text-\[[0-9]+px\]" apps/frontend/src \| wc -l` |
| `DialogContent` crudo en features | 11 ficheros | — |
| Estados vacíos/carga a mano | ~25 / 9 ficheros | — |
| Ficheros >600 líneas | 9 (peor: `service-card.tsx` 1798) | — |

Peores ficheros por colores: `workOrderInspections/model/ui.ts`, `workflow/model/tag-colors.ts`, `workOrderServices/components/service-card.tsx`, `purchaseRequests/model/status.ts`, `inventory/pages/inventory-item-detail-page.tsx`.
