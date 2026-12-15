import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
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
import { Select } from '@/components/ui/select'
import type { Customer } from '@/features/customers/model/types'
import { WorkOrderQuickCreateEntityDialog } from '@/features/workOrders/components/work-order-quick-create-entity-dialog'
import { FormEntityPicker } from '@/shared/ui/form-entity-picker'
import {
  createVehicleRequest,
  lookupVehiclePlateRequest,
  updateVehicleRequest,
} from '@/features/vehicles/api/vehicles-api'
import { VEHICLE_LIMITS as L } from '@/features/vehicles/model/limits'
import type { FuelType, Vehicle } from '@/features/vehicles/model/types'
import {
  vehicleFormDefaults,
  vehicleFormPayload,
  vehicleFormSchema,
  type VehicleFormValues,
} from '@/features/vehicles/model/vehicle-form-schema'
import { getSettingsRequest } from '@/features/settings/api/settings-api'
import { queryKeys } from '@/shared/api/query-keys'
import { focusFirstError } from '@/shared/forms/focus-first-error'
import { applyServerErrors } from '@/shared/forms/server-errors'
import { formSubmitHandler } from '@/shared/forms/submit'

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <p className="col-span-full text-xs font-semibold uppercase tracking-wider text-muted-foreground">
      {children}
    </p>
  )
}

const FUEL_LABELS: Record<FuelType, string> = {
  GASOLINE: 'Gasolina',
  DIESEL: 'Diésel',
  ELECTRIC: 'Eléctrico',
  HYBRID: 'Híbrido',
  LPG: 'GLP / Gas',
  OTHER: 'Otro',
}

