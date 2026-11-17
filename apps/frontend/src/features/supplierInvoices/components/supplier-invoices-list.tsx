import { MoreVertical } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import type { SupplierInvoice } from '@/features/supplierInvoices/model/types'
import { formatDateOnly } from '@/shared/lib/format'
import { EmptyState } from '@/shared/ui/states'
import { useIsMobile } from '@/shared/hooks/use-is-mobile'
import { PageToolbar } from '@/shared/ui/page-toolbar'

export function SupplierInvoicesList({
  items,
  canWrite,
  onCreate,
  onEdit,
  onViewDetail,
  onDelete,
  onLinkReceipts,
  onReconcile,
}: {
  items: SupplierInvoice[]
  canWrite: boolean
  onCreate: () => void
  onEdit: (item: SupplierInvoice) => void
  onViewDetail: (item: SupplierInvoice) => void
  onDelete: (item: SupplierInvoice) => void
  onLinkReceipts: (item: SupplierInvoice) => void
  onReconcile: (item: SupplierInvoice) => void
}) {
  const isMobile = useIsMobile()

  if (items.length === 0) {
    return (
      <EmptyState
        title="Sin facturas de proveedor"
        subtitle="Crea una factura y vincula sus albaranes."
        action={canWrite && !isMobile ? <Button onClick={onCreate}>Nueva factura</Button> : undefined}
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
            onClick={() => onViewDetail(item)}
          >
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <p className="text-sm font-medium">{item.internalNumber}</p>
                <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                  {item.reconciliationStatus ?? 'PENDING'}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {item.supplier?.name ?? '-'}
                {item.invoiceNumber ? ` · ${item.invoiceNumber}` : ''}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {formatDateOnly(item.invoiceDate)} · {item.receipts?.length ?? 0} albaranes · {item.lines?.length ?? 0} líneas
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
                  <DropdownMenuItem onClick={() => onViewDetail(item)}>
                    Ver detalle
                  </DropdownMenuItem>
                  {canWrite ? (
                    <DropdownMenuItem onClick={() => onEdit(item)}>
                      Editar
                    </DropdownMenuItem>
                  ) : null}
                  {canWrite ? (
                    <DropdownMenuItem onClick={() => onLinkReceipts(item)}>
                      Vincular GR
                    </DropdownMenuItem>
                  ) : null}
                  {canWrite ? (
                    <DropdownMenuItem onClick={() => onReconcile(item)}>
                      Conciliar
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
        <PageToolbar className="rounded-control border px-2 py-2" actions={<Button onClick={onCreate}>Nueva factura</Button>} />
      ) : null}
      <div className="max-w-full overflow-x-auto rounded-surface border bg-card">
        <table className="w-full min-w-[1040px] text-sm [&_tbody_tr]:h-10 [&_td]:py-0 [&_th]:py-0 [&_thead_tr]:h-9">
          <thead className="bg-muted/40 text-left">
            <tr>
              <th className="px-3 py-2">Interno</th>
              <th className="px-3 py-2">Factura proveedor</th>
              <th className="px-3 py-2">Proveedor</th>
              <th className="px-3 py-2">Fecha</th>
              <th className="px-3 py-2">Estado conciliación</th>
              <th className="px-3 py-2">Albaranes</th>
              <th className="px-3 py-2">Líneas</th>
              <th className="px-3 py-2">Diff</th>
              <th className="px-3 py-2 text-right">Acciones</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr
                key={item.id}
                className="cursor-pointer border-t hover:bg-muted/20"
                onClick={() => onViewDetail(item)}
              >
                <td className="px-3 py-2 font-medium">{item.internalNumber}</td>
                <td className="px-3 py-2">{item.invoiceNumber ?? '-'}</td>
                <td className="px-3 py-2">{item.supplier?.name ?? item.supplierId}</td>
                <td className="px-3 py-2">{formatDateOnly(item.invoiceDate)}</td>
                <td className="px-3 py-2">{item.reconciliationStatus ?? 'PENDING'}</td>
                <td className="px-3 py-2">{item.receipts?.length ?? 0}</td>
                <td className="px-3 py-2">{item.lines?.length ?? 0}</td>
                <td className="px-3 py-2 text-xs text-muted-foreground">
                  {item.reconciliationStatus === 'MISMATCH'
                    ? `${((item.reconciliationDiff as { issues?: unknown[] } | null)?.issues ?? []).length} issues`
                    : '-'}
                </td>
                <td
                  className="px-3 py-2 text-right"
                  onClick={(event) => event.stopPropagation()}
                >
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={(event) => event.stopPropagation()}
                      >
                        <MoreVertical className="h-4 w-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onClick={() => onViewDetail(item)}>
                        Ver detalle
                      </DropdownMenuItem>
                      {canWrite ? (
                        <DropdownMenuItem onClick={() => onEdit(item)}>
                          Editar
                        </DropdownMenuItem>
                      ) : null}
                      {canWrite ? (
                        <DropdownMenuItem onClick={() => onLinkReceipts(item)}>
                          Vincular GR
                        </DropdownMenuItem>
                      ) : null}
                      {canWrite ? (
                        <DropdownMenuItem onClick={() => onReconcile(item)}>
                          Conciliar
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
