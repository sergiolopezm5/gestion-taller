import { useCallback, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import FullCalendar from '@fullcalendar/react'
import type { EventApi } from '@fullcalendar/core'
import { useMutation, useQuery } from '@tanstack/react-query'
import { CalendarOff, CalendarPlus, ChevronLeft, ChevronRight, PanelRightClose, PanelRightOpen } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useAuth } from '@/features/auth/model/auth-store'
import { canWriteSchedule } from '@/features/auth/lib/permissions'
import {
  createAgendaEventRequest,
  deleteAgendaEventRequest,
  getAgendaEventsRequest,
  updateAgendaEventMetadataRequest,
  updateAgendaEventRequest,
} from '@/features/agenda/api/agenda-api'
import { AgendaEventForm } from '@/features/agenda/components/agenda-event-form'
import type { AgendaEvent, CreateAgendaEventDto, UnifiedAgendaItem, UpdateAgendaEventDto } from '@/features/agenda/model/types'
import {
  createAppointmentRequest,
  getAppointmentRequest,
  updateAppointmentRequest,
} from '@/features/appointments/api/appointments-api'
import { AppointmentForm } from '@/features/appointments/components/appointment-form'
import { ReceiveVehicleFlow } from '@/features/appointments/components/receive-vehicle-flow'
import type { CreateAppointmentDto, UpdateAppointmentDto } from '@/features/appointments/model/types'
import { getCustomersRequest } from '@/features/customers/api/customers-api'
import { SlotPlannerDialog, type SlotPlannerTarget } from '@/features/planning/components/slot-planner-dialog'
import { WorkOrderVisitsDialog } from '@/features/planning/components/work-order-visits-dialog'
import {
  invalidatePlanning,
  useCapacityDays,
  useCapacityResources,
  useCreateWorkSlot,
  useUpdateWorkSlot,
  useWorkSlotBacklog,
} from '@/features/planning/hooks/use-planning'
import type { CapacityDay, WorkSlot } from '@/features/planning/model/types'
import { AgendaItemSheet } from '@/features/schedule/components/agenda-item-sheet'
import { BacklogPanel, type BacklogWorkOrder } from '@/features/schedule/components/backlog-panel'
import { FullCalendarShell } from '@/features/schedule/components/full-calendar-shell'
import { MobileAgendaHeader } from '@/features/schedule/components/mobile-agenda-header'
import { MobileAgendaView } from '@/features/schedule/components/mobile-agenda-view'
import { scheduleBounds, slotToAgendaItem, toBusinessHours, toCalendarEvents } from '@/features/schedule/lib/agenda-items'
import { getVehiclesRequest } from '@/features/vehicles/api/vehicles-api'
import { getErrorMessage } from '@/shared/api/http-client'
import { queryKeys } from '@/shared/api/query-keys'
import { useCreateIntent } from '@/shared/hooks/use-create-intent'
import { useIsMobile } from '@/shared/hooks/use-is-mobile'
import { useMediaQuery } from '@/shared/hooks/use-media-query'
import { addDays, toDateOnly, toDateTimeLocalValue } from '@/shared/lib/date-time'
import { readStorage, writeStorage } from '@/shared/lib/storage'
import { FormModal } from '@/shared/ui/form-modal'
import { PageContainer } from '@/shared/ui/page-container'
import { PageToolbar } from '@/shared/ui/page-toolbar'
import { ErrorState } from '@/shared/ui/states'
import { useAppAlert } from '@/shared/ui/use-app-alert'

type CalendarView = 'dayGridMonth' | 'timeGridWeek' | 'timeGridDay' | 'listWeek'

const VIEW_LABELS: Record<CalendarView, string> = {
  dayGridMonth: 'Mes',
  timeGridWeek: 'Semana',
  timeGridDay: 'Día',
  listWeek: 'Lista',
}

const VIEW_STORAGE_KEY = 'agenda:view'
const BACKLOG_STORAGE_KEY = 'agenda:backlog-open'

type AppointmentDraft = {
  start?: string
  end?: string
  title?: string
  notes?: string
  sourceCalendarEventId?: string
}

