import { useEffect, useMemo, useState } from 'react'
import { CalendarClock, Car, ClipboardList, Phone, User } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/select'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { FormModal } from '@/shared/ui/form-modal'
import { AppointmentCustomerPicker } from '@/features/appointments/components/appointment-customer-picker'
import { AppointmentVehiclePicker } from '@/features/appointments/components/appointment-vehicle-picker'
import { CreateCustomerForm } from '@/features/customers/components/create-customer-form'
import { CreateVehicleForm } from '@/features/vehicles/components/create-vehicle-form'
import type {
  Appointment,
  AppointmentStatus,
  CreateAppointmentDto,
  UpdateAppointmentDto,
} from '@/features/appointments/model/types'
import type { Customer } from '@/features/customers/model/types'
import type { Vehicle } from '@/features/vehicles/model/types'

type AppointmentFormPayload = CreateAppointmentDto | UpdateAppointmentDto

function toDatetimeLocalInput(value: string) {
  const date = new Date(value)
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  const hh = String(date.getHours()).padStart(2, '0')
  const mm = String(date.getMinutes()).padStart(2, '0')
  return `${y}-${m}-${d}T${hh}:${mm}`
}

function toIsoFromLocalInput(value: string) {
  return new Date(value).toISOString()
}

function addHourLocalInput(value: string) {
  const d = new Date(value)
  d.setHours(d.getHours() + 1)
  return toDatetimeLocalInput(d.toISOString())
}

const statusOptions: AppointmentStatus[] = [
  'SCHEDULED',
  'CONFIRMED',
  'COMPLETED',
  'CANCELLED',
  'NO_SHOW',
]

function mergeUniqueById<T extends { id: string }>(base: T[], extra: T[]) {
  const map = new Map<string, T>()
  for (const item of base) map.set(item.id, item)
  for (const item of extra) map.set(item.id, item)
  return Array.from(map.values())
}

function formatDurationLabel(startAtLocal: string, endAtLocal: string) {
  if (!startAtLocal || !endAtLocal) return 'Duración: -'
  const start = new Date(startAtLocal)
  const end = new Date(endAtLocal)
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return 'Duración: -'
  const minutes = Math.floor((end.getTime() - start.getTime()) / 60000)
  if (minutes <= 0) return 'Duración: -'
  const hours = Math.floor(minutes / 60)
  const rem = minutes % 60
  if (hours && rem) return `Duración: ${hours}h ${rem}min`
  if (hours) return `Duración: ${hours}h`
  return `Duración: ${minutes}min`
}

