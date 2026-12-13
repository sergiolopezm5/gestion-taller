import type { ReactNode } from 'react'
import { useDraggable } from '@dnd-kit/core'
import {
  AlertTriangle,
  CalendarCheck2,
  CheckCircle2,
  CircleDashed,
  CircleDot,
  CircleHelp,
  GripVertical,
  Hourglass,
  PlayCircle,
  type LucideIcon,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { WAITING_REASON_LABELS } from '@/features/planning/model/labels'
import type { WorkSlot } from '@/features/planning/model/types'
import { WorkOrderPriorityBadge, WorkOrderStatusBadge } from '@/features/workOrders/components/work-order-status-badge'
import type {
  OrganizerCard as OrganizerCardData,
  OrganizerDragItem,
  OrganizerJob,
  PlanAction,
} from '@/features/workflow/model/organizer-types'
import { formatClock, formatDayOnly, formatDurationShort, formatRelativeDateTime, formatRelativeDay, isDayOnly } from '@/shared/lib/date-time'
import { cn } from '@/lib/utils'

/** Envoltorio arrastrable (solo dentro del DndContext de Plan). */
function DragSource({ id, item, children }: { id: string; item: OrganizerDragItem; children: ReactNode }) {
  const { setNodeRef, listeners, isDragging } = useDraggable({ id, data: { organizer: item } })
  return (
    <div
      ref={setNodeRef}
      {...listeners}
      className={cn('cursor-grab touch-manipulation active:cursor-grabbing', isDragging && 'opacity-40')}
    >
      {children}
    </div>
  )
}

/** "hoy 10:00", "hoy · sin hora" o "sin fecha". */
function visitWhen(visit: WorkSlot) {
  if (isDayOnly(visit) && visit.scheduledDate) return formatDayOnly(visit.scheduledDate).toLowerCase()
  if (!visit.startAt) return 'sin fecha'
  return `${formatRelativeDay(visit.startAt)} ${formatClock(visit.startAt)}`
}

/** Icono, color y texto del estado de un trabajo. */
function describeJob(job: OrganizerJob, card: OrganizerCardData): { icon: LucideIcon; tone: string; text: string } {
  const visit = job.visit
  const minutes = job.remainingMinutes != null ? formatDurationShort(job.remainingMinutes) : null
  switch (job.state) {
    case 'DONE':
      return { icon: CheckCircle2, tone: 'text-success', text: 'Hecho' }
    case 'PLANNED':
      return {
        icon: CalendarCheck2,
        tone: 'text-info',
        text: visit ? `${visitWhen(visit)} · ${visit.mechanic?.name ?? 'sin mecánico'}` : 'Planificado',
      }
    case 'IN_PROGRESS':
      return { icon: PlayCircle, tone: 'text-primary', text: `En curso${visit?.mechanic?.name ? ` · ${visit.mechanic.name}` : ''}` }
    case 'MISSED':
      return {
        icon: AlertTriangle,
        tone: 'text-warning',
        text: `${card.owner.kind === 'APPOINTMENT' ? 'No vino' : visit?.status === 'IN_PROGRESS' ? 'Quedó a medias' : 'No se hizo'}${
          visit && isDayOnly(visit) ? ` · ${visitWhen(visit)}` : visit?.startAt ? ` · ${formatRelativeDateTime(visit.startAt)}` : ''
        }`,
      }
    case 'UNSCHEDULED':
      return { icon: CircleDashed, tone: 'text-muted-foreground', text: `Sin fecha${visit ? ` · ${formatDurationShort(visit.durationMinutes)}` : ''}` }
    case 'WAITING':
      return {
        icon: Hourglass,
        tone: 'text-warning',
        text: visit?.waitingReason ? WAITING_REASON_LABELS[visit.waitingReason] : 'En espera',
      }
    case 'VISIT_DONE':
      return { icon: CircleHelp, tone: 'text-muted-foreground', text: 'Visita terminada · ¿está hecho?' }
    default:
      return minutes
        ? { icon: CircleDot, tone: 'text-muted-foreground', text: `Sin planificar · ${minutes}` }
        : { icon: AlertTriangle, tone: 'text-warning', text: 'Sin tiempo estimado' }
  }
}

export type OrganizerCardHandlers = {
  canPlan: boolean
  /** "Planificar" sin arrastrar. */
  onPlan: (item: OrganizerDragItem) => void
  /** Abrir la ficha de una visita. */
  onOpenVisit: (slot: WorkSlot) => void
  /** Visita terminada: marcar el trabajo como hecho (o la OT como lista). */
  onMarkDone: (card: OrganizerCardData, job: OrganizerJob) => void
}

function JobLine({
  card,
  job,
  showName,
  handlers,
}: {
  card: OrganizerCardData
  job: OrganizerJob
  showName: boolean
  handlers: OrganizerCardHandlers
}) {
  const { icon: Icon, tone, text } = describeJob(job, card)
  const action = handlers.canPlan ? job.action : null
  const markDoneLabel = job.id ? 'Marcar hecho' : card.owner.kind === 'WORK_ORDER' ? 'Lista para entregar' : null
  const body = (
    <>
      <Icon className={cn('mt-0.5 h-4 w-4 shrink-0', tone)} aria-hidden="true" />
      <span className="min-w-0 flex-1">
        {showName ? (
          <span className={cn('block break-words leading-snug', job.state === 'DONE' && 'line-through')}>{jobLabel(job)}</span>
        ) : null}
        <span className={cn('block text-xs', showName ? 'text-muted-foreground' : tone)}>{text}</span>
      </span>
      {action ? <GripVertical className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" /> : null}
    </>
  )
  const rowClass = cn('flex w-full items-start gap-2 px-2.5 py-1.5 text-left text-sm', job.state === 'DONE' && 'opacity-60')
  // Pulsar: planificarlo (si se puede) o abrir la ficha de su visita.
  const main = action ? (
    <button
      type="button"
      className={cn(rowClass, 'hover:bg-muted/50')}
      title="Arrástralo a la línea de tiempo o pulsa para planificarlo"
      onClick={() => handlers.onPlan({ card, job, action })}
    >
      {body}
    </button>
  ) : job.visit ? (
    <button type="button" className={cn(rowClass, 'hover:bg-muted/50')} onClick={() => handlers.onOpenVisit(job.visit!)}>
      {body}
    </button>
  ) : (
    <div className={rowClass}>{body}</div>
  )
  const markDone =
    job.state === 'VISIT_DONE' && handlers.canPlan && markDoneLabel ? (
      <div className="px-2.5 pb-1.5 pl-8">
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-7 px-2 text-xs"
          onPointerDown={(event) => event.stopPropagation()}
          onClick={() => handlers.onMarkDone(card, job)}
        >
          {markDoneLabel}
        </Button>
      </div>
    ) : null
  return (
    <div>
      {action ? (
        <DragSource id={`organizer:${card.key}:${job.key}`} item={{ card, job, action }}>
          {main}
        </DragSource>
      ) : (
        main
      )}
      {markDone}
    </div>
  )
}

/**
 * Con un solo trabajo genérico (el servicio principal sin nombre, o el mismo
 * nombre que la cita) basta con su estado; la cabecera ya dice qué es.
 */
function showJobNames(card: OrganizerCardData, job: OrganizerJob) {
  if (job.kind === 'VISIT' || card.jobs.length > 1) return true
  return job.name.trim() !== '' && job.name !== card.title
}

/** El servicio principal puede no tener nombre (D-312). */
function jobLabel(job: OrganizerJob) {
  return job.name.trim() || 'Servicio principal'
}

/** Un coche (OT) o una cita con sus trabajos, en las columnas de Plan. */
export function OrganizerCard({ card, handlers }: { card: OrganizerCardData; handlers: OrganizerCardHandlers }) {
  const whole: PlanAction | null = handlers.canPlan ? card.whole : null
  const isOrder = card.owner.kind === 'WORK_ORDER'
  const pendingJobs = card.jobs.filter((job) => job.state !== 'DONE')
  // Con varios trabajos se puede arrastrar el coche entero; con uno, ya lo es la línea.
  const wholeDraggable =
    Boolean(whole) && card.hasDetailedJobs && card.jobs.filter((job) => job.kind === 'JOB' && job.action).length > 1
  const meta = [
    isOrder ? card.internalNumber : 'Cita',
    card.title && card.title !== card.plate ? card.title : null,
    card.customerName,
  ].filter(Boolean)

  const header = (
    <div className="px-2.5 pb-1.5 pt-2">
      <div className="flex items-start gap-1.5">
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
            <span className="font-mono text-sm font-bold">{card.plate ?? 'Sin matrícula'}</span>
            {card.vehicleLabel ? <span className="break-words text-xs text-muted-foreground">{card.vehicleLabel}</span> : null}
            {card.priority ? <WorkOrderPriorityBadge priority={card.priority} /> : null}
          </p>
          <p className="mt-0.5 break-words text-xs text-muted-foreground">{meta.join(' · ')}</p>
          <div className="mt-1 flex flex-wrap items-center gap-1.5">
            {card.blockedStatus ? <WorkOrderStatusBadge status={card.blockedStatus} className="px-2 py-0.5" /> : null}
            {card.promisedAt ? (
              <span className="text-xs text-muted-foreground">Entrega {formatRelativeDateTime(card.promisedAt)}</span>
            ) : null}
          </div>
        </div>
        {wholeDraggable ? <GripVertical className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" /> : null}
      </div>
      {wholeDraggable && whole ? (
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="mt-1.5 h-7 px-2 text-xs"
          onPointerDown={(event) => event.stopPropagation()}
          onClick={() => handlers.onPlan({ card, job: null, action: whole })}
        >
          Planificar {whole.kind === 'CREATE' && whole.jobIds.length > 1 ? `los ${whole.jobIds.length}` : 'todo'}
        </Button>
      ) : null}
    </div>
  )

  return (
    <div
      className={cn(
        'overflow-hidden rounded-control border border-l-4 bg-card shadow-control',
        isOrder ? 'border-l-info' : 'border-l-primary',
        card.missedAt && 'border-l-warning',
      )}
    >
      {wholeDraggable && whole ? (
        <DragSource id={`organizer:${card.key}:all`} item={{ card, job: null, action: whole }}>
          {header}
        </DragSource>
      ) : (
        header
      )}
      <div className="divide-y border-t">
        {card.hasDetailedJobs
          ? card.jobs.map((job) => (
              <JobLine key={job.key} card={card} job={job} showName={showJobNames(card, job)} handlers={handlers} />
            ))
          : pendingJobs.map((job) => (
              <JobLine key={job.key} card={card} job={job} showName={job.kind === 'VISIT'} handlers={handlers} />
            ))}
      </div>
    </div>
  )
}
