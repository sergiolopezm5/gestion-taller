import { Car, Clock, TimerOff, User } from 'lucide-react'
import { AGENDA_EVENT_TYPE_LABELS } from '@/features/agenda/model/labels'
import type { UnifiedAgendaItem } from '@/features/agenda/model/types'
import { isDayOnlyItem, itemKind, type AgendaItemKind } from '@/features/schedule/lib/agenda-items'
import { formatClock, formatDurationShort } from '@/shared/lib/date-time'
import { cn } from '@/lib/utils'

const KIND_DOT: Record<AgendaItemKind, string> = {
  appointment: 'bg-primary',
  workorder: 'bg-info',
  absence: 'bg-muted-foreground',
  closure: 'bg-destructive',
  event: 'bg-warning',
  imported: 'bg-muted-foreground',
}

/** Tarjeta de la agenda móvil: hora a la izquierda; título, cliente y vehículo a la derecha. */
export function MobileAgendaEventCard({
  item,
  pendingVisits = 0,
  onClick,
}: {
  item: UnifiedAgendaItem
  /** Visitas de la misma cita u orden que siguen sin fecha. */
  pendingVisits?: number
  onClick: () => void
}) {
  const kind = itemKind(item)
  const slot = item.kind === 'SLOT' ? item.slot : null
  const dayOnly = isDayOnlyItem(item)
  const title = slot ? (slot.appointment?.title ?? slot.label) : item.title
  const who =
    item.kind === 'AGENDA_EVENT'
      ? [AGENDA_EVENT_TYPE_LABELS[item.event.eventType], item.event.user?.displayName || item.event.bay?.name].filter(Boolean).join(' · ')
      : null

  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'flex w-full gap-3 rounded-xl border bg-card p-3 text-left shadow-sm transition-colors active:bg-accent',
        slot?.status === 'DONE' && 'opacity-60',
      )}
    >
      <div className="flex w-11 shrink-0 flex-col items-center gap-0.5 pt-0.5">
        {dayOnly ? (
          <TimerOff className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
        ) : (
          <Clock className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
        )}
        {dayOnly && slot ? (
          <>
            <span className="text-center text-xs font-semibold leading-tight">Sin hora</span>
            <span className="text-xs tabular-nums text-muted-foreground">{formatDurationShort(slot.durationMinutes)}</span>
          </>
        ) : item.allDay ? (
          <span className="text-center text-[11px] font-semibold leading-tight">Todo el día</span>
        ) : (
          <>
            <span className="text-xs font-semibold tabular-nums">{formatClock(item.startAt)}</span>
            <span className="text-[11px] tabular-nums text-muted-foreground">{formatClock(item.endAt)}</span>
          </>
        )}
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex items-start gap-1.5">
          <span className={cn('mt-1.5 h-2 w-2 shrink-0 rounded-full', KIND_DOT[kind])} aria-hidden="true" />
          <span className="min-w-0 break-words text-sm font-medium leading-snug">
            {title}
            {slot?.appointment && slot.label && slot.label.trim().toLowerCase() !== slot.appointment.title.trim().toLowerCase() ? (
              <span className="ml-1.5 text-xs font-normal text-muted-foreground">· {slot.label}</span>
            ) : null}
            {slot?.workOrder && !slot.appointment ? (
              <span className="ml-1.5 whitespace-nowrap font-mono text-[11px] font-normal text-muted-foreground">
                OT {slot.workOrder.internalNumber}
              </span>
            ) : null}
          </span>
        </div>

        {slot?.customer.name ? (
          <div className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
            <User className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span className="break-words">{slot.customer.name}</span>
          </div>
        ) : null}

        {slot?.vehicle.plate || slot?.vehicle.label ? (
          <div className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
            <Car className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span className="break-words">
              {slot?.vehicle.plate ? <span className="font-mono text-foreground">{slot.vehicle.plate}</span> : null}
              {slot?.vehicle.plate && slot.vehicle.label ? ' · ' : null}
              {slot?.vehicle.label}
            </span>
          </div>
        ) : null}

        {who ? <p className="mt-1 break-words text-xs text-muted-foreground">{who}</p> : null}

        {slot?.status === 'IN_PROGRESS' || pendingVisits > 0 ? (
          <div className="mt-1.5 flex flex-wrap gap-1.5 text-[11px] font-medium">
            {slot?.status === 'IN_PROGRESS' ? <span className="rounded-full bg-info/10 px-2 py-0.5 text-info">En curso</span> : null}
            {pendingVisits > 0 ? (
              <span className="rounded-full border border-dashed border-warning/60 bg-warning/10 px-2 py-0.5 text-warning">
                +{pendingVisits} sin fecha
              </span>
            ) : null}
          </div>
        ) : null}
      </div>
    </button>
  )
}
