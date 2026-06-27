import { useQuery } from '@tanstack/react-query'
import { getWorkOrdersRequestWithSearch } from '@/features/workOrders/api/work-orders-api'
import { queryKeys } from '@/shared/api/query-keys'
import { ListPageHeader } from '@/shared/ui/list-page-header'
import { ErrorState, LoadingState } from '@/shared/ui/states'
import { DocumentsWorkOrdersList } from '../components/documents-work-orders-list'

export function DocumentsRepairOrdersPage() {
  const query = useQuery({
    queryKey: queryKeys.documentsWorkOrders(),
    queryFn: () => getWorkOrdersRequestWithSearch(),
  })

  return (
    <div className="space-y-4">
      <ListPageHeader
        title="Órdenes de reparación"
        description="Todas las órdenes de reparación del taller."
      />
      {query.isLoading ? <LoadingState label="Cargando órdenes..." /> : null}
      {query.error ? (
        <ErrorState message="No se pudieron cargar las órdenes de reparación." />
      ) : null}
      {query.data ? (
        <DocumentsWorkOrdersList items={query.data} variant="repair-orders" />
      ) : null}
    </div>
  )
}
