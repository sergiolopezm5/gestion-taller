import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/features/auth/model/auth-store'
import { canChangeWorkOrderStatus, canManageShopFloor, canWriteSchedule } from '@/features/auth/lib/permissions'
import { ReceiveVehicleFlow } from '@/features/appointments/components/receive-vehicle-flow'
import { SlotPlannerDialog, type SlotPlannerTarget } from '@/features/planning/components/slot-planner-dialog'
import { WorkOrderVisitsDialog } from '@/features/planning/components/work-order-visits-dialog'
import { invalidatePlanning, useCreateWorkSlot, useUnscheduleWorkSlot, useUpdateWorkSlot } from '@/features/planning/hooks/use-planning'
import type { WorkSlot } from '@/features/planning/model/types'
import { AgendaItemSheet } from '@/features/schedule/components/agenda-item-sheet'
import { slotToAgendaItem } from '@/features/schedule/lib/agenda-items'
import { useChangeWorkOrderStatus } from '@/features/workOrders/hooks/use-work-order-lifecycle'
import {
  AppointmentLeftoverDialog,
  type AppointmentLeftoverRequest,
} from '@/features/workflow/components/today/appointment-leftover-dialog'
import { AutoPlanDialog } from '@/features/workflow/components/today/auto-plan-dialog'
import type { OrganizerCardHandlers } from '@/features/workflow/components/today/organizer-card'
import { ReserveTimeDialog, type ReserveTimeRequest } from '@/features/workflow/components/today/reserve-time-dialog'
import { MyDayView } from '@/features/workflow/components/today/my-day-view'
import { TodayBoard } from '@/features/workflow/components/today/today-board'
import { TodayControls, type TodayMode } from '@/features/workflow/components/today/today-controls'
import { TodayPlan } from '@/features/workflow/components/today/today-plan'
import { getOrganizerRequest } from '@/features/workflow/api/shop-day-api'
import {
  useOrganizer,
  useSetJobDone,
  useShopDay,
  useSplitAppointmentJobs,
} from '@/features/workflow/hooks/use-shop-day'
import { buildTodayBoard, vehicleTitle } from '@/features/workflow/lib/today-board'
import type {
  OrganizerCard,
  OrganizerDragItem,
  OrganizerJob,
  OrganizerOwner,
  PlanAction,
} from '@/features/workflow/model/organizer-types'
import type { ShopDaySlot, ShopDayVehicle } from '@/features/workflow/model/shop-day-types'
import { getErrorMessage } from '@/shared/api/http-client'
import { queryClient } from '@/shared/api/query-client'
import { queryKeys } from '@/shared/api/query-keys'
import { useIsMobile } from '@/shared/hooks/use-is-mobile'
import { useUnavailableNotice } from '@/features/workflow/hooks/use-unavailable-notice'
import { formatClock, formatRelativeDay, toDateOnly } from '@/shared/lib/date-time'
import { readStorage, writeStorage } from '@/shared/lib/storage'
import { ErrorState, LoadingState } from '@/shared/ui/states'
import { useAppAlert } from '@/shared/ui/use-app-alert'

const MODE_STORAGE_KEY = 'today:mode'
const MODES: TodayMode[] = ['shop', 'plan', 'mine']
/**
 * Pestaña "Taller" (Llegan → En el taller → Para entregar). Oculta: Plan ya
 * reúne todo lo que hay que organizar. El código se conserva; para volver a
 * mostrarla, poner `true`.
 */
const SHOW_SHOP_MODE = false

/** Hora actual, refrescada cada minuto (retrasos, "debía empezar"…). */
function useNow() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 60_000)
    return () => window.clearInterval(id)
  }, [])
  return now
}

