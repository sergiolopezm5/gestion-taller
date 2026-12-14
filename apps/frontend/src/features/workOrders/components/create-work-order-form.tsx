import { useCallback, useMemo } from 'react'
import type { Dispatch, SetStateAction } from 'react'
import { useWatch } from 'react-hook-form'
import { Button } from '@/components/ui/button'
import {
  Form,
  FormCharCount,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
  TextFormField,
} from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import type { Customer } from '@/features/customers/model/types'
import { VehiclePicker } from '@/features/vehicles/components/vehicle-picker'
import type { Vehicle } from '@/features/vehicles/model/types'
import { FuelLevelSelector } from '@/features/workOrders/components/fuel-level-selector'
import { SignaturePadField } from '@/features/workOrders/components/signature-pad-field'
import { WorkOrderCustomerPicker } from '@/features/workOrders/components/work-order-entity-pickers'
import { CreateWorkOrderQuickCreate } from '@/features/workOrders/components/create-work-order-quick-create'
import type { CreateWorkOrderFormState } from '@/features/workOrders/hooks/use-create-work-order-form'
import type { CreateWorkOrderFormValues } from '@/features/workOrders/model/create-work-order-schema'
import { WORK_ORDER_LIMITS as L } from '@/features/workOrders/model/limits'
import {
  PlannedServicesEditor,
  type PlannedServiceFieldErrors,
} from '@/features/workOrderServices/components/planned-services-editor'
import type { PlannedServiceDraft } from '@/features/workOrderServices/lib/planned-services'
import { useAppAlert } from '@/shared/ui/use-app-alert'

/**
 * Campos de «Nueva OT». El estado (formulario, altas rápidas y envío) llega de
 * `useCreateWorkOrderForm`, que vive por encima del modal: volver a montar esto no pierde nada (T-0079).
 */
