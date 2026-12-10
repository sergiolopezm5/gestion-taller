import { useState } from 'react'
import { CalendarClock, ChevronDown, Flag } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useUpdateWorkOrderPlanningInfo } from '@/features/workOrders/hooks/use-work-order-lifecycle'
import {
  TONE_CLASSES,
  WORK_ORDER_PRIORITY_LABELS,
  WORK_ORDER_PRIORITY_ORDER,
  WORK_ORDER_PRIORITY_TONES,
} from '@/features/workOrders/model/status'
import type { WorkOrderPriority } from '@/features/workOrders/model/types'
import { getErrorMessage } from '@/shared/api/http-client'
import {
  addDays,
  deadlineTone,
  formatRelativeDateTime,
  formatShortDeadline,
  fromDateTimeLocalValue,
  toDateTimeLocalValue,
} from '@/shared/lib/date-time'
import { useAppAlert } from '@/shared/ui/use-app-alert'
import { cn } from '@/lib/utils'

/** Color del icono de prioridad en el botón (sin chip dentro del botón). */
const PRIORITY_ICON_CLASSES: Record<WorkOrderPriority, string> = {
  URGENT: 'text-destructive',
  HIGH: 'text-warning',
  NORMAL: 'text-muted-foreground',
  LOW: 'text-muted-foreground',
}

export function WorkOrderPrioritySelect({
  workOrderId,
  priority,
  disabled,
  className,
  compact = false,
}: {
  workOrderId: string
  priority: WorkOrderPriority
  disabled?: boolean
  className?: string
  /** Móvil: solo la bandera de color (el texto queda en aria-label). */
  compact?: boolean
}) {
  const mutation = useUpdateWorkOrderPlanningInfo()
  const { alert } = useAppAlert()
  const label = WORK_ORDER_PRIORITY_LABELS[priority]

  async function select(next: WorkOrderPriority) {
    if (next === priority) return
    try {
      await mutation.mutateAsync({ id: workOrderId, payload: { priority: next } })
    } catch (error) {
      await alert({ tone: 'danger', title: 'No se pudo cambiar la prioridad', description: getErrorMessage(error) })
    }
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild disabled={disabled || mutation.isPending}>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className={cn('min-w-0 gap-1.5', className)}
          title={`Prioridad: ${label}`}
          aria-label={`Prioridad: ${label}. Cambiar prioridad`}
        >
          <Flag className={cn('h-3.5 w-3.5', PRIORITY_ICON_CLASSES[priority])} aria-hidden="true" />
          {compact ? null : (
            // data-priority-extra: la cabecera compacta del móvil lo mide para saber si cabe el texto.
            <span data-priority-extra className="inline-flex min-w-0 items-center gap-1.5">
              <span className={cn('min-w-0 truncate', (priority === 'URGENT' || priority === 'HIGH') && 'font-semibold')}>
                {label}
              </span>
              <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-60" />
            </span>
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuLabel className="text-xs font-medium text-muted-foreground">Prioridad</DropdownMenuLabel>
        {WORK_ORDER_PRIORITY_ORDER.map((value) => (
          <DropdownMenuItem key={value} onSelect={() => void select(value)} className="gap-2">
            <span className={cn('h-2 w-2 rounded-full', TONE_CLASSES[WORK_ORDER_PRIORITY_TONES[value]].dot)} />
            {WORK_ORDER_PRIORITY_LABELS[value]}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function atTime(base: Date, hours: number, minutes = 0) {
  const d = new Date(base)
  d.setHours(hours, minutes, 0, 0)
  return d
}

export const PROMISE_TONE_CLASSES = {
  ok: 'text-foreground',
  soon: 'text-warning',
  late: 'text-destructive',
} as const

export function WorkOrderPromiseEditor({
  workOrderId,
  promisedAt,
  disabled,
  className,
  compact = false,
}: {
  workOrderId: string
  promisedAt?: string | null
  disabled?: boolean
  className?: string
  /** Móvil: "18:00" si es hoy, "12 dic" si es otro día. */
  compact?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [value, setValue] = useState(toDateTimeLocalValue(promisedAt))
  const [error, setError] = useState<string | null>(null)
  const mutation = useUpdateWorkOrderPlanningInfo()
  const tone = deadlineTone(promisedAt)
  const now = new Date()
  const quick = [
    { label: 'Hoy 18:00', date: atTime(now, 18) },
    { label: 'Mañana 13:00', date: atTime(addDays(now, 1), 13) },
    { label: 'Mañana 18:00', date: atTime(addDays(now, 1), 18) },
  ]

  async function save(next: string | null) {
    setError(null)
    try {
      await mutation.mutateAsync({ id: workOrderId, payload: { promisedAt: next } })
      setOpen(false)
    } catch (nextError) {
      setError(getErrorMessage(nextError))
    }
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (next) {
          setValue(toDateTimeLocalValue(promisedAt))
          setError(null)
        }
      }}
    >
      <PopoverTrigger asChild disabled={disabled}>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className={cn('min-w-0 gap-1.5', className)}
          title={promisedAt ? `Entrega: ${formatRelativeDateTime(promisedAt)}` : undefined}
        >
          <CalendarClock className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
          <span className={cn(tone && PROMISE_TONE_CLASSES[tone], 'min-w-0 truncate font-medium')}>
            {promisedAt
              ? compact
                ? formatShortDeadline(promisedAt)
                : `Entrega: ${formatRelativeDateTime(promisedAt)}`
              : 'Sin fecha de entrega'}
          </span>
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 space-y-3 p-3">
        <div className="space-y-1.5">
          <Label htmlFor={`promise-${workOrderId}`}>Fecha y hora prometida al cliente</Label>
          <Input
            id={`promise-${workOrderId}`}
            type="datetime-local"
            value={value}
            onChange={(event) => setValue(event.target.value)}
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {quick.map((option) => (
            <Button
              key={option.label}
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => setValue(toDateTimeLocalValue(option.date))}
            >
              {option.label}
            </Button>
          ))}
        </div>
        {error ? <p className="text-sm text-destructive" role="alert">{error}</p> : null}
        <div className="flex justify-between gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={!promisedAt || mutation.isPending}
            onClick={() => void save(null)}
          >
            Quitar fecha
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={!value || mutation.isPending}
            onClick={() => void save(fromDateTimeLocalValue(value))}
          >
            Guardar
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  )
}