/**
 * Vista "Hoy" del Workflow.
 * - Taller: el recorrido del coche en el día (Llegan → En el taller → Para entregar).
 * - Plan: quién hace qué y cuándo (línea de tiempo, carga y trabajo sin fecha).
 * - Mis trabajos: la cola del mecánico.
 *
 * `toolbarSlot`: hueco de la barra del Workflow donde se pintan la fecha y el modo.
 */
export function TodayView({
  toolbarSlot,
  onUnavailable,
}: {
  toolbarSlot?: HTMLElement | null
  /** No hay ningún modo para este usuario (p. ej. en el móvil sin trabajo asignado). */
  onUnavailable?: () => void
}) {
  const { user } = useAuth()
  const navigate = useNavigate()
  const role = user?.role
  const canPlan = canWriteSchedule(role)
  const canWork = canChangeWorkOrderStatus(role)
  const canDeliver = canManageShopFloor(role)
  const isMechanic = role === 'MECHANIC'
  const isMobile = useIsMobile()
  const { alert, confirm } = useAppAlert()
  const now = useNow()
  const today = toDateOnly(now)

  // null = el día de trabajo (hoy o, si hoy está cerrado, el próximo día abierto): lo resuelve el servidor.
  const [date, setDate] = useState<string | null>(null)
  const [storedMode, setStoredMode] = useState<TodayMode | null>(() => {
    const stored = readStorage(MODE_STORAGE_KEY) as TodayMode | null
    return stored && MODES.includes(stored) ? stored : null
  })
  // Visita cuya ficha está abierta (del día o, si no tiene fecha, de "Por organizar").
  const [selected, setSelected] = useState<WorkSlot | null>(null)
  const [receivingId, setReceivingId] = useState<string | null>(null)
  const [plannerTarget, setPlannerTarget] = useState<SlotPlannerTarget | null>(null)
  const [visitsWorkOrderId, setVisitsWorkOrderId] = useState<string | null>(null)
  const [visitsFocusSlotId, setVisitsFocusSlotId] = useState<string | null>(null)
  const [autoPlanOpen, setAutoPlanOpen] = useState(false)
  // Planificar desde el organizador: falta el tiempo, o la cita queda con trabajos sin fecha.
  const [reserve, setReserve] = useState<{
    item: OrganizerDragItem
    action: Extract<PlanAction, { kind: 'CREATE' }>
    startAt: Date
    laneId: string | null
    request: ReserveTimeRequest
  } | null>(null)
  const [leftover, setLeftover] = useState<AppointmentLeftoverRequest | null>(null)
  // Dueño de lo que se está planificando con el diálogo (para preguntar por lo que quede sin fecha).
  const [plannerOwner, setPlannerOwner] = useState<OrganizerOwner | null>(null)

  const dayQuery = useShopDay(date)
  const updateSlot = useUpdateWorkSlot()
  const createSlot = useCreateWorkSlot()
  const unschedule = useUnscheduleWorkSlot()
  const setJobDone = useSetJobDone()
  const changeStatus = useChangeWorkOrderStatus()
  const splitAppointment = useSplitAppointmentJobs()
  const organizerQuery = useOrganizer(canPlan)
  const day = dayQuery.data
  const shownDate = day?.date ?? date ?? today
  const homeDate = day?.workDate ?? today

  const slotById = useMemo(() => new Map((day?.slots ?? []).map((slot) => [slot.id, slot])), [day])
  const board = useMemo(() => (day ? buildTodayBoard(day, now) : null), [day, now])
  // Visitas del organizador (sin fecha, de otros días…): para refrescar la ficha abierta.
  const organizerVisits = useMemo(() => {
    const map = new Map<string, WorkSlot>()
    for (const card of [...(organizerQuery.data?.onSite ?? []), ...(organizerQuery.data?.undated ?? [])]) {
      for (const job of card.jobs) if (job.visit) map.set(job.visit.id, job.visit)
    }
    return map
  }, [organizerQuery.data])
  const selectedFresh = selected ? (slotById.get(selected.id) ?? organizerVisits.get(selected.id) ?? selected) : null

  // Modos disponibles: "Plan" para quien planifica (no en móvil) y "Mis trabajos" para quien tiene trabajo asignado.
  const hasOwnWork = Boolean(
    user &&
      day &&
      (day.slots.some((slot) => slot.mechanic?.id === user.userId) ||
        day.lanes.some((lane) => lane.kind === 'MECHANIC' && lane.id === user.userId)),
  )
  const modes: TodayMode[] = SHOW_SHOP_MODE ? ['shop'] : []
  if (canPlan && !isMobile) modes.push('plan')
  if (isMechanic || hasOwnWork || (!day && storedMode === 'mine')) modes.push('mine')
  const preferred: TodayMode = storedMode ?? (isMechanic ? 'mine' : SHOW_SHOP_MODE ? 'shop' : 'plan')
  const mode: TodayMode | null = modes.includes(preferred) ? preferred : (modes[0] ?? null)
  const unavailable = Boolean(day) && mode === null
  const dialogOpen = Boolean(
    selected || receivingId || plannerTarget || visitsWorkOrderId || reserve || leftover || autoPlanOpen,
  )

  useUnavailableNotice(unavailable, dialogOpen, onUnavailable)

  function changeMode(next: TodayMode) {
    setStoredMode(next)
    writeStorage(MODE_STORAGE_KEY, next)
  }

  /** Recurso de la fila donde se suelta (null = fila "Taller": sin mecánico ni elevador). */
  function laneResource(laneId: string | null) {
    if (!day) return {}
    return day.rowsKind === 'MECHANIC' ? { mechanicId: laneId } : day.rowsKind === 'BAY' ? { bayId: laneId } : {}
  }

  async function moveSlot(slot: ShopDaySlot, startAt: Date, laneId: string | null) {
    try {
      const result = await updateSlot.mutateAsync({
        id: slot.id,
        payload: { startAt: startAt.toISOString(), ...laneResource(laneId) },
      })
      if (result.warnings?.length) await alert({ tone: 'warning', title: 'Movido con avisos', description: result.warnings.join('. ') })
    } catch (error) {
      await alert({ tone: 'danger', title: 'No se pudo mover', description: getErrorMessage(error) })
    }
  }

  function laneName(laneId: string | null) {
    if (!laneId) return 'en el taller, sin asignar'
    return `con ${day?.lanes.find((lane) => lane.id === laneId)?.name ?? 'el recurso'}`
  }

  function ownerIds(owner: OrganizerOwner) {
    return owner.kind === 'WORK_ORDER' ? { workOrderId: owner.id } : { appointmentId: owner.id }
  }

  /**
   * Una cita queda con trabajos con fecha y otros sin fecha: se pregunta si
   * se harán en la misma visita del coche o en otra.
   */
  async function askAboutLeftover(owner: OrganizerOwner) {
    if (owner.kind !== 'APPOINTMENT') return
    try {
      const fresh = await queryClient.fetchQuery({ queryKey: queryKeys.shopDayOrganizer, queryFn: getOrganizerRequest, staleTime: 0 })
      const card = fresh.undated.find((item) => item.owner.kind === 'APPOINTMENT' && item.owner.id === owner.id)
      if (!card) return
      const dated = card.jobs.filter((job) => job.id && (job.state === 'PLANNED' || job.state === 'IN_PROGRESS'))
      const undated = card.jobs.filter((job) => job.id && (job.state === 'UNPLANNED' || job.state === 'UNSCHEDULED'))
      if (dated.length === 0 || undated.length === 0) return
      setLeftover({
        appointmentId: owner.id,
        plate: card.plate,
        planned: dated.map((job) => job.name),
        leftover: undated.map((job) => ({ id: job.id!, name: job.name })),
      })
    } catch {
      // Sin la pregunta: el trabajo sigue sin fecha en la misma cita.
    }
  }

  async function runPlan(owner: OrganizerOwner, action: () => Promise<{ warnings?: string[] }>) {
    try {
      const result = await action()
      if (result.warnings?.length) {
        await alert({ tone: 'warning', title: 'Planificado con avisos', description: result.warnings.join('. ') })
      }
      await askAboutLeftover(owner)
    } catch (error) {
      await alert({ tone: 'danger', title: 'No se pudo planificar', description: getErrorMessage(error) })
    }
  }

  function createFromAction(item: OrganizerDragItem, action: Extract<PlanAction, { kind: 'CREATE' }>, minutes: number, startAt: Date, laneId: string | null) {
    return runPlan(item.card.owner, () =>
      createSlot.mutateAsync({
        ...ownerIds(item.card.owner),
        label: action.label,
        durationMinutes: Math.max(5, Math.round(minutes)),
        startAt: startAt.toISOString(),
        jobIds: action.jobIds,
        ...laneResource(laneId),
      }),
    )
  }

  /** Lo que se arrastra desde las columnas a la línea de tiempo. */
  async function dropOrganizer(item: OrganizerDragItem, startAt: Date, laneId: string | null) {
    const action = item.action
    if (action.kind === 'MOVE') {
      await runPlan(item.card.owner, () =>
        updateSlot.mutateAsync({ id: action.slotId, payload: { startAt: startAt.toISOString(), ...laneResource(laneId) } }),
      )
      return
    }
    if (action.durationMinutes == null) {
      setReserve({
        item,
        action,
        startAt,
        laneId,
        request: {
          context: `Se colocará ${formatRelativeDay(startAt).toLowerCase()} a las ${formatClock(startAt)}, ${laneName(laneId)}.`,
          missing: action.missingTime,
          knownMinutes: action.knownMinutes,
        },
      })
      return
    }
    await createFromAction(item, action, action.durationMinutes, startAt, laneId)
  }

  /** "Planificar" sin arrastrar: el diálogo con la agenda del día. */
  function planFromOrganizer(item: OrganizerDragItem) {
    const action = item.action
    setPlannerOwner(item.card.owner)
    if (action.kind === 'MOVE') {
      const visit = item.card.jobs.find((job) => job.visit?.id === action.slotId)?.visit
      if (visit) setPlannerTarget({ mode: 'edit', slot: visit })
      return
    }
    setPlannerTarget({
      mode: 'create',
      ...ownerIds(item.card.owner),
      label: action.label,
      durationMinutes: action.durationMinutes ?? 60,
      jobIds: action.jobIds,
      context: {
        heading: [item.card.internalNumber ? `Orden ${item.card.internalNumber}` : 'Cita', item.card.title].filter(Boolean).join(' · '),
        details: [item.card.plate, item.card.vehicleLabel, item.card.customerName].filter(Boolean).join(' · '),
      },
    })
  }

  /** Visita terminada: el trabajo se marca hecho (una OT sin servicios pasa a "Lista para entregar"). */
  async function markDone(card: OrganizerCard, job: OrganizerJob) {
    if (card.owner.kind !== 'WORK_ORDER') return
    const workOrderId = card.owner.id
    try {
      if (job.id) {
        const result = await setJobDone.mutateAsync({ workOrderId, serviceId: job.id, done: true })
        if (!result.allJobsDone) return
        const accepted = await confirm({
          tone: 'success',
          title: 'Todos los trabajos hechos',
          description: `¿Marcar la orden ${card.internalNumber ?? ''} como "Lista para entregar"?`,
          confirmAction: { label: 'Sí, lista para entregar' },
          cancelAction: { label: 'Todavía no' },
        })
        if (!accepted) return
      }
      await changeStatus.mutateAsync({ id: workOrderId, payload: { status: 'DONE', reason: 'Trabajos terminados' } })
      await invalidatePlanning()
    } catch (error) {
      await alert({ tone: 'danger', title: 'No se pudo marcar', description: getErrorMessage(error) })
    }
  }

  /** Bloque soltado sobre las columnas: queda sin fecha. */
  async function unscheduleSlot(slot: ShopDaySlot) {
    try {
      await unschedule.mutateAsync({ id: slot.id })
      if (slot.appointmentId && !slot.workOrderId) await askAboutLeftover({ kind: 'APPOINTMENT', id: slot.appointmentId })
    } catch (error) {
      await alert({ tone: 'danger', title: 'No se pudo dejar sin fecha', description: getErrorMessage(error) })
    }
  }

  const organizerHandlers: OrganizerCardHandlers = {
    canPlan,
    onPlan: planFromOrganizer,
    onOpenVisit: setSelected,
    onMarkDone: (card, job) => void markDone(card, job),
  }

  function planVehicle(vehicle: ShopDayVehicle) {
    // Lo mismo que arrastrar el coche desde "En el taller" (si el organizador ya lo tiene).
    const card = organizerQuery.data?.onSite.find((item) => item.owner.id === vehicle.workOrderId)
    if (card?.whole) {
      planFromOrganizer({ card, job: null, action: card.whole })
      return
    }
    setPlannerOwner(null)
    setPlannerTarget({
      mode: 'create',
      workOrderId: vehicle.workOrderId,
      label: 'Reparación',
      durationMinutes: Math.max(30, vehicle.estimatedMinutes - vehicle.workedMinutes || 60),
      context: {
        heading: [`Orden ${vehicle.internalNumber}`, vehicleTitle(vehicle)].filter(Boolean).join(' · '),
        details: [vehicle.plate, vehicle.vehicleLabel, vehicle.customerName].filter(Boolean).join(' · '),
      },
    })
  }

  const controls = (
    <TodayControls
      date={shownDate}
      today={today}
      homeDate={homeDate}
      onDateChange={(next) => setDate(next === homeDate ? null : next)}
      onHome={() => setDate(null)}
      modes={modes}
      mode={mode ?? 'plan'}
      onModeChange={changeMode}
      actions={
        mode === 'plan' && canPlan && shownDate >= today ? (
          <Button type="button" variant="outline" className="gap-1.5 px-3" onClick={() => setAutoPlanOpen(true)}>
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            <span className="hidden xl:inline">Organizar automáticamente</span>
            <span className="xl:hidden">Organizar</span>
          </Button>
        ) : null
      }
    />
  )
  const controlsNode =
    toolbarSlot === undefined ? (
      <div className="shrink-0 border-b px-3 py-2 lg:px-4">{controls}</div>
    ) : toolbarSlot ? (
      createPortal(controls, toolbarSlot)
    ) : null

  let body: React.ReactNode
  if ((dayQuery.isLoading && !day) || (day && !mode)) {
    body = (
      <div className="p-4">
        <LoadingState label="Cargando el día…" />
      </div>
    )
  } else if (!day || !board) {
    body = (
      <div className="p-4">
        <ErrorState message={dayQuery.error ? getErrorMessage(dayQuery.error) : 'No se pudo cargar el día'} />
      </div>
    )
  } else if (mode === 'mine' && user) {
    body = <MyDayView day={day} userId={user.userId} onOpenSlot={setSelected} />
  } else if (mode === 'plan') {
    body = (
      <TodayPlan
        day={day}
        canPlan={canPlan}
        onSlotClick={setSelected}
        onMoveSlot={(slot, start, lane) => void moveSlot(slot, start, lane)}
        onDropOrganizer={(item, start, lane) => void dropOrganizer(item, start, lane)}
        onUnscheduleSlot={(slot) => void unscheduleSlot(slot)}
        organizer={organizerHandlers}
      />
    )
  } else {
    body = (
      <TodayBoard
        board={board}
        isToday={day.isToday}
        isWorkDay={day.isWorkDay}
        now={now}
        canPlan={canPlan}
        canDeliver={canDeliver}
        onReceive={setReceivingId}
        onOpenAppointment={(item) => {
          const slot = slotById.get(item.arrival.slotIds[0])
          if (slot) setSelected(slot)
          // Las visitas sin hora no están en la jornada: se abren desde la agenda de su día.
          else navigate(`/schedule?appointmentId=${encodeURIComponent(item.arrival.appointmentId)}&date=${day.date}`)
        }}
        onPlanVehicle={planVehicle}
      />
    )
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {controlsNode}
      {day?.isWorkDay && !day.isToday ? (
        <p className="shrink-0 border-b bg-muted/50 px-3 py-1.5 text-sm text-muted-foreground lg:px-4">
          <span className="font-medium text-foreground">Hoy el taller está cerrado.</span> Te mostramos el próximo día abierto.
        </p>
      ) : day?.isClosed ? (
        <p className="shrink-0 border-b bg-muted/50 px-3 py-1.5 text-sm text-muted-foreground lg:px-4">
          El taller está cerrado este día.
        </p>
      ) : null}
      {body}
      <AgendaItemSheet
        item={selectedFresh ? slotToAgendaItem(selectedFresh) : null}
        canPlan={canPlan}
        canExecute={canWork}
        onOpenChange={(open) => !open && setSelected(null)}
        onReceiveVehicle={(id) => {
          setSelected(null)
          setReceivingId(id)
        }}
        onEditVisits={(slot) => {
          setSelected(null)
          if (slot.workOrder) {
            setVisitsFocusSlotId(slot.id)
            setVisitsWorkOrderId(slot.workOrder.id)
          } else setPlannerTarget({ mode: 'edit', slot })
        }}
        onPlanVisit={(slot) => {
          setSelected(null)
          setPlannerOwner(slot.appointmentId && !slot.workOrderId ? { kind: 'APPOINTMENT', id: slot.appointmentId } : null)
          setPlannerTarget({ mode: 'edit', slot })
        }}
      />
      <ReceiveVehicleFlow appointmentId={receivingId} onClose={() => setReceivingId(null)} />
      <SlotPlannerDialog
        target={plannerTarget}
        title={plannerTarget?.mode === 'create' ? 'Planificar trabajo' : undefined}
        onOpenChange={(open) => {
          if (open) return
          setPlannerTarget(null)
          setPlannerOwner(null)
        }}
        onSaved={() => {
          if (plannerOwner) void askAboutLeftover(plannerOwner)
        }}
      />
      <ReserveTimeDialog
        request={reserve?.request ?? null}
        busy={createSlot.isPending}
        onCancel={() => setReserve(null)}
        onConfirm={(minutes) => {
          if (!reserve) return
          const pending = reserve
          setReserve(null)
          void createFromAction(pending.item, pending.action, minutes, pending.startAt, pending.laneId)
        }}
      />
      <AppointmentLeftoverDialog
        request={leftover}
        busy={splitAppointment.isPending}
        onSameVisit={() => setLeftover(null)}
        onOtherVisit={async () => {
          if (!leftover) return
          try {
            await splitAppointment.mutateAsync({ appointmentId: leftover.appointmentId, jobIds: leftover.leftover.map((job) => job.id) })
            setLeftover(null)
          } catch (error) {
            setLeftover(null)
            await alert({ tone: 'danger', title: 'No se pudo crear la otra cita', description: getErrorMessage(error) })
          }
        }}
      />
      <WorkOrderVisitsDialog
        workOrderId={visitsWorkOrderId}
        focusSlotId={visitsFocusSlotId}
        onOpenChange={(open) => {
          if (open) return
          setVisitsWorkOrderId(null)
          setVisitsFocusSlotId(null)
        }}
      />
      <AutoPlanDialog date={shownDate} open={autoPlanOpen} onOpenChange={setAutoPlanOpen} />
    </div>
  )
}
