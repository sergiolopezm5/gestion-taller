import { useEffect, useMemo, useState } from 'react'
import type { Dispatch, SetStateAction } from 'react'
import { Car, Phone, User } from 'lucide-react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm, useWatch } from 'react-hook-form'
import { Button } from '@/components/ui/button'
import { Form, TextFormField } from '@/components/ui/form'
import { useAppAlert } from '@/shared/ui/use-app-alert'
import { applyServerErrors } from '@/shared/forms/server-errors'
import { focusFirstError } from '@/shared/forms/focus-first-error'
import { formSubmitHandler } from '@/shared/forms/submit'
import { AppointmentCustomerPicker } from '@/features/appointments/components/appointment-customer-picker'
import { AppointmentQuickCreateModals } from '@/features/appointments/components/appointment-quick-create-modals'
import { VehiclePicker } from '@/features/vehicles/components/vehicle-picker'
import {
  appointmentTitleAndMinutes,
  buildAppointmentDefaults,
  buildAppointmentJobs,
  buildVisitSlots,
  followServicesDelta,
  mapAppointmentServerPath,
  mergeUniqueById,
  withDerivedFirstVisitDuration,
} from '@/features/appointments/lib/appointment-form-model'
import {
  APPOINTMENT_LIMITS,
  appointmentFormSchema,
  type AppointmentFormValues,
} from '@/features/appointments/model/appointment-form-schema'
import { VisitsEditor } from '@/features/planning/components/visits-editor'
import { useVisitConflicts } from '@/features/planning/hooks/use-visit-conflicts'
import type { VisitDraft } from '@/features/planning/lib/visits'
import {
  PlannedServicesEditor,
  type PlannedServiceFieldErrors,
} from '@/features/workOrderServices/components/planned-services-editor'
import type { PlannedServiceDraft } from '@/features/workOrderServices/lib/planned-services'
import type { Appointment, CreateAppointmentDto, UpdateAppointmentDto } from '@/features/appointments/model/types'
import type { Customer } from '@/features/customers/model/types'
import type { Vehicle } from '@/features/vehicles/model/types'

