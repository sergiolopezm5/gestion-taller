import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { linkSupplierInvoiceReceiptsRequest } from '@/features/supplierInvoices/api/supplier-invoices-api'
import type { SupplierInvoice } from '@/features/supplierInvoices/model/types'
import type { GoodsReceipt } from '@/features/goodsReceipts/model/types'
import { queryKeys } from '@/shared/api/query-keys'
import { FormModal } from '@/shared/ui/form-modal'

export function LinkReceiptsDialog({
  open,
  canWrite,
  invoice,
  receipts,
  onOpenChange,
}: {
  open: boolean
  canWrite: boolean
  invoice: SupplierInvoice | null
  receipts: GoodsReceipt[]
  onOpenChange: (open: boolean) => void
}) {
  const queryClient = useQueryClient()
  const [selectedIds, setSelectedIds] = useState<string[]>([])

  useEffect(() => {
    if (open) setSelectedIds([])
  }, [open])

  const available = useMemo(
    () => receipts.filter((receipt) => !invoice || receipt.supplierId === invoice.supplierId),
    [invoice, receipts],
  )

  const mutation = useMutation({
    mutationFn: () => {
      if (!invoice) throw new Error('No invoice selected')
      return linkSupplierInvoiceReceiptsRequest(invoice.id, { goodsReceiptIds: selectedIds })
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.supplierInvoices }),
        queryClient.invalidateQueries({ queryKey: queryKeys.goodsReceipts }),
      ])
      onOpenChange(false)
    },
  })

  return (
    <FormModal
      open={open}
      onOpenChange={onOpenChange}
      title="Vincular albaranes"
      description="Solo se muestran albaranes del mismo proveedor para evitar errores."
      formId="link-receipts-form"
      submitLabel="Vincular"
      isSubmitting={mutation.isPending}
      submitDisabled={!canWrite || !invoice || selectedIds.length === 0}
      errorMessage={mutation.error?.message}
      maxWidthClassName="sm:max-w-3xl"
    >
      <form
        id="link-receipts-form"
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault()
          mutation.mutate()
        }}
      >
        {available.length > 0 ? (
          available.map((receipt) => {
            const checked = selectedIds.includes(receipt.id)
            return (
              <label key={receipt.id} className="flex items-start gap-3 rounded-lg border p-3 text-sm">
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={(event) =>
                    setSelectedIds((prev) =>
                      event.target.checked ? [...prev, receipt.id] : prev.filter((id) => id !== receipt.id),
                    )
                  }
                />
                <div>
                  <p className="font-medium">{receipt.internalNumber}</p>
                  <p className="text-xs text-muted-foreground">
                    {receipt.supplierDeliveryNoteNumber ?? '-'} · {receipt.lines.length} líneas
                  </p>
                </div>
              </label>
            )
          })
        ) : (
          <p className="text-sm text-muted-foreground">No hay albaranes compatibles para esta factura.</p>
        )}
      </form>
    </FormModal>
  )
}
