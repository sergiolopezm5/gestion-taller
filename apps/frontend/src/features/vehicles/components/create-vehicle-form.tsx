import { useMemo, useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import type { Customer } from '@/features/customers/model/types'
import { WorkOrderQuickCreateEntityDialog } from '@/features/workOrders/components/work-order-quick-create-entity-dialog'
import { EntityPicker } from '@/shared/ui/entity-picker'
import {
  createVehicleRequest,
  lookupVehiclePlateRequest,
  updateVehicleRequest,
} from '@/features/vehicles/api/vehicles-api'
import type { FuelType, Vehicle } from '@/features/vehicles/model/types'
import { getSettingsRequest } from '@/features/settings/api/settings-api'
import { queryKeys } from '@/shared/api/query-keys'

const INPUT_CLS = 'min-h-11 w-full rounded-control border bg-background px-3 py-2 text-base focus-visible:outline-none focus-visible:shadow-focus lg:min-h-[30px] lg:text-sm'

function FormField({
  label,
  children,
  className,
}: {
  label: string
  children: React.ReactNode
  className?: string
}) {
  return (
    <div className={`space-y-1 ${className ?? ''}`}>
      <label className="text-[13px] font-medium">{label}</label>
      {children}
    </div>
  )
}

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
  lockCustomer?: boolean
  onSuccess?: (vehicle?: Vehicle) => void
  onSubmittingChange?: (isSubmitting: boolean) => void
  onErrorMessageChange?: (message?: string) => void
}) {
  const queryClient = useQueryClient()
  const isEditMode = !!initialData

  const [customerId, setCustomerId] = useState(
    initialData?.customerId ?? initialCustomerId ?? '',
  )
  const [plate, setPlate] = useState(initialData?.plate ?? initialPlate ?? '')
  const [brand, setBrand] = useState(initialData?.brand ?? '')
  const [model, setModel] = useState(initialData?.model ?? '')
  const [vin, setVin] = useState(initialData?.vin ?? '')
  const [year, setYear] = useState(initialData?.year ? String(initialData.year) : '')
  const [color, setColor] = useState(initialData?.color ?? '')
  const [fuelType, setFuelType] = useState<FuelType | ''>(initialData?.fuelType ?? '')
  const [engineCc, setEngineCc] = useState(initialData?.engineCc ? String(initialData.engineCc) : '')
  const [engineType, setEngineType] = useState(initialData?.engineType ?? '')
  const [notes, setNotes] = useState(initialData?.notes ?? '')
  const [itvExpiryDate, setItvExpiryDate] = useState(
    initialData?.itvExpiryDate ? initialData.itvExpiryDate.slice(0, 10) : '',
  )
  const [insuranceExpiryDate, setInsuranceExpiryDate] = useState(
    initialData?.insuranceExpiryDate ? initialData.insuranceExpiryDate.slice(0, 10) : '',
  )
  const [currentKm, setCurrentKm] = useState(
    initialData?.currentKm != null ? String(initialData.currentKm) : '',
  )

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
    if (!isEditMode) setCustomerId(initialCustomerId ?? '')
  }, [initialCustomerId, isEditMode])

  useEffect(() => {
    if (!isEditMode) setPlate(initialPlate ?? '')
  }, [initialPlate, isEditMode])

  const handleLookup = async () => {
    if (!plate || plate.length < 4 || isLookingUp) return
    setIsLookingUp(true)
    setLookupStatus('idle')
    try {
      const data = await lookupVehiclePlateRequest(plate)
      if (data && typeof data === 'object' && Object.keys(data).length > 0) {
        if (!brand && data.brand)       setBrand(String(data.brand))
        if (!model && data.model)       setModel(String(data.model))
        if (!year && data.year)         setYear(String(data.year))
        if (!color && data.color)       setColor(String(data.color))
        if (!vin && data.vin)           setVin(String(data.vin))
        if (!engineCc && data.engineCc) setEngineCc(String(data.engineCc))
        if (!engineType && data.engineType) setEngineType(String(data.engineType))
        if (!fuelType && data.fuelType) setFuelType(data.fuelType as FuelType)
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

  useEffect(() => {
    onErrorMessageChange?.(mutation.error?.message)
  }, [mutation.error, onErrorMessageChange])

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault()
    const payload = {
      plate,
      brand: brand || undefined,
      model: model || undefined,
      vin: vin || undefined,
      year: year ? Number(year) : undefined,
      color: color || undefined,
      fuelType: fuelType || undefined,
      engineCc: engineCc ? Number(engineCc) : undefined,
      engineType: engineType || undefined,
      notes: notes || undefined,
      itvExpiryDate: itvExpiryDate || undefined,
      insuranceExpiryDate: insuranceExpiryDate || undefined,
      currentKm: currentKm ? Number(currentKm) : undefined,
    }
    if (isEditMode) {
      updateMutation.mutate(payload)
    } else {
      createMutation.mutate({ customerId, ...payload })
    }
  }

  return (
    <>
    <form id={formId} className="grid gap-3 md:grid-cols-2" onSubmit={handleSubmit}>
      {!isEditMode ? (
        <>
          <SectionTitle>Propietario</SectionTitle>
          <div className="md:col-span-2">
            <EntityPicker<Customer>
              label="Cliente"
              placeholder="Seleccionar cliente"
              value={customerId || null}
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
              onSelect={(id) => setCustomerId(id ?? '')}
              searchPlaceholder="Buscar cliente..."
              disabled={lockCustomer}
              createLabel={(search) => (search ? `Nuevo cliente "${search}"` : 'Nuevo cliente')}
              onCreateNew={(search) => setQuickCreateCustomer(search ?? '')}
              createDisabled={lockCustomer}
              autoFocusSearch
              inlineCreate
            />
          </div>
        </>
      ) : null}

      <SectionTitle>Identificación del vehículo</SectionTitle>

      {/* Matrícula ocupa toda la fila cuando hay botón de consulta */}
      <FormField label="Matrícula" className={showLookupButton ? 'md:col-span-2' : ''}>
        <div className="flex gap-2">
          <input
            required
            minLength={4}
            value={plate}
            onChange={(e) => {
              setPlate(e.target.value.toUpperCase())
              setLookupStatus('idle')
            }}
            placeholder="1234ABC"
            className={`${INPUT_CLS} flex-1`}
          />
          {showLookupButton ? (
            <button
              type="button"
              disabled={plate.length < 4 || isLookingUp}
              onClick={handleLookup}
              className="shrink-0 rounded-md border bg-background px-3 py-2 text-sm font-medium transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isLookingUp ? 'Consultando...' : 'Consultar DGT'}
            </button>
          ) : null}
        </div>
        {lookupStatus === 'found' && (
          <p className="text-xs text-emerald-600 mt-1">✓ Datos obtenidos correctamente</p>
        )}
        {lookupStatus === 'not_found' && (
          <p className="text-xs text-muted-foreground mt-1">Sin datos para esta matrícula — rellena manualmente</p>
        )}
      </FormField>

      <FormField label="Bastidor (VIN)">
        <input
          value={vin}
          onChange={(e) => setVin(e.target.value)}
          placeholder="Número de bastidor"
          className={INPUT_CLS}
        />
      </FormField>

      <FormField label="Marca">
        <input
          value={brand}
          onChange={(e) => setBrand(e.target.value)}
          placeholder="Marca"
          className={INPUT_CLS}
        />
      </FormField>

      <FormField label="Modelo">
        <input
          value={model}
          onChange={(e) => setModel(e.target.value)}
          placeholder="Modelo"
          className={INPUT_CLS}
        />
      </FormField>

      <FormField label="Año">
        <input
          type="number"
          min={1886}
          max={new Date().getFullYear() + 1}
          value={year}
          onChange={(e) => setYear(e.target.value)}
          placeholder="2020"
          className={INPUT_CLS}
        />
      </FormField>

      <FormField label="Color">
        <input
          value={color}
          onChange={(e) => setColor(e.target.value)}
          placeholder="Blanco, negro..."
          className={INPUT_CLS}
        />
      </FormField>

      <SectionTitle>Motor</SectionTitle>

      <FormField label="Combustible">
        <select
          value={fuelType}
          onChange={(e) => setFuelType(e.target.value as FuelType | '')}
          className={INPUT_CLS}
        >
          <option value="">Seleccionar</option>
          {(Object.keys(FUEL_LABELS) as FuelType[]).map((ft) => (
            <option key={ft} value={ft}>
              {FUEL_LABELS[ft]}
            </option>
          ))}
        </select>
      </FormField>

      <FormField label="Cilindrada (cc)">
        <input
          type="number"
          min={1}
          value={engineCc}
          onChange={(e) => setEngineCc(e.target.value)}
          placeholder="1600"
          className={INPUT_CLS}
        />
      </FormField>

      <FormField label="Tipo/Clave motor" className="md:col-span-2">
        <input
          value={engineType}
          onChange={(e) => setEngineType(e.target.value)}
          placeholder="Ej: N47D20C, 1.6 TDI, D4D..."
          className={INPUT_CLS}
        />
      </FormField>

      <SectionTitle>Documentación</SectionTitle>

      <FormField label="ITV — Fecha vencimiento">
        <input
          type="date"
          value={itvExpiryDate}
          onChange={(e) => setItvExpiryDate(e.target.value)}
          className={INPUT_CLS}
        />
      </FormField>

      <FormField label="Seguro — Fecha vencimiento">
        <input
          type="date"
          value={insuranceExpiryDate}
          onChange={(e) => setInsuranceExpiryDate(e.target.value)}
          className={INPUT_CLS}
        />
      </FormField>

      <SectionTitle>Estado</SectionTitle>

      <FormField label="Km actuales">
        <input
          type="number"
          min={0}
          value={currentKm}
          onChange={(e) => setCurrentKm(e.target.value)}
          placeholder="50000"
          className={INPUT_CLS}
        />
      </FormField>

      <FormField label="Observaciones" className="md:col-span-2">
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Notas internas sobre el vehículo..."
          rows={3}
          className={`${INPUT_CLS} resize-none`}
        />
      </FormField>

      {!hideSubmitButton ? (
        <Button type="submit" disabled={mutation.isPending} className="md:col-span-2">
          {mutation.isPending
            ? 'Guardando...'
            : isEditMode
              ? 'Guardar cambios'
              : 'Crear vehículo'}
        </Button>
      ) : null}

      {!hideSubmitButton && mutation.error ? (
        <p className="text-sm text-destructive md:col-span-2">{mutation.error.message}</p>
      ) : null}
    </form>

      {quickCreateCustomer !== null ? (
        <WorkOrderQuickCreateEntityDialog
          mode="customer"
          open
          initialValue={quickCreateCustomer}
          onOpenChange={(open) => { if (!open) setQuickCreateCustomer(null) }}
          onCustomerCreated={(customer) => {
            setCreatedCustomers((prev) => [customer, ...prev])
            setCustomerId(customer.id)
            setQuickCreateCustomer(null)
          }}
        />
      ) : null}
    </>
  )
}
