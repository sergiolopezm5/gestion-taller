import { useMemo, useRef, useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import type FullCalendar from '@fullcalendar/react'
import type { EventInput } from '@fullcalendar/core'
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { FormModal } from '@/shared/ui/form-modal'
import { PageContainer } from '@/shared/ui/page-container'
import { ErrorState } from '@/shared/ui/states'
import { queryClient } from '@/shared/api/query-client'
import { queryKeys } from '@/shared/api/query-keys'
import { getCustomersRequest } from '@/features/customers/api/customers-api'
import { getVehiclesRequest } from '@/features/vehicles/api/vehicles-api'
import { getSettingsRequest } from '@/features/settings/api/settings-api'
import {
  convertAppointmentToWorkOrderRequest,
  createAppointmentRequest,
  deleteAppointmentRequest,
  getAppointmentsRequest,
  updateAppointmentRequest,
} from '@/features/appointments/api/appointments-api'
import type {
  Appointment,
  ConvertAppointmentToWorkOrderDto,
  CreateAppointmentDto,
  UpdateAppointmentDto,
} from '@/features/appointments/model/types'
import { AppointmentForm } from '@/features/appointments/components/appointment-form'
import { ConvertAppointmentToWorkOrderDialog } from '@/features/appointments/components/convert-appointment-to-work-order-dialog'
import { getAppointmentDisplayTitle } from '@/features/appointments/lib/appointment-display'
import { FullCalendarShell } from '@/features/schedule/components/full-calendar-shell'
import { AppointmentEventPopover } from '@/features/schedule/components/appointment-event-popover'
import { MobileAgendaView } from '@/features/schedule/components/mobile-agenda-view'
import { useAppAlert } from '@/shared/ui/use-app-alert'
import { cn } from '@/lib/utils'
import { useIsMobile } from '@/shared/hooks/use-is-mobile'
import { useCreateIntent } from '@/shared/hooks/use-create-intent'
import { useMobileCreateActions } from '@/shared/ui/app-shell/mobile-create-actions'

type CalendarView = 'dayGridMonth' | 'timeGridWeek' | 'timeGridDay' | 'listWeek'

function toDateOnlyLocal(date: Date) {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function resolveScheduleDate(value: string | null) {
  if (!value) return new Date()
  const date = new Date(`${value}T12:00:00`)
  return Number.isNaN(date.getTime()) ? new Date() : date
}

function toLocalDateTimeInput(date: Date) {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  const hh = String(date.getHours()).padStart(2, '0')
  const mm = String(date.getMinutes()).padStart(2, '0')
  return `${y}-${m}-${d}T${hh}:${mm}`
}

export function SchedulePage() {
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const [initialScheduleDate] = useState(() => resolveScheduleDate(searchParams.get('date')))
  const { confirm } = useAppAlert()
  const calendarRef = useRef<FullCalendar | null>(null)
  const isMobile = useIsMobile()
  const createIntent = useCreateIntent('appointment')
  const [currentView, setCurrentView] = useState<CalendarView>(() =>
    typeof window !== 'undefined' && window.innerWidth < 768 ? 'listWeek' : 'dayGridMonth',
  )
  const [calendarTitle, setCalendarTitle] = useState('Agenda')
  const [visibleRange, setVisibleRange] = useState<{ from: string; to: string }>(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      const y = initialScheduleDate.getFullYear()
      const m = initialScheduleDate.getMonth()
      return {
        from: toDateOnlyLocal(new Date(y, m, 1)),
        to: toDateOnlyLocal(new Date(y, m + 1, 0)),
      }
    }
    const initialDate = toDateOnlyLocal(initialScheduleDate)
    return { from: initialDate, to: initialDate }
  })
  const [selectedDate, setSelectedDate] = useState(() => initialScheduleDate)
  const [pageError, setPageError] = useState<string>()
  const [createModal, setCreateModal] = useState<{ open: boolean; startLocal: string; endLocal: string }>(() => {
    const now = new Date()
    return {
      open: false,
      startLocal: toLocalDateTimeInput(now),
      endLocal: toLocalDateTimeInput(new Date(now.getTime() + 60 * 60 * 1000)),
    }
  })
  const [editModal, setEditModal] = useState<{ open: boolean; appointment?: Appointment }>({
    open: false,
  })
  const [detailPopover, setDetailPopover] = useState<{
    open: boolean
    appointment?: Appointment
    anchorRect?: DOMRect
  }>({ open: false })
  const [convertModal, setConvertModal] = useState<{ open: boolean; appointment?: Appointment }>({
    open: false,
  })
  const [createSubmitting, setCreateSubmitting] = useState(false)
  const [editSubmitting, setEditSubmitting] = useState(false)
  const [convertSubmitting, setConvertSubmitting] = useState(false)
  const [createError, setCreateError] = useState<string>()
  const [editError, setEditError] = useState<string>()
  const [convertError, setConvertError] = useState<string>()

  useMobileCreateActions([
    {
      intent: 'appointment',
      prefill: { date: toDateOnlyLocal(selectedDate) },
    },
  ])

  const requestedCreateModal = useMemo(() => {
    const explicitStart = createIntent.params.get('start')
    const requestedDate = createIntent.params.get('date')
    const start = explicitStart ? new Date(explicitStart) : new Date(`${requestedDate ?? toDateOnlyLocal(selectedDate)}T09:00`)
    const safeStart = Number.isNaN(start.getTime()) ? new Date() : start
    if (!explicitStart) safeStart.setHours(9, 0, 0, 0)
    const end = new Date(safeStart.getTime() + 60 * 60 * 1000)
    return {
      open: createIntent.requested,
      startLocal: toLocalDateTimeInput(safeStart),
      endLocal: toLocalDateTimeInput(end),
    }
  }, [createIntent.params, createIntent.requested, selectedDate])
  const visibleCreateModal = createIntent.requested ? requestedCreateModal : createModal

  const appointmentsQuery = useQuery({
    queryKey: queryKeys.appointments(visibleRange),
    queryFn: () => getAppointmentsRequest(visibleRange),
    enabled: Boolean(visibleRange.from && visibleRange.to),
  })

  const requestedAppointmentId = searchParams.get('appointmentId')
  const requestedAppointment = requestedAppointmentId
    ? appointmentsQuery.data?.find((item) => item.id === requestedAppointmentId)
    : undefined

  const clearRequestedAppointment = () => {
    if (!requestedAppointmentId && !searchParams.has('date')) return
    const nextParams = new URLSearchParams(searchParams)
    nextParams.delete('appointmentId')
    nextParams.delete('date')
    setSearchParams(nextParams, { replace: true })
  }

  const customersQuery = useQuery({
    queryKey: queryKeys.customers(),
    queryFn: () => getCustomersRequest(),
  })

  const vehiclesQuery = useQuery({
    queryKey: queryKeys.vehicles(),
    queryFn: () => getVehiclesRequest(),
  })

  const settingsQuery = useQuery({
    queryKey: queryKeys.settings,
    queryFn: () => getSettingsRequest(),
  })
  const settings = settingsQuery.data

  const refreshSchedule = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['appointments'] }),
      queryClient.invalidateQueries({ queryKey: ['work-orders'] }),
      queryClient.invalidateQueries({ queryKey: ['workflow-board'] }),
    ])
  }

  const createMutation = useMutation({
    mutationFn: createAppointmentRequest,
    onMutate: async () => {
      setPageError(undefined)
      setCreateSubmitting(true)
      setCreateError(undefined)
    },
    onSuccess: async () => {
      await refreshSchedule()
      setCreateSubmitting(false)
      setCreateModal((prev) => ({ ...prev, open: false }))
      createIntent.clear()
    },
    onError: (error: Error) => {
      setCreateSubmitting(false)
      setCreateError(error.message)
    },
  })

  const updateMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Parameters<typeof updateAppointmentRequest>[1] }) =>
      updateAppointmentRequest(id, payload),
    onMutate: async () => {
      setPageError(undefined)
      setEditSubmitting(true)
      setEditError(undefined)
    },
    onSuccess: async () => {
      await refreshSchedule()
      setEditSubmitting(false)
      setEditModal({ open: false })
      clearRequestedAppointment()
    },
    onError: (error: Error) => {
      setEditSubmitting(false)
      setEditError(error.message)
    },
  })

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteAppointmentRequest(id),
    onMutate: async () => {
      setPageError(undefined)
      setEditSubmitting(true)
      setEditError(undefined)
    },
    onSuccess: async () => {
      await refreshSchedule()
      setEditSubmitting(false)
      setEditModal({ open: false })
      clearRequestedAppointment()
      setDetailPopover({ open: false })
    },
    onError: (error: Error) => {
      setEditSubmitting(false)
      setEditError(error.message)
    },
  })

  const convertMutation = useMutation({
    mutationFn: ({
      appointmentId,
      payload,
    }: {
      appointmentId: string
      payload: ConvertAppointmentToWorkOrderDto
    }) => convertAppointmentToWorkOrderRequest(appointmentId, payload),
    onMutate: async () => {
      setPageError(undefined)
      setEditError(undefined)
      setConvertError(undefined)
      setConvertSubmitting(true)
    },
    onSuccess: async () => {
      await refreshSchedule()
      setConvertSubmitting(false)
      setDetailPopover({ open: false })
      setEditModal({ open: false })
      clearRequestedAppointment()
      setConvertModal({ open: false })
    },
    onError: (error: Error) => {
      setConvertSubmitting(false)
      setConvertError(error.message)
    },
  })

  const isLoading =
    appointmentsQuery.isLoading ||
    customersQuery.isLoading ||
    vehiclesQuery.isLoading

  const error =
    appointmentsQuery.error ||
    customersQuery.error ||
    vehiclesQuery.error

  const customers = customersQuery.data ?? []
  const vehicles = vehiclesQuery.data ?? []

  const calendarEvents = useMemo<EventInput[]>(
    () =>
      (appointmentsQuery.data ?? []).map((appointment) => ({
        id: appointment.id,
        title: getAppointmentDisplayTitle(appointment),
        start: appointment.startAt,
        end: appointment.endAt,
        extendedProps: {
          appointment,
          hasCustomer: Boolean(appointment.customerId || appointment.customerContactName),
          hasVehicle: Boolean(appointment.vehicleId || appointment.vehiclePlateText),
          isConverted: Boolean(appointment.workOrderId),
        },
      })),
    [appointmentsQuery.data],
  )

  const selectedAppointment = editModal.appointment ?? requestedAppointment
  const isEditModalOpen = editModal.open || Boolean(requestedAppointment)

  const changeCalendarView = (view: CalendarView) => {
    setCurrentView(view)
    calendarRef.current?.getApi().changeView(view)
  }

  const navigateCalendar = (direction: 'prev' | 'next' | 'today') => {
    const api = calendarRef.current?.getApi()
    if (!api) return
    if (direction === 'prev') api.prev()
    if (direction === 'next') api.next()
    if (direction === 'today') api.today()
  }

  return (
    <PageContainer className={cn('flex h-full flex-col gap-4', !isMobile && 'overflow-hidden')}>
      {!isMobile && (
        <header className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div>
            <h1 className="text-2xl font-semibold">Agenda</h1>
            <p className="text-sm text-muted-foreground">{calendarTitle}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="outline" onClick={() => navigateCalendar('today')}>
              Hoy
            </Button>
            <Button type="button" variant="outline" size="icon" onClick={() => navigateCalendar('prev')}>
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Button type="button" variant="outline" size="icon" onClick={() => navigateCalendar('next')}>
              <ChevronRight className="h-4 w-4" />
            </Button>
            <div className="flex overflow-hidden rounded-lg border">
              {(
                [
                  { value: 'dayGridMonth', label: 'Mes', mobileHidden: true },
                  { value: 'timeGridWeek', label: 'Semana', mobileHidden: true },
                  { value: 'timeGridDay', label: 'Día', mobileHidden: false },
                  { value: 'listWeek', label: 'Lista', mobileHidden: false },
                ] as const
              ).map(({ value, label, mobileHidden }) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => changeCalendarView(value)}
                  className={cn(
                    'px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
                    currentView === value
                      ? 'bg-primary text-primary-foreground'
                      : 'bg-background text-foreground hover:bg-accent hover:text-accent-foreground',
                    mobileHidden && 'hidden sm:block',
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
            <Button
              type="button"
              onClick={() => {
                const start = new Date()
                createIntent.request({ start: start.toISOString() })
              }}
            >
              <Plus className="h-4 w-4" />
              Nueva cita
            </Button>
          </div>
        </header>
      )}

      <FormModal
        open={visibleCreateModal.open}
        onOpenChange={(open) => {
          setCreateModal((prev) => ({ ...prev, open }))
          if (!open) {
            createIntent.clear()
            setCreateError(undefined)
            setCreateSubmitting(false)
          }
        }}
        title="Nueva cita"
        formId="create-appointment-form"
        submitLabel="Guardar cita"
        isSubmitting={createSubmitting}
        errorMessage={createError}
        maxWidthClassName="max-w-3xl"
      >
        <AppointmentForm
          formId="create-appointment-form"
          mode="create"
          key={`${visibleCreateModal.startLocal}-${visibleCreateModal.endLocal}`}
          defaultStartLocal={visibleCreateModal.startLocal}
          defaultEndLocal={visibleCreateModal.endLocal}
          customers={customers}
          vehicles={vehicles}
          hideSubmitButton
          isSubmitting={createSubmitting}
          onSubmit={(payload) => createMutation.mutate(payload as CreateAppointmentDto)}
        />
      </FormModal>

      <FormModal
        open={isEditModalOpen}
        onOpenChange={(open) => {
          setEditModal((prev) => ({ ...prev, open, appointment: open ? prev.appointment : undefined }))
          if (!open) {
            clearRequestedAppointment()
            setEditError(undefined)
            setEditSubmitting(false)
          }
        }}
        title="Editar cita"
        formId="edit-appointment-form"
        submitLabel="Guardar cambios"
        isSubmitting={editSubmitting}
        errorMessage={editError}
        maxWidthClassName="max-w-3xl"
      >
        {selectedAppointment ? (
          <AppointmentForm
            formId="edit-appointment-form"
            mode="edit"
            initialAppointment={selectedAppointment}
            customers={customers}
            vehicles={vehicles}
            hideSubmitButton
            isSubmitting={editSubmitting}
            onSubmit={(payload) =>
              updateMutation.mutate({
                id: selectedAppointment.id,
                payload: payload as UpdateAppointmentDto,
              })
            }
            onDelete={async () => {
              const ok = await confirm({
                tone: 'danger',
                title: 'Eliminar cita',
                description: '¿Eliminar esta cita?',
                confirmAction: { label: 'Eliminar', variant: 'destructive' },
              })
              if (!ok) return
              deleteMutation.mutate(selectedAppointment.id)
            }}
            onConvertToWorkOrder={() => {
              setConvertError(undefined)
              setConvertModal({ open: true, appointment: selectedAppointment })
              setEditModal({ open: false })
              clearRequestedAppointment()
            }}
            isConvertingToWorkOrder={convertSubmitting}
            onOpenWorkOrder={(workOrderId) => navigate(`/work-orders/${workOrderId}`)}
          />
        ) : null}
      </FormModal>

      <ConvertAppointmentToWorkOrderDialog
        open={convertModal.open}
        appointment={convertModal.appointment}
        customers={customers}
        vehicles={vehicles}
        isSubmitting={convertSubmitting}
        errorMessage={convertError}
        onOpenChange={(open) => {
          setConvertModal((prev) => ({ ...prev, open }))
          if (!open) {
            setConvertError(undefined)
            setConvertSubmitting(false)
          }
        }}
        onSubmit={(payload) => {
          if (!convertModal.appointment) return
          convertMutation.mutate({ appointmentId: convertModal.appointment.id, payload })
        }}
      />

      {error ? <ErrorState message={error.message} /> : null}
      {pageError ? <ErrorState message={pageError} /> : null}

      {detailPopover.open && detailPopover.appointment && detailPopover.anchorRect ? (
        <AppointmentEventPopover
          appointment={detailPopover.appointment}
          anchorRect={detailPopover.anchorRect}
          onClose={() => setDetailPopover({ open: false })}
          onEdit={() => {
            setDetailPopover({ open: false })
            setEditError(undefined)
            setEditModal({ open: true, appointment: detailPopover.appointment })
          }}
          onDelete={async () => {
            const appt = detailPopover.appointment!
            const ok = await confirm({
              tone: 'danger',
              title: 'Eliminar cita',
              description: '¿Eliminar esta cita?',
              confirmAction: { label: 'Eliminar', variant: 'destructive' },
            })
            if (!ok) return
            setDetailPopover({ open: false })
            deleteMutation.mutate(appt.id)
          }}
          onConvert={() => {
            setConvertError(undefined)
            setConvertModal({ open: true, appointment: detailPopover.appointment })
            setDetailPopover({ open: false })
          }}
          onOpenWorkOrder={(workOrderId) => navigate(`/work-orders/${workOrderId}`)}
          isConverting={convertSubmitting}
        />
      ) : null}

      {isMobile ? (
        <MobileAgendaView
          appointments={appointmentsQuery.data ?? []}
          isLoading={isLoading}
          selectedDate={selectedDate}
          onSelectedDateChange={setSelectedDate}
          onVisibleRangeChange={setVisibleRange}
          onEventClick={(appointment) => {
            setEditError(undefined)
            setEditModal({ open: true, appointment })
          }}
        />
      ) : (
        <div className="relative min-h-[500px] flex-1 md:min-h-0">
          {isLoading ? (
            <div className="absolute inset-0 z-10 flex items-center justify-center rounded-xl bg-background/60 backdrop-blur-sm">
              <p className="text-sm text-muted-foreground">Cargando agenda...</p>
            </div>
          ) : null}
          <FullCalendarShell
            calendarRef={calendarRef}
            events={calendarEvents}
            initialDate={initialScheduleDate}
            editable
            slotMinTime={settings?.workdayStartTime ?? '08:00'}
            slotMaxTime={settings?.workdayEndTime ?? '18:00'}
            businessHours={{
              daysOfWeek: [1, 2, 3, 4, 5],
              startTime: settings?.workdayStartTime ?? '08:00',
              endTime: settings?.workdayEndTime ?? '18:00',
            }}
            onDatesSet={(arg) => {
              setCurrentView(arg.view.type as CalendarView)
              setCalendarTitle(arg.view.title)
              const start = new Date(arg.start)
              const endExclusive = new Date(arg.end)
              const endInclusive = new Date(endExclusive.getTime() - 24 * 60 * 60 * 1000)
              setVisibleRange({
                from: toDateOnlyLocal(start),
                to: toDateOnlyLocal(endInclusive),
              })
            }}
            onDateClick={(arg) => {
              const clicked = new Date(arg.date)
              const start = new Date(clicked)
              if (arg.allDay) {
                start.setHours(9, 0, 0, 0)
              }
              const end = new Date(start.getTime() + 60 * 60 * 1000)
              setCreateError(undefined)
              setCreateModal({
                open: true,
                startLocal: toLocalDateTimeInput(start),
                endLocal: toLocalDateTimeInput(end),
              })
            }}
            onEventClick={(arg) => {
              const appointment = arg.event.extendedProps?.appointment as Appointment | undefined
              if (!appointment) return
              const jsEvent = arg.jsEvent as MouseEvent
              const clickRect = new DOMRect(jsEvent.clientX - 1, jsEvent.clientY - 1, 2, 2)
              setDetailPopover({ open: true, appointment, anchorRect: clickRect })
            }}
            onEventDrop={(arg) => {
              const start = arg.event.start
              const end = arg.event.end
              if (!start || !end) {
                arg.revert()
                return
              }
              setPageError(undefined)
              updateAppointmentRequest(arg.event.id, {
                startAt: start.toISOString(),
                endAt: end.toISOString(),
              })
                .then(async () => {
                  await refreshSchedule()
                })
                .catch((e: Error) => {
                  arg.revert()
                  setPageError(e.message || 'No se pudo mover la cita')
                })
            }}
            onEventResize={(arg) => {
              const start = arg.event.start
              const end = arg.event.end
              if (!start || !end) {
                arg.revert()
                return
              }
              setPageError(undefined)
              updateAppointmentRequest(arg.event.id, {
                startAt: start.toISOString(),
                endAt: end.toISOString(),
              })
                .then(async () => {
                  await refreshSchedule()
                })
                .catch((e: Error) => {
                  arg.revert()
                  setPageError(e.message || 'No se pudo cambiar la duración')
                })
            }}
          />
        </div>
      )}
    </PageContainer>
  )
}
