import { useEffect, useMemo, useRef } from 'react'
import { Draggable } from '@fullcalendar/interaction'
import { CalendarClock, GripVertical } from 'lucide-react'
import { Button, buttonVariants } from '@/components/ui/button'
import { useWorkSlotBacklog } from '@/features/planning/hooks/use-planning'
import { WAITING_REASON_LABELS } from '@/features/planning/model/labels'
import type { WorkSlot, WorkSlotBacklog } from '@/features/planning/model/types'
import { WorkOrderPriorityBadge, WorkOrderStatusBadge } from '@/features/workOrders/components/work-order-status-badge'
import { formatDurationShort, formatRelativeDateTime } from '@/shared/lib/date-time'
import { EmptyState, ErrorState, LoadingState } from '@/shared/ui/states'
import { cn } from '@/lib/utils'
import { getErrorMessage } from '@/shared/api/http-client'

function minutesToDuration(minutes: number) {
  const safe = Math.max(5, Math.round(minutes))
  return `${String(Math.floor(safe / 60)).padStart(2, '0')}:${String(safe % 60).padStart(2, '0')}`
}

export type BacklogWorkOrder = WorkSlotBacklog['unplannedWorkOrders'][number]
export type BacklogDragMode = 'calendar' | 'none'

type BacklogOwner = { kind: 'APPOINTMENT' | 'WORK_ORDER'; id: string }

type SlotGroup = {
  key: string
  owner: BacklogOwner | null
  slots: WorkSlot[]
}

/** Agrupa las visitas sin fecha por la cita u orden a la que pertenecen. */
function groupSlots(slots: WorkSlot[]): SlotGroup[] {
  const groups = new Map<string, SlotGroup>()
  for (const slot of slots) {
    const owner: BacklogOwner | null = slot.workOrderId
      ? { kind: 'WORK_ORDER', id: slot.workOrderId }
      : slot.appointmentId
        ? { kind: 'APPOINTMENT', id: slot.appointmentId }
        : null
    const key = owner ? `${owner.kind}:${owner.id}` : slot.id
    const group = groups.get(key) ?? { key, owner, slots: [] }
    group.slots.push(slot)
    groups.set(key, group)
  }
  return [...groups.values()]
}

/**
 * "Por organizar": visitas sin fecha (agrupadas por su cita u orden) y órdenes
 * sin trabajo planificado. Pulsar una visita la planifica (solo esa); pulsar la
 * cabecera abre la ficha de la cita u orden. También se arrastran al calendario.
 */
