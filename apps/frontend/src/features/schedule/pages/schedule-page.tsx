import { useMemo, useRef, useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import type FullCalendar from '@fullcalendar/react'
import type { EventInput } from '@fullcalendar/core'
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Select } from '@/components/ui/select'
import { FormModal } from '@/shared/ui/form-modal'
import { PageContainer } from '@/shared/ui/page-container'
import { ErrorState, LoadingState } from '@/shared/ui/states'
import { queryClient } from '@/shared/api/query-client'
import { queryKeys } from '@/shared/api/query-keys'
import { getCustomersRequest } from '@/features/customers/api/customers-api'
import { getVehiclesRequest } from '@/features/vehicles/api/vehicles-api'
import {
  convertAppointmentToWorkOrderRequest,
  createAppointmentRequest,
  deleteAppointmentRequest,
  getAppointmentsRequest,
  updateAppointmentRequest,
} from '@/features/appointments/api/appointments-api'
import type { Appointment } from '@/features/appointments/model/types'
import { AppointmentForm } from '@/features/appointments/components/appointment-form'
import { FullCalendarShell } from '@/features/schedule/components/full-calendar-shell'
import { formatDate } from '@/shared/lib/format'
import { useAppAlert } from '@/shared/ui/use-app-alert'

type CalendarView = 'dayGridMonth' | 'timeGridWeek' | 'timeGridDay' | 'listWeek'