type EventDraft = { mode: 'create'; start?: string; end?: string } | { mode: 'edit'; event: AgendaEvent }

export function SchedulePage() {
  const { user } = useAuth()
  const canPlan = canWriteSchedule(user?.role)
  const isMobile = useIsMobile()
  // El panel lateral "Por organizar" solo cabe desde lg; por debajo se abre como hoja.
  const isWide = useMediaQuery('(min-width: 1024px)')
  const { alert, confirm } = useAppAlert()
  const navigate = useNavigate()
  const calendarRef = useRef<FullCalendar | null>(null)
  const createIntent = useCreateIntent('appointment')

  const [view, setView] = useState<CalendarView>(() => (readStorage(VIEW_STORAGE_KEY) as CalendarView) || 'timeGridWeek')
  const [range, setRange] = useState(() => ({ from: toDateOnly(addDays(new Date(), -7)), to: toDateOnly(addDays(new Date(), 14)) }))
  const [title, setTitle] = useState('')
  const [mobileDate, setMobileDate] = useState(() => new Date())
  const [backlogOpen, setBacklogOpen] = useState(() => readStorage(BACKLOG_STORAGE_KEY) !== 'false')
  const [backlogSheetOpen, setBacklogSheetOpen] = useState(false)

  // Se guarda el id y el panel se reconstruye con los datos frescos del feed.
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [visitsWorkOrderId, setVisitsWorkOrderId] = useState<string | null>(null)
  // Visita desde la que se abre un formulario completo: queda activa y visible.
  const [focusSlotId, setFocusSlotId] = useState<string | null>(null)
  const [appointmentDraft, setAppointmentDraft] = useState<AppointmentDraft | null>(null)
  const [editingAppointmentId, setEditingAppointmentId] = useState<string | null>(null)
  const [receivingAppointmentId, setReceivingAppointmentId] = useState<string | null>(null)
  const [eventDraft, setEventDraft] = useState<EventDraft | null>(null)
  const [slotTarget, setSlotTarget] = useState<SlotPlannerTarget | null>(null)
  const [formError, setFormError] = useState<string>()

  // En móvil se carga la semana del día elegido.
  const queryRange = useMemo(() => {
    if (!isMobile) return range
    const day = mobileDate.getDay()
    const monday = addDays(mobileDate, day === 0 ? -6 : 1 - day)
    return { from: toDateOnly(monday), to: toDateOnly(addDays(monday, 6)) }
  }, [isMobile, mobileDate, range])

  const itemsQuery = useQuery({
    queryKey: queryKeys.agendaFeed(queryRange.from, queryRange.to),
    queryFn: () => getAgendaEventsRequest(queryRange),
    placeholderData: (previous) => previous,
    refetchInterval: 60_000,
  })
  const capacityQuery = useCapacityDays(queryRange.from, queryRange.to)
  const resources = useCapacityResources()

  const appointmentModalOpen = Boolean(appointmentDraft || editingAppointmentId || createIntent.requested)
  const customersQuery = useQuery({ queryKey: queryKeys.customers(), queryFn: () => getCustomersRequest(), enabled: appointmentModalOpen })
  const vehiclesQuery = useQuery({ queryKey: queryKeys.vehicles(), queryFn: () => getVehiclesRequest(), enabled: appointmentModalOpen })
  const editingAppointment = useQuery({
    queryKey: queryKeys.appointment(editingAppointmentId ?? ''),
    queryFn: () => getAppointmentRequest(editingAppointmentId!),
    enabled: Boolean(editingAppointmentId),
  })

  const createAppointment = useMutation({ mutationFn: createAppointmentRequest, onSuccess: invalidatePlanning })
  const updateAppointment = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: UpdateAppointmentDto }) => updateAppointmentRequest(id, payload),
    onSuccess: invalidatePlanning,
  })
  const saveEvent = useMutation({
    mutationFn: async ({ draft, payload }: { draft: EventDraft; payload: CreateAgendaEventDto | UpdateAgendaEventDto }) => {
      if (draft.mode === 'create') return createAgendaEventRequest(payload as CreateAgendaEventDto)
      if (draft.event.source !== 'INTERNAL') return updateAgendaEventMetadataRequest(draft.event.id, payload)
      return updateAgendaEventRequest(draft.event.id, payload)
    },
    onSuccess: invalidatePlanning,
  })
  const deleteEvent = useMutation({ mutationFn: deleteAgendaEventRequest, onSuccess: invalidatePlanning })
  const updateSlot = useUpdateWorkSlot()
  const createSlot = useCreateWorkSlot()

  const items = useMemo(() => itemsQuery.data ?? [], [itemsQuery.data])
  const backlogQuery = useWorkSlotBacklog(canPlan)
  // Las visitas sin fecha no salen en el calendario: su ficha se construye desde "Por organizar".
  const selectedItem = useMemo(() => {
    if (!selectedId) return null
    const fromFeed = items.find((item) => item.id === selectedId)
    if (fromFeed) return fromFeed
    const slot = backlogQuery.data?.slots.find((candidate) => `slot:${candidate.id}` === selectedId)
    return slot ? slotToAgendaItem(slot) : null
  }, [items, selectedId, backlogQuery.data])
  const backlogCount = (backlogQuery.data?.slots.length ?? 0) + (backlogQuery.data?.unplannedWorkOrders.length ?? 0)
  // Citas con visitas sin fecha: se marcan en el calendario ("+1 sin fecha").
  const unscheduledByAppointment = useMemo(() => {
    const map = new Map<string, number>()
    for (const slot of backlogQuery.data?.slots ?? []) {
      const key = slot.appointmentId ?? slot.workOrderId
      if (key) map.set(key, (map.get(key) ?? 0) + 1)
    }
    return map
  }, [backlogQuery.data])
  const events = useMemo(
    () => items.flatMap((item) => toCalendarEvents(item, canPlan, unscheduledByAppointment)),
    [items, canPlan, unscheduledByAppointment],
  )
  const loadByDate = useMemo(() => {
    const map = new Map<string, CapacityDay>()
    for (const day of capacityQuery.data?.days ?? []) map.set(day.date, day)
    return map
  }, [capacityQuery.data])
  const bounds = useMemo(() => {
    const base = scheduleBounds(resources.data?.shopSchedule)
    // Amplía el rango visible si hay trabajo fuera del horario.
    let { min, max } = base
    for (const item of items) {
      if (item.allDay) continue
      const start = toDateTimeLocalValue(item.startAt).slice(11, 16)
      const end = toDateTimeLocalValue(item.endAt).slice(11, 16)
      if (start < min) min = start
      if (end > max && end !== '00:00') max = end
    }
    const pad = (value: string, delta: number) => {
      const [h] = value.split(':').map(Number)
      return `${String(Math.min(24, Math.max(0, h + delta))).padStart(2, '0')}:00:00`
    }
    return { min: pad(min, 0), max: pad(max, max.endsWith(':00') ? 0 : 1) }
  }, [resources.data?.shopSchedule, items])

  const showError = useCallback(
    async (title: string, error: unknown) => alert({ tone: 'danger', title, description: getErrorMessage(error) }),
    [alert],
  )

  function changeView(next: CalendarView) {
    setView(next)
    writeStorage(VIEW_STORAGE_KEY, next)
    calendarRef.current?.getApi().changeView(next)
  }

  function toggleBacklog() {
    if (!isWide) {
      setBacklogSheetOpen(true)
      return
    }
    setBacklogOpen((current) => {
      writeStorage(BACKLOG_STORAGE_KEY, String(!current))
      return !current
    })
  }

  // "Por organizar": pulsar una visita la planifica; pulsar su cabecera abre la ficha.
  function planSlot(slot: WorkSlot) {
    setBacklogSheetOpen(false)
    setSelectedId(null)
    setSlotTarget({ mode: 'edit', slot })
  }

  function openSlot(slot: WorkSlot) {
    setBacklogSheetOpen(false)
    setSelectedId(`slot:${slot.id}`)
  }

  function planWorkOrder(workOrder: BacklogWorkOrder) {
    setBacklogSheetOpen(false)
    setSlotTarget({ mode: 'create', workOrderId: workOrder.id, label: 'Reparación', durationMinutes: Math.max(30, workOrder.remainingMinutes) })
  }

  const shiftMobileWeek = (days: number) => setMobileDate((current) => addDays(current, days))

  async function moveItem(event: EventApi, revert: () => void, resized: boolean, oldEvent?: EventApi) {
    const item = event.extendedProps.item as UnifiedAgendaItem
    if (!event.start) return revert()
    try {
      if (item.kind === 'SLOT') {
        // Una visita partida se mueve entera: se desplaza su inicio lo mismo que el tramo arrastrado.
        const delta = oldEvent?.start ? event.start.getTime() - oldEvent.start.getTime() : 0
        const startAt =
          (event.extendedProps.segmentIndex ?? 0) > 0
            ? new Date(new Date(item.startAt).getTime() + delta)
            : event.start
        const result = await updateSlot.mutateAsync({
          id: item.slotId,
          payload: {
            startAt: startAt.toISOString(),
            ...(resized && event.end ? { endAt: event.end.toISOString() } : {}),
          },
        })
        if (result.warnings?.length) await alert({ tone: 'warning', title: 'Movido con avisos', description: result.warnings.join('. ') })
      } else {
        await updateAgendaEventRequest(item.agendaEventId, {
          startAt: event.start.toISOString(),
          endAt: (event.end ?? event.start).toISOString(),
        })
        await invalidatePlanning()
      }
    } catch (error) {
      revert()
      await showError('No se pudo mover', error)
    }
  }

  const submittingAppointment = createAppointment.isPending || updateAppointment.isPending
  const appointmentFormOpen = Boolean(appointmentDraft) || createIntent.requested || Boolean(editingAppointmentId)
  const isEditingAppointment = Boolean(editingAppointmentId)

  const toolbar = (
    <PageToolbar
      aria-label="Controles de la agenda"
      className="shrink-0"
      viewOptions={
        isMobile ? (
          <MobileAgendaHeader
            date={mobileDate}
            onPrevWeek={() => shiftMobileWeek(-7)}
            onNextWeek={() => shiftMobileWeek(7)}
            onToday={() => setMobileDate(new Date())}
          />
        ) : (
          <Tabs value={view} onValueChange={(next) => changeView(next as CalendarView)}>
            <TabsList className="rounded-control border bg-muted">
              {(Object.keys(VIEW_LABELS) as CalendarView[]).map((key) => (
                <TabsTrigger key={key} value={key} className="px-2.5 data-[state=active]:bg-background data-[state=active]:shadow-control">
                  {VIEW_LABELS[key]}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
        )
      }
      actions={
        <>
          {!isMobile ? (
            <div className="flex items-center gap-1">
              <Button type="button" variant="outline" size="icon" aria-label="Anterior" onClick={() => calendarRef.current?.getApi().prev()}>
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <Button type="button" variant="outline" onClick={() => calendarRef.current?.getApi().today()}>
                Hoy
              </Button>
              <Button type="button" variant="outline" size="icon" aria-label="Siguiente" onClick={() => calendarRef.current?.getApi().next()}>
                <ChevronRight className="h-4 w-4" />
              </Button>
              <span className="ml-2 hidden min-w-40 text-sm font-semibold capitalize lg:inline">{title}</span>
            </div>
          ) : null}
          {canPlan ? (
            <>
              <Button type="button" variant="outline" className="gap-1.5" onClick={() => setEventDraft({ mode: 'create' })}>
                <CalendarOff className="h-4 w-4" />
                <span className="hidden sm:inline">Ausencia / cierre</span>
              </Button>
              <Button type="button" className="gap-1.5" onClick={() => setAppointmentDraft({})}>
                <CalendarPlus className="h-4 w-4" />
                <span className="hidden sm:inline">Nueva cita</span>
              </Button>
            </>
          ) : null}
          {!isMobile ? (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="relative"
              onClick={toggleBacklog}
              aria-label={isWide && backlogOpen ? 'Ocultar “Por organizar”' : 'Mostrar “Por organizar”'}
              title="Por organizar"
            >
              {isWide && backlogOpen ? <PanelRightClose className="h-4 w-4" /> : <PanelRightOpen className="h-4 w-4" />}
              {!isWide && backlogCount > 0 ? (
                <span className="absolute -right-0.5 -top-0.5 rounded-full bg-primary px-1.5 text-[10px] font-semibold leading-4 text-primary-foreground">
                  {backlogCount}
                </span>
              ) : null}
            </Button>
          ) : null}
        </>
      }
    />
  )

  return (
    <PageContainer variant="viewport">
      {toolbar}
      {itemsQuery.error && !itemsQuery.data ? (
        <div className="p-4">
          <ErrorState message={itemsQuery.error.message} />
        </div>
      ) : isMobile ? (
        <MobileAgendaView
          date={mobileDate}
          onDateChange={setMobileDate}
          onPrevWeek={() => shiftMobileWeek(-7)}
          onNextWeek={() => shiftMobileWeek(7)}
          items={items}
          loadByDate={loadByDate}
          unscheduledByOwner={unscheduledByAppointment}
          backlogCount={canPlan ? backlogCount : 0}
          onOpenBacklog={canPlan ? () => setBacklogSheetOpen(true) : undefined}
          onItemClick={(item) => setSelectedId(item.id)}
        />
      ) : (
        <div className="flex min-h-0 flex-1">
          <div className="min-h-0 min-w-0 flex-1">
            <FullCalendarShell
              calendarRef={calendarRef}
              events={events}
              initialView={view}
              slotMinTime={bounds.min}
              slotMaxTime={bounds.max}
              slotMinutes={resources.data?.slotMinutes}
              businessHours={toBusinessHours(resources.data?.shopSchedule)}
              loadByDate={loadByDate}
              onDatesSet={(info) => {
                setTitle(info.view.title)
                const from = toDateOnly(info.start)
                const to = toDateOnly(addDays(info.end, -1))
                setRange((current) => (current.from === from && current.to === to ? current : { from, to }))
              }}
              onSelectRange={
                canPlan
                  ? (start, end, allDay) => {
                      if (allDay) {
                        setEventDraft({ mode: 'create', start: toDateTimeLocalValue(start), end: toDateTimeLocalValue(end) })
                        return
                      }
                      setAppointmentDraft({ start: toDateTimeLocalValue(start), end: toDateTimeLocalValue(end) })
                    }
                  : undefined
              }
              onDateClick={
                canPlan
                  ? (info) => {
                      if (info.view.type !== 'dayGridMonth') return
                      const start = new Date(info.date)
                      start.setHours(9, 0, 0, 0)
                      setAppointmentDraft({ start: toDateTimeLocalValue(start) })
                    }
                  : undefined
              }
              onEventClick={(info) => {
                info.jsEvent.preventDefault()
                setSelectedId((info.event.extendedProps.item as UnifiedAgendaItem).id)
              }}
              onEventDrop={(info) => void moveItem(info.event, info.revert, false, info.oldEvent)}
              onEventResize={(info) => void moveItem(info.event, info.revert, true)}
              onExternalDrop={
                canPlan
                  ? async (info) => {
                      const el = info.draggedEl
                      const slotId = el.getAttribute('data-slot-id')
                      const workOrderId = el.getAttribute('data-work-order-id')
                      const start = info.date
                      if (info.allDay) start.setHours(9, 0, 0, 0)
                      try {
                        const result = slotId
                          ? await updateSlot.mutateAsync({ id: slotId, payload: { startAt: start.toISOString() } })
                          : workOrderId
                            ? await createSlot.mutateAsync({
                                workOrderId,
                                label: 'Reparación',
                                durationMinutes: Math.max(30, Number(el.getAttribute('data-duration') ?? 60)),
                                startAt: start.toISOString(),
                              })
                            : null
                        if (result?.warnings?.length) {
                          await alert({ tone: 'warning', title: 'Planificado con avisos', description: result.warnings.join('\n') })
                        }
                      } catch (error) {
                        await showError('No se pudo planificar', error)
                      }
                    }
                  : undefined
              }
            />
          </div>
          {backlogOpen && isWide ? (
            <BacklogPanel
              className="w-72 shrink-0 xl:w-80"
              canPlan={canPlan}
              onPlanSlot={planSlot}
              onOpenSlot={openSlot}
              onPlanWorkOrder={planWorkOrder}
            />
          ) : null}
        </div>
      )}

      <AgendaItemSheet
        item={selectedItem}
        canPlan={canPlan}
        onOpenChange={(open) => !open && setSelectedId(null)}
        onEditAppointment={(id, slotId) => {
          setSelectedId(null)
          setFormError(undefined)
          setFocusSlotId(slotId)
          setEditingAppointmentId(id)
        }}
        onReceiveVehicle={(id) => {
          setSelectedId(null)
          setReceivingAppointmentId(id)
        }}
        onEditVisits={(slot) => {
          setSelectedId(null)
          if (slot.workOrder) {
            setFocusSlotId(slot.id)
            setVisitsWorkOrderId(slot.workOrder.id)
          } else setSlotTarget({ mode: 'edit', slot })
        }}
        onPlanVisit={planSlot}
        onEditEvent={(event) => {
          setSelectedId(null)
          setEventDraft({ mode: 'edit', event })
        }}
        onConvertImported={(event) => {
          setSelectedId(null)
          setAppointmentDraft({
            start: toDateTimeLocalValue(event.startAt),
            end: toDateTimeLocalValue(event.endAt),
            title: event.title,
            notes: event.notes ?? undefined,
            sourceCalendarEventId: event.id,
          })
        }}
      />

      <FormModal
        open={appointmentFormOpen}
        onOpenChange={(open) => {
          if (open) return
          setAppointmentDraft(null)
          setEditingAppointmentId(null)
          setFocusSlotId(null)
          createIntent.clear()
          setFormError(undefined)
        }}
        title={isEditingAppointment ? 'Editar cita' : 'Nueva cita'}
        description={
          isEditingAppointment
            ? 'Vehículo, cliente, trabajos y visitas.'
            : 'Vehículo, trabajos y cuándo. Si el trabajo necesita más de un día, añade más visitas.'
        }
        formId="agenda-appointment-form"
        submitLabel={isEditingAppointment ? 'Guardar cambios' : 'Crear cita'}
        isSubmitting={submittingAppointment}
        errorMessage={formError}
        maxWidthClassName="max-w-4xl"
      >
        {isEditingAppointment && !editingAppointment.data ? null : (
          <AppointmentForm
            key={editingAppointmentId ?? `new-${appointmentDraft?.start ?? ''}-${appointmentDraft?.sourceCalendarEventId ?? ''}`}
            formId="agenda-appointment-form"
            mode={isEditingAppointment ? 'edit' : 'create'}
            initialAppointment={isEditingAppointment ? editingAppointment.data : undefined}
            defaultStartLocal={appointmentDraft?.start}
            defaultEndLocal={appointmentDraft?.end}
            defaultTitle={appointmentDraft?.title}
            defaultNotes={appointmentDraft?.notes}
            customers={customersQuery.data ?? []}
            vehicles={vehiclesQuery.data ?? []}
            focusSlotId={isEditingAppointment ? focusSlotId : null}
            hideSubmitButton
            isSubmitting={submittingAppointment}
            onSubmit={async (payload) => {
              setFormError(undefined)
              try {
                if (editingAppointmentId) {
                  await updateAppointment.mutateAsync({ id: editingAppointmentId, payload: payload as UpdateAppointmentDto })
                  setEditingAppointmentId(null)
                  setFocusSlotId(null)
                } else {
                  await createAppointment.mutateAsync({
                    ...(payload as CreateAppointmentDto),
                    sourceCalendarEventId: appointmentDraft?.sourceCalendarEventId,
                  })
                  setAppointmentDraft(null)
                  createIntent.clear()
                }
              } catch (error) {
                setFormError(getErrorMessage(error))
              }
            }}
          />
        )}
      </FormModal>

      <ReceiveVehicleFlow
        appointmentId={receivingAppointmentId}
        onClose={() => setReceivingAppointmentId(null)}
        onReceived={async (workOrderId) => {
          if (!workOrderId) return
          const open = await confirm({
            tone: 'success',
            title: 'Vehículo recibido',
            description: 'Se ha creado la orden de trabajo con sus servicios y visitas.',
            confirmAction: { label: 'Abrir la orden' },
            cancelAction: { label: 'Seguir en la agenda' },
          })
          if (open) navigate(`/work-orders/${workOrderId}`)
        }}
      />

      <FormModal
        open={Boolean(eventDraft)}
        onOpenChange={(open) => {
          if (!open) {
            setEventDraft(null)
            setFormError(undefined)
          }
        }}
        title={eventDraft?.mode === 'edit' ? 'Editar evento' : 'Ausencia, cierre u otro evento'}
        description="Lo que no es trabajo de un vehículo: vacaciones, médico, cursos, festivos…"
        formId="agenda-event-form"
        submitLabel="Guardar"
        isSubmitting={saveEvent.isPending}
        errorMessage={formError}
        maxWidthClassName="max-w-xl"
      >
        {eventDraft ? (
          <AgendaEventForm
            key={eventDraft.mode === 'edit' ? eventDraft.event.id : `new-${eventDraft.start ?? ''}`}
            formId="agenda-event-form"
            mode={eventDraft.mode}
            initialEvent={eventDraft.mode === 'edit' ? eventDraft.event : undefined}
            defaultStartLocal={eventDraft.mode === 'create' ? eventDraft.start : undefined}
            defaultEndLocal={eventDraft.mode === 'create' ? eventDraft.end : undefined}
            metadataOnly={eventDraft.mode === 'edit' && eventDraft.event.source !== 'INTERNAL'}
            isSubmitting={saveEvent.isPending || deleteEvent.isPending}
            onSubmit={async (payload) => {
              setFormError(undefined)
              try {
                await saveEvent.mutateAsync({ draft: eventDraft, payload })
                setEventDraft(null)
              } catch (error) {
                setFormError(getErrorMessage(error))
              }
            }}
            onDelete={
              eventDraft.mode === 'edit'
                ? async () => {
                    try {
                      await deleteEvent.mutateAsync(eventDraft.event.id)
                      setEventDraft(null)
                    } catch (error) {
                      setFormError(getErrorMessage(error))
                    }
                  }
                : undefined
            }
          />
        ) : null}
      </FormModal>

      <SlotPlannerDialog target={slotTarget} onOpenChange={(open) => !open && setSlotTarget(null)} />
      <WorkOrderVisitsDialog
        workOrderId={visitsWorkOrderId}
        focusSlotId={focusSlotId}
        onOpenChange={(open) => {
          if (open) return
          setVisitsWorkOrderId(null)
          setFocusSlotId(null)
        }}
      />

      {canPlan ? (
        <Sheet open={backlogSheetOpen} onOpenChange={setBacklogSheetOpen}>
          <SheetContent
            side={isMobile ? 'bottom' : 'right'}
            className={isMobile ? 'flex max-h-[85dvh] flex-col gap-0 rounded-t-2xl p-0 pb-[var(--safe-area-bottom)]' : 'flex w-full flex-col gap-0 p-0 sm:max-w-sm'}
          >
            <SheetHeader className="space-y-0.5 border-b px-4 pb-3 pr-14 pt-4">
              <SheetTitle>Por organizar</SheetTitle>
              <SheetDescription>Pulsa una visita para elegir su hueco, o la cabecera para ver la cita.</SheetDescription>
            </SheetHeader>
            <BacklogPanel
              className="min-h-0 flex-1 border-l-0"
              canPlan={canPlan}
              dragMode="none"
              showHeader={false}
              onPlanSlot={planSlot}
              onOpenSlot={openSlot}
              onPlanWorkOrder={planWorkOrder}
            />
          </SheetContent>
        </Sheet>
      ) : null}
    </PageContainer>
  )
}