export function AppointmentForm({
  formId,
  mode,
  initialAppointment,
  defaultStartLocal,
  defaultEndLocal,
  customers,
  vehicles,
  hideSubmitButton,
  isSubmitting,
  onSubmit,
  onDelete,
  onConvertToWorkOrder,
  isConvertingToWorkOrder,
  onOpenWorkOrder,
}: {
  formId: string
  mode: 'create' | 'edit'
  initialAppointment?: Appointment
  defaultStartLocal?: string
  defaultEndLocal?: string
  customers: Customer[]
  vehicles: Vehicle[]
  hideSubmitButton?: boolean
  isSubmitting?: boolean
  onSubmit: (payload: AppointmentFormPayload) => void
  onDelete?: () => void
  onConvertToWorkOrder?: () => void
  isConvertingToWorkOrder?: boolean
  onOpenWorkOrder?: (workOrderId: string) => void
}) {
  const [title, setTitle] = useState('')
  const [startAtLocal, setStartAtLocal] = useState(defaultStartLocal ?? '')
  const [endAtLocal, setEndAtLocal] = useState(defaultEndLocal ?? '')
  const [customerId, setCustomerId] = useState('')
  const [vehicleId, setVehicleId] = useState('')
  const [customerContactName, setCustomerContactName] = useState('')
  const [customerContactPhone, setCustomerContactPhone] = useState('')
  const [vehiclePlateText, setVehiclePlateText] = useState('')
  const [notes, setNotes] = useState('')
  const [status, setStatus] = useState<AppointmentStatus>('SCHEDULED')

  const [createdCustomers, setCreatedCustomers] = useState<Customer[]>([])
  const [createdVehicles, setCreatedVehicles] = useState<Vehicle[]>([])
  const [createCustomerModalOpen, setCreateCustomerModalOpen] = useState(false)
  const [createVehicleModalOpen, setCreateVehicleModalOpen] = useState(false)
  const [vehicleFlowPromptOpen, setVehicleFlowPromptOpen] = useState(false)
  const [openVehicleAfterCustomerCreate, setOpenVehicleAfterCustomerCreate] = useState(false)
  const [createCustomerSubmitting, setCreateCustomerSubmitting] = useState(false)
  const [createVehicleSubmitting, setCreateVehicleSubmitting] = useState(false)
  const [createCustomerError, setCreateCustomerError] = useState<string>()
  const [createVehicleError, setCreateVehicleError] = useState<string>()

  useEffect(() => {
    if (mode === 'edit' && initialAppointment) {
      setTitle(initialAppointment.title)
      setStartAtLocal(toDatetimeLocalInput(initialAppointment.startAt))
      setEndAtLocal(toDatetimeLocalInput(initialAppointment.endAt))
      setCustomerId(initialAppointment.customerId ?? '')
      setVehicleId(initialAppointment.vehicleId ?? '')
      setCustomerContactName(initialAppointment.customerContactName ?? '')
      setCustomerContactPhone(initialAppointment.customerContactPhone ?? '')
      setVehiclePlateText(initialAppointment.vehiclePlateText ?? '')
      setNotes(initialAppointment.notes ?? '')
      setStatus(initialAppointment.status)
      return
    }

    if (mode === 'create') {
      setTitle('')
      setStartAtLocal(defaultStartLocal ?? '')
      setEndAtLocal(defaultEndLocal ?? '')
      setCustomerId('')
      setVehicleId('')
      setCustomerContactName('')
      setCustomerContactPhone('')
      setVehiclePlateText('')
      setNotes('')
      setStatus('SCHEDULED')
    }
  }, [mode, initialAppointment, defaultStartLocal, defaultEndLocal])

  const allCustomers = useMemo(
    () => mergeUniqueById(customers, createdCustomers),
    [customers, createdCustomers],
  )
  const allVehicles = useMemo(() => mergeUniqueById(vehicles, createdVehicles), [vehicles, createdVehicles])

  const filteredVehicles = useMemo(
    () => (customerId ? allVehicles.filter((vehicle) => vehicle.customerId === customerId) : allVehicles),
    [allVehicles, customerId],
  )

  const linkedWorkOrderId = initialAppointment?.workOrderId ?? null

  const validationError = useMemo(() => {
    if (!title.trim()) return 'Debes indicar un título.'
    if (!startAtLocal || !endAtLocal) return 'Debes indicar inicio y fin.'

    const start = new Date(startAtLocal)
    const end = new Date(endAtLocal)
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
      return 'Fecha/hora inválida.'
    }
    if (start.getTime() >= end.getTime()) return 'La hora fin debe ser posterior al inicio.'

    if (!vehicleId && !vehiclePlateText.trim()) {
      return 'Si no seleccionas un vehículo, debes indicar al menos la matrícula.'
    }

    return null
  }, [title, startAtLocal, endAtLocal, vehicleId, vehiclePlateText])

  const durationLabel = useMemo(
    () => formatDurationLabel(startAtLocal, endAtLocal),
    [startAtLocal, endAtLocal],
  )

  const handleCustomerSelect = (nextCustomerId: string | null) => {
    setCustomerId(nextCustomerId ?? '')
    if (nextCustomerId) {
      setCustomerContactName('')
      setCustomerContactPhone('')
    }
    if (vehicleId) {
      const selectedVehicle = allVehicles.find((vehicle) => vehicle.id === vehicleId)
      if (selectedVehicle && selectedVehicle.customerId !== nextCustomerId) {
        setVehicleId('')
      }
    }
  }

  const handleVehicleSelect = (nextVehicleId: string | null) => {
    setVehicleId(nextVehicleId ?? '')
    if (!nextVehicleId) return
    const selected = allVehicles.find((vehicle) => vehicle.id === nextVehicleId)
    if (selected) {
      setVehiclePlateText(selected.plate)
      if (customerId && selected.customerId !== customerId) {
        setCustomerId(selected.customerId)
      }
    }
  }

  const openCreateVehicleFlow = () => {
    setCreateVehicleError(undefined)
    if (!customerId) {
      setVehicleFlowPromptOpen(true)
      return
    }
    setCreateVehicleModalOpen(true)
  }

  return (
    <>
      <form
        id={formId}
        className="space-y-5"
        onSubmit={(event) => {
          event.preventDefault()
          if (validationError) return

          const noCustomerAndNoContact =
            !customerId && !customerContactName.trim() && !customerContactPhone.trim()
          if (noCustomerAndNoContact) {
            const shouldContinue = window.confirm(
              'Recomendamos añadir nombre o teléfono para identificar la cita. ¿Quieres continuar de todos modos?',
            )
            if (!shouldContinue) return
          }

          const payloadBase = {
            title: title.trim(),
            startAt: toIsoFromLocalInput(startAtLocal),
            endAt: toIsoFromLocalInput(endAtLocal),
            customerId: customerId || null,
            vehicleId: vehicleId || null,
            customerContactName: customerContactName.trim() || null,
            customerContactPhone: customerContactPhone.trim() || null,
            vehiclePlateText: vehiclePlateText.trim().toUpperCase() || null,
            notes: notes.trim() || null,
            status,
          }

          onSubmit(payloadBase)
        }}
      >
        <section className="space-y-4 rounded-lg border bg-background p-4">
          <div className="grid gap-4 lg:grid-cols-[1fr_220px]">
            <div className="space-y-2">
              <Label htmlFor={`${formId}-title`} className="flex items-center gap-2">
                <ClipboardList className="h-4 w-4 text-muted-foreground" />
                Título de la cita
              </Label>
              <Input
                id={`${formId}-title`}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ej. Revisión pre ITV / Ruidos al frenar"
                className="h-11 text-base"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor={`${formId}-status`}>Estado</Label>
              <Select
                id={`${formId}-status`}
                value={status}
                onChange={(e) => setStatus(e.target.value as AppointmentStatus)}
                className="h-11"
              >
                {statusOptions.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div className="rounded-md border bg-muted/20 p-3">
            <div className="mb-3 flex items-center gap-2 text-sm font-medium">
              <CalendarClock className="h-4 w-4 text-muted-foreground" />
              Horario
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor={`${formId}-startAt`}>Inicio</Label>
                <Input
                  id={`${formId}-startAt`}
                  type="datetime-local"
                  value={startAtLocal}
                  onChange={(e) => {
                    const next = e.target.value
                    setStartAtLocal(next)
                    if (!endAtLocal && next) setEndAtLocal(addHourLocalInput(next))
                  }}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor={`${formId}-endAt`}>Fin</Label>
                <Input
                  id={`${formId}-endAt`}
                  type="datetime-local"
                  value={endAtLocal}
                  onChange={(e) => setEndAtLocal(e.target.value)}
                />
              </div>
            </div>

            <p className="mt-3 text-xs text-muted-foreground">{durationLabel}</p>
          </div>
        </section>

        <section className="space-y-4 rounded-lg border bg-background p-4">
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <User className="h-4 w-4" />
                Cliente
              </div>
              <AppointmentCustomerPicker
                customers={allCustomers}
                customerId={customerId}
                temporaryName={customerContactName}
                temporaryPhone={customerContactPhone}
                onSelectCustomer={handleCustomerSelect}
                onTemporaryNameChange={setCustomerContactName}
                onTemporaryPhoneChange={setCustomerContactPhone}
                onCreateNew={() => {
                  setCreateCustomerError(undefined)
                  setCreateCustomerModalOpen(true)
                }}
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Car className="h-4 w-4" />
                Vehículo
              </div>
              <AppointmentVehiclePicker
                vehicles={filteredVehicles}
                vehicleId={vehicleId}
                temporaryPlate={vehiclePlateText}
                onSelectVehicle={handleVehicleSelect}
                onTemporaryPlateChange={setVehiclePlateText}
                onCreateNew={openCreateVehicleFlow}
              />
            </div>
          </div>
        </section>

        <section className="space-y-3 rounded-lg border bg-background p-4">
          <Label htmlFor={`${formId}-notes`} className="flex items-center gap-2">
            <Phone className="h-4 w-4 text-muted-foreground" />
            Descripción / notas del cliente
          </Label>
          <textarea
            id={`${formId}-notes`}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="min-h-28 w-full rounded-md border bg-background px-3 py-2 text-sm"
            placeholder="Describe el problema reportado por el cliente..."
          />
        </section>

        {mode === 'edit' ? (
          <section className="space-y-3 rounded-lg border bg-background p-4">
            <Label className="text-sm font-medium">Orden de trabajo vinculada</Label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input
                readOnly
                value={linkedWorkOrderId ? `OT ${linkedWorkOrderId}` : ''}
                placeholder="Sin OT vinculada"
                className="font-mono text-xs sm:text-sm"
              />
              {linkedWorkOrderId ? (
                <Button
                  type="button"
                  variant="outline"
                  className="sm:w-auto"
                  onClick={() => onOpenWorkOrder?.(linkedWorkOrderId)}
                >
                  Abrir OT
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  disabled={Boolean(isSubmitting || isConvertingToWorkOrder || !onConvertToWorkOrder)}
                  onClick={onConvertToWorkOrder}
                >
                  {isConvertingToWorkOrder ? 'Convirtiendo...' : 'Convertir a OT'}
                </Button>
              )}
            </div>
          </section>
        ) : null}

        {validationError ? <p className="text-sm text-destructive">{validationError}</p> : null}

        <div className="flex flex-col-reverse justify-between gap-3 sm:flex-row sm:items-center">
          {mode === 'edit' && onDelete ? (
            <Button type="button" variant="destructive" onClick={onDelete} disabled={isSubmitting}>
              Eliminar cita
            </Button>
          ) : (
            <div />
          )}

          {!hideSubmitButton ? (
            <Button type="submit" disabled={Boolean(isSubmitting || validationError)}>
              {isSubmitting ? 'Guardando...' : mode === 'create' ? 'Crear cita' : 'Guardar cambios'}
            </Button>
          ) : null}
        </div>
      </form>

      <FormModal
        open={createCustomerModalOpen}
        onOpenChange={(open) => {
          setCreateCustomerModalOpen(open)
          if (!open) {
            setCreateCustomerError(undefined)
            setCreateCustomerSubmitting(false)
            setOpenVehicleAfterCustomerCreate(false)
          }
        }}
        title="Nuevo cliente"
        formId={`${formId}-quick-create-customer`}
        submitLabel="Crear cliente"
        isSubmitting={createCustomerSubmitting}
        errorMessage={createCustomerError}
        maxWidthClassName="max-w-xl"
      >
        <CreateCustomerForm
          formId={`${formId}-quick-create-customer`}
          hideSubmitButton
          onSubmittingChange={setCreateCustomerSubmitting}
          onErrorMessageChange={setCreateCustomerError}
          onSuccess={(createdCustomer) => {
            if (!createdCustomer) return
            setCreatedCustomers((prev) =>
              prev.some((item) => item.id === createdCustomer.id) ? prev : [...prev, createdCustomer],
            )
            setCustomerId(createdCustomer.id)
            setCustomerContactName('')
            setCustomerContactPhone('')
            setCreateCustomerModalOpen(false)
            setCreateCustomerError(undefined)
            if (openVehicleAfterCustomerCreate) {
              setOpenVehicleAfterCustomerCreate(false)
              setTimeout(() => setCreateVehicleModalOpen(true), 0)
            }
          }}
        />
      </FormModal>

      <FormModal
        open={createVehicleModalOpen}
        onOpenChange={(open) => {
          setCreateVehicleModalOpen(open)
          if (!open) {
            setCreateVehicleError(undefined)
            setCreateVehicleSubmitting(false)
          }
        }}
        title="Nuevo vehículo"
        formId={`${formId}-quick-create-vehicle`}
        submitLabel="Crear vehículo"
        isSubmitting={createVehicleSubmitting}
        errorMessage={createVehicleError}
        maxWidthClassName="max-w-xl"
      >
        <CreateVehicleForm
          customers={allCustomers}
          formId={`${formId}-quick-create-vehicle`}
          hideSubmitButton
          initialCustomerId={customerId || undefined}
          lockCustomer={Boolean(customerId)}
          onSubmittingChange={setCreateVehicleSubmitting}
          onErrorMessageChange={setCreateVehicleError}
          onSuccess={(createdVehicle) => {
            if (!createdVehicle) return
            setCreatedVehicles((prev) =>
              prev.some((item) => item.id === createdVehicle.id) ? prev : [...prev, createdVehicle],
            )
            setVehicleId(createdVehicle.id)
            setVehiclePlateText(createdVehicle.plate)
            if (!customerId) {
              setCustomerId(createdVehicle.customerId)
            }
            setCreateVehicleModalOpen(false)
            setCreateVehicleError(undefined)
          }}
        />
      </FormModal>

      <Dialog open={vehicleFlowPromptOpen} onOpenChange={setVehicleFlowPromptOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Crear vehículo nuevo</DialogTitle>
            <DialogDescription>
              Para crear un vehículo real necesitas un cliente asociado. Puedes crear un cliente rápido ahora
              y luego continuar con el vehículo.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="justify-between">
            <Button type="button" variant="outline" onClick={() => setVehicleFlowPromptOpen(false)}>
              Cancelar
            </Button>
            <Button
              type="button"
              onClick={() => {
                setVehicleFlowPromptOpen(false)
                setOpenVehicleAfterCustomerCreate(true)
                setCreateCustomerError(undefined)
                setCreateCustomerModalOpen(true)
              }}
            >
              Crear cliente rápido
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
