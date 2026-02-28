import { Pencil, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { WorkOrderPart } from '@/features/workOrderParts/model/types'
import { formatCurrency } from '@/shared/lib/format'

export function PartRow({
  part,
  onSelect,
  onDelete,
  deleting,
}: {
  part: WorkOrderPart
  onSelect: (part: WorkOrderPart) => void
  onDelete: (part: WorkOrderPart) => void
  deleting?: boolean
}) {
  return (
    <tr className="border-t">
      <td className="px-3 py-2">
        <button type="button" onClick={() => onSelect(part)} className="text-left hover:text-primary">
          <p className="font-medium">{part.nameSnapshot}</p>
          <p className="text-xs text-muted-foreground">
            {part.service?.name ? `Servicio: ${part.service.name}` : 'Adicional OT'}
            {part.labor?.name ? ` · Labor: ${part.labor.name}` : ''}
          </p>
        </button>
      </td>
      <td className="px-3 py-2 text-muted-foreground">{part.referenceSnapshot ?? '-'}</td>
      <td className="px-3 py-2">{String(part.quantity)}</td>
      <td className="px-3 py-2">{formatCurrency(part.unitPriceSnapshot)}</td>
      <td className="px-3 py-2">{formatCurrency(part.discountAmount)}</td>
      <td className="px-3 py-2">{formatCurrency(part.subtotalSnapshot)}</td>
      <td className="px-3 py-2 text-right">
        <div className="flex justify-end gap-1">
          <Button size="icon" variant="ghost" onClick={() => onSelect(part)}>
            <Pencil className="h-4 w-4" />
          </Button>
          <Button size="icon" variant="ghost" disabled={deleting} onClick={() => onDelete(part)}>
            <Trash2 className="h-4 w-4 text-destructive" />
          </Button>
        </div>
      </td>
    </tr>
  )
}
