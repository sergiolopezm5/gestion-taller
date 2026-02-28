import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { getCustomersRequest } from '@/features/customers/api/customers-api'
import { getVehiclesRequest } from '@/features/vehicles/api/vehicles-api'
import { getWorkOrdersRequest } from '@/features/workOrders/api/work-orders-api'
import { KpiCard } from '@/features/dashboard/components/kpi-card'
import type { WorkOrderListItem } from '@/features/workOrders/model/types'
import { queryKeys } from '@/shared/api/query-keys'
import { PageContainer } from '@/shared/ui/page-container'
import { ErrorState, LoadingState } from '@/shared/ui/states'

export function DashboardPage() {
  const customersQuery = useQuery({
    queryKey: queryKeys.customers,
    queryFn: getCustomersRequest,
  })

  const vehiclesQuery = useQuery({
    queryKey: queryKeys.vehicles(),
    queryFn: () => getVehiclesRequest(),
  })

  const workOrdersQuery = useQuery({
    queryKey: queryKeys.workOrders(),
    queryFn: () => getWorkOrdersRequest(),
  })

  const workOrders: WorkOrderListItem[] = workOrdersQuery.data ?? []
  const openOrders = workOrders.filter(
    (order) => order.status !== 'DONE' && order.status !== 'CANCELLED',
  ).length

  const hasError = customersQuery.error || vehiclesQuery.error || workOrdersQuery.error

  return (
    <PageContainer className="space-y-4">
      <header>
        <h1 className="text-2xl font-semibold">Dashboard</h1>
        <p className="text-sm text-muted-foreground">Quick workshop overview.</p>
      </header>

      {customersQuery.isLoading || vehiclesQuery.isLoading || workOrdersQuery.isLoading ? (
        <LoadingState label="Loading dashboard..." />
      ) : null}

      {hasError ? <ErrorState message={hasError.message} /> : null}

      {customersQuery.data && vehiclesQuery.data && workOrdersQuery.data ? (
        <div className="grid gap-3 md:grid-cols-3">
          <KpiCard label="Customers" value={customersQuery.data.length} />
          <KpiCard label="Vehicles" value={vehiclesQuery.data.length} />
          <KpiCard label="Open work orders" value={openOrders} />
        </div>
      ) : null}

      <div className="rounded-lg border bg-card p-4">
        <p className="text-sm font-medium">Quick actions</p>
        <div className="mt-2 flex flex-wrap gap-2 text-sm">
          <Link className="rounded-md border px-3 py-1 hover:bg-muted" to="/customers">
            Manage customers
          </Link>
          <Link className="rounded-md border px-3 py-1 hover:bg-muted" to="/vehicles">
            Manage vehicles
          </Link>
          <Link className="rounded-md border px-3 py-1 hover:bg-muted" to="/workflow">
            Manage workflow
          </Link>
        </div>
      </div>
    </PageContainer>
  )
}
