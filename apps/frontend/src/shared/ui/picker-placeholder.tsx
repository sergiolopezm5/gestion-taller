import { cn } from '@/lib/utils'

/**
 * Safari de iOS (iPhone y iPad, también la PWA) no pinta nada en un `<input type="date|time">` vacío
 * e ignora `placeholder`. `-webkit-touch-callout` solo existe en WebKit de iOS, así que sirve para
 * distinguirlo sin mirar el user agent (mismo criterio que `@supports` en `index.css`).
 */
function needsPickerPlaceholder(): boolean {
  return typeof CSS !== 'undefined' && typeof CSS.supports === 'function' && CSS.supports('-webkit-touch-callout', 'none')
}

/** Texto superpuesto con aspecto de placeholder; no capta toques, así que el selector nativo se abre igual. */
export function PickerPlaceholder({ text, show, className }: { text: string; show: boolean; className?: string }) {
  if (!show || !needsPickerPlaceholder()) return null
  return (
    <span
      data-testid="picker-placeholder"
      aria-hidden="true"
      className={cn('pointer-events-none absolute inset-y-0 left-3 flex items-center text-base text-muted-foreground', className)}
    >
      {text}
    </span>
  )
}
