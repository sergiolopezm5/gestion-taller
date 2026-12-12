import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Dispatch, SetStateAction } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm, useWatch } from 'react-hook-form'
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
import { createWorkOrderRequest } from '@/features/workOrders/api/work-orders-api'
import { FuelLevelSelector } from '@/features/workOrders/components/fuel-level-selector'
import { SignaturePadField } from '@/features/workOrders/components/signature-pad-field'
import { WorkOrderCustomerPicker } from '@/features/workOrders/components/work-order-entity-pickers'
import {
  CreateWorkOrderQuickCreate,
  type WorkOrderQuickCreateState,
} from '@/features/workOrders/components/create-work-order-quick-create'
import {
  createWorkOrderFormDefaults,
  createWorkOrderFormSchema,
  buildCreateWorkOrderPayload,
  mapCreateWorkOrderServerPath,
  type CreateWorkOrderFormValues,
} from '@/features/workOrders/model/create-work-order-schema'
import { WORK_ORDER_LIMITS as L } from '@/features/workOrders/model/limits'
import {
  PlannedServicesEditor,
  type PlannedServiceFieldErrors,
} from '@/features/workOrderServices/components/planned-services-editor'
import type { PlannedServiceDraft } from '@/features/workOrderServices/lib/planned-services'
import { focusFirstError } from '@/shared/forms/focus-first-error'
import { formSubmitHandler } from '@/shared/forms/submit'
import { applyServerErrors } from '@/shared/forms/server-errors'
import { useAppAlert } from '@/shared/ui/use-app-alert'

export function CreateWorkOrderForm({
  customers,
  vehicles,
  formId = 'create-work-order-form',
  hideSubmitButton = false,
  onSuccess,
  onSubmittingChange,
  onErrorMessageChange,
}: {
  customers: Customer[]
  vehicles: Vehicle[]
  formId?: string
  hideSubmitButton?: boolean
  onSuccess?: () => void
  onSubmittingChange?: (isSubmitting: boolean) => void
  onErrorMessageChange?: (message?: string) => void
}) {
  const queryClient = useQueryClient()
  const form = useForm<CreateWorkOrderFormValues>({
    resolver: zodResolver(createWorkOrderFormSchema),
    defaultValues: createWorkOrderFormDefaults(),
    mode: 'onTouched',
    shouldFocusError: false,
  })
  const { errors, isSubmitted } = form.formState
  const values = useWatch({ control: form.control }) as CreateWorkOrderFormValues
  const { customerId, vehicleId, jobs = [] } = values

  // Estado de interfaz (no son campos): contador para vaciar la firma, altas rápidas y aviso del servidor.
  const [signatureResetKey, setSignatureResetKey] = useState(0)
  const signerNameManuallyEdited = useRef(false)
  const [serverMessage, setServerMessage] = useState<string>()
  const [createdCustomers, setCreatedCustomers] = useState<Customer[]>([])
  const [createdVehicles, setCreatedVehicles] = useState<Vehicle[]>([])
  const [quickCreate, setQuickCreate] = useState<WorkOrderQuickCreateState>(null)
  const [pendingVehicleInitialValue, setPendingVehicleInitialValue] = useState<string | null>(null)
  const { confirm } = useAppAlert()

  /** Cambia valores del formulario sin pasar por un campo (pickers, altas rápidas). */
  const setValues = (patch: Partial<CreateWorkOrderFormValues>) => {
    for (const [name, value] of Object.entries(patch)) {
      form.setValue(name as keyof CreateWorkOrderFormValues, value as never, { shouldDirty: true })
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
    (dataUrl: string | null) => form.setValue('signatureImageDataUrl', dataUrl),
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

  const mutation = useMutation({
    mutationFn: createWorkOrderRequest,
    onSuccess: async () => {
      form.reset(createWorkOrderFormDefaults())
      signerNameManuallyEdited.current = false
      setPendingVehicleInitialValue(null)
      setSignatureResetKey((prev) => prev + 1)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['work-orders'] }),
        queryClient.invalidateQueries({ queryKey: ['workflow-board'] }),
      ])
      onSuccess?.()
    },
  })

  useEffect(() => {
    onSubmittingChange?.(mutation.isPending)
  }, [mutation.isPending, onSubmittingChange])

  const showServerMessage = (message?: string) => {
    setServerMessage(message)
    onErrorMessageChange?.(message)
  }

  const submit = formSubmitHandler(form, async (data) => {
    showServerMessage(undefined)
    try {
      await mutation.mutateAsync(buildCreateWorkOrderPayload(data))
    } catch (error) {
      showServerMessage(applyServerErrors(form, error, mapCreateWorkOrderServerPath))
      void focusFirstError(document.getElementById(formId))
    }
  })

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
        </div>

        <div className="space-y-2">
          <p className="text-[13px] font-medium">Cliente</p>
          <WorkOrderCustomerPicker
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
            disabled={mutation.isPending}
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
            resetKey={signatureResetKey}
            onChange={setSignatureImage}
          />
        </div>

        {!hideSubmitButton ? (
          <Button type="submit" disabled={mutation.isPending} className="md:col-span-2">
            {mutation.isPending ? 'Guardando...' : 'Crear orden de trabajo'}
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
