import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { VehiclePicker } from '@/features/vehicles/components/vehicle-picker'
import { Input } from '@/components/ui/input'
import type { Customer } from '@/features/customers/model/types'
import type { Vehicle } from '@/features/vehicles/model/types'
import { createWorkOrderRequest } from '@/features/workOrders/api/work-orders-api'
import { FuelLevelSelector } from '@/features/workOrders/components/fuel-level-selector'
import { WorkOrderQuickCreateEntityDialog } from '@/features/workOrders/components/work-order-quick-create-entity-dialog'
import {
  WorkOrderCustomerPicker,
} from '@/features/workOrders/components/work-order-entity-pickers'
import { SignaturePadField } from '@/features/workOrders/components/signature-pad-field'
import { buildConsentSignaturePayload } from '@/features/workOrders/lib/work-order-consent'
import { PlannedServicesEditor } from '@/features/workOrderServices/components/planned-services-editor'
import {
  hasPlannedServiceValidationErrors,
  normalizePlannedServices,
  validatePlannedServices,
} from '@/features/workOrderServices/lib/planned-services'
import type { PlannedServiceDraft } from '@/features/workOrderServices/lib/planned-services'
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

  const [customerId, setCustomerId] = useState('')
  const [vehicleId, setVehicleId] = useState('')
  const [customerContactName, setCustomerContactName] = useState('')
  const [customerContactPhone, setCustomerContactPhone] = useState('')
  const [vehiclePlateText, setVehiclePlateText] = useState('')
  const [vehicleBrandText, setVehicleBrandText] = useState('')
  const [vehicleModelText, setVehicleModelText] = useState('')
  const [km, setKm] = useState('')
  const [fuelLevel, setFuelLevel] = useState<number | null>(null)
  const [title, setTitle] = useState('')
  const [notes, setNotes] = useState('')
  const [services, setServices] = useState<PlannedServiceDraft[]>([])
  const [hasAttemptedSubmit, setHasAttemptedSubmit] = useState(false)
  const [signatureImageDataUrl, setSignatureImageDataUrl] = useState<string | null>(null)
  const [signerName, setSignerName] = useState('')
  const [signerNameManuallyEdited, setSignerNameManuallyEdited] = useState(false)
  const [signatureResetKey, setSignatureResetKey] = useState(0)
  const [createdCustomers, setCreatedCustomers] = useState<Customer[]>([])
  const [createdVehicles, setCreatedVehicles] = useState<Vehicle[]>([])
  const [quickCreate, setQuickCreate] = useState<
    | { mode: 'customer'; initialValue: string }
    | { mode: 'vehicle'; initialValue: string }
    | null
  >(null)
  const [pendingVehicleInitialValue, setPendingVehicleInitialValue] = useState<string | null>(null)
  const { confirm } = useAppAlert()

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
  const serviceValidationErrors = useMemo(
    () => validatePlannedServices(services),
    [services],
  )
  const hasServiceValidationErrors = useMemo(
    () => hasPlannedServiceValidationErrors(serviceValidationErrors),
    [serviceValidationErrors],
  )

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
    setQuickCreate({ mode: 'customer', initialValue: customerContactName })
  }

  const mutation = useMutation({
    mutationFn: createWorkOrderRequest,
    onSuccess: async () => {
      setCustomerId('')
      setVehicleId('')
      setCustomerContactName('')
      setCustomerContactPhone('')
      setVehiclePlateText('')
      setVehicleBrandText('')
      setVehicleModelText('')
      setKm('')
      setFuelLevel(null)
      setTitle('')
      setNotes('')
      setServices([])
      setHasAttemptedSubmit(false)
      setSignatureImageDataUrl(null)
      setSignerName('')
      setSignerNameManuallyEdited(false)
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

  useEffect(() => {
    onErrorMessageChange?.(mutation.error?.message)
  }, [mutation.error, onErrorMessageChange])

  return (
    <>
      <form
        id={formId}
        className="grid gap-3 md:grid-cols-2"
        onSubmit={(event) => {
          event.preventDefault()
          setHasAttemptedSubmit(true)
          if (hasServiceValidationErrors) return

          const normalizedServices = normalizePlannedServices(services)

          mutation.mutate({
            title: title.trim() || undefined,
            customerId: customerId || undefined,
            vehicleId: vehicleId || undefined,
            customerContactName: customerId ? undefined : customerContactName.trim() || undefined,
            customerContactPhone: customerId ? undefined : customerContactPhone.trim() || undefined,
            vehiclePlateText: vehicleId ? undefined : vehiclePlateText.trim() || undefined,
            vehicleBrandText: vehicleId ? undefined : vehicleBrandText.trim() || undefined,
            vehicleModelText: vehicleId ? undefined : vehicleModelText.trim() || undefined,
            km: km ? Number(km) : undefined,
            fuelLevel: fuelLevel ?? undefined,
            notes: notes.trim() || undefined,
            services:
              normalizedServices.length > 0
                ? normalizedServices.map((service) => ({
                    name: service.name,
                    description: service.description,
                    estimatedMinutes: service.durationMinutes,
                  }))
                : undefined,
            consentSignature: buildConsentSignaturePayload(signatureImageDataUrl, signerName),
          })
        }}
      >
        <div className="space-y-1 md:col-span-2">
          <label htmlFor="create-work-order-title" className="text-[13px] font-medium">
            Título <span className="font-normal text-muted-foreground">(opcional)</span>
          </label>
          <Input
            id="create-work-order-title"
            value={title}
            maxLength={120}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="p. ej. Cambio de embrague"
          />
          <p className="text-xs text-muted-foreground">Es lo que se ve en la tarjeta del Workflow. Si lo dejas vacío, se muestra la matrícula.</p>
        </div>

        <div className="space-y-2">
          <p className="text-[13px] font-medium">Vehículo</p>
          <VehiclePicker
            vehicles={filteredVehicles}
            vehicleId={vehicleId || null}
            temporaryPlate={vehiclePlateText}
            temporaryBrand={vehicleBrandText}
            temporaryModel={vehicleModelText}
            onSelectVehicle={(id) => {
              setVehicleId(id ?? '')
              if (!id) return
              const selected = allVehicles.find((vehicle) => vehicle.id === id)
              if (!selected) return
              const selectedCustomer = allCustomers.find(
                (customer) => customer.id === selected.customerId,
              )
              setVehiclePlateText('')
              setVehicleBrandText('')
              setVehicleModelText('')
              setCustomerId(selected.customerId)
              setCustomerContactName('')
              setCustomerContactPhone('')
              if (!signerNameManuallyEdited) {
                setSignerName(selectedCustomer?.name ?? '')
              }
            }}
            onTemporaryPlateChange={setVehiclePlateText}
            onTemporaryBrandChange={setVehicleBrandText}
            onTemporaryModelChange={setVehicleModelText}
            onCreateNew={openCreateVehicleFlow}
          />
        </div>

        <div className="space-y-2">
          <p className="text-[13px] font-medium">Cliente</p>
          <WorkOrderCustomerPicker
            customers={allCustomers}
            customerId={customerId || null}
            temporaryName={customerContactName}
            temporaryPhone={customerContactPhone}
            onSelectCustomer={(id) => {
              setCustomerId(id ?? '')
              if (id) {
                const selectedCustomer = allCustomers.find((customer) => customer.id === id)
                setCustomerContactName('')
                setCustomerContactPhone('')
                if (!signerNameManuallyEdited) {
                  setSignerName(selectedCustomer?.name ?? '')
                }
              } else if (!signerNameManuallyEdited) {
                setSignerName('')
              }
              if (vehicleId) {
                const selectedVehicle = allVehicles.find((vehicle) => vehicle.id === vehicleId)
                if (!id || selectedVehicle?.customerId !== id) {
                  setVehicleId('')
                }
              }
            }}
            onTemporaryNameChange={(name) => {
              setCustomerContactName(name)
              if (!signerNameManuallyEdited) setSignerName(name)
            }}
            onTemporaryPhoneChange={setCustomerContactPhone}
            onCreateNew={(search) => setQuickCreate({ mode: 'customer', initialValue: search })}
          />
        </div>

        <div className="space-y-1">
          <label className="text-[13px] font-medium">Kilometraje</label>
          <input
            type="number"
            min={0}
            value={km}
            onChange={(event) => setKm(event.target.value)}
            placeholder="KM"
            className="min-h-11 w-full rounded-control border px-3 py-2 text-base focus-visible:outline-none focus-visible:shadow-focus lg:min-h-[30px] lg:text-sm"
          />
        </div>

        <div className="space-y-1">
          <label className="text-[13px] font-medium">Nivel de combustible</label>
          <FuelLevelSelector
            value={fuelLevel}
            onChange={setFuelLevel}
            disabled={mutation.isPending}
          />
        </div>

        <div className="md:col-span-2">
          <PlannedServicesEditor
            formId={`${formId}-services`}
            rows={services}
            onRowsChange={setServices}
            showValidationErrors={hasAttemptedSubmit}
            allowEmpty
            estimation={{ vehicleId: vehicleId || null }}
          />
        </div>

        <div className="space-y-1 md:col-span-2">
          <label className="text-[13px] font-medium">Notas</label>
          <input
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            placeholder="Observaciones de recepción"
            className="min-h-20 w-full rounded-control border px-3 py-2 text-base focus-visible:outline-none focus-visible:shadow-focus lg:text-sm"
          />
        </div>

        <div className="space-y-3 md:col-span-2">
          <div className="space-y-1">
            <label className="text-[13px] font-medium">Nombre del firmante</label>
            <input
              value={signerName}
              onChange={(event) => {
                setSignerName(event.target.value)
                setSignerNameManuallyEdited(true)
              }}
              placeholder="Opcional, si firma una persona distinta al cliente"
              className="min-h-11 w-full rounded-control border px-3 py-2 text-base focus-visible:outline-none focus-visible:shadow-focus lg:min-h-[30px] lg:text-sm"
            />
          </div>
          <SignaturePadField
            description="Opcional. Si no se firma ahora, la OT quedará con consentimiento pendiente."
            resetKey={signatureResetKey}
            onChange={setSignatureImageDataUrl}
          />
        </div>

        {!hideSubmitButton ? (
          <Button type="submit" disabled={mutation.isPending} className="md:col-span-2">
            {mutation.isPending ? 'Guardando...' : 'Crear orden de trabajo'}
          </Button>
        ) : null}

        {!hideSubmitButton && mutation.error ? (
          <p className="text-sm text-destructive md:col-span-2">{mutation.error.message}</p>
        ) : null}
      </form>

      {quickCreate?.mode === 'customer' ? (
        <WorkOrderQuickCreateEntityDialog
          mode="customer"
          open
          initialValue={quickCreate.initialValue}
          onOpenChange={(open) => {
            if (!open) {
              setQuickCreate(null)
              setPendingVehicleInitialValue(null)
            }
          }}
          onCustomerCreated={(customer) => {
            setCreatedCustomers((prev) => [customer, ...prev])
            setCustomerId(customer.id)
            setVehicleId('')
            setCustomerContactName('')
            setCustomerContactPhone('')
            if (!signerNameManuallyEdited) setSignerName(customer.name)
            setQuickCreate(null)
            if (pendingVehicleInitialValue !== null) {
              const initialValue = pendingVehicleInitialValue
              setPendingVehicleInitialValue(null)
              setTimeout(() => setQuickCreate({ mode: 'vehicle', initialValue }), 0)
            }
          }}
        />
      ) : null}

      {quickCreate?.mode === 'vehicle' ? (
        <WorkOrderQuickCreateEntityDialog
          mode="vehicle"
          open
          initialValue={quickCreate.initialValue}
          customerId={customerId}
          customers={allCustomers}
          onOpenChange={(open) => { if (!open) setQuickCreate(null) }}
          onVehicleCreated={(vehicle) => {
            setCreatedVehicles((prev) => [vehicle, ...prev])
            setVehicleId(vehicle.id)
            setCustomerId(vehicle.customerId)
            setVehiclePlateText('')
            setVehicleBrandText('')
            setVehicleModelText('')
            setCustomerContactName('')
            setCustomerContactPhone('')
            if (!signerNameManuallyEdited) {
              const selectedCustomer = allCustomers.find(
                (customer) => customer.id === vehicle.customerId,
              )
              setSignerName(selectedCustomer?.name ?? vehicle.customer?.name ?? '')
            }
            setQuickCreate(null)
          }}
        />
      ) : null}
    </>
  )
}
