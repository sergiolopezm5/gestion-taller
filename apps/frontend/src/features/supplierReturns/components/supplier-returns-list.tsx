import { MoreVertical } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import type { SupplierReturn } from '@/features/supplierReturns/model/types'
import { formatDateOnly } from '@/shared/lib/format'
import { EmptyState } from '@/shared/ui/states'

export function SupplierReturnsList({
  items,
  canWrite,
  onCreate,
  onEdit,
  onDelete,
  onConfirm,
}: {
  items: SupplierReturn[]
  canWrite: boolean
  onCreate: () => void
  onEdit: (item: SupplierReturn) => void
  onDelete: (item: SupplierReturn) => void
  onConfirm: (item: SupplierReturn) => void
}) {
  if (items.length === 0) {
    return (
      <EmptyState
        title="Sin devoluciones"
        subtitle="Registra devoluciones para ajustar inventario y trazabilidad."
        action={canWrite ? <Button onClick={onCreate}>Nueva devolución</Button> : undefined}
      />
    )
  }

  return (
    <div className="space-y-4">
      {canWrite ? <Button onClick={onCreate}>Nueva devolución</Button> : null}
      <div className="overflow-x-auto rounded-xl border">
        <table className="w-full min-w-[820px] text-sm">
          <thead className="bg-muted/40 text-left">
            <tr>
              <th className="px-3 py-2">Devolución</th>
              <th className="px-3 py-2">Proveedor</th>
              <th className="px-3 py-2">Estado</th>
              <th className="px-3 py-2">Líneas</th>
              <th className="px-3 py-2">Fecha</th>
              <th className="px-3 py-2 text-right">Acciones</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.id} className="border-t">
                <td className="px-3 py-2 font-medium">{item.internalNumber}</td>
                <td className="px-3 py-2">{item.supplier?.name ?? item.supplierId}</td>
                <td className="px-3 py-2">{item.status}</td>
                <td className="px-3 py-2">{item.lines.length}</td>
                <td className="px-3 py-2">{formatDateOnly(item.createdAt)}</td>
                <td className="px-3 py-2 text-right">
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="icon">
                        <MoreVertical className="h-4 w-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      {canWrite ? (
                        <DropdownMenuItem onClick={() => onEdit(item)}>
                          Editar
                        </DropdownMenuItem>
                      ) : null}
                      {canWrite && item.status === 'DRAFT' ? (
                        <DropdownMenuItem onClick={() => onConfirm(item)}>
                          Confirmar
                        </DropdownMenuItem>
                      ) : null}
                      {canWrite ? (
                        <DropdownMenuItem
                          onClick={() => onDelete(item)}
                          className="text-red-600 focus:text-red-600"
                        >
                          Eliminar
                        </DropdownMenuItem>
                      ) : null}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
