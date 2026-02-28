import { Pencil, Plus, Trash2, UserRound } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { WorkOrderServiceLabor } from '@/features/workOrderServices/model/types'
import { formatCurrency, formatDecimal } from '@/shared/lib/format'

export function LaborsTable({
  labors,
  onAdd,
  onEdit,
  onDelete,
  deletingLaborId,
}: {
  labors: WorkOrderServiceLabor[]
  onAdd: () => void
  onEdit: (labor: WorkOrderServiceLabor) => void
  onDelete: (labor: WorkOrderServiceLabor) => void
  deletingLaborId?: string | null
}) {
  return (
    <div className="rounded-xl border bg-white">
      <div className="flex items-center justify-between border-b px-4 py-2">
        {/*<h4 className="text-sm font-semibold text-slate-900">Labores</h4>*/}
        <Button size="sm" variant="ghost" onClick={onAdd}>
          <Plus className="h-4 w-4" />
          Add Labor
        </Button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[680px] text-sm">
          <thead className="bg-muted/30 text-left">
            <tr>
              <th className="px-3 py-2">Labor</th>
              <th className="px-3 py-2">Técnico</th>
              <th className="px-3 py-2">Estado</th>
              <th className="px-3 py-2">Min</th>
              <th className="px-3 py-2">Tarifa</th>
              <th className="px-3 py-2">Subtotal</th>
              <th className="px-3 py-2 text-right">Acciones</th>
            </tr>
          </thead>
          <tbody>
            {labors.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-3 py-4 text-center text-muted-foreground">
                  Sin labores todavía.
                </td>
              </tr>
            ) : (
              labors.map((labor) => (
                <tr key={labor.id} className="border-t">
                  <td className="px-3 py-2">
                    <button
                      type="button"
                      onClick={() => onEdit(labor)}
                      className="text-left hover:text-primary"
                    >
                      <p className="font-medium">{labor.name}</p>
                      {labor.tags.length > 0 ? (
                        <p className="text-xs text-muted-foreground">{labor.tags.join(' · ')}</p>
                      ) : null}
                    </button>
                  </td>
                  <td className="px-3 py-2 text-muted-foreground">
                    <span className="inline-flex items-center gap-1">
                      <UserRound className="h-3.5 w-3.5" />
                      {labor.mechanicId ? labor.mechanicId.slice(0, 8) : 'Sin asignar'}
                    </span>
                  </td>
                  <td className="px-3 py-2">{labor.status}</td>
                  <td className="px-3 py-2">
                    {labor.billedMinutes ?? labor.estimatedMinutes ?? '-'}{' '}
                    {labor.billedMinutes || labor.estimatedMinutes ? 'min' : ''}
                  </td>
                  <td className="px-3 py-2">{formatCurrency(labor.rateSnapshot)}</td>
                  <td className="px-3 py-2">
                    {labor.subtotalSnapshot ? formatCurrency(labor.subtotalSnapshot) : formatDecimal(null)}
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex justify-end gap-1">
                      <Button size="icon" variant="ghost" onClick={() => onEdit(labor)}>
                        <Pencil className="h-4 w-4" />
                        <span className="sr-only">Editar labor</span>
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        disabled={deletingLaborId === labor.id}
                        onClick={() => onDelete(labor)}
                      >
                        <Trash2 className="h-4 w-4 text-destructive" />
                        <span className="sr-only">Eliminar labor</span>
                      </Button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
