import { useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { useMutation, useQuery } from '@tanstack/react-query'
import {
  Ban,
  CalendarPlus,
  CalendarClock,
  CarFront,
  CheckCircle2,
  Clock,
  ExternalLink,
  KeyRound,
  ListChecks,
  Pause,
  Pencil,
  Phone,
  Play,
  RotateCcw,
  Split,
  Trash2,
  User,
  Wrench,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Select } from '@/components/ui/select'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { AGENDA_EVENT_TYPE_LABELS } from '@/features/agenda/model/labels'
import type { AgendaEvent, UnifiedAgendaItem } from '@/features/agenda/model/types'
import {
  deleteAppointmentRequest,
  getAppointmentRequest,
  setAppointmentStatusRequest,
} from '@/features/appointments/api/appointments-api'
import { APPOINTMENT_STATUS_LABELS } from '@/features/appointments/model/types'
import { deleteWorkSlotRequest } from '@/features/planning/api/planning-api'
import {
  invalidatePlanning,
  useCapacityResources,
  useDeleteWorkSlot,
  useOwnerVisits,
  useUpdateWorkSlot,
} from '@/features/planning/hooks/use-planning'
import { formatVisitWhen } from '@/features/planning/lib/visits'
import { GiveTimeActions, RemoveTimeButton } from '@/features/schedule/components/slot-time-actions'
import { WAITING_REASON_LABELS, WORK_SLOT_STATUS_LABELS } from '@/features/planning/model/labels'
import type { WorkSlot } from '@/features/planning/model/types'
import { isAwaitingArrival } from '@/features/schedule/lib/agenda-items'
import {
  WorkOrderPriorityBadge,
  WorkOrderStatusBadge,
} from '@/features/workOrders/components/work-order-status-badge'
import { useSplitWorkSlot } from '@/features/workflow/hooks/use-shop-day'
import { useSlotExecution } from '@/features/workflow/hooks/use-slot-execution'
import { getErrorMessage } from '@/shared/api/http-client'
import { formatClock, formatDayOnly, formatDurationShort, formatRelativeDateTime, formatRelativeDay, isDayOnly } from '@/shared/lib/date-time'
import { queryKeys } from '@/shared/api/query-keys'
import { useAppAlert } from '@/shared/ui/use-app-alert'
import { cn } from '@/lib/utils'

function Row({ icon: Icon, children }: { icon: typeof Clock; children: ReactNode }) {
  return (
    <div className="flex items-start gap-2 text-sm">
      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  )
}

export function AgendaItemSheet({
  item,
  canPlan,
  canExecute = false,
  onOpenChange,
  onEditAppointment,
  onReceiveVehicle,
  onEditVisits,
  onPlanVisit,
  onEditEvent,
  onConvertImported,
}: {
  item: UnifiedAgendaItem | null
  canPlan: boolean
  /** Puede iniciar/terminar trabajos (mecánicos y responsables). */
  canExecute?: boolean
  onOpenChange: (open: boolean) => void
  /** Editar la cita completa; `focusSlotId` es la visita desde la que se abre. */
  onEditAppointment?: (appointmentId: string, focusSlotId: string) => void
  onReceiveVehicle: (appointmentId: string) => void
  /** Mover, añadir o quitar visitas (de la OT, o de esta visita si no hay OT). */
  onEditVisits: (slot: WorkSlot) => void
  /** Planificar o reprogramar solo una visita (p. ej. una de la lista que está sin fecha). */
  onPlanVisit?: (slot: WorkSlot) => void
  onEditEvent?: (event: AgendaEvent) => void
  onConvertImported?: (event: AgendaEvent) => void
}) {
  return (
    <Sheet open={Boolean(item)} onOpenChange={onOpenChange}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-md">
        {item?.kind === 'SLOT' ? (
          <SlotDetails
            slot={item.slot}
            canPlan={canPlan}
            canExecute={canExecute}
            close={() => onOpenChange(false)}
            onEditAppointment={onEditAppointment}
            onReceiveVehicle={onReceiveVehicle}
            onEditVisits={onEditVisits}
            onPlanVisit={onPlanVisit}
          />
        ) : item?.kind === 'AGENDA_EVENT' ? (
          <EventDetails event={item.event} canPlan={canPlan} onEditEvent={onEditEvent} onConvertImported={onConvertImported} />
        ) : null}
      </SheetContent>
    </Sheet>
  )
}

/** Asignar la visita a un mecánico (o dejarla sin asignar) sin moverla de hora. */
function MechanicPicker({ slot, fallback }: { slot: WorkSlot; fallback: ReactNode }) {
  const resources = useCapacityResources()
  const updateSlot = useUpdateWorkSlot()
  const { alert } = useAppAlert()
  const mechanics = resources.data?.mechanics ?? []
  if (mechanics.length === 0) return <>{fallback}</>

  async function assign(mechanicId: string | null) {
    try {
      const result = await updateSlot.mutateAsync({ id: slot.id, payload: { mechanicId } })
      if (result.warnings?.length) {
        await alert({ tone: 'warning', title: 'Asignado con avisos', description: result.warnings.join('. ') })
      }
    } catch (error) {
      await alert({ tone: 'danger', title: 'No se pudo asignar', description: getErrorMessage(error) })
    }
  }

  return (
    <label className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
      Mecánico
      <Select
        value={slot.mechanic?.id ?? ''}
        disabled={updateSlot.isPending}
        onChange={(event) => void assign(event.target.value || null)}
        className="w-auto min-w-[11rem] text-foreground"
      >
        <option value="">Sin asignar</option>
        {mechanics.map((mechanic) => (
          <option key={mechanic.id} value={mechanic.id}>
            {mechanic.name}
          </option>
        ))}
      </Select>
      {slot.bay?.name ?? (slot.requiresBay ? <span>Necesita elevador</span> : null)}
    </label>
  )
}

function SlotDetails({
  slot,
  canPlan,
  canExecute,
  close,
  onEditAppointment,
  onReceiveVehicle,
  onEditVisits,
  onPlanVisit,
}: {
  slot: WorkSlot
  canPlan: boolean
  canExecute: boolean
  close: () => void
  onEditAppointment?: (appointmentId: string, focusSlotId: string) => void
  onReceiveVehicle: (appointmentId: string) => void
  onEditVisits: (slot: WorkSlot) => void
  onPlanVisit?: (slot: WorkSlot) => void
}) {
  const navigate = useNavigate()
  const { confirm, alert } = useAppAlert()
  const removeSlot = useDeleteWorkSlot()
  const [voidOpen, setVoidOpen] = useState(false)
  const awaiting = isAwaitingArrival(slot)
  const appointment = slot.appointment
  const execution = useSlotExecution()
  const split = useSplitWorkSlot()
  const showExecution = canExecute && Boolean(slot.workOrder) && !awaiting && (slot.status === 'PLANNED' || slot.status === 'IN_PROGRESS')
  // Cita anulada o no presentada: sigue en la agenda hasta que se reactive o se borre.
  const voided = appointment?.status === 'CANCELLED' || appointment?.status === 'NO_SHOW'
  const [voidedBusy, setVoidedBusy] = useState(false)

  async function reactivateAppointment(appointmentId: string) {
    setVoidedBusy(true)
    try {
      await run(async () => {
        await setAppointmentStatusRequest(appointmentId, 'SCHEDULED')
        await invalidatePlanning()
      }, close)
    } finally {
      setVoidedBusy(false)
    }
  }

  async function deleteVoidedAppointment(appointmentId: string) {
    const accepted = await confirm({
      tone: 'danger',
      title: 'Eliminar la cita',
      description: 'Se borra del todo, con sus visitas, y desaparece de la agenda. No se puede deshacer.',
      confirmAction: { label: 'Eliminar cita', variant: 'destructive' },
    })
    if (!accepted) return
    setVoidedBusy(true)
    try {
      await run(async () => {
        await deleteAppointmentRequest(appointmentId)
        await invalidatePlanning()
      }, close)
    } finally {
      setVoidedBusy(false)
    }
  }
  const editable = canPlan && slot.status !== 'DONE' && slot.status !== 'CANCELLED'

  async function run(action: () => Promise<unknown>, after?: () => void) {
    try {
      await action()
      after?.()
    } catch (error) {
      await alert({ tone: 'danger', title: 'No se pudo completar la acción', description: getErrorMessage(error) })
    }
  }

  return (
    <>
      <SheetHeader className="space-y-1 text-left">
        <SheetTitle className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-xl font-bold tracking-wide">{slot.vehicle.plate ?? 'Sin matrícula'}</span>
          {slot.workOrder ? <WorkOrderPriorityBadge priority={slot.workOrder.priority} /> : null}
        </SheetTitle>
        <SheetDescription>{slot.vehicle.label ?? 'Vehículo sin ficha'}</SheetDescription>
        <div className="flex flex-wrap gap-1.5 pt-1">
          {appointment ? (
            <span className="rounded-full border px-2 py-0.5 text-xs font-medium">
              Cita · {APPOINTMENT_STATUS_LABELS[appointment.status]}
            </span>
          ) : null}
          {slot.workOrder ? <WorkOrderStatusBadge status={slot.workOrder.status} /> : null}
          {slot.waitingReason ? (
            <span className="rounded-full bg-warning/10 px-2 py-0.5 text-xs font-medium text-warning">
              {WAITING_REASON_LABELS[slot.waitingReason]}
            </span>
          ) : null}
        </div>
      </SheetHeader>

      <div className="mt-4 space-y-3">
        <Row icon={Wrench}>
          <p className="font-medium">{slot.label}</p>
          {slot.status !== 'UNSCHEDULED' ? (
            <p className="text-xs text-muted-foreground">{WORK_SLOT_STATUS_LABELS[slot.status]}{slot.isPinned ? ' · fijado a mano' : ''}</p>
          ) : null}
        </Row>
        <Row icon={Clock}>
          {isDayOnly(slot) && slot.scheduledDate ? (
            <>
              <p>
                {formatDayOnly(slot.scheduledDate)}
                <span className="text-muted-foreground"> ({formatDurationShort(slot.durationMinutes)} de trabajo)</span>
              </p>
              {editable ? <GiveTimeActions slot={slot} /> : null}
            </>
          ) : slot.startAt && slot.endAt ? (
            <p>
              {formatRelativeDay(slot.startAt)} · {formatClock(slot.startAt)}–{formatClock(slot.endAt)}
              <span className="text-muted-foreground"> ({formatDurationShort(slot.durationMinutes)} de trabajo)</span>
            </p>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-medium text-warning">Sin fecha · {formatDurationShort(slot.durationMinutes)}</p>
              {editable && onPlanVisit ? (
                <Button type="button" size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => onPlanVisit(slot)}>
                  Planificar
                </Button>
              ) : null}
            </div>
          )}
          {(() => {
            const resourcesText = (
              <p className="text-xs text-muted-foreground">
                {[slot.mechanic?.name ?? 'Sin mecánico asignado', slot.bay?.name ?? (slot.requiresBay ? 'Necesita elevador' : null)]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            )
            return canPlan && (slot.status === 'PLANNED' || slot.status === 'UNSCHEDULED') ? (
              <MechanicPicker slot={slot} fallback={resourcesText} />
            ) : (
              resourcesText
            )
          })()}
        </Row>
        <OwnerVisits slot={slot} canPlan={canPlan} onPlanVisit={onPlanVisit} />
        {slot.customer.name || slot.customer.phone ? (
          <Row icon={User}>
            <p>{slot.customer.name ?? 'Cliente sin nombre'}</p>
            {slot.customer.phone ? (
              <a href={`tel:${slot.customer.phone}`} className="inline-flex items-center gap-1 text-xs text-primary">
                <Phone className="h-3 w-3" /> {slot.customer.phone}
              </a>
            ) : null}
          </Row>
        ) : null}
        {slot.jobs?.length ? (
          // Trabajos de esta visita (la planificación por trabajos).
          <Row icon={ListChecks}>
            <p className="text-xs text-muted-foreground">Incluye</p>
            <ul className="space-y-0.5">
              {slot.jobs.map((job) => (
                <li key={job.id} className={job.done ? 'text-muted-foreground line-through' : undefined}>
                  {job.name}
                </li>
              ))}
            </ul>
          </Row>
        ) : appointment?.jobs.length ? (
          <Row icon={CalendarClock}>
            <ul className="space-y-0.5">
              {appointment.jobs.map((job) => (
                <li key={job.id}>
                  {job.name} <span className="text-xs text-muted-foreground">· {formatDurationShort(job.durationMinutes)}</span>
                </li>
              ))}
            </ul>
          </Row>
        ) : null}
        {slot.workOrder?.promisedAt ? (
          <Row icon={CarFront}>
            <p>Entrega prometida: {formatRelativeDateTime(slot.workOrder.promisedAt)}</p>
          </Row>
        ) : null}
        {appointment?.notes || slot.notes ? (
          <p className="whitespace-pre-line rounded-control bg-muted/50 p-2 text-sm">{slot.notes ?? appointment?.notes}</p>
        ) : null}
      </div>

      <div className="mt-6 space-y-2">
        {editable && slot.status === 'PLANNED' && slot.timing === 'TIMED' && slot.startAt ? <RemoveTimeButton slot={slot} /> : null}
        {showExecution ? (
          <div className="grid grid-cols-2 gap-2">
            {slot.status === 'PLANNED' ? (
              <Button type="button" className="col-span-2 gap-2" disabled={execution.isPending} onClick={() => void execution.start(slot)}>
                <Play className="h-4 w-4" /> Empezar trabajo
              </Button>
            ) : (
              <>
                <Button type="button" variant="outline" className="gap-2" disabled={execution.isPending} onClick={() => void execution.pause(slot)}>
                  <Pause className="h-4 w-4" /> Pausar
                </Button>
                <Button type="button" className="gap-2" disabled={execution.isPending} onClick={async () => { await execution.complete(slot); close() }}>
                  <CheckCircle2 className="h-4 w-4" /> Terminar
                </Button>
              </>
            )}
          </div>
        ) : null}

        {editable && (slot.status === 'PLANNED' || slot.status === 'UNSCHEDULED') && (slot.splittableJobs ?? 0) >= 2 ? (
          // Una visita por trabajo, seguidas y en la misma fila, para repartirlas entre mecánicos.
          <Button
            type="button"
            variant="outline"
            className="w-full gap-2"
            disabled={split.isPending}
            onClick={() =>
              void run(async () => {
                const result = await split.mutateAsync(slot.id)
                close()
                if (result.warnings.length) {
                  await alert({ tone: 'warning', title: 'Separado con avisos', description: result.warnings.join('\n') })
                }
              })
            }
          >
            <Split className="h-4 w-4" /> Separar por trabajos ({slot.splittableJobs})
          </Button>
        ) : null}

        {canPlan && voided && appointment ? (
          // Cita anulada: volver a darla o borrarla del todo.
          <>
            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                variant="outline"
                className="gap-1.5"
                disabled={voidedBusy}
                onClick={() => void reactivateAppointment(appointment.id)}
              >
                <RotateCcw className="h-4 w-4" /> Reactivar cita
              </Button>
              <Button
                type="button"
                variant="outline"
                className="gap-1.5 text-destructive hover:text-destructive"
                disabled={voidedBusy}
                onClick={() => void deleteVoidedAppointment(appointment.id)}
              >
                <Trash2 className="h-4 w-4" /> Eliminar cita
              </Button>
            </div>
            {slot.workOrder ? (
              <Button type="button" variant="ghost" className="w-full gap-2" onClick={() => navigate(`/work-orders/${slot.workOrder!.id}`)}>
                <ExternalLink className="h-4 w-4" /> Abrir orden {slot.workOrder.internalNumber}
              </Button>
            ) : null}
          </>
        ) : canPlan && awaiting && appointment ? (
          // Cita por llegar: recibir, editar (datos, trabajos y visitas) o anular.
          <>
            <Button type="button" className="w-full gap-2" onClick={() => onReceiveVehicle(appointment.id)}>
              <KeyRound className="h-4 w-4" /> Recibir vehículo
            </Button>
            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                variant="outline"
                className="gap-1.5"
                onClick={() => (onEditAppointment ? onEditAppointment(appointment.id, slot.id) : onEditVisits(slot))}
              >
                <Pencil className="h-4 w-4" /> {onEditAppointment ? 'Editar cita' : 'Editar visita'}
              </Button>
              <Button type="button" variant="outline" className="gap-1.5 text-destructive hover:text-destructive" onClick={() => setVoidOpen(true)}>
                <Ban className="h-4 w-4" /> Anular…
              </Button>
            </div>
            {slot.workOrder ? (
              <Button type="button" variant="ghost" className="w-full gap-2" onClick={() => navigate(`/work-orders/${slot.workOrder!.id}`)}>
                <ExternalLink className="h-4 w-4" /> Abrir orden {slot.workOrder.internalNumber}
              </Button>
            ) : null}
          </>
        ) : slot.workOrder ? (
          // Visita de una OT: abrir la orden, editar sus visitas o quitar esta.
          <>
            <Button
              type="button"
              variant={showExecution ? 'outline' : 'default'}
              className="w-full gap-2"
              onClick={() => navigate(`/work-orders/${slot.workOrder!.id}`)}
            >
              <ExternalLink className="h-4 w-4" /> Abrir orden {slot.workOrder.internalNumber}
            </Button>
            {editable ? (
              <div className="grid grid-cols-2 gap-2">
                <Button type="button" variant="outline" className="gap-1.5" onClick={() => onEditVisits(slot)}>
                  <CalendarClock className="h-4 w-4" /> Editar visitas
                </Button>
                {slot.status === 'PLANNED' || slot.status === 'UNSCHEDULED' ? (
                  <Button
                    type="button"
                    variant="outline"
                    className="gap-1.5 text-destructive hover:text-destructive"
                    disabled={removeSlot.isPending}
                    onClick={async () => {
                      const accepted = await confirm({
                        tone: 'danger',
                        title: 'Quitar esta visita',
                        description: `Se elimina "${slot.label}" de la agenda.`,
                        confirmAction: { label: 'Quitar', variant: 'destructive' },
                      })
                      if (accepted) await run(() => removeSlot.mutateAsync(slot.id), close)
                    }}
                  >
                    <Trash2 className="h-4 w-4" /> Quitar visita
                  </Button>
                ) : null}
              </div>
            ) : null}
          </>
        ) : null}
      </div>

      {appointment ? (
        <VoidAppointmentDialog
          open={voidOpen}
          onOpenChange={setVoidOpen}
          appointmentId={appointment.id}
          slot={slot}
          onDone={() => {
            setVoidOpen(false)
            close()
          }}
        />
      ) : null}
    </>
  )
}

/** Todas las visitas de la cita u OT, con la abierta marcada y "Planificar" en las que no tienen fecha. */
function OwnerVisits({
  slot,
  canPlan,
  onPlanVisit,
}: {
  slot: WorkSlot
  canPlan: boolean
  onPlanVisit?: (slot: WorkSlot) => void
}) {
  const owner = useOwnerVisits(slot)
  // Con una sola visita, la fila de la hora ya lo dice todo.
  if (owner.visits.length <= 1) return null
  return (
    <Row icon={ListChecks}>
      <p className="font-medium">Visitas {owner.kind === 'WORK_ORDER' ? 'de la orden' : 'de la cita'}</p>
      <ul className="mt-1 space-y-1">
        {owner.visits.map((visit, index) => {
          const isThis = visit.id === slot.id
          const unscheduled = visit.timing === 'UNSCHEDULED'
          const canPlanThis = canPlan && onPlanVisit && !isThis && (visit.status === 'UNSCHEDULED' || visit.status === 'PLANNED')
          return (
            <li key={visit.id} className={cn('flex items-start gap-2 rounded-control px-2 py-1', isThis ? 'bg-primary/5 ring-1 ring-primary/30' : 'bg-muted/40')}>
              <span className="min-w-0 flex-1 break-words text-sm">
                <span className="font-medium">
                  {index + 1} · {visit.label}
                </span>
                {isThis ? <span className="ml-1 text-xs font-medium text-primary">(esta)</span> : null}
                <span className={cn('block text-xs', unscheduled ? 'font-medium text-warning' : 'text-muted-foreground')}>
                  {formatVisitWhen(visit)}
                  {visit.status === 'IN_PROGRESS' || visit.status === 'DONE' ? ` · ${WORK_SLOT_STATUS_LABELS[visit.status]}` : ''}
                </span>
              </span>
              {canPlanThis ? (
                <Button type="button" size="sm" variant="outline" className="h-7 shrink-0 px-2 text-xs" onClick={() => onPlanVisit(visit)}>
                  {unscheduled ? 'Planificar' : 'Mover'}
                </Button>
              ) : null}
            </li>
          )
        })}
      </ul>
    </Row>
  )
}

type VoidChoice = 'REMOVE_VISIT' | 'CANCELLED' | 'NO_SHOW' | 'DELETE'

/** "Anular…": quitar una visita, cancelación del cliente, no presentado o borrar la cita. */
function VoidAppointmentDialog({
  open,
  onOpenChange,
  appointmentId,
  slot,
  onDone,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  appointmentId: string
  slot: WorkSlot
  onDone: () => void
}) {
  const appointmentQuery = useQuery({
    queryKey: queryKeys.appointment(appointmentId),
    queryFn: () => getAppointmentRequest(appointmentId),
    enabled: open,
  })
  const activeVisits = (appointmentQuery.data?.slots ?? []).filter((visit) => visit.status !== 'CANCELLED').length
  const [choice, setChoice] = useState<VoidChoice>('CANCELLED')
  const [error, setError] = useState<string | null>(null)
  const action = useMutation({
    mutationFn: async (value: VoidChoice) => {
      if (value === 'REMOVE_VISIT') return deleteWorkSlotRequest(slot.id)
      if (value === 'DELETE') return deleteAppointmentRequest(appointmentId)
      return setAppointmentStatusRequest(appointmentId, value)
    },
    onSuccess: async () => {
      await invalidatePlanning()
      onDone()
    },
    onError: (nextError) => setError(getErrorMessage(nextError)),
  })

  const options: Array<{ value: VoidChoice; title: string; text: string; hidden?: boolean }> = [
    {
      value: 'REMOVE_VISIT',
      title: 'Quitar solo esta visita',
      text: `Se borra "${slot.label}"; la cita y sus otras visitas siguen igual.`,
      hidden: activeVisits <= 1,
    },
    { value: 'CANCELLED', title: 'El cliente ha cancelado', text: 'La cita queda cancelada y sus horas se liberan.' },
    { value: 'NO_SHOW', title: 'No se presentó', text: 'Queda registrado que no vino; sus horas se liberan.' },
    { value: 'DELETE', title: 'Eliminar la cita', text: 'Se creó por error: se borra del todo, sin dejar rastro.' },
  ]

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setError(null)
        onOpenChange(next)
      }}
    >
      <DialogContent className="max-w-md p-0">
        <DialogHeader>
          <DialogTitle>Anular</DialogTitle>
          <DialogDescription>¿Qué ha pasado con esta cita?</DialogDescription>
        </DialogHeader>
        <div className="space-y-2 p-4" role="radiogroup" aria-label="Motivo">
          {options
            .filter((option) => !option.hidden)
            .map((option) => (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={choice === option.value}
                onClick={() => setChoice(option.value)}
                className={cn(
                  'w-full rounded-control border p-3 text-left transition-colors',
                  choice === option.value ? 'border-destructive ring-1 ring-destructive/40' : 'hover:bg-muted',
                )}
              >
                <span className="block text-sm font-medium">{option.title}</span>
                <span className="block text-xs text-muted-foreground">{option.text}</span>
              </button>
            ))}
          {error ? (
            <p className="text-sm text-destructive" role="alert">
              {error}
            </p>
          ) : null}
        </div>
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
            Volver
          </Button>
          <Button type="button" variant="destructive" disabled={action.isPending} onClick={() => action.mutate(choice)}>
            {action.isPending ? 'Anulando…' : 'Anular'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function EventDetails({
  event,
  canPlan,
  onEditEvent,
  onConvertImported,
}: {
  event: AgendaEvent
  canPlan: boolean
  onEditEvent?: (event: AgendaEvent) => void
  onConvertImported?: (event: AgendaEvent) => void
}) {
  const who = event.user?.displayName || event.user?.email || event.bay?.name || 'Todo el taller'
  return (
    <>
      <SheetHeader className="space-y-1 text-left">
        <SheetTitle>{event.title}</SheetTitle>
        <SheetDescription>
          {AGENDA_EVENT_TYPE_LABELS[event.eventType]} · {who}
          {event.source === 'ICLOUD' ? ` · importado de ${event.remoteCalendar?.displayName ?? 'iCloud'}` : ''}
        </SheetDescription>
      </SheetHeader>
      <div className="mt-4 space-y-3">
        <Row icon={Clock}>
          {event.allDay ? (
            <p>
              {formatRelativeDay(event.startAt)}
              {new Date(event.endAt).getTime() - new Date(event.startAt).getTime() > 24 * 3600 * 1000
                ? ` → ${formatRelativeDay(new Date(new Date(event.endAt).getTime() - 1))}`
                : ''}{' '}
              · todo el día
            </p>
          ) : (
            <p>
              {formatRelativeDay(event.startAt)} · {formatClock(event.startAt)}–{formatClock(event.endAt)}
            </p>
          )}
          <p className="text-xs text-muted-foreground">{event.blocksCapacity ? 'Resta capacidad' : 'No resta capacidad'}</p>
        </Row>
        {event.notes ? <p className="whitespace-pre-line rounded-control bg-muted/50 p-2 text-sm">{event.notes}</p> : null}
      </div>
      {canPlan && onEditEvent ? (
        <div className="mt-6 space-y-2">
          <Button type="button" variant="outline" className="w-full gap-2" onClick={() => onEditEvent(event)}>
            <Pencil className="h-4 w-4" /> {event.source === 'ICLOUD' ? 'Cambiar tipo / a quién afecta' : 'Editar'}
          </Button>
          {event.source === 'ICLOUD' && !event.appointment && onConvertImported ? (
            <Button type="button" className="w-full gap-2" onClick={() => onConvertImported(event)}>
              <CalendarPlus className="h-4 w-4" /> Convertir en cita de taller
            </Button>
          ) : null}
        </div>
      ) : null}
    </>
  )
}
