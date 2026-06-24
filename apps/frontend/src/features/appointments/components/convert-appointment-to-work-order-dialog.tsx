import { useEffect, useMemo, useState } from 'react'
import { FormModal } from '@/shared/ui/form-modal'
import { EntityPicker } from '@/shared/ui/entity-picker'
import type { Appointment, ConvertAppointmentToWorkOrderDto } from '@/features/appointments/model/types'
import type { Customer } from '@/features/customers/model/types'
import type { Vehicle } from '@/features/vehicles/model/types'
import { SignaturePadField } from '@/features/workOrders/components/signature-pad-field'
import { buildConsentSignaturePayload } from '@/features/workOrders/lib/work-order-consent'

export function ConvertAppointmentToWorkOrderDialog({
  open,
  appointment,
  customers,
  vehicles,
  isSubmitting,
  errorMessage,
  onOpenChange,
  onSubmit,
}: {
  open: boolean
  appointment?: Appointment
  customers: Customer[]
  vehicles: Vehicle[]
  isSubmitting?: boolean
  errorMessage?: string
  onOpenChange: (open: boolean) => void
  onSubmit: (payload: ConvertAppointmentToWorkOrderDto) => void
}) {
  const formId = 'convert-appointment-to-work-order-form'
  const [customerId, setCustomerId] = useState('')
  const [vehicleId, setVehicleId] = useState('')
  const [km, setKm] = useState('')
  const [fuelLevel, setFuelLevel] = useState('')
  const [notes, setNotes] = useState('')
  const [signerName, setSignerName] = useState('')
  const [signatureImageDataUrl, setSignatureImageDataUrl] = useState<string | null>(null)
  const [signatureResetKey, setSignatureResetKey] = useState(0)

  useEffect(() => {
    if (!open || !appointment) return
    setCustomerId(appointment.customerId ?? '')
    setVehicleId(appointment.vehicleId ?? '')
    setKm('')
    setFuelLevel('')
    setNotes('')
    setSignerName(appointment.customer?.name ?? appointment.customerContactName ?? '')
    setSignatureImageDataUrl(null)
    setSignatureResetKey((prev) => prev + 1)
  }, [appointment, open])

  const filteredVehicles = useMemo(
    () => (customerId ? vehicles.filter((vehicle) => vehicle.customerId === customerId) : vehicles),
    [customerId, vehicles],
  )

  if (!appointment) return null

  return (
    <FormModal
      open={open}
      onOpenChange={onOpenChange}
      title="Convertir cita en OT"
      description="Completa los datos de recepción. La firma es opcional y puede recogerse más tarde."
      formId={formId}
      submitLabel="Convertir a OT"
      isSubmitting={isSubmitting}
      errorMessage={errorMessage}
      maxWidthClassName="max-w-3xl"
    >
      <form
        id={formId}
        className="grid gap-4 md:grid-cols-2"
        onSubmit={(event) => {
          event.preventDefault()
          onSubmit({
            customerId: customerId || null,
            vehicleId: vehicleId || null,
            km: km ? Number(km) : null,
            fuelLevel: fuelLevel ? Number(fuelLevel) : null,
            notes: notes.trim() || null,
            consentSignature: buildConsentSignaturePayload(signatureImageDataUrl, signerName),
          })
        }}
      >
        <EntityPicker<Customer>
          label="Cliente"
          placeholder={appointment.customerContactName ?? 'Sin cliente enlazado'}
          value={customerId || null}
          items={customers}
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
            const selectedVehicle = vehicles.find((vehicle) => vehicle.id === vehicleId)
            if (selectedVehicle && selectedVehicle.customerId !== id) setVehicleId('')
          }}
          searchPlaceholder="Buscar cliente..."
          clearOptionLabel="Sin asignar"
        />

        <EntityPicker<Vehicle>
          label="Vehículo"
          placeholder={appointment.vehiclePlateText ?? 'Sin vehículo enlazado'}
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
            const selected = vehicles.find((vehicle) => vehicle.id === id)
            if (selected) setCustomerId(selected.customerId)
          }}
          searchPlaceholder="Buscar vehículo..."
          clearOptionLabel="Sin asignar"
        />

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
          <label className="text-sm font-medium">Notas de recepción</label>
          <textarea
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            placeholder="Observaciones adicionales al convertir la cita..."
            className="min-h-20 w-full rounded-md border px-3 py-2 text-sm"
          />
        </div>

        <div className="space-y-3 md:col-span-2">
          <div className="space-y-1">
            <label className="text-sm font-medium">Nombre del firmante</label>
            <input
              value={signerName}
              onChange={(event) => setSignerName(event.target.value)}
              placeholder="Opcional"
              className="w-full rounded-md border px-3 py-2 text-sm"
            />
          </div>
          <SignaturePadField
            description="Opcional. Si no se firma ahora, la OT quedará con consentimiento pendiente."
            resetKey={signatureResetKey}
            onChange={setSignatureImageDataUrl}
          />
        </div>
      </form>
    </FormModal>
  )
}
