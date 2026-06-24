import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import type { Customer } from '@/features/customers/model/types'
import type { Vehicle } from '@/features/vehicles/model/types'
import { createWorkOrderRequest } from '@/features/workOrders/api/work-orders-api'
import { WorkOrderQuickCreateEntityDialog } from '@/features/workOrders/components/work-order-quick-create-entity-dialog'
import { SignaturePadField } from '@/features/workOrders/components/signature-pad-field'
import { buildConsentSignaturePayload } from '@/features/workOrders/lib/work-order-consent'
import { EntityPicker } from '@/shared/ui/entity-picker'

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
  const [km, setKm] = useState('')
  const [fuelLevel, setFuelLevel] = useState('')
  const [notes, setNotes] = useState('')
  const [signatureImageDataUrl, setSignatureImageDataUrl] = useState<string | null>(null)
  const [signerName, setSignerName] = useState('')
  const [signatureResetKey, setSignatureResetKey] = useState(0)
  const [createdCustomers, setCreatedCustomers] = useState<Customer[]>([])
  const [createdVehicles, setCreatedVehicles] = useState<Vehicle[]>([])
  const [quickCreate, setQuickCreate] = useState<
    | { mode: 'customer'; initialValue: string }
    | { mode: 'vehicle'; initialValue: string }
    | null
  >(null)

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

  const mutation = useMutation({
    mutationFn: createWorkOrderRequest,
    onSuccess: async () => {
      setCustomerId('')
      setVehicleId('')
      setKm('')
      setFuelLevel('')
      setNotes('')
      setSignatureImageDataUrl(null)
      setSignerName('')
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

          mutation.mutate({
            customerId: customerId || undefined,
            vehicleId: vehicleId || undefined,
            km: km ? Number(km) : undefined,
            fuelLevel: fuelLevel ? Number(fuelLevel) : undefined,
            notes: notes.trim() || undefined,
            consentSignature: buildConsentSignaturePayload(signatureImageDataUrl, signerName),
          })
        }}
      >
        <EntityPicker<Customer>
          label="Cliente"
          placeholder="Sin asignar por ahora"
          value={customerId || null}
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
            setCustomerId(id ?? '')
            setVehicleId('')
          }}
          searchPlaceholder="Buscar cliente..."
          clearOptionLabel="Sin asignar"
          createLabel={(search) => (search ? `Nuevo cliente "${search}"` : 'Nuevo cliente')}
          onCreateNew={(search) => setQuickCreate({ mode: 'customer', initialValue: search ?? '' })}
          autoFocusSearch
          inlineCreate
        />

        <div>
          <EntityPicker<Vehicle>
            label="Vehículo"
            placeholder="Sin asignar por ahora"
            value={vehicleId || null}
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
              setVehicleId(id ?? '')
              if (id) {
                const selected = allVehicles.find((vehicle) => vehicle.id === id)
                if (selected) setCustomerId(selected.customerId)
              }
            }}
            searchPlaceholder="Buscar vehículo..."
            clearOptionLabel="Sin asignar"
            createLabel={(search) => (search ? `Nuevo vehículo "${search}"` : 'Nuevo vehículo')}
            onCreateNew={(search) => setQuickCreate({ mode: 'vehicle', initialValue: search ?? '' })}
            autoFocusSearch
            inlineCreate
          />
          <p className="mt-1 text-xs text-muted-foreground">
            Puedes crear la OT sin cliente ni vehículo y completarlos después desde el detalle.
          </p>
        </div>

        <div className="space-y-1">
          <label className="text-sm font-medium">Kilometraje</label>
          <input
            type="number"
            min={0}
            value={km}
            onChange={(event) => setKm(event.target.value)}
            placeholder="KM"
            className="w-full rounded-md border px-3 py-2 text-sm"
          />
        </div>

        <div className="space-y-1">
          <label className="text-sm font-medium">Nivel de combustible</label>
          <input
            type="number"
            min={0}
            max={100}
            value={fuelLevel}
            onChange={(event) => setFuelLevel(event.target.value)}
            placeholder="0 - 100"
            className="w-full rounded-md border px-3 py-2 text-sm"
          />
        </div>

        <div className="space-y-1 md:col-span-2">
          <label className="text-sm font-medium">Notas</label>
          <input
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            placeholder="Observaciones de recepción"
            className="w-full rounded-md border px-3 py-2 text-sm"
          />
        </div>

        <div className="space-y-3 md:col-span-2">
          <div className="space-y-1">
            <label className="text-sm font-medium">Nombre del firmante</label>
            <input
              value={signerName}
              onChange={(event) => setSignerName(event.target.value)}
              placeholder="Opcional, si firma una persona distinta al cliente"
              className="w-full rounded-md border px-3 py-2 text-sm"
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
          onOpenChange={(open) => { if (!open) setQuickCreate(null) }}
          onCustomerCreated={(customer) => {
            setCreatedCustomers((prev) => [customer, ...prev])
            setCustomerId(customer.id)
            setVehicleId('')
            setQuickCreate(null)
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
            setQuickCreate(null)
          }}
        />
      ) : null}
    </>
  )
}
