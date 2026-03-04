import type { ReactNode } from 'react'
import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { createGoodsReceiptRequest } from '@/features/goodsReceipts/api/goods-receipts-api'
import { GoodsReceiptLinesEditor } from '@/features/goodsReceipts/components/goods-receipt-lines-editor'
import { getMaterialsRequest } from '@/features/materials/api/materials-api'
import { getPurchaseOrdersRequest } from '@/features/purchaseOrders/api/purchase-orders-api'
import { createEmptyGoodsReceiptForm } from '@/features/inventory/lib/ui'
import { getSuppliersRequest } from '@/features/suppliers/api/suppliers-api'
import { queryKeys } from '@/shared/api/query-keys'
import { FormModal } from '@/shared/ui/form-modal'

export function GoodsReceiptEditorDialog({
  open,
  canWrite,
  initialPurchaseOrderId,
  onOpenChange,
}: {
  open: boolean
  canWrite: boolean
  initialPurchaseOrderId?: string | null
  onOpenChange: (open: boolean) => void
}) {
  const queryClient = useQueryClient()
  const [form, setForm] = useState(createEmptyGoodsReceiptForm())

  useEffect(() => {
    if (!open) return
    const next = createEmptyGoodsReceiptForm()
    if (initialPurchaseOrderId) {
      next.purchaseOrderId = initialPurchaseOrderId
    }
    setForm(next)
  }, [open, initialPurchaseOrderId])

  const materialsQuery = useQuery({
    queryKey: queryKeys.materials('true'),
    queryFn: () => getMaterialsRequest('true'),
    enabled: open,
  })
  const suppliersQuery = useQuery({
    queryKey: queryKeys.suppliers('true'),
    queryFn: () => getSuppliersRequest('true'),
    enabled: open,
  })
  const purchaseOrdersQuery = useQuery({
    queryKey: queryKeys.purchaseOrders,
    queryFn: getPurchaseOrdersRequest,
    enabled: open,
  })

  const mutation = useMutation({
    mutationFn: () =>
      createGoodsReceiptRequest({
        supplierId: form.supplierId,
        purchaseOrderId: form.purchaseOrderId || undefined,
        receiptNumber: form.receiptNumber,
        receivedAt: form.receivedAt,
        lines: form.lines.map((line) => ({
          materialId: line.materialId,
          quantity: line.quantity,
          unitCost: line.unitCost,
          supplierDiscountPercent: line.supplierDiscountPercent || undefined,
          supplierTaxPercent: line.supplierTaxPercent || undefined,
          supplierReferenceSnapshot: line.supplierReferenceSnapshot || undefined,
          nameSnapshot: line.nameSnapshot,
        })),
      }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.goodsReceipts }),
        queryClient.invalidateQueries({ queryKey: queryKeys.inventory }),
        queryClient.invalidateQueries({ queryKey: queryKeys.inventoryLowStock }),
        queryClient.invalidateQueries({ queryKey: queryKeys.purchaseOrders }),
      ])
      onOpenChange(false)
    },
  })

  return (
    <FormModal
      open={open}
      onOpenChange={onOpenChange}
      title="Nueva recepcion"
      description="Entrada de stock real por recepcion de proveedor."
      formId="goods-receipt-form"
      submitLabel="Registrar recepcion"
      isSubmitting={mutation.isPending}
      submitDisabled={!canWrite || !form.supplierId || !form.receiptNumber.trim()}
      errorMessage={mutation.error?.message}
      maxWidthClassName="sm:max-w-6xl"
    >
      <form
        id="goods-receipt-form"
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault()
          mutation.mutate()
        }}
      >
        <div className="grid gap-3 md:grid-cols-4">
          <Field label="Proveedor">
            <Select
              value={form.supplierId}
              onChange={(event) => setForm((prev) => ({ ...prev, supplierId: event.target.value }))}
            >
              <option value="">Seleccionar</option>
              {(suppliersQuery.data ?? []).map((supplier) => (
                <option key={supplier.id} value={supplier.id}>
                  {supplier.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Pedido compra">
            <Select
              value={form.purchaseOrderId}
              onChange={(event) => setForm((prev) => ({ ...prev, purchaseOrderId: event.target.value }))}
            >
              <option value="">Sin pedido</option>
              {(purchaseOrdersQuery.data ?? [])
                .filter((item) => !form.supplierId || item.supplierId === form.supplierId)
                .map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.poNumber}
                  </option>
                ))}
            </Select>
          </Field>
          <Field label="Numero albaran">
            <Input
              value={form.receiptNumber}
              onChange={(event) => setForm((prev) => ({ ...prev, receiptNumber: event.target.value }))}
            />
          </Field>
          <Field label="Fecha recepcion">
            <Input
              type="date"
              value={form.receivedAt}
              onChange={(event) => setForm((prev) => ({ ...prev, receivedAt: event.target.value }))}
            />
          </Field>
        </div>

        <GoodsReceiptLinesEditor
          lines={form.lines}
          materials={materialsQuery.data ?? []}
          onChange={(lines) => setForm((prev) => ({ ...prev, lines }))}
        />
      </form>
    </FormModal>
  )
}

function Field({
  label,
  children,
}: {
  label: string
  children: ReactNode
}) {
  return (
    <div className="space-y-1">
      <label className="text-sm font-medium">{label}</label>
      {children}
    </div>
  )
}
