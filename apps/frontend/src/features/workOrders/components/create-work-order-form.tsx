import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import type { Customer } from '@/features/customers/model/types'
import type { Vehicle } from '@/features/vehicles/model/types'
import { createWorkOrderRequest } from '@/features/workOrders/api/work-orders-api'
import { queryKeys } from '@/shared/api/query-keys'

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
  const [consentGiven, setConsentGiven] = useState(false)

  const filteredVehicles = useMemo(
    () => (customerId ? vehicles.filter((vehicle) => vehicle.customerId === customerId) : vehicles),
    [customerId, vehicles],
  )

  const mutation = useMutation({
    mutationFn: createWorkOrderRequest,
    onSuccess: async () => {
      setCustomerId('')
      setVehicleId('')
      setKm('')
      setFuelLevel('')
      setNotes('')
      setConsentGiven(false)
      await queryClient.invalidateQueries({ queryKey: queryKeys.workOrders() })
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
          consentGiven,
        })
      }}
    >
      <div className="space-y-1">
        <label className="text-sm font-medium">Cliente</label>
        <select
          value={customerId}
          onChange={(event) => {
            setCustomerId(event.target.value)
            setVehicleId('')
          }}
          className="w-full rounded-md border bg-background px-3 py-2 text-sm"
        >
          <option value="">Sin asignar por ahora</option>
          {customers.map((customer) => (
            <option key={customer.id} value={customer.id}>
              {customer.name}
            </option>
          ))}
        </select>
      </div>

      <div className="space-y-1">
        <label className="text-sm font-medium">Vehículo</label>
        <select
          value={vehicleId}
          onChange={(event) => {
            const nextVehicleId = event.target.value
            setVehicleId(nextVehicleId)

            if (!nextVehicleId) return

            const selectedVehicle = vehicles.find((vehicle) => vehicle.id === nextVehicleId)
            if (selectedVehicle) {
              setCustomerId(selectedVehicle.customerId)
            }
          }}
          className="w-full rounded-md border bg-background px-3 py-2 text-sm disabled:opacity-70"
        >
          <option value="">Sin asignar por ahora</option>
          {filteredVehicles.map((vehicle) => (
            <option key={vehicle.id} value={vehicle.id}>
              {vehicle.plate}
            </option>
          ))}
        </select>
        <p className="text-xs text-muted-foreground">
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

      <label className="flex items-center gap-2 rounded-md border bg-background px-3 py-2 text-sm md:col-span-2">
        <input
          type="checkbox"
          checked={consentGiven}
          onChange={(event) => setConsentGiven(event.target.checked)}
        />
        Consentimiento de trabajo aceptado
      </label>

      {!hideSubmitButton ? (
        <Button type="submit" disabled={mutation.isPending} className="md:col-span-2">
          {mutation.isPending ? 'Guardando...' : 'Crear orden de trabajo'}
        </Button>
      ) : null}

      {!hideSubmitButton && mutation.error ? (
        <p className="text-sm text-destructive md:col-span-2">{mutation.error.message}</p>
      ) : null}
    </form>
  )
}
