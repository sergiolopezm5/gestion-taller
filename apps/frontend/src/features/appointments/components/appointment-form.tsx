import { useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { CalendarClock, Car, CircleDot, Clock3, ClipboardList, Phone, Plus, Trash2, User } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/select'
import { FormModal } from '@/shared/ui/form-modal'
import { useAppAlert } from '@/shared/ui/use-app-alert'
import { queryKeys } from '@/shared/api/query-keys'
import { AppointmentCustomerPicker } from '@/features/appointments/components/appointment-customer-picker'
import { AppointmentVehiclePicker } from '@/features/appointments/components/appointment-vehicle-picker'
import { getAppointmentsRequest } from '@/features/appointments/api/appointments-api'
import { buildAppointmentTitle, getAppointmentDisplayTitle, sumAppointmentJobMinutes } from '@/features/appointments/lib/appointment-display'
import { CreateCustomerForm } from '@/features/customers/components/create-customer-form'
import { CreateVehicleForm } from '@/features/vehicles/components/create-vehicle-form'
import { getServiceTemplatesRequest } from '@/features/serviceTemplates/api/service-templates-api'
import { calculateTemplateEstimatedMinutes } from '@/features/serviceTemplates/lib/template-calculations'
import type {
  Appointment,
  AppointmentJobInput,
  AppointmentStatus,
  CreateAppointmentDto,
  UpdateAppointmentDto,
} from '@/features/appointments/model/types'
import type { Customer } from '@/features/customers/model/types'
import type { Vehicle } from '@/features/vehicles/model/types'

type AppointmentFormPayload = CreateAppointmentDto | UpdateAppointmentDto
type JobFormRow = {
  rowId: string
  name: string
  durationMinutes: number | ''
  description: string
}

function toDatetimeLocalInput(value: string) {
  const date = new Date(value)
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  const hh = String(date.getHours()).padStart(2, '0')
  const mm = String(date.getMinutes()).padStart(2, '0')
  return `${y}-${m}-${d}T${hh}:${mm}`
}

function toDateOnlyLocal(date: Date) {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function computeEndIso(startAtLocal: string, minutes: number): string {
  const start = new Date(startAtLocal)
  start.setMinutes(start.getMinutes() + Math.max(1, minutes))
  return start.toISOString()
}

function diffMinutes(start: string, end: string) {
  const minutes = Math.round((new Date(end).getTime() - new Date(start).getTime()) / 60000)
  return Number.isFinite(minutes) && minutes > 0 ? minutes : 60
}

function formatDurationLabel(minutes: number) {
  if (minutes <= 0) return '0min'
  const hours = Math.floor(minutes / 60)
  const rem = minutes % 60
  if (hours && rem) return `${hours}h ${rem}min`
  if (hours) return `${hours}h`
  return `${minutes}min`
}

function formatTime(value: string) {
  return new Date(value).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })
}

function makeRow(partial?: Partial<JobFormRow>): JobFormRow {
  return {
    rowId: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
    name: partial?.name ?? '',
    durationMinutes: partial?.durationMinutes ?? '',
    description: partial?.description ?? '',
  }
}

function mergeUniqueById<T extends { id: string }>(base: T[], extra: T[]) {
  const map = new Map<string, T>()
  for (const item of base) map.set(item.id, item)
  for (const item of extra) map.set(item.id, item)
  return Array.from(map.values())
}

function normalizeJobRows(rows: JobFormRow[]): AppointmentJobInput[] {
  return rows.map((job, index) => ({
    name: job.name.trim(),
    description: job.description.trim() || null,
    durationMinutes: typeof job.durationMinutes === 'number' ? job.durationMinutes : 0,
    position: index,
  }))
}

const statusOptions: AppointmentStatus[] = [
  'SCHEDULED',
  'CONFIRMED',
  'COMPLETED',
  'CANCELLED',
  'NO_SHOW',
]

const statusLabels: Record<AppointmentStatus, string> = {
  SCHEDULED: 'Programada',
  CONFIRMED: 'Confirmada',
  COMPLETED: 'Completada',
  CANCELLED: 'Cancelada',
  NO_SHOW: 'No presentado',
}

