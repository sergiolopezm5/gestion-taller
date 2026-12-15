import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm, useWatch } from 'react-hook-form'
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage, TextFormField } from '@/components/ui/form'
import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/select'
import { FormModal } from '@/shared/ui/form-modal'
import { FormEntityPicker } from '@/shared/ui/form-entity-picker'
import type { Appointment, ReceiveVehicleDto } from '@/features/appointments/model/types'
import {
  mapReceiveServerPath,
  receiveVehicleDefaults,
  receiveVehicleFormSchema,
  receiveVehiclePayload,
  type ReceiveVehicleFormValues,
} from '@/features/appointments/model/receive-vehicle-form-schema'
import {
  WORK_ORDER_PRIORITY_LABELS,
  WORK_ORDER_PRIORITY_ORDER,
} from '@/features/workOrders/model/status'
import { WORK_ORDER_LIMITS } from '@/features/workOrders/model/limits'
import type { Customer } from '@/features/customers/model/types'
import type { Vehicle } from '@/features/vehicles/model/types'
import { FuelLevelSelector } from '@/features/workOrders/components/fuel-level-selector'
import { SignaturePadField } from '@/features/workOrders/components/signature-pad-field'
import {
  CreateWorkOrderQuickCreate,
  type WorkOrderQuickCreateState,
} from '@/features/workOrders/components/create-work-order-quick-create'
import { useFormDraft } from '@/shared/forms/use-form-draft'
import { focusFirstError } from '@/shared/forms/focus-first-error'
import { applyServerErrors } from '@/shared/forms/server-errors'
import { formSubmitHandler } from '@/shared/forms/submit'
import { useAppAlert } from '@/shared/ui/use-app-alert'

/** Súbela si cambia la forma de `ReceiveVehicleFormValues`: los borradores guardados se descartan. */
const DRAFT_SCHEMA = 1

/** Solo se puede recibir una cita pendiente (D-443). */
const RECEIVABLE_STATUSES = ['SCHEDULED', 'CONFIRMED']

