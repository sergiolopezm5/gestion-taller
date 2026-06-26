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
    <tr className="border-t align-top transition-colors hover:bg-muted/10">
      <td className="px-3 py-3">
        <span
          className={
            part.service?.name
              ? 'inline-flex rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700'
              : 'inline-flex rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-medium text-emerald-700'
          }
        >
          {part.service?.name ? `Servicio ${part.service.name}` : 'Extra'}
        </span>
      </td>
      <td className="max-w-0 px-3 py-3">
        <button type="button" onClick={() => onSelect(part)} className="w-full text-left hover:text-primary">
          <p className="truncate font-medium">{part.nameSnapshot}</p>
          <p className="truncate text-xs text-muted-foreground">
            {part.service?.name ? `Servicio: ${part.service.name}` : 'Material extra de OT'}
            {part.labor?.name ? ` · Labor: ${part.labor.name}` : ''}
          </p>
        </button>
      </td>
      <td className="max-w-0 truncate px-3 py-3 text-muted-foreground">{part.referenceSnapshot ?? '-'}</td>
      <td className="px-3 py-3">{String(part.quantity)}</td>
      <td className="px-3 py-3">{formatCurrency(part.saleUnitPriceSnapshot ?? part.unitPriceSnapshot)}</td>
      <td className="px-3 py-3">
        {part.saleDiscountPercent != null ? `${part.saleDiscountPercent}%` : '-'}
      </td>
      <td className="px-3 py-3">{formatCurrency(part.subtotalSnapshot)}</td>
      <td className="px-3 py-3 text-right">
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