export function BacklogPanel({
  canPlan,
  onPlanSlot,
  onPlanWorkOrder,
  onOpenSlot,
  className,
  dragMode = 'calendar',
  showHeader = true,
}: {
  canPlan: boolean
  onPlanSlot: (slot: WorkSlot) => void
  onPlanWorkOrder: (workOrder: BacklogWorkOrder) => void
  /** Abrir la ficha (panel lateral) de la cita u orden a la que pertenece la visita. */
  onOpenSlot?: (slot: WorkSlot) => void
  className?: string
  /** Arrastrar al calendario de la Agenda (FullCalendar) o solo pulsar. */
  dragMode?: BacklogDragMode
  showHeader?: boolean
}) {
  const containerRef = useRef<HTMLDivElement>(null)
  const backlogQuery = useWorkSlotBacklog()
  const canDrag = dragMode === 'calendar' && canPlan

  useEffect(() => {
    if (!containerRef.current || !canDrag) return
    const draggable = new Draggable(containerRef.current, {
      itemSelector: '[data-agenda-draggable]',
      eventData: (el) => ({
        create: false,
        title: el.getAttribute('data-title') ?? '',
        duration: minutesToDuration(Number(el.getAttribute('data-duration') ?? 60)),
      }),
    })
    return () => draggable.destroy()
  }, [canDrag])

  const groups = useMemo(() => groupSlots(backlogQuery.data?.slots ?? []), [backlogQuery.data])
  const workOrders = backlogQuery.data?.unplannedWorkOrders ?? []

  return (
    <aside ref={containerRef} className={cn('flex min-h-0 flex-col overflow-hidden border-l bg-background', className)}>
      {showHeader ? (
        <div className="border-b px-3 py-2.5">
          <p className="text-sm font-semibold">Por organizar</p>
          <p className="text-xs text-muted-foreground">
            {canPlan
              ? canDrag
                ? 'Pulsa una visita para planificarla o arrástrala al calendario.'
                : 'Pulsa una visita para elegir su hueco.'
              : 'Trabajo pendiente de fecha.'}
          </p>
        </div>
      ) : null}
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-3">
        {backlogQuery.isLoading ? <LoadingState label="Cargando…" /> : null}
        {backlogQuery.error ? <ErrorState message={getErrorMessage(backlogQuery.error)} /> : null}
        {backlogQuery.data && groups.length === 0 && workOrders.length === 0 ? (
          <EmptyState title="Todo organizado" subtitle="No hay trabajo pendiente de fecha." />
        ) : null}

        {groups.length > 0 ? (
          <section className="space-y-2.5">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Visitas sin fecha</h4>
            {groups.map((group) => {
              const first = group.slots[0]
              const isWorkOrder = group.owner?.kind === 'WORK_ORDER'
              const title = isWorkOrder
                ? `OT ${first.workOrder?.internalNumber ?? ''}`.trim()
                : (first.appointment?.title ?? 'Cita')
              const appointmentDate = first.appointment?.startAt
              const meta = [first.customer.name, appointmentDate && !isWorkOrder ? `Cita: ${formatRelativeDateTime(appointmentDate)}` : null]
              const header = (
                <>
                  <span className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
                    <span className="font-mono text-sm font-bold">{first.vehicle.plate ?? 'Sin matrícula'}</span>
                    {first.vehicle.label ? <span className="break-words text-xs text-muted-foreground">{first.vehicle.label}</span> : null}
                    {first.workOrder ? <WorkOrderPriorityBadge priority={first.workOrder.priority} /> : null}
                  </span>
                  <span className="mt-0.5 block break-words text-sm font-medium leading-snug">{title}</span>
                  {meta.some(Boolean) ? (
                    <span className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
                      {meta[0] ? <span className="break-words">{meta[0]}</span> : null}
                      {meta[0] && meta[1] ? <span aria-hidden="true">·</span> : null}
                      {meta[1] ? (
                        <span className="inline-flex items-center gap-1">
                          <CalendarClock className="h-3 w-3" aria-hidden="true" />
                          {meta[1]}
                        </span>
                      ) : null}
                    </span>
                  ) : null}
                </>
              )
              return (
                <div
                  key={group.key}
                  className={cn(
                    'overflow-hidden rounded-control border border-l-4 bg-card shadow-control',
                    isWorkOrder ? 'border-l-info' : 'border-l-primary',
                  )}
                >
                  {onOpenSlot ? (
                    <button
                      type="button"
                      className="block w-full px-2.5 pb-1.5 pt-2 text-left hover:bg-muted/50"
                      title={isWorkOrder ? 'Ver la ficha de la orden' : 'Ver la ficha de la cita'}
                      onClick={() => onOpenSlot(first)}
                    >
                      {header}
                    </button>
                  ) : (
                    <div className="px-2.5 pb-1.5 pt-2">{header}</div>
                  )}
                  <ul className="divide-y border-t">
                    {group.slots.map((slot) => {
                      const draggable = canDrag && !slot.waitingReason
                      const details = [
                        formatDurationShort(slot.durationMinutes),
                        slot.requiresBay ? 'necesita elevador' : null,
                        slot.waitingReason ? WAITING_REASON_LABELS[slot.waitingReason] : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')
                      const body = (
                        <>
                          {draggable ? <GripVertical className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" /> : null}
                          <span className="min-w-0 flex-1">
                            <span className="block break-words leading-snug">{slot.label}</span>
                            <span className="block text-xs text-muted-foreground">{details}</span>
                          </span>
                          {canPlan ? (
                            <span className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'pointer-events-none h-7 shrink-0 px-2 text-xs')}>
                              Planificar
                            </span>
                          ) : null}
                        </>
                      )
                      return (
                        <li
                          key={slot.id}
                          data-agenda-draggable={draggable && canDrag ? '' : undefined}
                          data-slot-id={slot.id}
                          data-title={`${slot.vehicle.plate ?? ''} ${slot.label}`}
                          data-duration={slot.durationMinutes}
                          className={cn(draggable && canDrag && 'cursor-grab active:cursor-grabbing')}
                        >
                          {canPlan ? (
                            <button
                              type="button"
                              className="flex w-full items-start gap-1.5 px-2.5 py-2 text-left text-sm hover:bg-muted/50"
                              title="Planificar esta visita"
                              onClick={() => onPlanSlot(slot)}
                            >
                              {body}
                            </button>
                          ) : (
                            <div className="flex items-start gap-1.5 px-2.5 py-2 text-sm">{body}</div>
                          )}
                        </li>
                      )
                    })}
                  </ul>
                </div>
              )
            })}
          </section>
        ) : null}

        {workOrders.length > 0 ? (
          <section className="space-y-2">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Órdenes sin planificar</h4>
            {workOrders.map((workOrder) => (
              <div
                key={workOrder.id}
                data-agenda-draggable={canDrag ? '' : undefined}
                data-work-order-id={workOrder.id}
                data-title={`${workOrder.plate ?? ''} Reparación`}
                data-duration={workOrder.remainingMinutes}
                className={cn(
                  'rounded-control border border-l-4 border-l-info bg-card p-2.5 text-sm shadow-control',
                  canDrag && 'cursor-grab active:cursor-grabbing',
                )}
              >
                <p className="flex items-center gap-1.5">
                  <span className="font-mono font-bold">{workOrder.plate ?? 'Sin matrícula'}</span>
                  <WorkOrderPriorityBadge priority={workOrder.priority} />
                </p>
                <p className="break-words text-xs text-muted-foreground">
                  {workOrder.internalNumber}
                  {workOrder.vehicleLabel ? ` · ${workOrder.vehicleLabel}` : ''}
                  {workOrder.customerName ? ` · ${workOrder.customerName}` : ''}
                </p>
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  <WorkOrderStatusBadge status={workOrder.status} className="px-2 py-0.5" />
                  <span className="text-xs text-muted-foreground">Quedan {formatDurationShort(workOrder.remainingMinutes)}</span>
                </div>
                {workOrder.promisedAt ? (
                  <p className="mt-1 text-xs text-muted-foreground">Entrega {formatRelativeDateTime(workOrder.promisedAt)}</p>
                ) : null}
                {canPlan ? (
                  <Button type="button" size="sm" variant="outline" className="mt-1.5 h-7 px-2 text-xs" onClick={() => onPlanWorkOrder(workOrder)}>
                    Planificar
                  </Button>
                ) : null}
              </div>
            ))}
          </section>
        ) : null}
      </div>
    </aside>
  )
}