export function ReceiveVehicleDialog({
  open,
  appointment,
  customers,
  vehicles,
  isSubmitting,
  errorMessage,
  onOpenChange,
  onSubmit,
  onServerError,
}: {
  open: boolean
  appointment?: Appointment
  customers: Customer[]
  vehicles: Vehicle[]
  isSubmitting?: boolean
  /** Error del servidor que no cae en ningún campo (banner arriba del diálogo). */
  errorMessage?: string
  onOpenChange: (open: boolean) => void
  /** Recibe el vehículo. Si la promesa falla, el diálogo pinta el error en su campo o lo da a `onServerError`. */
  onSubmit: (payload: ReceiveVehicleDto) => Promise<void>
  onServerError?: (message?: string) => void
}) {
  const formId = 'convert-appointment-to-work-order-form'
  const form = useForm<ReceiveVehicleFormValues>({
    resolver: zodResolver(receiveVehicleFormSchema),
    defaultValues: receiveVehicleDefaults(appointment),
    mode: 'onTouched',
    shouldFocusError: false,
  })
  const customerId = useWatch({ control: form.control, name: 'customerId' })
  const fuelLevel = useWatch({ control: form.control, name: 'fuelLevel' })
  const signature = useWatch({ control: form.control, name: 'signature' })

  // Cita con la que ya se ha rellenado el formulario. El diálogo sigue montado entre citas: se
  // reinicia al abrirlo o si cambia de cita, nunca porque se recarguen los datos de la misma (T-0079).
  const initializedFor = useRef<string | null>(null)
  // Borrador por cita (T-0080). `enabled` solo con una cita que aún se puede recibir.
  const receivable = Boolean(appointment && RECEIVABLE_STATUSES.includes(appointment.status))
  const draft = useFormDraft({
    form,
    formName: 'appointment-receive',
    scopeId: appointment?.id,
    enabled: open && receivable,
    schemaVersion: DRAFT_SCHEMA,
    signatureField: 'signature',
    meta: () => ({ workOrderId: appointment?.workOrderId ?? null }),
  })
  const { restore: restoreDraft, clear: clearDraft } = draft
  useLayoutEffect(() => {
    if (!open) {
      initializedFor.current = null
      return
    }
    if (!appointment || initializedFor.current === appointment.id) return
    initializedFor.current = appointment.id
    const defaults = receiveVehicleDefaults(appointment)
    const restored = receivable ? restoreDraft() : null
    // Cita ya recibida o con otra OT que al guardar: el borrador ya no sirve (D-443).
    const stale = restored && (restored.meta?.workOrderId ?? null) !== (appointment.workOrderId ?? null)
    if (restored && !stale) {
      form.reset(defaults)
      form.reset({ ...defaults, ...restored.values }, { keepDefaultValues: true })
      return
    }
    if (restored || !receivable) clearDraft()
    form.reset(defaults)
  }, [appointment, open, receivable, form, restoreDraft, clearDraft])

  const setSignature = useCallback(
    (dataUrl: string | null) => form.setValue('signature', dataUrl ?? '', { shouldDirty: true }),
    [form],
  )

  // Altas rápidas de cliente y vehículo, como en «Nueva OT» (T-0077). Lo creado se añade a la lista
  // al momento; la consulta de clientes y vehículos se refresca después por su cuenta.
  const { confirm } = useAppAlert()
  const [quickCreate, setQuickCreate] = useState<WorkOrderQuickCreateState>(null)
  const [pendingVehicle, setPendingVehicle] = useState<Extract<WorkOrderQuickCreateState, { mode: 'vehicle' }> | null>(
    null,
  )
  const [createdCustomers, setCreatedCustomers] = useState<Customer[]>([])
  const [createdVehicles, setCreatedVehicles] = useState<Vehicle[]>([])
  const allCustomers = useMemo(
    () => [...customers, ...createdCustomers.filter((c) => !customers.some((x) => x.id === c.id))],
    [customers, createdCustomers],
  )
  const allVehicles = useMemo(
    () => [...vehicles, ...createdVehicles.filter((v) => !vehicles.some((x) => x.id === v.id))],
    [vehicles, createdVehicles],
  )

  const filteredVehicles = useMemo(
    () => (customerId ? allVehicles.filter((vehicle) => vehicle.customerId === customerId) : allVehicles),
    [customerId, allVehicles],
  )

  /** Alta de cliente: con lo escrito en el picker o, si no, con el contacto de la cita. */
  const openCreateCustomer = (search: string) => {
    setQuickCreate({
      mode: 'customer',
      initialValue: search || appointment?.customerContactName || '',
      initialPhone: appointment?.customerContactPhone ?? undefined,
    })
  }

  /** Alta de vehículo: con lo escrito o con el vehículo temporal de la cita. Sin cliente, se crea antes. */
  const openCreateVehicle = async (search: string) => {
    const temporaryPlate = appointment?.vehicleId ? '' : (appointment?.vehiclePlateText ?? '')
    const fromAppointment = !search || search.toUpperCase() === temporaryPlate.toUpperCase()
    const next = {
      mode: 'vehicle' as const,
      initialValue: search || temporaryPlate,
      initialBrand: fromAppointment && !appointment?.vehicleId ? (appointment?.vehicleBrandText ?? undefined) : undefined,
      initialModel: fromAppointment && !appointment?.vehicleId ? (appointment?.vehicleModelText ?? undefined) : undefined,
    }
    if (form.getValues('customerId')) {
      setQuickCreate(next)
      return
    }
    const shouldCreateCustomer = await confirm({
      tone: 'warning',
      title: 'Crear vehículo nuevo',
      description:
        'Para crear un vehículo real necesitas un cliente asociado. ¿Quieres crear un cliente rápido ahora?',
      confirmAction: { label: 'Crear cliente rápido' },
    })
    if (!shouldCreateCustomer) return
    setPendingVehicle(next)
    openCreateCustomer('')
  }

  const submit = formSubmitHandler(form, async (values) => {
    onServerError?.(undefined)
    try {
      await onSubmit(receiveVehiclePayload(values, Boolean(appointment?.workOrderId)))
      clearDraft()
    } catch (error) {
      onServerError?.(applyServerErrors(form, error, mapReceiveServerPath))
      void focusFirstError(document.getElementById(formId))
    }
  })

  if (!appointment) return null

  return (
    <FormModal
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          setQuickCreate(null)
          setPendingVehicle(null)
        }
        onOpenChange(next)
      }}
      title={appointment.workOrderId ? 'Recibir vehículo (continuación)' : 'Recibir vehículo'}
      description={
        appointment.workOrderId
          ? 'El vehículo vuelve al taller para continuar su orden. Actualiza los datos de entrada si cambian.'
          : 'Se abrirá la orden de trabajo con los trabajos y visitas de la cita. La firma es opcional y puede recogerse más tarde.'
      }
      formId={formId}
      submitLabel="Recibir vehículo"
      isSubmitting={isSubmitting}
      errorMessage={errorMessage}
      isDirty={form.formState.isDirty}
      guardNavigation
      draft={
        receivable
          ? {
              restoredAt: draft.restoredAt,
              signatureDropped: draft.signatureDropped,
              flush: draft.flush,
              clear: draft.clear,
              onStartOver: () => form.reset(receiveVehicleDefaults(appointment)),
            }
          : undefined
      }
      maxWidthClassName="max-w-3xl"
    >
      <Form {...form}>
        <form id={formId} noValidate className="grid gap-4 md:grid-cols-2" onSubmit={submit}>
          {!appointment.workOrderId ? (
            <TextFormField
              name="title"
              label="Título de la orden"
              max={WORK_ORDER_LIMITS.title}
              placeholder="p. ej. Cambio de embrague"
              description="Es lo que se ve en la tarjeta del Workflow. Si lo dejas vacío, se muestra la matrícula."
              className="md:col-span-2"
            />
          ) : null}

          <FormField
            name="customerId"
            render={({ field }) => (
              <FormItem>
                <FormEntityPicker<Customer>
                  label="Cliente"
                  placeholder={appointment.customerContactName ?? 'Sin cliente enlazado'}
                  value={field.value || null}
                  items={allCustomers}
                  getItemId={(customer) => customer.id}
                  getItemLabel={(customer) => customer.name}
                  getItemSearchText={(customer) =>
                    [customer.name, customer.phone ?? '', customer.email ?? ''].join(' ')
                  }
                  renderItem={(customer) => (
                    <div className="min-w-0">
                      <div className="truncate font-medium">{customer.name}</div>
                      <div className="truncate text-xs text-muted-foreground">
                        {customer.phone || customer.email || 'Sin teléfono/email'}
                      </div>
                    </div>
                  )}
                  onSelect={(id) => {
                    field.onChange(id ?? '')
                    const selectedVehicle = allVehicles.find((vehicle) => vehicle.id === form.getValues('vehicleId'))
                    if (selectedVehicle && selectedVehicle.customerId !== id) {
                      form.setValue('vehicleId', '', { shouldDirty: true })
                    }
                  }}
                  searchPlaceholder="Buscar cliente..."
                  clearOptionLabel="Sin asignar"
                  createLabel={(search) => (search ? `Nuevo cliente "${search}"` : 'Nuevo cliente')}
                  onCreateNew={(search) => openCreateCustomer(search ?? '')}
                  inlineCreate
                />
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            name="vehicleId"
            render={({ field }) => (
              <FormItem>
                <FormEntityPicker<Vehicle>
                  label="Vehículo"
                  placeholder={
                    [
                      appointment.vehiclePlateText,
                      [appointment.vehicleBrandText, appointment.vehicleModelText].filter(Boolean).join(' '),
                    ]
                      .filter(Boolean)
                      .join(' · ') || 'Sin vehículo enlazado'
                  }
                  value={field.value || null}
                  items={filteredVehicles}
                  getItemId={(vehicle) => vehicle.id}
                  getItemLabel={(vehicle) => vehicle.plate}
                  getItemSearchText={(vehicle) =>
                    [vehicle.plate, vehicle.brand ?? '', vehicle.model ?? '', vehicle.vin ?? ''].join(' ')
                  }
                  renderItem={(vehicle) => (
                    <div className="min-w-0">
                      <div className="truncate font-medium">{vehicle.plate}</div>
                      <div className="truncate text-xs text-muted-foreground">
                        {[vehicle.brand, vehicle.model].filter(Boolean).join(' ') || 'Sin marca/modelo'}
                      </div>
                    </div>
                  )}
                  onSelect={(id) => {
                    field.onChange(id ?? '')
                    const selected = allVehicles.find((vehicle) => vehicle.id === id)
                    if (selected) form.setValue('customerId', selected.customerId, { shouldDirty: true })
                  }}
                  searchPlaceholder="Buscar vehículo..."
                  clearOptionLabel="Sin asignar"
                  createLabel={(search) => (search ? `Nuevo vehículo "${search}"` : 'Nuevo vehículo')}
                  onCreateNew={(search) => void openCreateVehicle(search ?? '')}
                  inlineCreate
                />
                <FormMessage />
              </FormItem>
            )}
          />

          <TextFormField name="promisedLocal" label="Entrega prometida al cliente" type="datetime-local" />

          <FormField
            name="priority"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Prioridad</FormLabel>
                <FormControl>
                  <Select {...field}>
                    {WORK_ORDER_PRIORITY_ORDER.map((value) => (
                      <option key={value} value={value}>
                        {WORK_ORDER_PRIORITY_LABELS[value]}
                      </option>
                    ))}
                  </Select>
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          <TextFormField name="km" label="Kilometraje" type="number" inputMode="numeric" placeholder="KM" />

          <FormField
            name="fuelLevel"
            render={() => (
              <FormItem>
                <Label>Nivel de combustible</Label>
                <FuelLevelSelector
                  value={fuelLevel}
                  onChange={(value) => form.setValue('fuelLevel', value, { shouldDirty: true })}
                  disabled={isSubmitting}
                />
                <FormMessage />
              </FormItem>
            )}
          />

          <TextFormField
            name="notes"
            label="Notas de recepción"
            multiline
            rows={3}
            max={WORK_ORDER_LIMITS.notes}
            placeholder="Observaciones adicionales al convertir la cita..."
            className="md:col-span-2"
          />

          <div className="space-y-3 md:col-span-2">
            <TextFormField
              name="signerName"
              label="Nombre del firmante"
              max={WORK_ORDER_LIMITS.consentSignerName}
              placeholder="Opcional"
            />
            <SignaturePadField
              description="Opcional. Si no se firma ahora, la OT quedará con consentimiento pendiente."
              value={signature}
              onChange={setSignature}
            />
          </div>
        </form>

        <CreateWorkOrderQuickCreate
          quickCreate={quickCreate}
          customerId={customerId}
          customers={allCustomers}
          onClose={() => setQuickCreate(null)}
          onCancelCustomer={() => {
            setQuickCreate(null)
            setPendingVehicle(null)
          }}
          onCustomerCreated={(customer) => {
            setCreatedCustomers((prev) => [customer, ...prev])
            form.setValue('customerId', customer.id, { shouldDirty: true })
            form.setValue('vehicleId', '', { shouldDirty: true })
            // El firmante sugerido (contacto de la cita) pasa a ser el cliente creado; uno escrito a mano se respeta.
            const signerName = form.getValues('signerName')
            if (!signerName.trim() || signerName === receiveVehicleDefaults(appointment).signerName) {
              form.setValue('signerName', customer.name, { shouldDirty: true })
            }
            setQuickCreate(null)
            if (pendingVehicle) {
              const next = pendingVehicle
              setPendingVehicle(null)
              setTimeout(() => setQuickCreate(next), 0)
            }
          }}
          onVehicleCreated={(vehicle) => {
            setCreatedVehicles((prev) => [vehicle, ...prev])
            form.setValue('vehicleId', vehicle.id, { shouldDirty: true })
            form.setValue('customerId', vehicle.customerId, { shouldDirty: true })
            setQuickCreate(null)
          }}
        />
      </Form>
    </FormModal>
  )
}