export function AppointmentForm({
  formId,
  mode,
  initialAppointment,
  defaultStartLocal,
  defaultEndLocal,
  customers,
  vehicles,
  hideSubmitButton,
  isSubmitting,
  onSubmit,
  onDelete,
  onConvertToWorkOrder,
  isConvertingToWorkOrder,
  onOpenWorkOrder,
}: {
  formId: string
  mode: 'create' | 'edit'
  initialAppointment?: Appointment
  defaultStartLocal?: string
  defaultEndLocal?: string
  customers: Customer[]
  vehicles: Vehicle[]
  hideSubmitButton?: boolean
  isSubmitting?: boolean
  onSubmit: (payload: AppointmentFormPayload) => void
  onDelete?: () => void
  onConvertToWorkOrder?: () => void
  isConvertingToWorkOrder?: boolean
  onOpenWorkOrder?: (workOrderId: string) => void
}) {
  const [startAtLocal, setStartAtLocal] = useState(defaultStartLocal ?? '')
  const [jobs, setJobs] = useState<JobFormRow[]>([makeRow()])
  const [customerId, setCustomerId] = useState('')
  const [vehicleId, setVehicleId] = useState('')
  const [customerContactName, setCustomerContactName] = useState('')
  const [customerContactPhone, setCustomerContactPhone] = useState('')
  const [vehiclePlateText, setVehiclePlateText] = useState('')
  const [notes, setNotes] = useState('')
  const [status, setStatus] = useState<AppointmentStatus>('SCHEDULED')

  const [createdCustomers, setCreatedCustomers] = useState<Customer[]>([])
  const [createdVehicles, setCreatedVehicles] = useState<Vehicle[]>([])
  const [createCustomerModalOpen, setCreateCustomerModalOpen] = useState(false)
  const [createVehicleModalOpen, setCreateVehicleModalOpen] = useState(false)
  const [openVehicleAfterCustomerCreate, setOpenVehicleAfterCustomerCreate] = useState(false)
  const [createCustomerSubmitting, setCreateCustomerSubmitting] = useState(false)
  const [createVehicleSubmitting, setCreateVehicleSubmitting] = useState(false)
  const [createCustomerError, setCreateCustomerError] = useState<string>()
  const [createVehicleError, setCreateVehicleError] = useState<string>()
  const { confirm } = useAppAlert()

  const templatesQuery = useQuery({
    queryKey: queryKeys.serviceTemplates('false'),
    queryFn: () => getServiceTemplatesRequest({ archived: 'false' }),
    staleTime: 60_000,
  })

  const selectedDate = useMemo(() => {
    if (!startAtLocal) return null
    const date = new Date(startAtLocal)
    if (Number.isNaN(date.getTime())) return null
    return toDateOnlyLocal(date)
  }, [startAtLocal])

  const dayAppointmentsQuery = useQuery({
    queryKey: selectedDate ? queryKeys.appointments({ from: selectedDate, to: selectedDate }) : ['appointments', 'day-preview', 'empty'],
    queryFn: () => getAppointmentsRequest({ from: selectedDate!, to: selectedDate! }),
    enabled: Boolean(selectedDate),
    staleTime: 30_000,
  })

  useEffect(() => {
    if (mode === 'edit' && initialAppointment) {
      const initialJobs =
        initialAppointment.jobs && initialAppointment.jobs.length > 0
          ? initialAppointment.jobs.map((job) =>
              makeRow({
                name: job.name,
                durationMinutes: job.durationMinutes,
                description: job.description ?? '',
              }),
            )
          : [
              makeRow({
                name: initialAppointment.title,
                durationMinutes: diffMinutes(initialAppointment.startAt, initialAppointment.endAt),
                description: initialAppointment.notes ?? '',
              }),
            ]

      setStartAtLocal(toDatetimeLocalInput(initialAppointment.startAt))
      setJobs(initialJobs)
      setCustomerId(initialAppointment.customerId ?? '')
      setVehicleId(initialAppointment.vehicleId ?? '')
      setCustomerContactName(initialAppointment.customerContactName ?? '')
      setCustomerContactPhone(initialAppointment.customerContactPhone ?? '')
      setVehiclePlateText(initialAppointment.vehiclePlateText ?? '')
      setNotes(initialAppointment.notes ?? '')
      setStatus(initialAppointment.status)
      return
    }

    if (mode === 'create') {
      const defaultDuration =
        defaultStartLocal && defaultEndLocal ? diffMinutes(defaultStartLocal, defaultEndLocal) : 60
      setStartAtLocal(defaultStartLocal ?? '')
      setJobs([makeRow({ durationMinutes: defaultDuration })])
      setCustomerId('')
      setVehicleId('')
      setCustomerContactName('')
      setCustomerContactPhone('')
      setVehiclePlateText('')
      setNotes('')
      setStatus('SCHEDULED')
    }
  }, [mode, initialAppointment, defaultStartLocal, defaultEndLocal])

  const allCustomers = useMemo(
    () => mergeUniqueById(customers, createdCustomers),
    [customers, createdCustomers],
  )
  const allVehicles = useMemo(() => mergeUniqueById(vehicles, createdVehicles), [vehicles, createdVehicles])

  const filteredVehicles = useMemo(
    () => (customerId ? allVehicles.filter((vehicle) => vehicle.customerId === customerId) : allVehicles),
    [allVehicles, customerId],
  )

  const normalizedJobs = useMemo(() => normalizeJobRows(jobs), [jobs])
  const totalDurationMinutes = useMemo(() => sumAppointmentJobMinutes(normalizedJobs), [normalizedJobs])
  const title = useMemo(() => buildAppointmentTitle(normalizedJobs), [normalizedJobs])
  const linkedWorkOrderId = initialAppointment?.workOrderId ?? null

  const validationError = useMemo(() => {
    if (!startAtLocal) return 'Debes indicar la hora de inicio.'
    if (Number.isNaN(new Date(startAtLocal).getTime())) return 'Fecha/hora de inicio inválida.'
    if (normalizedJobs.length === 0) return 'Debes añadir al menos un servicio.'
    if (normalizedJobs.some((job) => !job.name)) return 'Todos los servicios deben tener nombre.'
    if (normalizedJobs.some((job) => job.durationMinutes <= 0)) return 'Todos los servicios deben tener duración mayor que 0.'

    if (!vehicleId && !vehiclePlateText.trim()) {
      return 'Si no seleccionas un vehículo, debes indicar al menos la matrícula.'
    }

    return null
  }, [startAtLocal, normalizedJobs, vehicleId, vehiclePlateText])

  const applyTemplateDuration = (nextName: string, currentDuration: number | '') => {
    const templates = templatesQuery.data ?? []
    const normalised = nextName.trim().toLowerCase()
    const match = templates.find((t) => t.name.trim().toLowerCase() === normalised) ?? null
    if (!match || currentDuration !== '') return currentDuration
    const mins = calculateTemplateEstimatedMinutes(match)
    return mins > 0 ? mins : currentDuration
  }

  const updateJob = (rowId: string, patch: Partial<JobFormRow>) => {
    setJobs((prev) => prev.map((job) => (job.rowId === rowId ? { ...job, ...patch } : job)))
  }

  const handleJobNameChange = (rowId: string, name: string) => {
    setJobs((prev) =>
      prev.map((job) =>
        job.rowId === rowId
          ? { ...job, name, durationMinutes: applyTemplateDuration(name, job.durationMinutes) }
          : job,
      ),
    )
  }

  const removeJob = (rowId: string) => {
    setJobs((prev) => (prev.length === 1 ? prev : prev.filter((job) => job.rowId !== rowId)))
  }

  const handleCustomerSelect = (nextCustomerId: string | null) => {
    setCustomerId(nextCustomerId ?? '')
    if (nextCustomerId) {
      setCustomerContactName('')
      setCustomerContactPhone('')
    }
    if (vehicleId) {
      const selectedVehicle = allVehicles.find((vehicle) => vehicle.id === vehicleId)
      if (selectedVehicle && selectedVehicle.customerId !== nextCustomerId) {
        setVehicleId('')
      }
    }
  }

  const handleVehicleSelect = (nextVehicleId: string | null) => {
    setVehicleId(nextVehicleId ?? '')
    if (!nextVehicleId) return
    const selected = allVehicles.find((vehicle) => vehicle.id === nextVehicleId)
    if (selected) {
      setVehiclePlateText(selected.plate)
      setCustomerId(selected.customerId)
      setCustomerContactName('')
      setCustomerContactPhone('')
    }
  }

  const openCreateVehicleFlow = async () => {
    setCreateVehicleError(undefined)
    if (!customerId) {
      const shouldCreateCustomer = await confirm({
        tone: 'warning',
        title: 'Crear vehículo nuevo',
        description:
          'Para crear un vehículo real necesitas un cliente asociado. ¿Quieres crear un cliente rápido ahora?',
        confirmAction: {
          label: 'Crear cliente rápido',
        },
      })
      if (!shouldCreateCustomer) return
      setOpenVehicleAfterCustomerCreate(true)
      setCreateCustomerError(undefined)
      setCreateCustomerModalOpen(true)
      return
    }
    setCreateVehicleModalOpen(true)
  }

  return (
    <>
      <form
        id={formId}
        className="space-y-5"
        onSubmit={async (event) => {
          event.preventDefault()
          if (validationError) return

          const noCustomerAndNoContact =
            !customerId && !customerContactName.trim() && !customerContactPhone.trim()
          if (noCustomerAndNoContact) {
            const shouldContinue = await confirm({
              tone: 'warning',
              title: 'Continuar sin contacto',
              description:
                'Recomendamos añadir nombre o teléfono para identificar la cita. ¿Quieres continuar de todos modos?',
              confirmAction: { label: 'Continuar' },
            })
            if (!shouldContinue) return
          }

          const payloadBase = {
            title,
            startAt: new Date(startAtLocal).toISOString(),
            endAt: computeEndIso(startAtLocal, totalDurationMinutes),
            customerId: customerId || null,
            vehicleId: vehicleId || null,
            customerContactName: customerContactName.trim() || null,
            customerContactPhone: customerContactPhone.trim() || null,
            vehiclePlateText: vehiclePlateText.trim().toUpperCase() || null,
            notes: notes.trim() || null,
            status,
            jobs: normalizedJobs,
          }

          onSubmit(payloadBase)
        }}
      >
        <section className="space-y-4 rounded-lg border bg-background p-4">
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Car className="h-4 w-4" />
                Vehículo
              </div>
              <AppointmentVehiclePicker
                vehicles={filteredVehicles}
                vehicleId={vehicleId}
                temporaryPlate={vehiclePlateText}
                onSelectVehicle={handleVehicleSelect}
                onTemporaryPlateChange={setVehiclePlateText}
                onCreateNew={openCreateVehicleFlow}
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <User className="h-4 w-4" />
                Cliente
              </div>
              <AppointmentCustomerPicker
                customers={allCustomers}
                customerId={customerId}
                temporaryName={customerContactName}
                temporaryPhone={customerContactPhone}
                onSelectCustomer={handleCustomerSelect}
                onTemporaryNameChange={setCustomerContactName}
                onTemporaryPhoneChange={setCustomerContactPhone}
                onCreateNew={() => {
                  setCreateCustomerError(undefined)
                  setCreateCustomerModalOpen(true)
                }}
              />
            </div>
          </div>
        </section>

        <section className="grid gap-4 rounded-lg border bg-background p-4 xl:grid-cols-[360px_1fr]">
          <div className="space-y-4">
            <div className="flex items-center gap-2 text-sm font-medium">
              <CalendarClock className="h-4 w-4 text-muted-foreground" />
              Programación
            </div>

            <div className="space-y-2">
              <Label htmlFor={`${formId}-startAt`}>Día y hora de inicio</Label>
              <Input
                id={`${formId}-startAt`}
                type="datetime-local"
                value={startAtLocal}
                onChange={(e) => setStartAtLocal(e.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor={`${formId}-status`} className="flex items-center gap-2">
                <CircleDot className="h-4 w-4 text-muted-foreground" />
                Estado
              </Label>
              <Select
                id={`${formId}-status`}
                value={status}
                onChange={(e) => setStatus(e.target.value as AppointmentStatus)}
                className="h-11"
              >
                {statusOptions.map((option) => (
                  <option key={option} value={option}>
                    {statusLabels[option]}
                  </option>
                ))}
              </Select>
            </div>

            <div className="rounded-lg border bg-muted/20 p-3">
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm text-muted-foreground">Duración total</span>
                <span className="text-lg font-semibold tabular-nums">{formatDurationLabel(totalDurationMinutes)}</span>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                Calculada automáticamente con la suma de servicios planificados.
              </p>
            </div>
          </div>

          <DayAgendaPreview
            appointments={dayAppointmentsQuery.data ?? []}
            currentAppointmentId={initialAppointment?.id}
            isLoading={dayAppointmentsQuery.isLoading}
            selectedDate={selectedDate}
          />
        </section>

        <section className="space-y-4 rounded-lg border bg-background p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <Label className="flex items-center gap-2 text-base">
                <ClipboardList className="h-4 w-4 text-muted-foreground" />
                Servicios a realizar
              </Label>
              <p className="mt-1 text-xs text-muted-foreground">
                Cada fila se convertirá en un servicio de la OT con su tiempo estimado.
              </p>
            </div>
            <Button type="button" variant="outline" onClick={() => setJobs((prev) => [...prev, makeRow({ durationMinutes: 60 })])}>
              <Plus className="mr-2 h-4 w-4" />
              Añadir servicio
            </Button>
          </div>

          <div className="space-y-3">
            {jobs.map((job, index) => {
              const matchedTemplate = (templatesQuery.data ?? []).find(
                (template) => template.name.trim().toLowerCase() === job.name.trim().toLowerCase(),
              )

              return (
                <div key={job.rowId} className="rounded-xl border bg-muted/10 p-3">
                  <div className="grid gap-3 lg:grid-cols-[1fr_150px_40px]">
                    <div className="space-y-2">
                      <Label htmlFor={`${formId}-job-${job.rowId}-name`}>Servicio {index + 1}</Label>
                      <Input
                        id={`${formId}-job-${job.rowId}-name`}
                        value={job.name}
                        onChange={(e) => handleJobNameChange(job.rowId, e.target.value)}
                        placeholder="Ej. Revisión pre ITV / Sustituir pastillas delanteras"
                        className="h-11"
                      />
                      {matchedTemplate ? (
                        <span className="inline-flex rounded-full bg-primary/10 px-2 py-0.5 text-xs text-primary">
                          Coincide con plantilla: {matchedTemplate.name}
                        </span>
                      ) : null}
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor={`${formId}-job-${job.rowId}-duration`}>Duración</Label>
                      <Input
                        id={`${formId}-job-${job.rowId}-duration`}
                        type="number"
                        min="1"
                        step="1"
                        value={job.durationMinutes}
                        onChange={(e) => {
                          const value = e.target.value
                          updateJob(job.rowId, {
                            durationMinutes: value === '' ? '' : Math.max(1, parseInt(value, 10)),
                          })
                        }}
                        placeholder="60"
                      />
                    </div>

                    <div className="flex items-end">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-10 w-10 text-destructive hover:text-destructive"
                        onClick={() => removeJob(job.rowId)}
                        disabled={jobs.length === 1}
                        title="Eliminar servicio"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>

                  <div className="mt-3 space-y-2">
                    <Label htmlFor={`${formId}-job-${job.rowId}-description`}>Descripción del servicio</Label>
                    <textarea
                      id={`${formId}-job-${job.rowId}-description`}
                      value={job.description}
                      onChange={(e) => updateJob(job.rowId, { description: e.target.value })}
                      className="min-h-20 w-full rounded-md border bg-background px-3 py-2 text-sm"
                      placeholder="Detalle operativo o síntoma asociado a este servicio..."
                    />
                  </div>
                </div>
              )
            })}
          </div>
        </section>

        <section className="space-y-3 rounded-lg border bg-background p-4">
          <Label htmlFor={`${formId}-notes`} className="flex items-center gap-2">
            <Phone className="h-4 w-4 text-muted-foreground" />
            Notas generales del cliente
          </Label>
          <textarea
            id={`${formId}-notes`}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="min-h-24 w-full rounded-md border bg-background px-3 py-2 text-sm"
            placeholder="Información general de recepción, contacto o condiciones de la cita..."
          />
        </section>

        {mode === 'edit' ? (
          <section className="space-y-3 rounded-lg border bg-background p-4">
            <Label className="text-sm font-medium">Orden de trabajo vinculada</Label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input
                readOnly
                value={linkedWorkOrderId ? `OT ${linkedWorkOrderId}` : ''}
                placeholder="Sin OT vinculada"
                className="font-mono text-xs sm:text-sm"
              />
              {linkedWorkOrderId ? (
                <Button
                  type="button"
                  variant="outline"
                  className="sm:w-auto"
                  onClick={() => onOpenWorkOrder?.(linkedWorkOrderId)}
                >
                  Abrir OT
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  disabled={Boolean(isSubmitting || isConvertingToWorkOrder || !onConvertToWorkOrder)}
                  onClick={onConvertToWorkOrder}
                >
                  {isConvertingToWorkOrder ? 'Convirtiendo...' : 'Convertir a OT'}
                </Button>
              )}
            </div>
          </section>
        ) : null}

        {validationError ? <p className="text-sm text-destructive">{validationError}</p> : null}

        <div className="flex flex-col-reverse justify-between gap-3 sm:flex-row sm:items-center">
          {mode === 'edit' && onDelete ? (
            <Button type="button" variant="destructive" onClick={onDelete} disabled={isSubmitting}>
              Eliminar cita
            </Button>
          ) : (
            <div />
          )}

          {!hideSubmitButton ? (
            <Button type="submit" disabled={Boolean(isSubmitting || validationError)}>
              {isSubmitting ? 'Guardando...' : mode === 'create' ? 'Crear cita' : 'Guardar cambios'}
            </Button>
          ) : null}
        </div>
      </form>

      <FormModal
        open={createCustomerModalOpen}
        onOpenChange={(open) => {
          setCreateCustomerModalOpen(open)
          if (!open) {
            setCreateCustomerError(undefined)
            setCreateCustomerSubmitting(false)
            setOpenVehicleAfterCustomerCreate(false)
          }
        }}
        title="Nuevo cliente"
        formId={`${formId}-quick-create-customer`}
        submitLabel="Crear cliente"
        isSubmitting={createCustomerSubmitting}
        errorMessage={createCustomerError}
        maxWidthClassName="max-w-xl"
      >
        <CreateCustomerForm
          formId={`${formId}-quick-create-customer`}
          hideSubmitButton
          onSubmittingChange={setCreateCustomerSubmitting}
          onErrorMessageChange={setCreateCustomerError}
          onSuccess={(createdCustomer) => {
            if (!createdCustomer) return
            setCreatedCustomers((prev) =>
              prev.some((item) => item.id === createdCustomer.id) ? prev : [...prev, createdCustomer],
            )
            setCustomerId(createdCustomer.id)
            setCustomerContactName('')
            setCustomerContactPhone('')
            setCreateCustomerModalOpen(false)
            setCreateCustomerError(undefined)
            if (openVehicleAfterCustomerCreate) {
              setOpenVehicleAfterCustomerCreate(false)
              setTimeout(() => setCreateVehicleModalOpen(true), 0)
            }
          }}
        />
      </FormModal>

      <FormModal
        open={createVehicleModalOpen}
        onOpenChange={(open) => {
          setCreateVehicleModalOpen(open)
          if (!open) {
            setCreateVehicleError(undefined)
            setCreateVehicleSubmitting(false)
          }
        }}
        title="Nuevo vehículo"
        formId={`${formId}-quick-create-vehicle`}
        submitLabel="Crear vehículo"
        isSubmitting={createVehicleSubmitting}
        errorMessage={createVehicleError}
        maxWidthClassName="max-w-xl"
      >
        <CreateVehicleForm
          customers={allCustomers}
          formId={`${formId}-quick-create-vehicle`}
          hideSubmitButton
          initialCustomerId={customerId || undefined}
          lockCustomer={Boolean(customerId)}
          onSubmittingChange={setCreateVehicleSubmitting}
          onErrorMessageChange={setCreateVehicleError}
          onSuccess={(createdVehicle) => {
            if (!createdVehicle) return
            setCreatedVehicles((prev) =>
              prev.some((item) => item.id === createdVehicle.id) ? prev : [...prev, createdVehicle],
            )
            setVehicleId(createdVehicle.id)
            setVehiclePlateText(createdVehicle.plate)
            if (!customerId) {
              setCustomerId(createdVehicle.customerId)
            }
            setCreateVehicleModalOpen(false)
            setCreateVehicleError(undefined)
          }}
        />
      </FormModal>
    </>
  )
}

function DayAgendaPreview({
  appointments,
  currentAppointmentId,
  isLoading,
  selectedDate,
}: {
  appointments: Appointment[]
  currentAppointmentId?: string
  isLoading: boolean
  selectedDate: string | null
}) {
  const visibleAppointments = useMemo(
    () =>
      appointments
        .filter((appointment) => appointment.id !== currentAppointmentId)
        .sort((a, b) => new Date(a.startAt).getTime() - new Date(b.startAt).getTime()),
    [appointments, currentAppointmentId],
  )
  const totalScheduledMinutes = useMemo(
    () =>
      visibleAppointments.reduce(
        (sum, appointment) => sum + diffMinutes(appointment.startAt, appointment.endAt),
        0,
      ),
    [visibleAppointments],
  )

  return (
    <div className="min-w-0 overflow-hidden rounded-xl border bg-gradient-to-br from-slate-50 to-white p-4">
      <div className="min-w-0">
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2 text-sm font-semibold">
            <Clock3 className="h-4 w-4 shrink-0 text-muted-foreground" />
            <span>Agenda del día</span>
          </div>
          <span className="shrink-0 rounded-full bg-slate-950 px-2.5 py-1 text-[11px] font-semibold text-white">
            {formatDurationLabel(totalScheduledMinutes)}
          </span>
        </div>
        <p className="mt-1 text-xs text-muted-foreground">
          {selectedDate
            ? `${visibleAppointments.length} ${visibleAppointments.length === 1 ? 'cita programada' : 'citas programadas'} en todos los recursos`
            : 'Selecciona una fecha para ver la carga del taller'}
        </p>
      </div>

      <div className="mt-4 space-y-2">
        {isLoading ? (
          <p className="rounded-lg border border-dashed bg-background/70 p-4 text-center text-sm text-muted-foreground">
            Cargando agenda...
          </p>
        ) : visibleAppointments.length === 0 ? (
          <p className="rounded-lg border border-dashed bg-background/70 p-4 text-center text-sm text-muted-foreground">
            Sin trabajos agendados para este día.
          </p>
        ) : (
          visibleAppointments.map((appointment) => {
            const minutes = diffMinutes(appointment.startAt, appointment.endAt)
            const cancelled = appointment.status === 'CANCELLED' || appointment.status === 'NO_SHOW'
            const vehicleName = appointment.vehicle
              ? [appointment.vehicle.brand, appointment.vehicle.model].filter(Boolean).join(' ').trim()
              : ''
            const plate = appointment.vehicle?.plate ?? appointment.vehiclePlateText ?? ''

            return (
              <div
                key={appointment.id}
                className="grid min-w-0 grid-cols-[76px_minmax(0,1fr)] gap-3 rounded-xl border bg-background p-3 shadow-sm"
              >
                <div className="rounded-lg bg-slate-950 px-2 py-2 text-center text-white">
                  <p className="font-mono text-sm font-semibold leading-none tabular-nums">
                    {formatTime(appointment.startAt)}
                  </p>
                  <p className="mt-1 text-[11px] text-slate-300">
                    {formatDurationLabel(minutes)}
                  </p>
                </div>

                <div className="min-w-0 space-y-2">
                  <p
                    className={`whitespace-normal break-words text-sm font-semibold leading-snug ${
                      cancelled ? 'text-muted-foreground line-through' : 'text-foreground'
                    }`}
                  >
                    {getAppointmentDisplayTitle(appointment)}
                  </p>

                  {(vehicleName || plate) ? (
                    <div className="flex min-w-0 items-start gap-2 rounded-lg bg-muted/30 px-2 py-1.5 text-xs text-muted-foreground">
                      <Car className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <div className="min-w-0">
                        {vehicleName ? (
                          <p className="break-words font-medium text-foreground">{vehicleName}</p>
                        ) : null}
                        {plate ? (
                          <p className="break-words font-mono text-[11px] uppercase tracking-wide">
                            {plate}
                          </p>
                        ) : null}
                      </div>
                    </div>
                  ) : null}
                </div>
              </div>
            )
          })
        )}
      </div>
    </div>
  )
}
