import { forwardRef, type ReactNode } from 'react'
import { AlertTriangle, ChevronDown, Pencil, Sparkles, type LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'

/** Color del badge: `1`…`8` son los `--tag-N` del design system; `neutral` (muted) es para lo que no es un dato de la frase. */
export type EntityTone = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 'neutral'

const TONE_CLASSES: Record<EntityTone, string> = {
  1: 'border-tag-1-border bg-tag-1 text-tag-1-foreground',
  2: 'border-tag-2-border bg-tag-2 text-tag-2-foreground',
  3: 'border-tag-3-border bg-tag-3 text-tag-3-foreground',
  4: 'border-tag-4-border bg-tag-4 text-tag-4-foreground',
  5: 'border-tag-5-border bg-tag-5 text-tag-5-foreground',
  6: 'border-tag-6-border bg-tag-6 text-tag-6-foreground',
  7: 'border-tag-7-border bg-tag-7 text-tag-7-foreground',
  8: 'border-tag-8-border bg-tag-8 text-tag-8-foreground',
  neutral: 'border-border bg-muted text-foreground',
}

export type EntityBadgeState = 'ok' | 'doubt' | 'warning'

export interface EntityBadgeProps {
  tone: EntityTone
  icon: LucideIcon
  /** `inline` va dentro de una frase; `row` es una fila de lista con la etiqueta del tipo. */
  variant?: 'inline' | 'row'
  /** Nombre del tipo («Matrícula»); solo se ve en `row`. */
  kindLabel?: string
  /** Valor que se muestra. */
  value: string
  /** `doubt` y `warning` pintan borde de aviso e icono, sea cual sea el color del tipo. */
  state?: EntityBadgeState
  /** Texto del estado de duda en `row` («Elige…», «Falta…»). */
  doubtText?: string
  /** Lo corrigió el usuario: marca «editado». */
  edited?: boolean
  /** Lo dedujo el asistente (no está en la frase): marca «deducido» en `row`. */
  inferred?: boolean
  /** Lo que se dijo originalmente, cuando el dato está editado («Dijiste: …»); solo en `row`. */
  said?: string | null
  /** El control del dato está abierto. */
  expanded?: boolean
  /** Sin él, no es un botón (solo lectura). */
  onPress?: (element: HTMLElement) => void
  ariaLabel: string
  /** `id` del control que abre. */
  controlsId?: string
  className?: string
}

function StateMark({ state, edited, inferred, doubtText }: Pick<EntityBadgeProps, 'state' | 'edited' | 'inferred' | 'doubtText'>): ReactNode {
  if (state === 'doubt')
    return (
      <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-warning">
        <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
        {doubtText ?? 'Falta…'}
      </span>
    )
  if (state === 'warning')
    return (
      <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-warning">
        <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
        Revisa
      </span>
    )
  if (edited)
    return (
      <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-primary">
        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
        Editado
      </span>
    )
  if (inferred)
    return (
      <span className="inline-flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
        <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
        Deducido
      </span>
    )
  return null
}

/**
 * Dato extraído de una frase: icono + texto en el color de su tipo (nunca solo color). En la frase
 * va en línea y pequeño; en la lista, como fila táctil. Con `onPress` es un botón (con
 * `aria-expanded` y foco visible); sin él, un texto de solo lectura.
 */
export const EntityBadge = forwardRef<HTMLElement, EntityBadgeProps>(function EntityBadge(
  {
    tone,
    icon: Icon,
    variant = 'inline',
    kindLabel,
    value,
    state = 'ok',
    doubtText,
    edited,
    inferred,
    said,
    expanded,
    onPress,
    ariaLabel,
    controlsId,
    className,
  },
  ref,
) {
  const interactive = Boolean(onPress)
  const pending = state !== 'ok'
  const common = {
    ref: ref as React.Ref<never>,
    ...(interactive
      ? {
          // Solo un botón necesita nombre propio; en solo lectura se lee su contenido.
          'aria-label': ariaLabel,
          type: 'button' as const,
          'aria-expanded': Boolean(expanded),
          'aria-controls': controlsId,
          onClick: (event: React.MouseEvent<HTMLElement>) => onPress?.(event.currentTarget),
        }
      : {}),
  }
  const focus =
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 touch-manipulation'

  if (variant === 'inline') {
    const Tag = interactive ? 'button' : 'span'
    return (
      <Tag
        {...common}
        className={cn(
          'inline-flex max-w-full items-center gap-1 rounded-md border px-1.5 py-0.5 align-baseline text-sm font-medium [overflow-wrap:anywhere]',
          TONE_CLASSES[tone],
          pending && 'border-warning ring-1 ring-warning',
          expanded && 'ring-2 ring-ring',
          interactive && cn('cursor-pointer text-left', focus),
          className,
        )}
      >
        <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span className="min-w-0">{value}</span>
        {edited ? <Pencil className="h-3 w-3 shrink-0" aria-hidden="true" /> : null}
        {pending ? <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-warning" aria-hidden="true" /> : null}
      </Tag>
    )
  }

  const Tag = interactive ? 'button' : 'div'
  return (
    <Tag
      {...common}
      className={cn(
        'flex w-full min-h-11 items-center gap-3 border-l-4 border-l-transparent px-3 py-1.5 text-left lg:min-h-10',
        pending && 'border-l-warning bg-warning/10',
        expanded && !pending && 'bg-primary/5',
        interactive && cn('cursor-pointer hover:bg-accent', focus, 'focus-visible:ring-inset focus-visible:ring-offset-0'),
        className,
      )}
    >
      <span className={cn('grid h-8 w-8 shrink-0 place-items-center rounded-control border', TONE_CLASSES[tone])}>
        <Icon className="h-4 w-4" aria-hidden="true" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        {kindLabel ? <span className="text-xs text-muted-foreground">{kindLabel}</span> : null}
        <span className="break-words text-sm font-medium">{value}</span>
        {edited && said ? <span className="break-words text-xs text-muted-foreground">Dijiste: «{said}»</span> : null}
      </span>
      <StateMark state={state} edited={edited} inferred={inferred} doubtText={doubtText} />
      {interactive ? (
        <ChevronDown
          className={cn('h-4 w-4 shrink-0 text-muted-foreground transition-transform', expanded && 'rotate-180')}
          aria-hidden="true"
        />
      ) : null}
    </Tag>
  )
})
