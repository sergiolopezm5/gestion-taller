import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { getCustomersRequest } from '@/features/customers/api/customers-api'
import type { Customer } from '@/features/customers/model/types'
import { queryKeys } from '@/shared/api/query-keys'
import { getVehiclesRequest } from '@/features/vehicles/api/vehicles-api'
import { CreateVehicleForm } from '@/features/vehicles/components/create-vehicle-form'
import { VehicleList } from '@/features/vehicles/components/vehicle-list'
import { FormModal } from '@/shared/ui/form-modal'
import { PageContainer } from '@/shared/ui/page-container'
import { ErrorState, LoadingState } from '@/shared/ui/states'

export function VehiclesPage() {
  const [filterCustomerId, setFilterCustomerId] = useState('')
  const [isCreateOpen, setIsCreateOpen] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [formError, setFormError] = useState<string>()

  const customersQuery = useQuery({
    queryKey: queryKeys.customers,
    queryFn: getCustomersRequest,
  })

  const vehiclesQuery = useQuery({
    queryKey: queryKeys.vehicles(filterCustomerId || undefined),
    queryFn: () => getVehiclesRequest(filterCustomerId || undefined),
  })

  const customers: Customer[] = customersQuery.data ?? []
  const customerById = customers.reduce<Record<string, Customer>>((acc, customer) => {
    acc[customer.id] = customer
    return acc
  }, {})

  return (
    <PageContainer className="space-y-4">
      <header className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <h1 className="text-2xl font-semibold">Vehículos</h1>

        <div className="flex flex-col gap-2 md:flex-row md:items-center">
          <select
            value={filterCustomerId}
            onChange={(event) => setFilterCustomerId(event.target.value)}
            className="rounded-md border bg-background px-3 py-2 text-sm md:w-72"
          >
            <option value="">Todos los clientes</option>
            {customers.map((customer) => (
              <option key={customer.id} value={customer.id}>
                {customer.name}
              </option>
            ))}
          </select>

          <Button onClick={() => setIsCreateOpen(true)} disabled={customers.length === 0}>
            Nuevo vehículo
          </Button>
        </div>
      </header>

      <FormModal
        open={isCreateOpen}
        onOpenChange={(open) => {
          setIsCreateOpen(open)
          if (!open) {
            setFormError(undefined)
            setIsSubmitting(false)
          }
        }}
        title="Nuevo vehículo"
        description="Asocia el vehículo a un cliente y completa sus datos principales."
        formId="create-vehicle-modal-form"
        submitLabel="Guardar vehículo"
        isSubmitting={isSubmitting}
        submitDisabled={customers.length === 0}
        errorMessage={formError}
      >
        <CreateVehicleForm
          customers={customers}
          formId="create-vehicle-modal-form"
          hideSubmitButton
          onSuccess={() => {
            setIsCreateOpen(false)
            setFormError(undefined)
          }}
          onSubmittingChange={setIsSubmitting}
          onErrorMessageChange={setFormError}
        />
      </FormModal>

      {customersQuery.isLoading || vehiclesQuery.isLoading ? <LoadingState label="Cargando vehículos..." /> : null}
      {customersQuery.error ? <ErrorState message={customersQuery.error.message} /> : null}
      {vehiclesQuery.error ? <ErrorState message={vehiclesQuery.error.message} /> : null}
      {vehiclesQuery.data ? <VehicleList vehicles={vehiclesQuery.data} customerById={customerById} /> : null}
    </PageContainer>
  )
}
