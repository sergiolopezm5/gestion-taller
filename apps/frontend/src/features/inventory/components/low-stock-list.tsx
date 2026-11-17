import { useMemo, useState } from 'react'
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  getPaginationRowModel,
  useReactTable,
  type SortingState,
} from '@tanstack/react-table'
import { ArrowDown, ArrowUp, ArrowUpDown, MoreVertical } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import type { InventoryItem } from '@/features/inventory/model/types'
import { formatDecimal } from '@/shared/lib/format'
import { EmptyState } from '@/shared/ui/states'

const PAGE_SIZE = 20

export function LowStockList({
  items,
  canWrite,
  onEditMaterial,
  onManageSuppliers,
  onStartPurchase,
}: {
  items: InventoryItem[]
  canWrite: boolean
  onEditMaterial: (item: InventoryItem) => void
  onManageSuppliers: (item: InventoryItem) => void
  onStartPurchase: (item: InventoryItem) => void
}) {
  const [sorting, setSorting] = useState<SortingState>([{ id: 'deficit', desc: true }])
  const [pagination, setPagination] = useState({ pageIndex: 0, pageSize: PAGE_SIZE })

  const columnHelper = createColumnHelper<InventoryItem>()

  const columns = useMemo(
    () => [
      columnHelper.accessor((row) => row.material.name, {
        id: 'name',
        header: 'Producto',
        cell: (info) => (
          <div>
            <p className="font-medium">{info.getValue()}</p>
            <p className="text-xs text-muted-foreground">{info.row.original.material.brand}</p>
          </div>
        ),
        sortingFn: 'alphanumeric',
      }),
      columnHelper.accessor((row) => row.material.sku, {
        id: 'sku',
        header: 'SKU',
        cell: (info) => (
          <span className="font-mono text-xs text-muted-foreground">{info.getValue() || '-'}</span>
        ),
      }),
      columnHelper.accessor((row) => row.onHand ?? row.quantity, {
        id: 'stock',
        header: 'Stock actual',
        cell: (info) => {
          const onHand = info.getValue()
          const minStock = info.row.original.effectiveMinStock ?? 0
          const fillPct = minStock > 0 ? Math.min(100, Math.round((onHand / minStock) * 100)) : 100
          const barCls = fillPct <= 0 ? 'bg-red-500' : fillPct < 50 ? 'bg-amber-500' : 'bg-emerald-500'
          const stockCls = fillPct <= 0 ? 'text-red-700 font-medium' : 'text-amber-700 font-medium'
          return (
            <div>
              <span className={stockCls}>{formatDecimal(onHand, 3)}</span>
              <div className="mt-1 h-1.5 w-20 overflow-hidden rounded-full bg-muted">
                <div className={`h-full rounded-full transition-all ${barCls}`} style={{ width: `${fillPct}%` }} />
              </div>
            </div>
          )
        },
        sortingFn: 'basic',
      }),
      columnHelper.accessor((row) => row.effectiveMinStock ?? 0, {
        id: 'minStock',
        header: 'Mínimo',
        cell: (info) => (
          <span className="text-muted-foreground">{formatDecimal(info.getValue(), 3)}</span>
        ),
        sortingFn: 'basic',
      }),
      columnHelper.accessor(
        (row) => Math.max(0, (row.effectiveMinStock ?? 0) - (row.onHand ?? row.quantity)),
        {
          id: 'deficit',
          header: 'Déficit',
          cell: (info) => {
            const deficit = info.getValue()
            return deficit > 0 ? (
              <span className="font-medium text-red-700">−{formatDecimal(deficit, 3)}</span>
            ) : (
              <span className="text-muted-foreground">—</span>
            )
          },
          sortingFn: 'basic',
        },
      ),
      columnHelper.accessor((row) => row.preferredSupplier?.supplierName ?? '-', {
        id: 'supplier',
        header: 'Proveedor preferido',
        cell: (info) => <span className="text-muted-foreground">{info.getValue()}</span>,
      }),
      columnHelper.display({
        id: 'actions',
        header: '',
        cell: (info) =>
          canWrite ? (
            <div className="flex justify-end">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="sm" className="h-11 w-11 p-0 lg:h-[30px] lg:w-[30px]">
                    <MoreVertical className="h-4 w-4" />
                    <span className="sr-only">Acciones</span>
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onClick={() => onEditMaterial(info.row.original)}>
                    Editar
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => onManageSuppliers(info.row.original)}>
                    Proveedores
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => onStartPurchase(info.row.original)}>
                    Reponer
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          ) : (
            <div className="text-right text-xs text-muted-foreground">Solo lectura</div>
          ),
      }),
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [canWrite],
  )

  const table = useReactTable({
    data: items,
    columns,
    state: { sorting, pagination },
    onSortingChange: setSorting,
    onPaginationChange: setPagination,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    manualPagination: false,
  })

  const { pageIndex, pageSize } = table.getState().pagination
  const totalItems = items.length
  const from = pageIndex * pageSize + 1
  const to = Math.min((pageIndex + 1) * pageSize, totalItems)

  if (items.length === 0) {
    return (
      <EmptyState
        title="Sin alertas de stock"
        subtitle="No hay productos por debajo del mínimo efectivo."
      />
    )
  }

  return (
    <div className="space-y-3">
      <div className="overflow-x-auto rounded-xl border">
        <table className="w-full min-w-[860px] text-sm">
          <thead className="bg-muted/40 text-left">
            {table.getHeaderGroups().map((headerGroup) => (
              <tr key={headerGroup.id}>
                {headerGroup.headers.map((header) => (
                  <th key={header.id} className="px-3 py-2.5">
                    {header.isPlaceholder ? null : header.column.getCanSort() ? (
                      <button
                        onClick={header.column.getToggleSortingHandler()}
                        className="flex items-center gap-1 font-medium text-muted-foreground hover:text-foreground"
                      >
                        {flexRender(header.column.columnDef.header, header.getContext())}
                        {header.column.getIsSorted() === 'asc' ? (
                          <ArrowUp className="h-3.5 w-3.5" />
                        ) : header.column.getIsSorted() === 'desc' ? (
                          <ArrowDown className="h-3.5 w-3.5" />
                        ) : (
                          <ArrowUpDown className="h-3.5 w-3.5 opacity-40" />
                        )}
                      </button>
                    ) : (
                      <span className="font-medium text-muted-foreground">
                        {flexRender(header.column.columnDef.header, header.getContext())}
                      </span>
                    )}
                  </th>
                ))}
              </tr>
            ))}
          </thead>
          <tbody>
            {table.getRowModel().rows.map((row) => (
              <tr key={row.id} className="border-t">
                {row.getVisibleCells().map((cell) => (
                  <td key={cell.id} className="px-3 py-2.5">
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {totalItems > pageSize && (
        <div className="flex items-center justify-between px-1 text-sm text-muted-foreground">
          <span>
            {from}–{to} de {totalItems}
          </span>
          <div className="flex gap-1">
            <Button
              size="sm"
              variant="outline"
              onClick={() => table.previousPage()}
              disabled={!table.getCanPreviousPage()}
            >
              ← Anterior
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => table.nextPage()}
              disabled={!table.getCanNextPage()}
            >
              Siguiente →
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
