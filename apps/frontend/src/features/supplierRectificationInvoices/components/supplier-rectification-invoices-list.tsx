import { MoreVertical } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import type { SupplierRectificationInvoice } from '@/features/supplierRectificationInvoices/model/types'
import { formatDateOnly } from '@/shared/lib/format'
import { EmptyState } from '@/shared/ui/states'
import { useIsMobile } from '@/shared/hooks/use-is-mobile'
import { PageToolbar } from '@/shared/ui/page-toolbar'

export function SupplierRectificationInvoicesList({
  items,
  canWrite,
  onCreate,
  onEdit,
  onDelete,
}: {
  items: SupplierRectificationInvoice[]
  canWrite: boolean
  onCreate: () => void
  onEdit: (item: SupplierRectificationInvoice) => void
  onDelete: (item: SupplierRectificationInvoice) => void
}) {
  const isMobile = useIsMobile()

  if (items.length === 0) {
    return (
      <EmptyState
        title="Sin rectificativas"
        subtitle="Registra rectificativas vinculadas a facturas/devoluciones."
        action={canWrite && !isMobile ? <Button onClick={onCreate}>Nueva rectificativa</Button> : undefined}
      />
    )
  }

  if (isMobile) {
    return (
      <div className="space-y-2">
        {items.map((item) => (
          <div
            key={item.id}
            className="flex min-h-11 items-start justify-between rounded-surface border bg-card p-3 shadow-card active:bg-muted/30"
          >
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <p className="text-sm font-medium">{item.internalNumber}</p>
                <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                  {item.type}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {item.supplier?.name ?? '-'}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {formatDateOnly(item.invoiceDate)} · Factura: {item.supplierInvoice?.internalNumber ?? item.supplierInvoiceId} · {item.lines.length} líneas
              </p>
            </div>
            <div onClick={(e) => e.stopPropagation()}>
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
            </div>
          </div>
        ))}
      </div>
    )
  }

  return (
    <div className="space-y-3">
      {canWrite ? (
        <PageToolbar className="rounded-control border px-2 py-2" actions={<Button onClick={onCreate}>Nueva rectificativa</Button>} />
      ) : null}
      <div className="max-w-full overflow-x-auto rounded-surface border bg-card">
        <table className="w-full min-w-[860px] text-sm [&_tbody_tr]:h-10 [&_td]:py-0 [&_th]:py-0 [&_thead_tr]:h-9">
          <thead className="bg-muted/40 text-left">
            <tr>
              <th className="px-3 py-2">Rectificativa</th>
              <th className="px-3 py-2">Proveedor</th>
              <th className="px-3 py-2">Tipo</th>
              <th className="px-3 py-2">Factura origen</th>
              <th className="px-3 py-2">Fecha</th>
              <th className="px-3 py-2">Líneas</th>
              <th className="px-3 py-2 text-right">Acciones</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.id} className="border-t">
                <td className="px-3 py-2 font-medium">{item.internalNumber}</td>
                <td className="px-3 py-2">{item.supplier?.name ?? item.supplierId}</td>
                <td className="px-3 py-2">{item.type}</td>
                <td className="px-3 py-2">
                  <Link
                    to={`/suppliers/invoices/${item.supplierInvoiceId}`}
                    className="text-primary hover:underline"
                  >
                    {item.supplierInvoice?.internalNumber ?? item.supplierInvoiceId}
                  </Link>
                </td>
                <td className="px-3 py-2">{formatDateOnly(item.invoiceDate)}</td>
                <td className="px-3 py-2">{item.lines.length}</td>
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
