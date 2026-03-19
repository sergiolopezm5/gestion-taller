import { useMemo, useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { getCustomersRequest } from '@/features/customers/api/customers-api'
import { getVehiclesRequest } from '@/features/vehicles/api/vehicles-api'
import {
  getWorkOrdersRequest,
  updateWorkOrderStatusRequest,
} from '@/features/workOrders/api/work-orders-api'
import { CreateWorkOrderForm } from '@/features/workOrders/components/create-work-order-form'
import { WorkOrderList } from '@/features/workOrders/components/work-order-list'
import type { WorkOrderListItem, WorkOrderStatus } from '@/features/workOrders/model/types'
import { queryClient } from '@/shared/api/query-client'
import { queryKeys } from '@/shared/api/query-keys'
import { FormModal } from '@/shared/ui/form-modal'
import { PageContainer } from '@/shared/ui/page-container'
import { ErrorState, LoadingState } from '@/shared/ui/states'

const statusFilters: Array<{ label: string; value: WorkOrderStatus | '' }> = [
  { label: 'Todas', value: '' },
  { label: 'Recibida', value: 'RECEIVED' },
  { label: 'En progreso', value: 'IN_PROGRESS' },
  { label: 'Esperando repuestos', value: 'WAITING_PARTS' },
  { label: 'Pendiente reparación', value: 'PENDING_REPAIR' },
  { label: 'Finalizada', value: 'DONE' },
  { label: 'Cancelada', value: 'CANCELLED' },
]

export function WorkOrdersPage() {
  const [statusFilter, setStatusFilter] = useState<WorkOrderStatus | ''>('')
  const [isCreateOpen, setIsCreateOpen] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [formError, setFormError] = useState<string>()

  const customersQuery = useQuery({
    queryKey: queryKeys.customers(),
    queryFn: () => getCustomersRequest(),
  })

  const vehiclesQuery = useQuery({
    queryKey: queryKeys.vehicles(),
    queryFn: () => getVehiclesRequest(),
  })

  const workOrdersQuery = useQuery({
    queryKey: queryKeys.workOrders(statusFilter || undefined),
    queryFn: () => getWorkOrdersRequest(statusFilter || undefined),
  })

  const statusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: WorkOrderStatus }) =>
      updateWorkOrderStatusRequest(id, status),
    onSuccess: async (_data, vars: { id: string; status: WorkOrderStatus }) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.workOrders() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.workOrders(statusFilter || undefined) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.workOrderDetail(vars.id) }),
      ])
    },
  })

  const hasError = customersQuery.error || vehiclesQuery.error || workOrdersQuery.error

  const summary = useMemo(() => {
    const list: WorkOrderListItem[] = workOrdersQuery.data ?? []
    return {
      total: list.length,
      open: list.filter((item) => item.status !== 'DONE' && item.status !== 'CANCELLED').length,
    }
  }, [workOrdersQuery.data])

  return (
    <PageContainer className="space-y-4">
      <header className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Órdenes de trabajo</h1>
          <p className="text-sm text-muted-foreground">
            Total: {summary.total} | Abiertas: {summary.open}
          </p>
        </div>

        <div className="flex flex-col gap-2 md:flex-row md:items-center">
          <select
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value as WorkOrderStatus | '')}
            className="rounded-md border bg-background px-3 py-2 text-sm md:w-72"
          >
            {statusFilters.map((filter) => (
              <option key={filter.label} value={filter.value}>
                {filter.label}
              </option>
            ))}
          </select>

          <Button
            onClick={() => setIsCreateOpen(true)}
            disabled={!customersQuery.data?.length || !vehiclesQuery.data?.length}
          >
            Nueva orden
          </Button>
        </div>
      </header>

      {customersQuery.data && vehiclesQuery.data ? (
        <FormModal
          open={isCreateOpen}
          onOpenChange={(open) => {
            setIsCreateOpen(open)
            if (!open) {
              setFormError(undefined)
              setIsSubmitting(false)
            }
          }}
          title="Nueva orden de trabajo"
          description="Registra una nueva orden y vincúlala al cliente y vehículo correctos."
          formId="create-work-order-modal-form"
          submitLabel="Guardar orden"
          isSubmitting={isSubmitting}
          submitDisabled={!customersQuery.data.length || !vehiclesQuery.data.length}
          errorMessage={formError}
          maxWidthClassName="max-w-3xl"
        >
          <CreateWorkOrderForm
            customers={customersQuery.data}
            vehicles={vehiclesQuery.data}
            formId="create-work-order-modal-form"
            hideSubmitButton
            onSuccess={() => {
              setIsCreateOpen(false)
              setFormError(undefined)
            }}
            onSubmittingChange={setIsSubmitting}
            onErrorMessageChange={setFormError}
          />
        </FormModal>
      ) : null}

      {customersQuery.isLoading || vehiclesQuery.isLoading || workOrdersQuery.isLoading ? (
        <LoadingState label="Cargando órdenes de trabajo..." />
      ) : null}

      {hasError ? <ErrorState message={hasError.message} /> : null}

      {workOrdersQuery.data ? (
        <WorkOrderList
          items={workOrdersQuery.data}
          onStatusChange={(id, status) => statusMutation.mutate({ id, status })}
          changingStatusId={statusMutation.variables?.id}
        />
      ) : null}
    </PageContainer>
  )
}
