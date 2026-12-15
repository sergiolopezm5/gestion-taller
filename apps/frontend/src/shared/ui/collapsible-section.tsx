import { useId, useState } from 'react'
import type { ReactNode } from 'react'
import { ChevronDown, ChevronUp } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

/**
 * Tarjeta plegable: cabecera-botón (icono, título, aviso o descripción y
 * flecha) y contenido que solo se monta abierto. Con `warning`, el icono se
 * pinta en amarillo y el aviso se ve en la cabecera aunque esté plegada. Con `bare`, sin marco
 * (varias secciones en una tarjeta, separadas por una línea).
 */
export function CollapsibleSection({
  icon,
  title,
  description,
  warning,
  action,
  open: openProp,
  defaultOpen = false,
  onOpenChange,
  className,
  contentClassName,
  bare = false,
  children,
}: {
  icon?: ReactNode
  title: ReactNode
  description?: ReactNode
  /** Texto del aviso («Falta teléfono»). */
  warning?: string
  /** Contenido junto a la flecha, fuera del botón (p. ej. «Guardando…»). */
  action?: ReactNode
  open?: boolean
  defaultOpen?: boolean
  onOpenChange?: (open: boolean) => void
  className?: string
  contentClassName?: string
  /** Sin borde ni fondo propios: para apilar varias secciones dentro de una misma tarjeta. */
  bare?: boolean
  children: ReactNode
}) {
  const contentId = useId()
  const [uncontrolledOpen, setUncontrolledOpen] = useState(defaultOpen)
  const open = openProp ?? uncontrolledOpen
  const hasWarning = Boolean(warning)

  const toggle = () => {
    const next = !open
    if (openProp === undefined) setUncontrolledOpen(next)
    onOpenChange?.(next)
  }

  const subtitle = hasWarning ? warning : description

  return (
    <section className={cn(!bare && 'rounded-surface border bg-card', className)}>
      <div className="flex items-center gap-1 pr-1">
        <Button
          type="button"
          variant="ghost"
          onClick={toggle}
          aria-expanded={open}
          aria-controls={contentId}
          title={warning || undefined}
          className="h-auto min-h-11 min-w-0 flex-1 justify-start gap-3 whitespace-normal rounded-surface px-3 py-2.5 text-left font-normal hover:bg-muted/40 active:bg-muted/60 lg:h-auto lg:px-3"
        >
          {icon ? (
            <span
              className={cn(
                'grid shrink-0 place-items-center [&_svg]:size-4',
                hasWarning ? 'text-warning' : 'text-muted-foreground',
              )}
              aria-hidden="true"
            >
              {icon}
            </span>
          ) : null}
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold text-foreground">{title}</span>
            {subtitle ? (
              <span
                className={cn(
                  'block text-xs',
                  hasWarning ? 'truncate font-medium text-warning' : 'text-muted-foreground',
                )}
              >
                {subtitle}
              </span>
            ) : null}
          </span>
          {open ? (
            <ChevronUp className="shrink-0 text-muted-foreground" aria-hidden="true" />
          ) : (
            <ChevronDown className="shrink-0 text-muted-foreground" aria-hidden="true" />
          )}
        </Button>
        {action}
      </div>
      <div id={contentId} hidden={!open}>
        {open ? <div className={cn('space-y-3 px-3 pb-3 pt-1', contentClassName)}>{children}</div> : null}
      </div>
    </section>
  )
}
