import { useQuery } from '@tanstack/react-query'
import { getWorkOrdersRequestWithSearch } from '@/features/workOrders/api/work-orders-api'
import { queryKeys } from '@/shared/api/query-keys'
import { ListPageHeader } from '@/shared/ui/list-page-header'
import { ErrorState, LoadingState } from '@/shared/ui/states'
import { DocumentsWorkOrdersList } from '../components/documents-work-orders-list'

export function DocumentsInvoicesPage() {
  const query = useQuery({
    queryKey: queryKeys.documentsWorkOrders({ invoiced: 'true' }),
    queryFn: () => getWorkOrdersRequestWithSearch({ invoiced: 'true' }),
  })

  return (
    <div className="space-y-4">
      <ListPageHeader
        title="Facturas"
        description="Órdenes de reparación facturadas (solo lectura)."
      />
      {query.isLoading ? <LoadingState label="Cargando facturas..." /> : null}
      {query.error ? <ErrorState message="No se pudieron cargar las facturas." /> : null}
      {query.data ? (
        <DocumentsWorkOrdersList items={query.data} variant="invoices" />
      ) : null}
    </div>
  )
}