type AppointmentFormPayload = CreateAppointmentDto | UpdateAppointmentDto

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
  onServerError,
  focusSlotId,
}: {
  formId: string
  mode: 'create' | 'edit'
  initialAppointment?: Appointment
  defaultStartLocal?: string
  defaultEndLocal?: string
  /** Abre la primera visita sin hora (solo el día de `defaultStartLocal`). */
  defaultDayOnly?: boolean
  defaultTitle?: string
  defaultNotes?: string
  customers: Customer[]
  vehicles: Vehicle[]
  hideSubmitButton?: boolean
  isSubmitting?: boolean
  /** Guarda la cita. Si la promesa falla, el formulario pinta el error en su campo o lo da a `onServerError`. */
  onSubmit: (payload: AppointmentFormPayload) => Promise<void>
  /** Banner con el error del servidor que no cae en ningún campo (`undefined` lo limpia). Sin esto, se pinta en el formulario. */
  onServerError?: (message?: string) => void
  /** Visita que se pulsó para editar: queda activa y visible al abrir. */
  focusSlotId?: string | null
}) {
  const defaultsInput = { mode, initialAppointment, defaultStartLocal, defaultEndLocal, defaultDayOnly, defaultTitle, defaultNotes }
  const form = useForm<AppointmentFormValues>({
    resolver: zodResolver(appointmentFormSchema),
    defaultValues: buildAppointmentDefaults(defaultsInput),
    mode: 'onTouched',
    shouldFocusError: false,
  })
  const { errors, isSubmitted } = form.formState
  const values = useWatch({ control: form.control }) as AppointmentFormValues
  const { jobs, visits, customerId, vehicleId } = values

  const [createdCustomers, setCreatedCustomers] = useState<Customer[]>([])
  const [createdVehicles, setCreatedVehicles] = useState<Vehicle[]>([])
  const [createCustomerModalOpen, setCreateCustomerModalOpen] = useState(false)
  const [createVehicleModalOpen, setCreateVehicleModalOpen] = useState(false)
  const [openVehicleAfterCustomerCreate, setOpenVehicleAfterCustomerCreate] = useState(false)
  // Con qué se abren las altas rápidas: lo escrito en el picker o el contacto temporal de la cita.
  const [quickCreateInitial, setQuickCreateInitial] = useState({ customerName: '', customerPhone: '', vehiclePlate: '' })
  const [localServerError, setLocalServerError] = useState<string>()
  const { confirm } = useAppAlert()
  const reportServerError = onServerError ?? setLocalServerError

  useEffect(() => {
    // El formulario sigue montado mientras cambia la cita o el hueco elegido: se recargan los valores.
    form.reset(
      buildAppointmentDefaults({ mode, initialAppointment, defaultStartLocal, defaultEndLocal, defaultDayOnly, defaultTitle, defaultNotes }),
    )
  }, [form, mode, initialAppointment, defaultStartLocal, defaultEndLocal, defaultDayOnly, defaultTitle, defaultNotes])

  /** Cambia valores; tras el primer intento de guardar, revalida el campo para que el error se vaya al corregirlo. */
  const setValues = (patch: Partial<AppointmentFormValues>, revalidate?: 'jobs' | 'visits' | 'vehicleId') => {
    for (const [name, value] of Object.entries(patch)) {
      form.setValue(name as keyof AppointmentFormValues, value as never, { shouldDirty: true })
    }
    if (revalidate && isSubmitted) void form.trigger(revalidate)
  }
  const setVisits = (action: VisitDraft[] | ((current: VisitDraft[]) => VisitDraft[])) => {
    const current = form.getValues('visits')
    setValues({ visits: typeof action === 'function' ? action(current) : action }, 'visits')
  }
  const setJobs: Dispatch<SetStateAction<PlannedServiceDraft[]>> = (action) => {
    const current = form.getValues('jobs')
    const next = typeof action === 'function' ? action(current) : action
    setValues({ jobs: next }, 'jobs')
    // Al editar, la visita sigue a los servicios con un cambio puntual (no un derivado: el editor de
    // visitas escribe de vuelta lo que pinta y la diferencia se aplicaría dos veces).
    if (mode === 'edit') {
      const minutes = (list: PlannedServiceDraft[]) => appointmentTitleAndMinutes(buildAppointmentJobs(list)).totalDurationMinutes
      const delta = minutes(next) - minutes(current)
      if (delta) setVisits((visits) => followServicesDelta(visits, delta))
    }
  }

  const allCustomers = useMemo(() => mergeUniqueById(customers, createdCustomers), [customers, createdCustomers])
  const allVehicles = useMemo(() => mergeUniqueById(vehicles, createdVehicles), [vehicles, createdVehicles])
  const filteredVehicles = useMemo(
    () => (customerId ? allVehicles.filter((vehicle) => vehicle.customerId === customerId) : allVehicles),
    [allVehicles, customerId],
  )

  const normalizedJobs = useMemo(() => buildAppointmentJobs(jobs), [jobs])
  const { title, totalDurationMinutes } = useMemo(() => appointmentTitleAndMinutes(normalizedJobs), [normalizedJobs])
  // Al crear, la primera visita dura lo que suman los servicios; al editar se ajusta en `setJobs`.
  const effectiveVisits = useMemo(
    () => (mode === 'create' ? withDerivedFirstVisitDuration(visits, totalDurationMinutes) : visits),
    [mode, visits, totalDurationMinutes],
  )
  const existingSlotIds = useMemo(() => (initialAppointment?.slots ?? []).map((slot) => slot.id), [initialAppointment])
  const visitConflicts = useVisitConflicts(effectiveVisits, existingSlotIds, title || 'Cita')

  // Errores de react-hook-form (de validación o del servidor) en la forma que leen los editores.
  const jobErrors = jobs.map((_, index): PlannedServiceFieldErrors => {
    const error = errors.jobs?.[index] as Record<keyof PlannedServiceFieldErrors, { message?: string } | undefined> | undefined
    return { name: error?.name?.message, duration: error?.duration?.message, description: error?.description?.message }
  })
  const visitErrors = Object.fromEntries(
    visits.flatMap((visit, index) => {
      const message = errors.visits?.[index]?.message
      return message ? [[visit.key, message]] : []
    }),
  )
  const vehicleError = errors.vehicleId?.message
  const customerError = errors.customerId?.message

  const handleCustomerSelect = (nextCustomerId: string | null) => {
    const patch: Partial<AppointmentFormValues> = { customerId: nextCustomerId ?? '' }
    if (nextCustomerId) Object.assign(patch, { customerContactName: '', customerContactPhone: '' })
    if (vehicleId) {
      const selectedVehicle = allVehicles.find((vehicle) => vehicle.id === vehicleId)
      if (selectedVehicle && selectedVehicle.customerId !== nextCustomerId) patch.vehicleId = ''
    }
    setValues(patch, 'vehicleId')
  }

  const handleVehicleSelect = (nextVehicleId: string | null) => {
    if (!nextVehicleId) {
      setValues({ vehicleId: '' }, 'vehicleId')
      return
    }
    const selected = allVehicles.find((vehicle) => vehicle.id === nextVehicleId)
    setValues(
      selected
        ? {
            vehicleId: nextVehicleId,
            vehiclePlateText: '',
            vehicleBrandText: '',
            vehicleModelText: '',
            customerId: selected.customerId,
            customerContactName: '',
            customerContactPhone: '',
          }
        : { vehicleId: nextVehicleId },
      'vehicleId',
    )
  }

  const openCreateCustomer = (search: string) => {
    setQuickCreateInitial((current) => ({
      ...current,
      customerName: search || values.customerContactName,
      customerPhone: values.customerContactPhone,
    }))
    setCreateCustomerModalOpen(true)
  }

  const openCreateVehicleFlow = async (search: string) => {
    setQuickCreateInitial((current) => ({ ...current, vehiclePlate: search }))
    if (!customerId) {
      const shouldCreateCustomer = await confirm({
        tone: 'warning',
        title: 'Crear vehículo nuevo',
        description: 'Para crear un vehículo real necesitas un cliente asociado. ¿Quieres crear un cliente rápido ahora?',
        confirmAction: { label: 'Crear cliente rápido' },
      })
      if (!shouldCreateCustomer) return
      setOpenVehicleAfterCustomerCreate(true)
      openCreateCustomer('')
      return
    }
    setCreateVehicleModalOpen(true)
  }

  const submit = formSubmitHandler(form, async (valid) => {
    reportServerError(undefined)
    const noCustomerAndNoContact =
      !valid.customerId && !valid.customerContactName.trim() && !valid.customerContactPhone.trim()
    if (noCustomerAndNoContact) {
      const shouldContinue = await confirm({
        tone: 'warning',
        title: 'Continuar sin contacto',
        description: 'Recomendamos añadir nombre o teléfono para identificar la cita. ¿Quieres continuar de todos modos?',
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
      customerId: valid.customerId || null,
      vehicleId: valid.vehicleId || null,
      customerContactName: valid.customerContactName.trim() || null,
      customerContactPhone: valid.customerContactPhone.trim() || null,
      // Con vehículo definitivo no se envían los datos temporales (el servidor los limpia).
      ...(valid.vehicleId
        ? {}
        : {
            vehiclePlateText: valid.vehiclePlateText.trim().toUpperCase() || null,
            vehicleBrandText: valid.vehicleBrandText.trim() || null,
            vehicleModelText: valid.vehicleModelText.trim() || null,
          }),
      notes: valid.notes.trim() || null,
      jobs: normalizedJobs,
    }
    const { slots, originalIndex } = buildVisitSlots(effectiveVisits, title, mode)
    try {
      await onSubmit({ ...header, slots })
    } catch (error) {
      reportServerError(applyServerErrors(form, error, (path) => mapAppointmentServerPath(path, originalIndex)))
      void focusFirstError(document.getElementById(formId))
    }
  })

  return (
    <>
      <Form {...form}>
        <form id={formId} noValidate className="space-y-3" onSubmit={submit}>
          <section className="space-y-3 rounded-surface border bg-background p-3">
            <div className="grid gap-3 lg:grid-cols-2">
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-[13px] font-medium text-foreground">
                  <Car className="h-4 w-4 text-muted-foreground" />
                  <span>
                    Vehículo <span className="text-destructive">*</span>
                  </span>
                </div>
                {vehicleError ? (
                  <p id={`${formId}-vehicle-error`} className="text-xs text-destructive">
                    {vehicleError}
                  </p>
                ) : null}
                <VehiclePicker
                  vehicles={filteredVehicles}
                  vehicleId={vehicleId || null}
                  temporaryPlate={values.vehiclePlateText}
                  temporaryBrand={values.vehicleBrandText}
                  temporaryModel={values.vehicleModelText}
                  placeholder="Seleccionar vehículo"
                  clearOptionLabel="Vehículo temporal"
                  onSelectVehicle={handleVehicleSelect}
                  onTemporaryPlateChange={(value) => setValues({ vehiclePlateText: value }, 'vehicleId')}
                  onTemporaryBrandChange={(value) => setValues({ vehicleBrandText: value })}
                  onTemporaryModelChange={(value) => setValues({ vehicleModelText: value })}
                  onCreateNew={openCreateVehicleFlow}
                  invalid={Boolean(vehicleError)}
                  ariaDescribedBy={vehicleError ? `${formId}-vehicle-error` : undefined}
                />
              </div>

              <div className="space-y-2" data-invalid={customerError ? '' : undefined}>
                <div className="flex items-center gap-2 text-[13px] font-medium text-foreground">
                  <User className="h-4 w-4 text-muted-foreground" />
                  Cliente
                </div>
                <AppointmentCustomerPicker
                  customers={allCustomers}
                  customerId={customerId}
                  temporaryName={values.customerContactName}
                  temporaryPhone={values.customerContactPhone}
                  onSelectCustomer={handleCustomerSelect}
                  onTemporaryNameChange={(value) => setValues({ customerContactName: value })}
                  onTemporaryPhoneChange={(value) => setValues({ customerContactPhone: value })}
                  onCreateNew={openCreateCustomer}
                />
                {customerError ? <p className="text-xs text-destructive">{customerError}</p> : null}
              </div>
            </div>
          </section>

          <PlannedServicesEditor
            formId={`${formId}-services`}
            rows={jobs}
            onRowsChange={setJobs}
            showValidationErrors={false}
            allowAddDescription={false}
            errors={jobErrors}
            onRowBlur={(index) => void form.trigger(`jobs.${index}.name`)}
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
            errors={visitErrors}
            excludeSlotIds={existingSlotIds}
            servicesMinutes={totalDurationMinutes || undefined}
            firstLabelPlaceholder={title || 'Llegada del vehículo'}
            title="¿Cuándo?"
            initialActiveKey={focusSlotId}
          />

          <section className="space-y-3 rounded-surface border bg-background p-3">
            <TextFormField
              name="notes"
              multiline
              max={APPOINTMENT_LIMITS.notes}
              label={
                <span className="flex items-center gap-2 text-foreground">
                  <Phone className="h-4 w-4 text-muted-foreground" />
                  Notas generales del cliente
                </span>
              }
              placeholder="Información general de recepción, contacto o condiciones de la cita..."
            />
          </section>

          {localServerError && !onServerError ? (
            <p role="alert" className="text-sm text-destructive">
              {localServerError}
            </p>
          ) : null}

          <div className="flex justify-end">
            {!hideSubmitButton ? (
              <Button type="submit" disabled={Boolean(isSubmitting)}>
                {isSubmitting ? 'Guardando...' : mode === 'create' ? 'Crear cita' : 'Guardar cambios'}
              </Button>
            ) : null}
          </div>
        </form>
      </Form>

      <AppointmentQuickCreateModals
        formId={formId}
        customers={allCustomers}
        customerId={customerId}
        customerInitialName={quickCreateInitial.customerName}
        customerInitialPhone={quickCreateInitial.customerPhone}
        vehicleInitialPlate={quickCreateInitial.vehiclePlate}
        customerOpen={createCustomerModalOpen}
        onCustomerOpenChange={setCreateCustomerModalOpen}
        vehicleOpen={createVehicleModalOpen}
        onVehicleOpenChange={setCreateVehicleModalOpen}
        openVehicleAfterCustomer={openVehicleAfterCustomerCreate}
        onOpenVehicleAfterCustomerChange={setOpenVehicleAfterCustomerCreate}
        onCustomerCreated={(created) => {
          setCreatedCustomers((prev) => (prev.some((item) => item.id === created.id) ? prev : [...prev, created]))
          setValues({ customerId: created.id, customerContactName: '', customerContactPhone: '' })
        }}
        onVehicleCreated={(created) => {
          setCreatedVehicles((prev) => (prev.some((item) => item.id === created.id) ? prev : [...prev, created]))
          setValues(
            {
              vehicleId: created.id,
              vehiclePlateText: '',
              vehicleBrandText: '',
              vehicleModelText: '',
              ...(customerId ? {} : { customerId: created.customerId }),
            },
            'vehicleId',
          )
        }}
      />
    </>
  )
}
