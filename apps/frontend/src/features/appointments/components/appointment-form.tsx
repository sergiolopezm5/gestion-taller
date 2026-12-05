import { useEffect, useMemo, useState } from 'react'
import { Car, Phone, User } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { FormModal } from '@/shared/ui/form-modal'
import { useAppAlert } from '@/shared/ui/use-app-alert'
import { AppointmentCustomerPicker } from '@/features/appointments/components/appointment-customer-picker'
import { VehiclePicker } from '@/features/vehicles/components/vehicle-picker'
import { buildAppointmentTitle, sumAppointmentJobMinutes } from '@/features/appointments/lib/appointment-display'
import { VisitsEditor } from '@/features/planning/components/visits-editor'
import { useVisitConflicts } from '@/features/planning/hooks/use-visit-conflicts'
import {
  isVisitPlaced,
  newVisit,
  sortVisits,
  validateVisits,
  visitFromSlot,
  visitToSyncItem,
  type VisitDraft,
} from '@/features/planning/lib/visits'
import { CreateCustomerForm } from '@/features/customers/components/create-customer-form'
import { CreateVehicleForm } from '@/features/vehicles/components/create-vehicle-form'
import { PlannedServicesEditor } from '@/features/workOrderServices/components/planned-services-editor'
import {
  createPlannedServiceDraft,
  hasPlannedServiceValidationErrors,
  normalizePlannedServices,
  validatePlannedServices,
} from '@/features/workOrderServices/lib/planned-services'
import type { PlannedServiceDraft } from '@/features/workOrderServices/lib/planned-services'
import type {
  Appointment,
  AppointmentJobInput,
  CreateAppointmentDto,
  UpdateAppointmentDto,
} from '@/features/appointments/model/types'
import type { Customer } from '@/features/customers/model/types'
import type { Vehicle } from '@/features/vehicles/model/types'

type AppointmentFormPayload = CreateAppointmentDto | UpdateAppointmentDto

function diffMinutes(start: string, end: string) {
  const minutes = Math.round((new Date(end).getTime() - new Date(start).getTime()) / 60000)
  return Number.isFinite(minutes) && minutes > 0 ? minutes : 60
}

/** Primera visita de una cita nueva (fecha/hora del hueco elegido en el calendario). */
function initialCreateVisits(defaultStartLocal?: string, defaultEndLocal?: string, defaultDayOnly = false): VisitDraft[] {
  return [
    newVisit({
      label: '',
      date: defaultStartLocal ? defaultStartLocal.slice(0, 10) : '',
      time: !defaultDayOnly && defaultStartLocal && defaultStartLocal.length >= 16 ? defaultStartLocal.slice(11, 16) : '',
      dayOnly: defaultDayOnly,
      durationMinutes: defaultStartLocal && defaultEndLocal ? diffMinutes(defaultStartLocal, defaultEndLocal) : 60,
      durationTouched: false,
    }),
  ]
}

function mergeUniqueById<T extends { id: string }>(base: T[], extra: T[]) {
  const map = new Map<string, T>()
  for (const item of base) map.set(item.id, item)
  for (const item of extra) map.set(item.id, item)
  return Array.from(map.values())
}

