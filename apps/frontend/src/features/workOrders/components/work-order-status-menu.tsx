import type { ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { WorkOrderStatusBadge } from '@/features/workOrders/components/work-order-status-badge'
import { useWorkOrderStatusChanger } from '@/features/workOrders/hooks/use-work-order-status-changer'
import {
  TONE_CLASSES,
  WORK_ORDER_STATUS_HINTS,
  WORK_ORDER_STATUS_LABELS,
  WORK_ORDER_STATUS_ORDER,
  WORK_ORDER_STATUS_TONES,
  WORK_ORDER_TRANSITIONS,
} from '@/features/workOrders/model/status'
import type { WorkOrderStatus } from '@/features/workOrders/model/types'
import { cn } from '@/lib/utils'

/** Botón con el estado actual que despliega los estados a los que se puede pasar. */
export function WorkOrderStatusMenu({
  workOrderId,
  status,
  disabled,
  trigger,
  align = 'start',
  onChanged,
}: {
  workOrderId: string
  status: WorkOrderStatus
  disabled?: boolean
  trigger?: ReactNode
  align?: 'start' | 'end'
  onChanged?: (status: WorkOrderStatus) => void
}) {
  const { change, canForce, isPending } = useWorkOrderStatusChanger()
  const next = WORK_ORDER_TRANSITIONS[status]
  const others = WORK_ORDER_STATUS_ORDER.filter((s) => s !== status && !next.includes(s))

  async function select(to: WorkOrderStatus) {
    const ok = await change(workOrderId, status, to)
    if (ok) onChanged?.(to)
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild disabled={disabled || isPending}>
        {trigger ?? (
          <button
            type="button"
            className="inline-flex items-center gap-1 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
            onClick={(event) => event.stopPropagation()}
            aria-label={`Estado: ${WORK_ORDER_STATUS_LABELS[status]}. Cambiar estado`}
          >
            <WorkOrderStatusBadge status={status} />
            <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
          </button>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align={align} className="w-72" onClick={(event) => event.stopPropagation()}>
        <DropdownMenuLabel className="text-xs font-medium text-muted-foreground">Pasar a…</DropdownMenuLabel>
        {next.map((to) => (
          <DropdownMenuItem key={to} onSelect={() => void select(to)} className="items-start gap-2 py-2">
            <span
              className={cn('mt-1.5 h-2 w-2 shrink-0 rounded-full', TONE_CLASSES[WORK_ORDER_STATUS_TONES[to]].dot)}
              aria-hidden="true"
            />
            <span className="min-w-0">
              <span className="block text-sm font-medium">{WORK_ORDER_STATUS_LABELS[to]}</span>
              <span className="block text-xs text-muted-foreground">{WORK_ORDER_STATUS_HINTS[to]}</span>
            </span>
          </DropdownMenuItem>
        ))}
        {canForce && others.length > 0 ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuSub>
              <DropdownMenuSubTrigger className="text-xs text-muted-foreground">Otro estado (forzar)</DropdownMenuSubTrigger>
              <DropdownMenuSubContent>
                {others.map((to) => (
                  <DropdownMenuItem key={to} onSelect={() => void select(to)}>
                    {WORK_ORDER_STATUS_LABELS[to]}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuSubContent>
            </DropdownMenuSub>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** Variante compacta para usar como botón (cabecera de la OT). */
export function WorkOrderStatusButton({
  className,
  compact = false,
  ...props
}: {
  workOrderId: string
  status: WorkOrderStatus
  disabled?: boolean
  className?: string
  /** Móvil: sin chevron, para que quepan los controles en una línea. */
  compact?: boolean
}) {
  const label = WORK_ORDER_STATUS_LABELS[props.status]
  return (
    <WorkOrderStatusMenu
      {...props}
      trigger={
        <Button
          type="button"
          variant="outline"
          size="sm"
          className={cn('min-w-0 gap-1.5', className)}
          disabled={props.disabled}
          title={`Estado: ${label}`}
          aria-label={`Estado: ${label}. Cambiar estado`}
        >
          <span
            className={cn('h-2 w-2 shrink-0 rounded-full', TONE_CLASSES[WORK_ORDER_STATUS_TONES[props.status]].dot)}
            aria-hidden="true"
          />
          <span className="min-w-0 truncate">{label}</span>
          {compact ? null : <ChevronDown className="h-3.5 w-3.5 opacity-60" />}
        </Button>
      }
    />
  )
}