export function CreateWorkOrderForm({
  state,
  customers,
  vehicles,
  hideSubmitButton = false,
}: {
  state: CreateWorkOrderFormState
  customers: Customer[]
  vehicles: Vehicle[]
  hideSubmitButton?: boolean
}) {
  const {
    form,
    formId,
    submit,
    isSaving,
    serverMessage,
    signerNameManuallyEdited,
    createdCustomers,
    setCreatedCustomers,
    createdVehicles,
    setCreatedVehicles,
    quickCreate,
    setQuickCreate,
    pendingVehicleInitialValue,
    setPendingVehicleInitialValue,
  } = state
  const { errors, isSubmitted } = form.formState
  const values = useWatch({ control: form.control }) as CreateWorkOrderFormValues
  const { customerId, vehicleId, jobs = [] } = values
  const { confirm } = useAppAlert()

  /** Cambia valores del formulario sin pasar por un campo (pickers, altas rápidas). */
  const setValues = (patch: Partial<CreateWorkOrderFormValues>) => {
    for (const [name, value] of Object.entries(patch)) {
      form.setValue(name as keyof CreateWorkOrderFormValues, value as never, {
        shouldDirty: true,
        shouldValidate: isSubmitted,
      })
    }
  }
  /** Rellena el firmante con el cliente mientras nadie lo haya escrito a mano. */
  const suggestSigner = (name: string) => {
    if (!signerNameManuallyEdited.current) form.setValue('signerName', name)
  }
  const setJobs: Dispatch<SetStateAction<PlannedServiceDraft[]>> = (action) => {
    const current = form.getValues('jobs')
    form.setValue('jobs', typeof action === 'function' ? action(current) : action, { shouldDirty: true })
    if (isSubmitted) void form.trigger('jobs')
  }
  const setSignatureImage = useCallback(
    (dataUrl: string | null) => form.setValue('signatureImageDataUrl', dataUrl, { shouldDirty: true }),
    [form],
  )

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
  // Errores de react-hook-form (de validación o del servidor) en la forma que lee el editor de servicios.
  const jobErrors = jobs.map((_, index): PlannedServiceFieldErrors => {
    const error = errors.jobs?.[index] as
      | Record<keyof PlannedServiceFieldErrors, { message?: string } | undefined>
      | undefined
    return { name: error?.name?.message, duration: error?.duration?.message, description: error?.description?.message }
  })
  // Los datos temporales no tienen campo propio: su error se pinta junto al picker, que lleva `aria-invalid`.
  const vehicleError =
    errors.vehiclePlateText?.message ?? errors.vehicleBrandText?.message ?? errors.vehicleModelText?.message
  const customerError = errors.customerContactName?.message ?? errors.customerContactPhone?.message
  const vehicleErrorId = `${formId}-vehicle-error`
  const customerErrorId = `${formId}-customer-error`

  const openCreateVehicleFlow = async (initialValue: string) => {
    if (customerId) {
      setQuickCreate({ mode: 'vehicle', initialValue })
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

    setPendingVehicleInitialValue(initialValue)
    setQuickCreate({ mode: 'customer', initialValue: values.customerContactName ?? '' })
  }

  return (
    <Form {...form}>
      <form
        id={formId}
        noValidate
        className="grid gap-3 md:grid-cols-2"
        onSubmit={submit}
      >
        <TextFormField
          name="title"
          label={
            <>
              Título <span className="font-normal text-muted-foreground">(opcional)</span>
            </>
          }
          max={L.title}
          placeholder="p. ej. Cambio de embrague"
          description="Es lo que se ve en la tarjeta del Workflow. Si lo dejas vacío, se muestra la matrícula."
          className="md:col-span-2"
        />

        <div className="space-y-2">
          <p className="text-[13px] font-medium">Vehículo</p>
          <VehiclePicker
            searchMaxLength={L.vehiclePlateText}
            invalid={Boolean(vehicleError)}
            ariaDescribedBy={vehicleError ? vehicleErrorId : undefined}
            vehicles={filteredVehicles}
            vehicleId={vehicleId || null}
            temporaryPlate={values.vehiclePlateText ?? ''}
            temporaryBrand={values.vehicleBrandText ?? ''}
            temporaryModel={values.vehicleModelText ?? ''}
            onSelectVehicle={(id) => {
              setValues({ vehicleId: id ?? '' })
              if (!id) return
              const selected = allVehicles.find((vehicle) => vehicle.id === id)
              if (!selected) return
              const selectedCustomer = allCustomers.find((customer) => customer.id === selected.customerId)
              setValues({
                vehiclePlateText: '',
                vehicleBrandText: '',
                vehicleModelText: '',
                customerId: selected.customerId,
                customerContactName: '',
                customerContactPhone: '',
              })
              suggestSigner(selectedCustomer?.name ?? '')
            }}
            onTemporaryPlateChange={(value) => setValues({ vehiclePlateText: value })}
            onTemporaryBrandChange={(value) => setValues({ vehicleBrandText: value })}
            onTemporaryModelChange={(value) => setValues({ vehicleModelText: value })}
            onCreateNew={openCreateVehicleFlow}
          />
          {vehicleError ? (
            <p id={vehicleErrorId} className="text-xs text-destructive">
              {vehicleError}
            </p>
          ) : null}
        </div>

        <div className="space-y-2">
          <p className="text-[13px] font-medium">Cliente</p>
          <WorkOrderCustomerPicker
            invalid={Boolean(customerError)}
            ariaDescribedBy={customerError ? customerErrorId : undefined}
            customers={allCustomers}
            customerId={customerId || null}
            temporaryName={values.customerContactName ?? ''}
            temporaryPhone={values.customerContactPhone ?? ''}
            onSelectCustomer={(id) => {
              setValues({ customerId: id ?? '' })
              if (id) {
                const selectedCustomer = allCustomers.find((customer) => customer.id === id)
                setValues({ customerContactName: '', customerContactPhone: '' })
                suggestSigner(selectedCustomer?.name ?? '')
              } else {
                suggestSigner('')
              }
              if (vehicleId) {
                const selectedVehicle = allVehicles.find((vehicle) => vehicle.id === vehicleId)
                if (!id || selectedVehicle?.customerId !== id) setValues({ vehicleId: '' })
              }
            }}
            onTemporaryNameChange={(name) => {
              setValues({ customerContactName: name })
              suggestSigner(name)
            }}
            onTemporaryPhoneChange={(value) => setValues({ customerContactPhone: value })}
            onCreateNew={(search) => setQuickCreate({ mode: 'customer', initialValue: search })}
          />
          {customerError ? (
            <p id={customerErrorId} className="text-xs text-destructive">
              {customerError}
            </p>
          ) : null}
        </div>

        <FormField
          name="km"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Kilometraje</FormLabel>
              <FormControl>
                <Input {...field} type="number" min={0} placeholder="KM" />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <div className="space-y-1">
          <label className="text-[13px] font-medium">Nivel de combustible</label>
          <FuelLevelSelector
            value={values.fuelLevel ?? null}
            onChange={(level) => setValues({ fuelLevel: level })}
            disabled={isSaving}
          />
        </div>

        <div className="md:col-span-2">
          <PlannedServicesEditor
            formId={`${formId}-services`}
            rows={jobs}
            onRowsChange={setJobs}
            showValidationErrors={false}
            errors={jobErrors}
            onRowBlur={(index) => void form.trigger(`jobs.${index}.name`)}
            allowEmpty
            estimation={{ vehicleId: vehicleId || null }}
          />
        </div>

        <TextFormField
          name="notes"
          label="Notas"
          multiline
          rows={3}
          max={L.notes}
          placeholder="Observaciones de recepción"
          className="md:col-span-2"
        />

        <div className="space-y-3 md:col-span-2">
          <FormField
            name="signerName"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Nombre del firmante</FormLabel>
                <FormControl>
                  <Input
                    {...field}
                    maxLength={L.consentSignerName}
                    onChange={(event) => {
                      signerNameManuallyEdited.current = true
                      field.onChange(event)
                    }}
                    placeholder="Opcional, si firma una persona distinta al cliente"
                  />
                </FormControl>
                <div className="flex items-start gap-2 empty:hidden">
                  <FormMessage className="min-w-0 flex-1" />
                  <FormCharCount max={L.consentSignerName} className="ml-auto" />
                </div>
              </FormItem>
            )}
          />
          <SignaturePadField
            description="Opcional. Si no se firma ahora, la OT quedará con consentimiento pendiente."
            value={values.signatureImageDataUrl ?? null}
            onChange={setSignatureImage}
          />
        </div>

        {!hideSubmitButton ? (
          <Button type="submit" disabled={isSaving} className="md:col-span-2">
            {isSaving ? 'Guardando...' : 'Crear orden de trabajo'}
          </Button>
        ) : null}

        {!hideSubmitButton && serverMessage ? (
          <p role="alert" className="text-sm text-destructive md:col-span-2">
            {serverMessage}
          </p>
        ) : null}
      </form>

      <CreateWorkOrderQuickCreate
        quickCreate={quickCreate}
        customerId={customerId}
        customers={allCustomers}
        onClose={() => setQuickCreate(null)}
        onCancelCustomer={() => {
          setQuickCreate(null)
          setPendingVehicleInitialValue(null)
        }}
        onCustomerCreated={(customer) => {
          setCreatedCustomers((prev) => [customer, ...prev])
          setValues({ customerId: customer.id, vehicleId: '', customerContactName: '', customerContactPhone: '' })
          suggestSigner(customer.name)
          setQuickCreate(null)
          if (pendingVehicleInitialValue !== null) {
            const initialValue = pendingVehicleInitialValue
            setPendingVehicleInitialValue(null)
            setTimeout(() => setQuickCreate({ mode: 'vehicle', initialValue }), 0)
          }
        }}
        onVehicleCreated={(vehicle) => {
          setCreatedVehicles((prev) => [vehicle, ...prev])
          setValues({
            vehicleId: vehicle.id,
            customerId: vehicle.customerId,
            vehiclePlateText: '',
            vehicleBrandText: '',
            vehicleModelText: '',
            customerContactName: '',
            customerContactPhone: '',
          })
          const selectedCustomer = allCustomers.find((customer) => customer.id === vehicle.customerId)
          suggestSigner(selectedCustomer?.name ?? vehicle.customer?.name ?? '')
          setQuickCreate(null)
        }}
      />
    </Form>
  )
}
