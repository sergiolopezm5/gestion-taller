import { Button } from '@/components/ui/button'
import type { GoodsReceipt } from '@/features/goodsReceipts/model/types'
import { formatDate } from '@/shared/lib/format'
import { EmptyState } from '@/shared/ui/states'

export function GoodsReceiptsList({
  items,
  canWrite,
  onCreate,
}: {
  items: GoodsReceipt[]
  canWrite: boolean
  onCreate: () => void
}) {
  if (items.length === 0) {
    return (
      <EmptyState
        title="Sin recepciones"
        subtitle="Registra una recepcion para incrementar stock real."
        action={canWrite ? <Button onClick={onCreate}>Nueva recepcion</Button> : undefined}
      />
    )
  }

  return (
    <div className="space-y-4">
      {canWrite ? <Button onClick={onCreate}>Nueva recepcion</Button> : null}
      <div className="overflow-x-auto rounded-xl border">
        <table className="w-full min-w-[760px] text-sm">
          <thead className="bg-muted/40 text-left">
            <tr>
              <th className="px-3 py-2">Albaran</th>
              <th className="px-3 py-2">Proveedor</th>
              <th className="px-3 py-2">Fecha</th>
              <th className="px-3 py-2">Lineas</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.id} className="border-t">
                <td className="px-3 py-2 font-medium">{item.receiptNumber}</td>
                <td className="px-3 py-2">{item.supplierId}</td>
                <td className="px-3 py-2">{formatDate(item.receivedAt)}</td>
                <td className="px-3 py-2">{item.lines.length}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