export function CreateVehicleForm({
  customers,
  formId = 'create-vehicle-form',
  hideSubmitButton = false,
  initialData,
  initialCustomerId,
  initialPlate,
  initialBrand,
  initialModel,
  lockCustomer = false,
  onSuccess,
  onSubmittingChange,
  onErrorMessageChange,
}: {
  customers: Customer[]
  formId?: string
  hideSubmitButton?: boolean
  initialData?: Vehicle
  initialCustomerId?: string
  initialPlate?: string
  /** Marca y modelo sugeridos en un alta rápida (p. ej. los del vehículo temporal de la cita). */
  initialBrand?: string
  initialModel?: string
  lockCustomer?: boolean
  onSuccess?: (vehicle?: Vehicle) => void
  onSubmittingChange?: (isSubmitting: boolean) => void
  /** Error del servidor que no cae en ningún campo (banner del modal); `undefined` lo limpia. */
  onErrorMessageChange?: (message?: string) => void
}) {
  const queryClient = useQueryClient()
  const isEditMode = !!initialData
  const [serverMessage, setServerMessage] = useState<string>()

  const schema = useMemo(() => vehicleFormSchema(!isEditMode), [isEditMode])
  const form = useForm<VehicleFormValues>({
    resolver: zodResolver(schema),
    defaultValues: vehicleFormDefaults({ initialData, initialCustomerId, initialPlate, initialBrand, initialModel }),
    mode: 'onTouched',
    shouldFocusError: false,
  })
  const plate = useWatch({ control: form.control, name: 'plate' })

  const [isLookingUp, setIsLookingUp] = useState(false)
  const [lookupStatus, setLookupStatus] = useState<'idle' | 'found' | 'not_found'>('idle')
  const [createdCustomers, setCreatedCustomers] = useState<Customer[]>([])
  const [quickCreateCustomer, setQuickCreateCustomer] = useState<string | null>(null)

  const allCustomers = useMemo(
    () => [...customers, ...createdCustomers.filter((c) => !customers.some((x) => x.id === c.id))],
    [customers, createdCustomers],
  )

  // Settings cacheados — staleTime 20s, no genera llamada extra si ya están en caché
  const { data: settings } = useQuery({
    queryKey: queryKeys.settings,
    queryFn: getSettingsRequest,
    staleTime: 20_000,
  })

  const showLookupButton =
    !isEditMode &&
    !!settings?.plateLookupAllowed &&
    !!settings?.plateLookupEnabled

  useEffect(() => {
    // El alta rápida puede mandar otro cliente o matrícula sugeridos con el modal montado.
    if (!isEditMode) form.setValue('customerId', initialCustomerId ?? '')
  }, [form, initialCustomerId, isEditMode])

  useEffect(() => {
    if (!isEditMode) form.setValue('plate', initialPlate ?? '')
  }, [form, initialPlate, isEditMode])

  useEffect(() => {
    if (isEditMode) return
    if (initialBrand !== undefined) form.setValue('brand', initialBrand)
    if (initialModel !== undefined) form.setValue('model', initialModel)
  }, [form, initialBrand, initialModel, isEditMode])

  const handleLookup = async () => {
    const currentPlate = form.getValues('plate')
    if (!currentPlate || currentPlate.length < L.plateMin || isLookingUp) return
    setIsLookingUp(true)
    setLookupStatus('idle')
    try {
      const data = await lookupVehiclePlateRequest(currentPlate)
      if (data && typeof data === 'object' && Object.keys(data).length > 0) {
        const fill = (name: keyof VehicleFormValues, value: unknown) => {
          if (!form.getValues(name) && value) form.setValue(name, String(value), { shouldDirty: true })
        }
        fill('brand', data.brand)
        fill('model', data.model)
        fill('year', data.year)
        fill('color', data.color)
        fill('vin', data.vin)
        fill('engineCc', data.engineCc)
        fill('engineType', data.engineType)
        fill('fuelType', data.fuelType)
        setLookupStatus('found')
      } else {
        setLookupStatus('not_found')
      }
    } catch {
      setLookupStatus('not_found')
    } finally {
      setIsLookingUp(false)
    }
  }

  const createMutation = useMutation({
    mutationFn: createVehicleRequest,
    onSuccess: async (result) => {
      await queryClient.invalidateQueries({ queryKey: ['vehicles'] })
      onSuccess?.(result)
    },
  })

  const updateMutation = useMutation({
    mutationFn: (payload: Parameters<typeof updateVehicleRequest>[1]) =>
      updateVehicleRequest(initialData!.id, payload),
    onSuccess: async (result) => {
      await queryClient.invalidateQueries({ queryKey: ['vehicles'] })
      if (initialData) {
        await queryClient.invalidateQueries({
          queryKey: queryKeys.vehicleDetail(initialData.id),
        })
      }
      onSuccess?.(result)
    },
  })

  const mutation = isEditMode ? updateMutation : createMutation

  useEffect(() => {
    onSubmittingChange?.(mutation.isPending)
  }, [mutation.isPending, onSubmittingChange])

  const showServerMessage = (message?: string) => {
    setServerMessage(message)
    onErrorMessageChange?.(message)
  }

  const submit = formSubmitHandler(form, async (values) => {
    showServerMessage(undefined)
    const payload = vehicleFormPayload(values)
    try {
      if (isEditMode) await updateMutation.mutateAsync(payload)
      else await createMutation.mutateAsync({ customerId: values.customerId, ...payload })
    } catch (error) {
      showServerMessage(applyServerErrors(form, error))
      void focusFirstError(document.getElementById(formId))
    }
  })

  return (
    <>
    <Form {...form}>
    <form id={formId} noValidate className="grid gap-3 md:grid-cols-2" onSubmit={submit}>
      {!isEditMode ? (
        <>
          <SectionTitle>Propietario</SectionTitle>
          <FormField
            name="customerId"
            render={({ field }) => (
              <FormItem className="md:col-span-2">
                <FormEntityPicker<Customer>
                  label="Cliente"
                  placeholder="Seleccionar cliente"
                  value={field.value || null}
                  items={allCustomers}
                  getItemId={(c) => c.id}
                  getItemLabel={(c) => c.name}
                  getItemSearchText={(c) => [c.name, c.phone ?? '', c.email ?? ''].join(' ')}
                  renderItem={(c) => (
                    <div className="min-w-0">
                      <div className="truncate font-medium">{c.name}</div>
                      <div className="truncate text-xs text-muted-foreground">
                        {c.phone || c.email || 'Sin teléfono/email'}
                      </div>
                    </div>
                  )}
                  onSelect={(id) => field.onChange(id ?? '')}
                  searchPlaceholder="Buscar cliente..."
                  disabled={lockCustomer}
                  createLabel={(search) => (search ? `Nuevo cliente "${search}"` : 'Nuevo cliente')}
                  onCreateNew={(search) => setQuickCreateCustomer(search ?? '')}
                  createDisabled={lockCustomer}
                  autoFocusSearch
                  inlineCreate
                />
                <FormMessage />
              </FormItem>
            )}
          />
        </>
      ) : null}

      <SectionTitle>Identificación del vehículo</SectionTitle>

      {/* Matrícula ocupa toda la fila cuando hay botón de consulta */}
      <FormField
        name="plate"
        render={({ field }) => (
          <FormItem className={showLookupButton ? 'md:col-span-2' : ''}>
            <FormLabel required>Matrícula</FormLabel>
            <div className="flex gap-2">
              <FormControl>
                <Input
                  name={field.name}
                  ref={field.ref}
                  value={field.value}
                  onChange={(e) => {
                    field.onChange(e.target.value.toUpperCase())
                    setLookupStatus('idle')
                  }}
                  onBlur={field.onBlur}
                  maxLength={L.plate}
                  placeholder="1234ABC"
                  className="flex-1"
                />
              </FormControl>
              {showLookupButton ? (
                <Button
                  type="button"
                  variant="outline"
                  disabled={plate.length < L.plateMin || isLookingUp}
                  onClick={handleLookup}
                  className="shrink-0"
                >
                  {isLookingUp ? 'Consultando...' : 'Consultar DGT'}
                </Button>
              ) : null}
            </div>
            <div className="flex items-start gap-2 empty:hidden">
              <FormMessage className="min-w-0 flex-1" />
              <FormCharCount max={L.plate} className="ml-auto" />
            </div>
            {lookupStatus === 'found' && (
              <p className="text-xs text-success mt-1">✓ Datos obtenidos correctamente</p>
            )}
            {lookupStatus === 'not_found' && (
              <p className="text-xs text-muted-foreground mt-1">Sin datos para esta matrícula — rellena manualmente</p>
            )}
          </FormItem>
        )}
      />

      <TextFormField name="vin" label="Bastidor (VIN)" max={L.vin} placeholder="Número de bastidor" />
      <TextFormField name="brand" label="Marca" max={L.brand} placeholder="Marca" />
      <TextFormField name="model" label="Modelo" max={L.model} placeholder="Modelo" />
      <TextFormField name="year" label="Año" type="number" inputMode="numeric" placeholder="2020" />
      <TextFormField name="color" label="Color" max={L.color} placeholder="Blanco, negro..." />

      <SectionTitle>Motor</SectionTitle>

      <FormField
        name="fuelType"
        render={({ field }) => (
          <FormItem>
            <FormLabel>Combustible</FormLabel>
            <FormControl>
              <Select {...field}>
                <option value="">Seleccionar</option>
                {(Object.keys(FUEL_LABELS) as FuelType[]).map((ft) => (
                  <option key={ft} value={ft}>
                    {FUEL_LABELS[ft]}
                  </option>
                ))}
              </Select>
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />

      <TextFormField name="engineCc" label="Cilindrada (cc)" type="number" inputMode="numeric" placeholder="1600" />
      <TextFormField
        name="engineType"
        label="Tipo/Clave motor"
        max={L.engineType}
        placeholder="Ej: N47D20C, 1.6 TDI, D4D..."
        className="md:col-span-2"
      />

      <SectionTitle>Documentación</SectionTitle>

      <TextFormField name="itvExpiryDate" label="ITV — Fecha vencimiento" type="date" />
      <TextFormField name="insuranceExpiryDate" label="Seguro — Fecha vencimiento" type="date" />

      <SectionTitle>Estado</SectionTitle>

      <TextFormField name="currentKm" label="Km actuales" type="number" inputMode="numeric" placeholder="50000" />

      <TextFormField
        name="notes"
        label="Observaciones"
        multiline
        rows={3}
        max={L.notes}
        placeholder="Notas internas sobre el vehículo..."
        inputClassName="resize-none"
        className="md:col-span-2"
      />

      {!hideSubmitButton ? (
        <Button type="submit" disabled={mutation.isPending} className="md:col-span-2">
          {mutation.isPending
            ? 'Guardando...'
            : isEditMode
              ? 'Guardar cambios'
              : 'Crear vehículo'}
        </Button>
      ) : null}

      {!hideSubmitButton && serverMessage ? (
        <p role="alert" className="text-sm text-destructive md:col-span-2">{serverMessage}</p>
      ) : null}
    </form>
    </Form>

      {quickCreateCustomer !== null ? (
        <WorkOrderQuickCreateEntityDialog
          mode="customer"
          open
          initialValue={quickCreateCustomer}
          onOpenChange={(open) => { if (!open) setQuickCreateCustomer(null) }}
          onCustomerCreated={(customer) => {
            setCreatedCustomers((prev) => [customer, ...prev])
            form.setValue('customerId', customer.id, { shouldDirty: true, shouldValidate: true })
            setQuickCreateCustomer(null)
          }}
        />
      ) : null}
    </>
  )
}
