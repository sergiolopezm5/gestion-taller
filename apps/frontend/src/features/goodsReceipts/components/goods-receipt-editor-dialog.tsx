import type { ReactNode } from 'react'
import { useEffect, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import {
  createGoodsReceiptRequest,
  getGoodsReceiptRequest,
  updateGoodsReceiptRequest,
} from '@/features/goodsReceipts/api/goods-receipts-api'
import { GoodsReceiptLinesEditor } from '@/features/goodsReceipts/components/goods-receipt-lines-editor'
import type { GoodsReceipt } from '@/features/goodsReceipts/model/types'
import { getPurchaseOrdersRequest } from '@/features/purchaseOrders/api/purchase-orders-api'
import { createEmptyGoodsReceiptForm, goodsReceiptToFormState, valueToInput } from '@/features/inventory/lib/ui'
import { getSuppliersRequest } from '@/features/suppliers/api/suppliers-api'
import { queryKeys } from '@/shared/api/query-keys'
import { FormModal } from '@/shared/ui/form-modal'

export function GoodsReceiptEditorDialog({
  open,
  canWrite,
  receipt,
  initialPurchaseOrderId,
  onOpenChange,
}: {
  open: boolean
  canWrite: boolean
  receipt?: GoodsReceipt | null
  initialPurchaseOrderId?: string | null
  onOpenChange: (open: boolean) => void
}) {
  const queryClient = useQueryClient()
  const [form, setForm] = useState(createEmptyGoodsReceiptForm())
  const [linesTouched, setLinesTouched] = useState(false)
  const lastPrefilledPurchaseOrderId = useRef<string | null>(null)
  const receiptId = receipt?.id ?? null

  const receiptDetailQuery = useQuery({
    queryKey: receiptId ? queryKeys.goodsReceiptDetail(receiptId) : ['goods-receipt-detail', 'new'],
    queryFn: () => getGoodsReceiptRequest(receiptId!),
    enabled: open && Boolean(receiptId),
  })

  useEffect(() => {
    if (!open) return
    setLinesTouched(false)
    const sourceReceipt = receiptDetailQuery.data ?? receipt
    if (sourceReceipt) {
      setForm(goodsReceiptToFormState(sourceReceipt))
      lastPrefilledPurchaseOrderId.current = sourceReceipt.purchaseOrderId ?? null
      return
    }
    const next = createEmptyGoodsReceiptForm()
    if (initialPurchaseOrderId) {
      next.purchaseOrderId = initialPurchaseOrderId
    }
    setForm(next)
    lastPrefilledPurchaseOrderId.current = null
  }, [open, receipt, receiptDetailQuery.data, initialPurchaseOrderId])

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

  useEffect(() => {
    if (!open) return
    if (receiptId) return
    if (!form.purchaseOrderId) {
      lastPrefilledPurchaseOrderId.current = null
      return
    }
    if (lastPrefilledPurchaseOrderId.current === form.purchaseOrderId) return

    const selectedOrder = (purchaseOrdersQuery.data ?? []).find(
      (item) => item.id === form.purchaseOrderId,
    )
    if (!selectedOrder) return

    const mapped = selectedOrder.lines.map((line) => {
      const quantity = Number(line.quantity)
      const received = Number(line.receivedQuantity ?? 0)
      const remaining = Math.max(quantity - received, 0)
      return {
        materialId: line.materialId ?? '',
        purchaseOrderLineId: line.id,
        purchaseRequestLineId: line.purchaseRequestLineId ?? '',
        oemReferenceSnapshot:
          line.estimatedReferenceSnapshot ?? line.oemReferenceSnapshot ?? '',
        quantity: valueToInput(remaining > 0 ? remaining : quantity),
        unitCost: valueToInput(line.unitCost),
        supplierDiscountPercent: valueToInput(line.supplierDiscountPercent),
        supplierTaxPercent: valueToInput(line.supplierTaxPercent),
        supplierReferenceSnapshot: line.supplierReferenceSnapshot ?? '',
        nameSnapshot: line.nameSnapshot,
        isUnexpected: false,
      }
    })

    setForm((prev) => ({
      ...prev,
      supplierId: prev.supplierId || selectedOrder.supplierId || '',
      lines: mapped.length > 0 ? mapped : prev.lines,
    }))
    lastPrefilledPurchaseOrderId.current = form.purchaseOrderId
  }, [open, form.purchaseOrderId, purchaseOrdersQuery.data, receiptId])

  const mutation = useMutation({
    mutationFn: () => {
      const mappedLines = form.lines.map((line) => ({
        purchaseOrderLineId: line.purchaseOrderLineId || undefined,
        purchaseRequestLineId: line.purchaseRequestLineId || undefined,
        materialId: line.materialId || undefined,
        quantity: line.quantity,
        unitCost: line.unitCost,
        supplierDiscountPercent: line.supplierDiscountPercent || undefined,
        supplierTaxPercent: line.supplierTaxPercent || undefined,
        supplierReferenceSnapshot: line.supplierReferenceSnapshot || undefined,
        oemReferenceSnapshot: line.oemReferenceSnapshot || undefined,
        nameSnapshot: line.nameSnapshot,
        isUnexpected: line.isUnexpected || !line.purchaseOrderLineId,
      }))

      if (receipt) {
        const sourceReceipt = receiptDetailQuery.data ?? receipt
        const sourceReceivedAt = sourceReceipt.receivedAt.slice(0, 10)
        const sourceSupplierId = sourceReceipt.supplierId ?? ''
        const sourcePurchaseOrderId = sourceReceipt.purchaseOrderId ?? ''
        const sourceSupplierDeliveryNoteNumber =
          sourceReceipt.supplierDeliveryNoteNumber ?? sourceReceipt.receiptNumber ?? ''

        const payload: Record<string, unknown> = {}
        if (form.supplierId !== sourceSupplierId) {
          payload.supplierId = form.supplierId
        }
        if (form.purchaseOrderId !== sourcePurchaseOrderId) {
          payload.purchaseOrderId = form.purchaseOrderId
        }
        if (form.supplierDeliveryNoteNumber !== sourceSupplierDeliveryNoteNumber) {
          payload.supplierDeliveryNoteNumber = form.supplierDeliveryNoteNumber
        }
        if (form.receivedAt !== sourceReceivedAt) {
          payload.receivedAt = form.receivedAt
        }
        if (linesTouched) {
          payload.lines = mappedLines
        }

        if (Object.keys(payload).length === 0) {
          return Promise.resolve(sourceReceipt)
        }

        return updateGoodsReceiptRequest(receipt.id, payload)
      }
      return createGoodsReceiptRequest({
        supplierId: form.supplierId || undefined,
        purchaseOrderId: form.purchaseOrderId || undefined,
        supplierDeliveryNoteNumber: form.supplierDeliveryNoteNumber || undefined,
        receivedAt: form.receivedAt,
        lines: mappedLines,
      })
    },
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
      title={receipt ? 'Editar recepción' : 'Nueva recepción'}
      description="Entrada de stock real por recepcion de proveedor."
      formId="goods-receipt-form"
      submitLabel={receipt ? 'Guardar cambios' : 'Registrar recepción'}
      isSubmitting={mutation.isPending || receiptDetailQuery.isFetching}
      submitDisabled={
        receiptDetailQuery.isLoading ||
        !canWrite ||
        (!form.supplierId && !form.purchaseOrderId) ||
        !form.lines.length ||
        form.lines.some((line) => !line.nameSnapshot.trim() || !line.quantity.trim() || !line.unitCost.trim())
      }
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
                    {item.internalNumber}
                  </option>
                ))}
            </Select>
          </Field>
          <Field label="Nº albarán proveedor">
            <Input
              value={form.supplierDeliveryNoteNumber}
              onChange={(event) =>
                setForm((prev) => ({ ...prev, supplierDeliveryNoteNumber: event.target.value }))
              }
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
          onChange={(lines) => {
            setLinesTouched(true)
            setForm((prev) => ({ ...prev, lines }))
          }}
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
