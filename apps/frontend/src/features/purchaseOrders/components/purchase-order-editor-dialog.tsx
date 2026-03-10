import type { ReactNode } from 'react'
import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import {
  createPurchaseOrderRequest,
  updatePurchaseOrderRequest,
} from '@/features/purchaseOrders/api/purchase-orders-api'
import type { PurchaseOrder } from '@/features/purchaseOrders/model/types'
import { PurchaseOrderLinesEditor } from '@/features/purchaseOrders/components/purchase-order-lines-editor'
import { createEmptyPurchaseOrderForm, purchaseOrderToFormState } from '@/features/inventory/lib/ui'
import { getSuppliersRequest } from '@/features/suppliers/api/suppliers-api'
import { queryKeys } from '@/shared/api/query-keys'
import { FormModal } from '@/shared/ui/form-modal'

export function PurchaseOrderEditorDialog({
  open,
  canWrite,
  order,
  initialMaterialId,
  onOpenChange,
}: {
  open: boolean
  canWrite: boolean
  order: PurchaseOrder | null
  initialMaterialId?: string | null
  onOpenChange: (open: boolean) => void
}) {
  const queryClient = useQueryClient()
  const [form, setForm] = useState(createEmptyPurchaseOrderForm())
  const [linesTouched, setLinesTouched] = useState(false)

  useEffect(() => {
    if (!open) return
    setLinesTouched(false)
    if (order) {
      setForm(purchaseOrderToFormState(order))
      return
    }
    const next = createEmptyPurchaseOrderForm()
    if (initialMaterialId) next.lines[0].materialId = initialMaterialId
    setForm(next)
  }, [open, order, initialMaterialId])

  const suppliersQuery = useQuery({
    queryKey: queryKeys.suppliers('true'),
    queryFn: () => getSuppliersRequest('true'),
    enabled: open,
  })

  const mutation = useMutation({
    mutationFn: async () => {
      const mappedLines = form.lines.map((line) => ({
        materialId: line.materialId || undefined,
        quantity: line.quantity,
        unitCost: line.unitCost || undefined,
        supplierDiscountPercent: line.supplierDiscountPercent || undefined,
        supplierTaxPercent: line.supplierTaxPercent || undefined,
        supplierReferenceSnapshot: line.supplierReferenceSnapshot || undefined,
        estimatedReferenceSnapshot: line.estimatedReferenceSnapshot || undefined,
        nameSnapshot: line.nameSnapshot,
      }))
      const payload = {
        supplierId: form.supplierId || undefined,
        supplierOrderNumber: form.supplierOrderNumber || undefined,
        status: form.status,
        confirm: form.status === 'CONFIRMED',
        notes: form.notes || undefined,
        orderedAt: form.orderedAt,
      }
      if (order) {
        return updatePurchaseOrderRequest(order.id, {
          ...payload,
          lines: linesTouched ? mappedLines : undefined,
        })
      }
      return createPurchaseOrderRequest({
        ...payload,
        lines: mappedLines,
      })
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.purchaseOrders })
      onOpenChange(false)
    },
  })

  return (
    <FormModal
      open={open}
      onOpenChange={onOpenChange}
      title={order ? 'Editar pedido de compra' : 'Nuevo pedido de compra'}
      description="Pedido minimo para preparar albaranes posteriores."
      formId="purchase-order-form"
      submitLabel={order ? 'Guardar cambios' : 'Crear pedido'}
      isSubmitting={mutation.isPending}
      submitDisabled={
        !canWrite ||
        !form.lines.length ||
        form.lines.some((line) => !line.nameSnapshot.trim() || !line.quantity.trim()) ||
        (form.status === 'CONFIRMED' && !form.supplierId)
      }
      errorMessage={mutation.error?.message}
      maxWidthClassName="sm:max-w-5xl"
    >
      <form
        id="purchase-order-form"
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault()
          mutation.mutate()
        }}
      >
        {order ? (
          <p className="text-xs text-muted-foreground">
            Número interno: <span className="font-medium text-foreground">{order.internalNumber}</span>
          </p>
        ) : null}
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
          <Field label="Nº pedido proveedor">
            <Input
              value={form.supplierOrderNumber}
              onChange={(event) => setForm((prev) => ({ ...prev, supplierOrderNumber: event.target.value }))}
            />
          </Field>
          <Field label="Estado">
            <Select
              value={form.status}
              onChange={(event) =>
                setForm((prev) => ({ ...prev, status: event.target.value as typeof prev.status }))
              }
            >
              <option value="DRAFT">Draft</option>
              <option value="CONFIRMED">Confirmed</option>
              <option value="PARTIALLY_RECEIVED">Partially received</option>
              <option value="RECEIVED">Received</option>
              <option value="CANCELLED">Cancelled</option>
            </Select>
          </Field>
          <Field label="Fecha">
            <Input type="date" value={form.orderedAt} onChange={(event) => setForm((prev) => ({ ...prev, orderedAt: event.target.value }))} />
          </Field>
          <Field label="Notas" className="md:col-span-4">
            <textarea
              rows={3}
              value={form.notes}
              onChange={(event) => setForm((prev) => ({ ...prev, notes: event.target.value }))}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
            />
          </Field>
        </div>

        <PurchaseOrderLinesEditor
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
  className,
  children,
}: {
  label: string
  className?: string
  children: ReactNode
}) {
  return (
    <div className={className ? `space-y-1 ${className}` : 'space-y-1'}>
      <label className="text-sm font-medium">{label}</label>
      {children}
    </div>
  )
}