function toDateOnlyLocal(date: Date) {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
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
  const { confirm } = useAppAlert()
  const calendarRef = useRef<FullCalendar | null>(null)
  const [currentView, setCurrentView] = useState<CalendarView>('dayGridMonth')
  const [calendarTitle, setCalendarTitle] = useState('Agenda')
  const [visibleRange, setVisibleRange] = useState<{ from: string; to: string }>({
    from: toDateOnlyLocal(new Date()),
    to: toDateOnlyLocal(new Date()),
  })
  const [pageError, setPageError] = useState<string>()
  const [createModal, setCreateModal] = useState<{ open: boolean; startLocal: string; endLocal: string }>({
    open: false,
    startLocal: toLocalDateTimeInput(new Date()),
    endLocal: toLocalDateTimeInput(new Date(Date.now() + 60 * 60 * 1000)),
  })
  const [editModal, setEditModal] = useState<{ open: boolean; appointment?: Appointment }>({
    open: false,
  })
  const [createSubmitting, setCreateSubmitting] = useState(false)
  const [editSubmitting, setEditSubmitting] = useState(false)
  const [createError, setCreateError] = useState<string>()
  const [editError, setEditError] = useState<string>()

  const appointmentsQuery = useQuery({
    queryKey: queryKeys.appointments(visibleRange),
    queryFn: () => getAppointmentsRequest(visibleRange),
    enabled: Boolean(visibleRange.from && visibleRange.to),
  })

  const customersQuery = useQuery({
    queryKey: queryKeys.customers(),
    queryFn: () => getCustomersRequest(),
  })

  const vehiclesQuery = useQuery({
    queryKey: queryKeys.vehicles(),
    queryFn: () => getVehiclesRequest(),
  })

  const refreshSchedule = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['appointments'] }),
      queryClient.invalidateQueries({ queryKey: ['work-orders'] }),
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
    },
    onError: (error: Error) => {
      setEditSubmitting(false)
      setEditError(error.message)
    },
  })

  const convertMutation = useMutation({
    mutationFn: (appointmentId: string) => convertAppointmentToWorkOrderRequest(appointmentId),
    onMutate: async () => {
      setPageError(undefined)
      setEditError(undefined)
    },
    onSuccess: async (updatedAppointment) => {
      await refreshSchedule()
      const updatedList = await getAppointmentsRequest({
        from: visibleRange.from,
        to: visibleRange.to,
      })
      const refreshed =
        updatedList.find((item) => item.id === updatedAppointment.id) ?? updatedAppointment
      setEditModal({ open: true, appointment: refreshed })
    },
    onError: (error: Error) => {
      setEditError(error.message)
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
        title: appointment.title,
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

  const selectedAppointment = editModal.appointment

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
    <PageContainer className="space-y-4">
      <header className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Agenda</h1>
          <p className="text-sm text-muted-foreground">{calendarTitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" onClick={() => navigateCalendar('today')}>
            Today
          </Button>
          <Button type="button" variant="outline" size="icon" onClick={() => navigateCalendar('prev')}>
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Button type="button" variant="outline" size="icon" onClick={() => navigateCalendar('next')}>
            <ChevronRight className="h-4 w-4" />
          </Button>
          <Select value={currentView} onChange={(e) => changeCalendarView(e.target.value as CalendarView)}>
            <option value="dayGridMonth">Month</option>
            <option value="timeGridWeek">Week</option>
            <option value="timeGridDay">Day</option>
            <option value="listWeek">List</option>
          </Select>
          <Button
            type="button"
            onClick={() => {
              const start = new Date()
              const end = new Date(start.getTime() + 60 * 60 * 1000)
              setCreateModal({
                open: true,
                startLocal: toLocalDateTimeInput(start),
                endLocal: toLocalDateTimeInput(end),
              })
            }}
          >
            <Plus className="h-4 w-4" />
            New Appointment
          </Button>
        </div>
      </header>

      <FormModal
        open={createModal.open}
        onOpenChange={(open) => {
          setCreateModal((prev) => ({ ...prev, open }))
          if (!open) {
            setCreateError(undefined)
            setCreateSubmitting(false)
          }
        }}
        title="Nueva cita"
        description="Crea una cita simple para la agenda. La validación por capacidad se añadirá en una fase posterior."
        formId="create-appointment-form"
        submitLabel="Guardar cita"
        isSubmitting={createSubmitting}
        errorMessage={createError}
        maxWidthClassName="max-w-3xl"
      >
        <AppointmentForm
          formId="create-appointment-form"
          mode="create"
          defaultStartLocal={createModal.startLocal}
          defaultEndLocal={createModal.endLocal}
          customers={customers}
          vehicles={vehicles}
          hideSubmitButton
          isSubmitting={createSubmitting}
          onSubmit={(payload) => createMutation.mutate(payload as any)}
        />
      </FormModal>

      <FormModal
        open={editModal.open}
        onOpenChange={(open) => {
          setEditModal((prev) => ({ ...prev, open }))
          if (!open) {
            setEditError(undefined)
            setEditSubmitting(false)
          }
        }}
        title="Editar cita"
        description="Edita los datos de la cita, muévela o conviértela en una orden de trabajo."
        formId="edit-appointment-form"
        submitLabel="Guardar cambios"
        isSubmitting={editSubmitting}
        errorMessage={editError}
        maxWidthClassName="max-w-3xl"
      >
        {selectedAppointment ? (
          <div className="space-y-4">
            <div className="rounded-md border bg-muted/20 p-3 text-sm">
              <p className="font-medium">{selectedAppointment.title}</p>
              <p className="text-xs text-muted-foreground">
                {formatDate(selectedAppointment.startAt)} - {formatDate(selectedAppointment.endAt)}
              </p>
              <p className="text-xs text-muted-foreground">
                {selectedAppointment.customer?.name ?? selectedAppointment.customerContactName ?? 'Sin cliente'} ·{' '}
                {selectedAppointment.vehicle?.plate ?? selectedAppointment.vehiclePlateText ?? 'Sin vehículo'}
              </p>
            </div>

            <AppointmentForm
              formId="edit-appointment-form"
              mode="edit"
              initialAppointment={selectedAppointment}
              customers={customers}
              vehicles={vehicles}
              hideSubmitButton
              isSubmitting={editSubmitting}
              onSubmit={(payload) =>
                updateMutation.mutate({ id: selectedAppointment.id, payload: payload as any })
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
              onConvertToWorkOrder={() => convertMutation.mutate(selectedAppointment.id)}
              isConvertingToWorkOrder={convertMutation.isPending}
              onOpenWorkOrder={(workOrderId) => navigate(`/work-orders/${workOrderId}`)}
            />
          </div>
        ) : null}
      </FormModal>

      {isLoading ? <LoadingState label="Cargando agenda..." /> : null}
      {error ? <ErrorState message={error.message} /> : null}
      {pageError ? <ErrorState message={pageError} /> : null}

      {!isLoading && !error ? (
        <FullCalendarShell
          calendarRef={calendarRef}
          events={calendarEvents}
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
            setEditError(undefined)
            setEditModal({ open: true, appointment })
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
      ) : null}
    </PageContainer>
  )
}
