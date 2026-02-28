import type { WorkOrderPart } from '@/features/workOrderParts/model/types'
import { PartRow } from '@/features/workOrderParts/components/part-row'

export function WorkOrderPartsTable({
  parts,
  deletingPartId,
  onSelect,
  onDelete,
}: {
  parts: WorkOrderPart[]
  deletingPartId?: string | null
  onSelect: (part: WorkOrderPart) => void
  onDelete: (part: WorkOrderPart) => void
}) {
  return (
    <div className="overflow-x-auto rounded-2xl border bg-white shadow-sm">
      <table className="w-full min-w-[900px] text-sm">
        <thead className="bg-muted/30 text-left">
          <tr>
            <th className="px-3 py-2">Material</th>
            <th className="px-3 py-2">Referencia</th>
            <th className="px-3 py-2">Qty</th>
            <th className="px-3 py-2">Precio</th>
            <th className="px-3 py-2">Descuento</th>
            <th className="px-3 py-2">Subtotal</th>
            <th className="px-3 py-2 text-right">Acciones</th>
          </tr>
        </thead>
        <tbody>
          {parts.map((part) => (
            <PartRow
              key={part.id}
              part={part}
              deleting={deletingPartId === part.id}
              onSelect={onSelect}
              onDelete={onDelete}
            />
          ))}
        </tbody>
      </table>
    </div>
  )
}