export function AppointmentForm({
  formId,
  mode,
  initialAppointment,
  defaultStartLocal,
  defaultEndLocal,
  defaultDayOnly = false,
  defaultTitle,
  defaultNotes,
  customers,
  vehicles,
  hideSubmitButton,
  isSubmitting,
  onSubmit,
  focusSlotId,
}: {
  formId: string
  mode: 'create' | 'edit'
  initialAppointment?: Appointment
  defaultStartLocal?: string
  defaultEndLocal?: string
  /** Abre la primera visita como «Sin hora» (solo el día de `defaultStartLocal`). */
  defaultDayOnly?: boolean
  defaultTitle?: string
  defaultNotes?: string
  customers: Customer[]
  vehicles: Vehicle[]
  hideSubmitButton?: boolean
  isSubmitting?: boolean
  onSubmit: (payload: AppointmentFormPayload) => void
  /** Visita que se pulsó para editar: queda activa y visible al abrir. */
  focusSlotId?: string | null
}) {
  const [visits, setVisits] = useState<VisitDraft[]>(() => initialCreateVisits(defaultStartLocal, defaultEndLocal, defaultDayOnly))
  const [jobs, setJobs] = useState<PlannedServiceDraft[]>([createPlannedServiceDraft()])
  const [customerId, setCustomerId] = useState('')
  const [vehicleId, setVehicleId] = useState('')
  const [customerContactName, setCustomerContactName] = useState('')
  const [customerContactPhone, setCustomerContactPhone] = useState('')
  const [vehiclePlateText, setVehiclePlateText] = useState('')
  const [vehicleBrandText, setVehicleBrandText] = useState('')
  const [vehicleModelText, setVehicleModelText] = useState('')
  const [notes, setNotes] = useState('')
  const [hasAttemptedSubmit, setHasAttemptedSubmit] = useState(false)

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

  useEffect(() => {
    if (mode === 'edit' && initialAppointment) {
      const initialJobs =
        initialAppointment.jobs && initialAppointment.jobs.length > 0
          ? initialAppointment.jobs.map((job) =>
              createPlannedServiceDraft({
                sourceId: job.id,
                name: job.name,
                durationMinutes: job.durationMinutes,
                description: job.description ?? '',
              }),
            )
          : [
              createPlannedServiceDraft({
                name: initialAppointment.title,
                durationMinutes: diffMinutes(initialAppointment.startAt, initialAppointment.endAt),
                description: initialAppointment.notes ?? '',
              }),
            ]

      // The editor remains mounted while its appointment changes; refresh its controlled draft.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setJobs(initialJobs)
      setVisits(
        sortVisits((initialAppointment.slots ?? []).filter((slot) => slot.status !== 'CANCELLED')).map(visitFromSlot),
      )
      setCustomerId(initialAppointment.customerId ?? '')
      setVehicleId(initialAppointment.vehicleId ?? '')
      setCustomerContactName(initialAppointment.customerContactName ?? '')
      setCustomerContactPhone(initialAppointment.customerContactPhone ?? '')
      setVehiclePlateText(initialAppointment.vehiclePlateText ?? '')
      setVehicleBrandText(initialAppointment.vehicleBrandText ?? '')
      setVehicleModelText(initialAppointment.vehicleModelText ?? '')
      setNotes(initialAppointment.notes ?? '')
      setHasAttemptedSubmit(false)
      return
    }

    if (mode === 'create') {
      const defaultDuration =
        defaultStartLocal && defaultEndLocal ? diffMinutes(defaultStartLocal, defaultEndLocal) : 60
      setVisits(initialCreateVisits(defaultStartLocal, defaultEndLocal, defaultDayOnly))
      setJobs([createPlannedServiceDraft({ name: defaultTitle ?? '', durationMinutes: defaultDuration })])
      setCustomerId('')
      setVehicleId('')
      setCustomerContactName('')
      setCustomerContactPhone('')
      setVehiclePlateText('')
      setVehicleBrandText('')
      setVehicleModelText('')
      setNotes(defaultNotes ?? '')
      setHasAttemptedSubmit(false)
    }
  }, [mode, initialAppointment, defaultStartLocal, defaultEndLocal, defaultDayOnly, defaultTitle, defaultNotes])

  const allCustomers = useMemo(
    () => mergeUniqueById(customers, createdCustomers),
    [customers, createdCustomers],
  )
  const allVehicles = useMemo(() => mergeUniqueById(vehicles, createdVehicles), [vehicles, createdVehicles])

  const filteredVehicles = useMemo(
    () => (customerId ? allVehicles.filter((vehicle) => vehicle.customerId === customerId) : allVehicles),
    [allVehicles, customerId],
  )

  const normalizedJobs = useMemo<AppointmentJobInput[]>(
    () =>
      normalizePlannedServices(jobs).map((job, index) => {
        const estimate = jobs[index]?.estimate
        return {
          ...job,
          position: index,
          ...(estimate
            ? {
                estimateId: estimate.estimateId,
                // Si se cambió el tiempo sugerido, cuenta como manual.
                estimateSource: estimate.minutes === job.durationMinutes ? estimate.source : 'MANUAL',
                estimateConfidence: estimate.confidence,
                requiresBay: estimate.requiresBay,
              }
            : {}),
        }
      }),
    [jobs],
  )
  const totalDurationMinutes = useMemo(() => sumAppointmentJobMinutes(normalizedJobs), [normalizedJobs])
  const title = useMemo(() => buildAppointmentTitle(normalizedJobs), [normalizedJobs])
  // La primera visita dura lo que suman los servicios, salvo que se cambie a mano.
  const effectiveVisits = useMemo(
    () =>
      visits.map((visit, index) =>
        index === 0 && !visit.id && !visit.durationTouched
          ? { ...visit, durationMinutes: Math.max(5, totalDurationMinutes || 60) }
          : visit,
      ),
    [visits, totalDurationMinutes],
  )
  const existingSlotIds = useMemo(() => (initialAppointment?.slots ?? []).map((slot) => slot.id), [initialAppointment])
  const visitConflicts = useVisitConflicts(effectiveVisits, existingSlotIds, title || 'Cita')
  const visitErrors = useMemo(() => validateVisits(effectiveVisits, { requireDated: true }), [effectiveVisits])

  const validationErrors = useMemo(
    () => ({
      vehicle:
        !vehicleId && !vehiclePlateText.trim()
          ? 'Selecciona un vehículo o indica una matrícula temporal.'
          : undefined,
    }),
    [vehicleId, vehiclePlateText],
  )
  const serviceValidationErrors = useMemo(() => validatePlannedServices(jobs), [jobs])

  const hasValidationErrors = useMemo(
    () =>
      Boolean(
        validationErrors.vehicle ||
          Object.keys(visitErrors).length > 0 ||
          hasPlannedServiceValidationErrors(serviceValidationErrors),
      ),
    [serviceValidationErrors, validationErrors, visitErrors],
  )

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
      setVehiclePlateText('')
      setVehicleBrandText('')
      setVehicleModelText('')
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
        className="space-y-3"
        onSubmit={async (event) => {
          event.preventDefault()
          setHasAttemptedSubmit(true)
          if (hasValidationErrors) return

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

          if (visitConflicts.blocking.length > 0) {
            const proceed = await confirm({
              tone: 'warning',
              title: 'La agenda está ocupada a esa hora',
              description: [...new Set(visitConflicts.blocking.map((item) => item.conflict.message))].join('\n'),
              confirmAction: { label: 'Guardar igualmente' },
            })
            if (!proceed) return
          }

          const header = {
            title,
            customerId: customerId || null,
            vehicleId: vehicleId || null,
            customerContactName: customerContactName.trim() || null,
            customerContactPhone: customerContactPhone.trim() || null,
            // Con vehículo definitivo no se envían los datos temporales (el servidor los limpia).
            ...(vehicleId
              ? {}
              : {
                  vehiclePlateText: vehiclePlateText.trim().toUpperCase() || null,
                  vehicleBrandText: vehicleBrandText.trim() || null,
                  vehicleModelText: vehicleModelText.trim() || null,
                }),
            notes: notes.trim() || null,
            jobs: normalizedJobs,
          }
          const slots = effectiveVisits.map((visit, index) =>
            visitToSyncItem(visit, index === 0 ? title || 'Cita' : 'Trabajo'),
          )
          if (mode === 'edit') {
            onSubmit({ ...header, slots })
            return
          }
          // La primera visita con fecha (con hora o solo de día) es la de llegada del vehículo.
          const ordered = slots
            .map((slot, index) => ({ slot, dated: isVisitPlaced(effectiveVisits[index]) }))
            .sort((a, b) => Number(b.dated) - Number(a.dated))
            .map(({ slot }) => slot)
          onSubmit({ ...header, slots: ordered })
        }}
      >
        <section className="space-y-3 rounded-surface border bg-background p-3">
          <div className="grid gap-3 lg:grid-cols-2">
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-[13px] font-medium text-foreground">
                <Car className="h-4 w-4 text-muted-foreground" />
                <span>
                  Vehículo <span className="text-destructive">*</span>
                </span>
              </div>
              {hasAttemptedSubmit && validationErrors.vehicle ? (
                <p id={`${formId}-vehicle-error`} className="text-xs text-destructive">
                  {validationErrors.vehicle}
                </p>
              ) : null}
              <VehiclePicker
                vehicles={filteredVehicles}
                vehicleId={vehicleId || null}
                temporaryPlate={vehiclePlateText}
                temporaryBrand={vehicleBrandText}
                temporaryModel={vehicleModelText}
                placeholder="Seleccionar vehículo"
                clearOptionLabel="Vehículo temporal"
                onSelectVehicle={handleVehicleSelect}
                onTemporaryPlateChange={setVehiclePlateText}
                onTemporaryBrandChange={setVehicleBrandText}
                onTemporaryModelChange={setVehicleModelText}
                onCreateNew={openCreateVehicleFlow}
                invalid={Boolean(hasAttemptedSubmit && validationErrors.vehicle)}
                ariaDescribedBy={
                  hasAttemptedSubmit && validationErrors.vehicle
                    ? `${formId}-vehicle-error`
                    : undefined
                }
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center gap-2 text-[13px] font-medium text-foreground">
                <User className="h-4 w-4 text-muted-foreground" />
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

        <PlannedServicesEditor
          formId={`${formId}-services`}
          rows={jobs}
          onRowsChange={setJobs}
          showValidationErrors={hasAttemptedSubmit}
          estimation={{
            vehicleId: vehicleId || null,
            onRequiresBay: (required) => {
              if (required) setVisits((current) => current.map((visit, index) => (index === 0 ? { ...visit, requiresBay: true } : visit)))
            },
          }}
        />

        <VisitsEditor
          visits={effectiveVisits}
          onChange={setVisits}
          conflicts={visitConflicts}
          errors={hasAttemptedSubmit ? visitErrors : {}}
          excludeSlotIds={existingSlotIds}
          servicesMinutes={totalDurationMinutes || undefined}
          firstLabelPlaceholder={title || 'Llegada del vehículo'}
          title="¿Cuándo?"
          initialActiveKey={focusSlotId}
        />

        <section className="space-y-3 rounded-surface border bg-background p-3">
          <Label
            htmlFor={`${formId}-notes`}
            className="flex items-center gap-2 text-[13px] font-medium text-foreground"
          >
            <Phone className="h-4 w-4 text-muted-foreground" />
            Notas generales del cliente
          </Label>
          <textarea
            id={`${formId}-notes`}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="min-h-24 w-full rounded-control border bg-background px-3 py-2 text-base focus-visible:outline-none focus-visible:shadow-focus lg:text-sm"
            placeholder="Información general de recepción, contacto o condiciones de la cita..."
          />
        </section>

        <div className="flex justify-end">
          {!hideSubmitButton ? (
            <Button type="submit" disabled={Boolean(isSubmitting)}>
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
            setVehiclePlateText('')
            setVehicleBrandText('')
            setVehicleModelText('')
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
