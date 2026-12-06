import { CalendarClock, ClipboardList } from 'lucide-react'
import { useOwnerVisits } from '@/features/planning/hooks/use-planning'
import { WORK_SLOT_STATUS_LABELS } from '@/features/planning/model/labels'
import { formatVisitWhen } from '@/features/planning/lib/visits'
import { isDayOnly } from '@/shared/lib/date-time'
import type { WorkSlot } from '@/features/planning/model/types'
import { cn } from '@/lib/utils'

export type VisitOwnerInfo = {
  workOrderId?: string | null
  appointmentId?: string | null
  heading: string
  details?: string | null
}

/**
 * A qué cita u orden pertenece la visita que se está planificando y cuáles son
 * sus otras visitas (solo lectura), para no perder el contexto. Con `slot` se
 * planifica una visita existente; con `owner`, se añade una nueva.
 */
export function VisitOwnerContext({
  slot,
  owner: ownerInfo,
  className,
}: {
  slot?: WorkSlot
  owner?: VisitOwnerInfo
  className?: string
}) {
  const owner = useOwnerVisits(
    slot ?? { workOrderId: ownerInfo?.workOrderId ?? null, appointmentId: ownerInfo?.appointmentId ?? null },
  )
  const others = slot ? owner.visits.filter((visit) => visit.id !== slot.id) : owner.visits
  const isWorkOrder = slot ? Boolean(slot.workOrder) : Boolean(ownerInfo?.workOrderId)
  const heading = slot
    ? isWorkOrder
      ? `Orden ${slot.workOrder!.internalNumber}`
      : slot.appointment
        ? `Cita: ${slot.appointment.title}`
        : null
    : (ownerInfo?.heading ?? null)
  const details = slot
    ? [slot.vehicle.plate, slot.vehicle.label, slot.customer.name].filter(Boolean).join(' · ')
    : (ownerInfo?.details ?? '')
  const othersLabel = slot
    ? others.length === 1
      ? 'Otra visita:'
      : 'Otras visitas:'
    : isWorkOrder
      ? 'Visitas de la orden:'
      : 'Visitas de la cita:'
  if (!heading && !details) return null

  return (
    <div
      className={cn(
        'space-y-1.5 rounded-control border border-l-4 bg-muted/30 px-3 py-2.5 text-sm',
        isWorkOrder ? 'border-l-info' : 'border-l-primary',
        className,
      )}
    >
      {heading ? (
        <p className="flex items-start gap-1.5 font-medium">
          {isWorkOrder ? (
            <ClipboardList className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          ) : (
            <CalendarClock className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          )}
          <span className="break-words">{heading}</span>
        </p>
      ) : null}
      {details ? <p className="break-words pl-[1.375rem] text-xs text-muted-foreground">{details}</p> : null}
      {others.length > 0 ? (
        <div className="pl-[1.375rem] text-xs">
          <p className="text-muted-foreground">{othersLabel}</p>
          <ul className="mt-0.5 space-y-0.5">
            {others.map((visit) => {
              const position = owner.visits.findIndex((item) => item.id === visit.id) + 1
              return (
                <li key={visit.id} className="break-words">
                  <span className="font-medium">
                    {position} · {visit.label}
                  </span>
                  <span className={cn('text-muted-foreground', !visit.startAt && !isDayOnly(visit) && 'text-warning')}> — {formatVisitWhen(visit)}</span>
                  {visit.status === 'IN_PROGRESS' || visit.status === 'DONE' ? (
                    <span className="text-muted-foreground"> ({WORK_SLOT_STATUS_LABELS[visit.status].toLowerCase()})</span>
                  ) : null}
                </li>
              )
            })}
          </ul>
        </div>
      ) : null}
    </div>
  )
}
