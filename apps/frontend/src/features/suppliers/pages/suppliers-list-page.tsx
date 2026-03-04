import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { getSuppliersRequest } from '@/features/suppliers/api/suppliers-api'
import { SuppliersList } from '@/features/suppliers/components/suppliers-list'
import { InventoryTabShell } from '@/features/inventory/components/inventory-tab-shell'
import { queryKeys } from '@/shared/api/query-keys'
import { ErrorState, LoadingState } from '@/shared/ui/states'

export function SuppliersListPage() {
  const navigate = useNavigate()
  const suppliersQuery = useQuery({
    queryKey: queryKeys.suppliers('all'),
    queryFn: () => getSuppliersRequest('all'),
  })

  if (suppliersQuery.isLoading) {
    return <LoadingState label="Cargando proveedores..." />
  }

  if (suppliersQuery.error) {
    return <ErrorState message={suppliersQuery.error.message} />
  }

  return (
    <InventoryTabShell
      title="Listado de proveedores"
      description="Base de proveedores disponible para compras, recepciones y facturas."
    >
      <SuppliersList items={suppliersQuery.data ?? []} canWrite onCreate={() => navigate('/suppliers/new')} />
    </InventoryTabShell>
  )
}
