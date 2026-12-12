import { FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form'
import type { GoodsReceipt } from '@/features/goodsReceipts/model/types'
import { formatDateOnly } from '@/shared/lib/format'

/** Albaranes del proveedor elegido: marcar o desmarcar uno reconstruye las líneas (lo confirma el diálogo). */
export function SupplierInvoiceReceiptsField({
  supplierId,
  receipts,
  onToggle,
}: {
  supplierId: string
  receipts: GoodsReceipt[]
  onToggle: (receiptId: string, checked: boolean) => void
}) {
  return (
    <FormField
      name="goodsReceiptIds"
      render={({ field }) => {
        const selected: string[] = field.value ?? []
        return (
          <FormItem className="space-y-2">
            <FormLabel>Albaranes del proveedor</FormLabel>
            {!supplierId ? (
              <p className="text-sm text-muted-foreground">Selecciona proveedor para cargar albaranes.</p>
            ) : receipts.length === 0 ? (
              <p className="text-sm text-muted-foreground">No hay albaranes disponibles para este proveedor.</p>
            ) : (
              <div className="grid gap-2 rounded-lg border p-3 md:grid-cols-2">
                {receipts.map((receipt) => (
                  <label key={receipt.id} className="flex min-h-11 items-start gap-2 rounded-md border p-2 text-sm">
                    <input
                      type="checkbox"
                      className="mt-0.5 h-4 w-4"
                      checked={selected.includes(receipt.id)}
                      onChange={(event) => onToggle(receipt.id, event.target.checked)}
                    />
                    <span>
                      <strong>{receipt.internalNumber}</strong>
                      <span className="block text-xs text-muted-foreground">
                        {formatDateOnly(receipt.receivedAt)} · {receipt.lines.length} líneas
                      </span>
                    </span>
                  </label>
                ))}
              </div>
            )}
            <FormMessage />
          </FormItem>
        )
      }}
    />
  )
}
