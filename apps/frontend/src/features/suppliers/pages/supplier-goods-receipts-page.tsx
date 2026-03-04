import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { getGoodsReceiptsRequest } from '@/features/goodsReceipts/api/goods-receipts-api'
import { GoodsReceiptEditorDialog } from '@/features/goodsReceipts/components/goods-receipt-editor-dialog'
import { GoodsReceiptsList } from '@/features/goodsReceipts/components/goods-receipts-list'
import { InventoryTabShell } from '@/features/inventory/components/inventory-tab-shell'
import { queryKeys } from '@/shared/api/query-keys'
import { ErrorState, LoadingState } from '@/shared/ui/states'

export function SupplierGoodsReceiptsPage() {
  const [isDialogOpen, setIsDialogOpen] = useState(false)
  const goodsReceiptsQuery = useQuery({
    queryKey: queryKeys.goodsReceipts,
    queryFn: getGoodsReceiptsRequest,
  })

  if (goodsReceiptsQuery.isLoading) {
    return <LoadingState label="Cargando recepciones..." />
  }

  if (goodsReceiptsQuery.error) {
    return <ErrorState message={goodsReceiptsQuery.error.message} />
  }

  return (
    <>
      <GoodsReceiptEditorDialog
        open={isDialogOpen}
        canWrite
        initialPurchaseOrderId={null}
        onOpenChange={setIsDialogOpen}
      />

      <InventoryTabShell title="Recepciones" description="Entradas de stock real ligadas opcionalmente a pedidos.">
        <GoodsReceiptsList items={goodsReceiptsQuery.data ?? []} canWrite onCreate={() => setIsDialogOpen(true)} />
      </InventoryTabShell>
    </>
  )
}
