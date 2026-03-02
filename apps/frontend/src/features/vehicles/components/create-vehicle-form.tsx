import { useEffect, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import type { Customer } from '@/features/customers/model/types'
import { createVehicleRequest } from '@/features/vehicles/api/vehicles-api'
import type { Vehicle } from '@/features/vehicles/model/types'
import { queryKeys } from '@/shared/api/query-keys'

export function CreateVehicleForm({
  customers,
  formId = 'create-vehicle-form',
  hideSubmitButton = false,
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
  initialCustomerId?: string
  initialPlate?: string
  lockCustomer?: boolean
  onSuccess?: (vehicle?: Vehicle) => void
  onSubmittingChange?: (isSubmitting: boolean) => void
  onErrorMessageChange?: (message?: string) => void
}) {
  const queryClient = useQueryClient()

  const [customerId, setCustomerId] = useState(initialCustomerId ?? '')
  const [plate, setPlate] = useState(initialPlate ?? '')
  const [brand, setBrand] = useState('')
  const [model, setModel] = useState('')
  const [vin, setVin] = useState('')

  const mutation = useMutation({
    mutationFn: createVehicleRequest,
    onSuccess: async (createdVehicle) => {
      setCustomerId(initialCustomerId ?? '')
      setPlate(initialPlate ?? '')
      setBrand('')
      setModel('')
      setVin('')
      await queryClient.invalidateQueries({ queryKey: queryKeys.vehicles() })
      onSuccess?.(createdVehicle)
    },
  })

  useEffect(() => {
    setCustomerId(initialCustomerId ?? '')
  }, [initialCustomerId])

  useEffect(() => {
    setPlate(initialPlate ?? '')
  }, [initialPlate])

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
          customerId,
          plate,
          brand: brand || undefined,
          model: model || undefined,
          vin: vin || undefined,
        })
      }}
    >
      <div className="space-y-1 md:col-span-2">
        <label className="text-sm font-medium">Cliente</label>
        <select
          required
          value={customerId}
          onChange={(event) => setCustomerId(event.target.value)}
          disabled={lockCustomer}
          className="w-full rounded-md border bg-background px-3 py-2 text-sm"
        >
          <option value="">Seleccionar cliente</option>
          {customers.map((customer) => (
            <option key={customer.id} value={customer.id}>
              {customer.name}
            </option>
          ))}
        </select>
      </div>

      <div className="space-y-1">
        <label className="text-sm font-medium">Matrícula</label>
        <input
          required
          minLength={4}
          value={plate}
          onChange={(event) => setPlate(event.target.value)}
          placeholder="1234ABC"
          className="w-full rounded-md border px-3 py-2 text-sm"
        />
      </div>

      <div className="space-y-1">
        <label className="text-sm font-medium">VIN</label>
        <input
          value={vin}
          onChange={(event) => setVin(event.target.value)}
          placeholder="Número de bastidor"
          className="w-full rounded-md border px-3 py-2 text-sm"
        />
      </div>

      <div className="space-y-1">
        <label className="text-sm font-medium">Marca</label>
        <input
          value={brand}
          onChange={(event) => setBrand(event.target.value)}
          placeholder="Marca"
          className="w-full rounded-md border px-3 py-2 text-sm"
        />
      </div>

      <div className="space-y-1">
        <label className="text-sm font-medium">Modelo</label>
        <input
          value={model}
          onChange={(event) => setModel(event.target.value)}
          placeholder="Modelo"
          className="w-full rounded-md border px-3 py-2 text-sm"
        />
      </div>

      {!hideSubmitButton ? (
        <Button type="submit" disabled={mutation.isPending} className="md:col-span-2">
          {mutation.isPending ? 'Guardando...' : 'Crear vehículo'}
        </Button>
      ) : null}

      {!hideSubmitButton && mutation.error ? (
        <p className="text-sm text-destructive md:col-span-2">{mutation.error.message}</p>
      ) : null}
    </form>
  )
}
