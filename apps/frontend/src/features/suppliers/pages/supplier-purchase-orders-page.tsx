import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import { getPurchaseOrdersRequest } from '@/features/purchaseOrders/api/purchase-orders-api'
import { PurchaseOrderEditorDialog } from '@/features/purchaseOrders/components/purchase-order-editor-dialog'
import { PurchaseOrdersList } from '@/features/purchaseOrders/components/purchase-orders-list'
import type { PurchaseOrder } from '@/features/purchaseOrders/model/types'
import { InventoryTabShell } from '@/features/inventory/components/inventory-tab-shell'
import { queryKeys } from '@/shared/api/query-keys'
import { ErrorState, LoadingState } from '@/shared/ui/states'

export function SupplierPurchaseOrdersPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const initialMaterialId = searchParams.get('materialId')
  const [isDialogOpen, setIsDialogOpen] = useState(Boolean(initialMaterialId))
  const [editingOrder, setEditingOrder] = useState<PurchaseOrder | null>(null)
  const purchaseOrdersQuery = useQuery({
    queryKey: queryKeys.purchaseOrders,
    queryFn: getPurchaseOrdersRequest,
  })

  useEffect(() => {
    if (initialMaterialId) {
      setIsDialogOpen(true)
    }
  }, [initialMaterialId])

  const closeDialog = (open: boolean) => {
    setIsDialogOpen(open)
    if (!open) {
      setEditingOrder(null)
      if (searchParams.has('materialId')) {
        const next = new URLSearchParams(searchParams)
        next.delete('materialId')
        setSearchParams(next, { replace: true })
      }
    }
  }

  if (purchaseOrdersQuery.isLoading) {
    return <LoadingState label="Cargando pedidos de compra..." />
  }

  if (purchaseOrdersQuery.error) {
    return <ErrorState message={purchaseOrdersQuery.error.message} />
  }

  return (
    <>
      <PurchaseOrderEditorDialog
        open={isDialogOpen}
        canWrite
        order={editingOrder}
        initialMaterialId={editingOrder ? null : initialMaterialId}
        onOpenChange={closeDialog}
      />

      <InventoryTabShell title="Pedidos de compra" description="Pedidos minimos para planificar abastecimiento.">
        <PurchaseOrdersList
          items={purchaseOrdersQuery.data ?? []}
          canWrite
          onCreate={() => {
            setEditingOrder(null)
            setIsDialogOpen(true)
          }}
          onEdit={(item) => {
            setEditingOrder(item)
            setIsDialogOpen(true)
          }}
        />
      </InventoryTabShell>
    </>
  )
}
