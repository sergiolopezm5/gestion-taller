import { useEffect, useMemo, useState } from 'react'
import { FormModal } from '@/shared/ui/form-modal'
import { EntityPicker } from '@/shared/ui/entity-picker'
import type { Appointment, ConvertAppointmentToWorkOrderDto } from '@/features/appointments/model/types'
import type { WorkOrderPriority } from '@/features/workOrders/model/types'
import {
  WORK_ORDER_PRIORITY_LABELS,
  WORK_ORDER_PRIORITY_ORDER,
} from '@/features/workOrders/model/status'
import { fromDateTimeLocalValue } from '@/shared/lib/date-time'
import type { Customer } from '@/features/customers/model/types'
import type { Vehicle } from '@/features/vehicles/model/types'
import { FuelLevelSelector } from '@/features/workOrders/components/fuel-level-selector'
import { SignaturePadField } from '@/features/workOrders/components/signature-pad-field'
import { buildConsentSignaturePayload } from '@/features/workOrders/lib/work-order-consent'

export function ReceiveVehicleDialog({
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
  const [title, setTitle] = useState('')
  const [customerId, setCustomerId] = useState('')
  const [vehicleId, setVehicleId] = useState('')
  const [km, setKm] = useState('')
  const [fuelLevel, setFuelLevel] = useState<number | null>(null)
  const [notes, setNotes] = useState('')
  const [promisedLocal, setPromisedLocal] = useState('')
  const [priority, setPriority] = useState<WorkOrderPriority>('NORMAL')
  const [signerName, setSignerName] = useState('')
  const [signatureImageDataUrl, setSignatureImageDataUrl] = useState<string | null>(null)
  const [signatureResetKey, setSignatureResetKey] = useState(0)

  useEffect(() => {
    if (!open || !appointment) return
    // El diálogo sigue montado entre citas: se reinicia el borrador al abrirlo.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setTitle(appointment.title ?? '')
    setCustomerId(appointment.customerId ?? '')
    setVehicleId(appointment.vehicleId ?? '')
    setKm('')
    setFuelLevel(null)
    setNotes('')
    setPromisedLocal('')
    setPriority('NORMAL')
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
      maxWidthClassName="max-w-3xl"
    >
      <form
        id={formId}
        className="grid gap-4 md:grid-cols-2"
        onSubmit={(event) => {
          event.preventDefault()
          const isContinuation = Boolean(appointment.workOrderId)
          onSubmit({
            ...(isContinuation ? {} : { title: title.trim() || null }),
            customerId: customerId || null,
            vehicleId: vehicleId || null,
            km: km ? Number(km) : null,
            fuelLevel,
            notes: notes.trim() || null,
            consentSignature: buildConsentSignaturePayload(signatureImageDataUrl, signerName),
            priority,
            promisedAt: promisedLocal ? fromDateTimeLocalValue(promisedLocal) : null,
          })
        }}
      >
        {!appointment.workOrderId ? (
          <div className="space-y-1 md:col-span-2">
            <label className="text-sm font-medium" htmlFor="receive-title">Título de la orden</label>
            <input
              id="receive-title"
              value={title}
              maxLength={120}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="p. ej. Cambio de embrague"
              className="w-full rounded-control border bg-background px-3 py-2 text-sm"
            />
            <p className="text-xs text-muted-foreground">Es lo que se ve en la tarjeta del Workflow. Si lo dejas vacío, se muestra la matrícula.</p>
          </div>
        ) : null}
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
          placeholder={
            [
              appointment.vehiclePlateText,
              [appointment.vehicleBrandText, appointment.vehicleModelText].filter(Boolean).join(' '),
            ]
              .filter(Boolean)
              .join(' · ') || 'Sin vehículo enlazado'
          }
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
          <label className="text-sm font-medium" htmlFor="receive-promised">Entrega prometida al cliente</label>
          <input
            id="receive-promised"
            type="datetime-local"
            value={promisedLocal}
            onChange={(event) => setPromisedLocal(event.target.value)}
            className="w-full rounded-control border bg-background px-3 py-2 text-sm"
          />
        </div>
        <div className="space-y-1">
          <label className="text-sm font-medium" htmlFor="receive-priority">Prioridad</label>
          <select
            id="receive-priority"
            value={priority}
            onChange={(event) => setPriority(event.target.value as WorkOrderPriority)}
            className="w-full rounded-control border bg-background px-3 py-2 text-sm"
          >
            {WORK_ORDER_PRIORITY_ORDER.map((value) => (
              <option key={value} value={value}>{WORK_ORDER_PRIORITY_LABELS[value]}</option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <label className="text-sm font-medium">Kilometraje</label>
          <input
            type="number"
            min={0}
            value={km}
            onChange={(event) => setKm(event.target.value)}
            placeholder="KM"
            className="w-full rounded-control border bg-background px-3 py-2 text-sm"
          />
        </div>

        <div className="space-y-1">
          <label className="text-sm font-medium">Nivel de combustible</label>
          <FuelLevelSelector
            value={fuelLevel}
            onChange={setFuelLevel}
            disabled={isSubmitting}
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
              className="w-full rounded-control border bg-background px-3 py-2 text-sm"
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
