import { useMemo, useState } from 'react'
import { useIsMobile } from '@/shared/hooks/use-is-mobile'
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  getPaginationRowModel,
  useReactTable,
  type SortingState,
  type VisibilityState,
} from '@tanstack/react-table'
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronDown, MoreVertical, Search, SlidersHorizontal } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuCheckboxItem,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import type { InventoryCategory } from '@/features/inventory/model/types'
import type { InventoryItem } from '@/features/inventory/model/types'
import { isLowStockItem } from '@/features/inventory/lib/ui'
import { formatCurrency, formatDecimal, formatTireDimensions } from '@/shared/lib/format'
import { EmptyState } from '@/shared/ui/states'
import { PageToolbar } from '@/shared/ui/page-toolbar'

const PAGE_SIZE = 20

const STATUS_OPTIONS = [
  { value: 'all', label: 'Todos' },
  { value: 'active', label: 'Activos' },
  { value: 'inactive', label: 'Inactivos' },
]

const STOCK_OPTIONS = [
  { value: 'all', label: 'Todos' },
  { value: 'low', label: 'Bajo stock' },
  { value: 'critical', label: 'Sin stock' },
]

const SEASON_CLASSES: Record<string, string> = {
  SUMMER: 'bg-orange-100 text-orange-700',
  WINTER: 'bg-blue-100 text-blue-700',
  ALL_SEASON: 'bg-teal-100 text-teal-700',
}

const SEASON_LABELS: Record<string, string> = {
  SUMMER: 'Verano',
  WINTER: 'Invierno',
  ALL_SEASON: 'All season',
}

export function InventoryList({
  items,
  canWrite,
  mode,
  categories,
  onRowClick,
  onAdjust,
  onEditMaterial,
  onDelete,
  getCategoryName,
  getSubcategoryName,
}: {
  items: InventoryItem[]
  canWrite: boolean
  mode: 'materials' | 'tires'
  categories: InventoryCategory[]
  onRowClick: (item: InventoryItem) => void
  onAdjust: (item: InventoryItem) => void
  onEditMaterial: (item: InventoryItem) => void
  onDelete: (item: InventoryItem) => void
  getCategoryName: (id: string | null | undefined) => string
  getSubcategoryName: (id: string | null | undefined) => string
}) {
  const [globalFilter, setGlobalFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('active')
  const [stockFilter, setStockFilter] = useState<'all' | 'low' | 'critical'>('all')
  const [categoryFilterId, setCategoryFilterId] = useState('all')
  const [sorting, setSorting] = useState<SortingState>([])
  const [pagination, setPagination] = useState({ pageIndex: 0, pageSize: PAGE_SIZE })
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>({})

  const filteredItems = useMemo(() => {
    let result = items
    if (statusFilter === 'active') result = result.filter((i) => i.material.isActive)
    if (statusFilter === 'inactive') result = result.filter((i) => !i.material.isActive)
    if (stockFilter === 'low') result = result.filter((i) => isLowStockItem(i) && (i.onHand ?? i.quantity) > 0)
    if (stockFilter === 'critical') result = result.filter((i) => (i.onHand ?? i.quantity) <= 0)
    if (categoryFilterId !== 'all') result = result.filter((i) => i.material.categoryId === categoryFilterId)
    if (globalFilter.trim()) {
      const term = globalFilter.trim().toLowerCase()
      result = result.filter((i) =>
        [i.material.name, i.material.brand, i.material.sku, i.material.ean]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
          .includes(term),
      )
    }
    return result
  }, [items, statusFilter, stockFilter, categoryFilterId, globalFilter])

  const lowCount = useMemo(() => filteredItems.filter(isLowStockItem).length, [filteredItems])

  const columnHelper = createColumnHelper<InventoryItem>()

  const columns = useMemo(
    () =>
      mode === 'materials'
        ? [
            columnHelper.accessor((row) => row.material.sku, {
              id: 'sku',
              header: 'SKU',
              cell: (info) => (
                <span className="font-mono text-xs text-muted-foreground">{info.getValue() || 'Auto'}</span>
              ),
            }),
            columnHelper.accessor((row) => row.material.name, {
              id: 'name',
              header: 'Material',
              cell: (info) => (
                <div>
                  <p className="font-medium">{info.getValue()}</p>
                  <p className="text-xs text-muted-foreground">{info.row.original.material.brand}</p>
                </div>
              ),
              sortingFn: 'alphanumeric',
            }),
            columnHelper.accessor((row) => row.material.categoryId, {
              id: 'category',
              header: 'Categoría',
              cell: (info) => (
                <div>
                  <p>{getCategoryName(info.getValue())}</p>
                  {info.row.original.material.subcategoryId ? (
                    <p className="text-xs text-muted-foreground">
                      {getSubcategoryName(info.row.original.material.subcategoryId)}
                    </p>
                  ) : null}
                </div>
              ),
            }),
            columnHelper.accessor((row) => row.onHand ?? row.quantity, {
              id: 'stock',
              header: 'Stock',
              cell: (info) => (
                <StockBadge onHand={info.getValue()} minStock={info.row.original.effectiveMinStock} />
              ),
              sortingFn: 'basic',
            }),
            columnHelper.accessor((row) => row.lastCost, {
              id: 'lastCost',
              header: 'Coste',
              cell: (info) => (
                <div>
                  <p>{formatCurrency(info.getValue())}</p>
                  <p className="text-xs text-muted-foreground">
                    {formatCurrency(info.row.original.averageCost)} prom.
                  </p>
                </div>
              ),
              sortingFn: 'basic',
            }),
            columnHelper.display({
              id: 'actions',
              header: '',
              cell: (info) => (
                <ActionsCell
                  item={info.row.original}
                  canWrite={canWrite}
                  onView={onRowClick}
                  onEdit={onEditMaterial}
                  onAdjust={onAdjust}
                  onDelete={onDelete}
                />
              ),
            }),
          ]
        : [
            columnHelper.accessor((row) => row.material.sku, {
              id: 'sku',
              header: 'SKU',
              cell: (info) => (
                <span className="font-mono text-xs text-muted-foreground">{info.getValue() || 'Auto'}</span>
              ),
            }),
            columnHelper.accessor((row) => row.material.name, {
              id: 'name',
              header: 'Neumático',
              cell: (info) => (
                <div>
                  <p className="font-medium">{info.getValue()}</p>
                  <p className="text-xs text-muted-foreground">{info.row.original.material.brand}</p>
                </div>
              ),
              sortingFn: 'alphanumeric',
            }),
            columnHelper.accessor(
              (row) =>
                `${row.material.tireWidth ?? ''}/${row.material.tireProfile ?? ''}R${row.material.tireRim ?? ''}`,
              {
                id: 'dimensions',
                header: 'Dimensiones',
                cell: (info) => {
                  const m = info.row.original.material
                  return (
                    <div>
                      <p className="font-mono font-medium">
                        {formatTireDimensions(m.tireWidth, m.tireProfile, m.tireRim)}
                      </p>
                      {m.tireSeason ? <TireSeasonBadge season={m.tireSeason} /> : null}
                    </div>
                  )
                },
              },
            ),
            columnHelper.accessor((row) => row.onHand ?? row.quantity, {
              id: 'stock',
              header: 'Stock',
              cell: (info) => (
                <StockBadge onHand={info.getValue()} minStock={info.row.original.effectiveMinStock} />
              ),
              sortingFn: 'basic',
            }),
            columnHelper.accessor((row) => row.lastCost, {
              id: 'lastCost',
              header: 'Coste',
              cell: (info) => (
                <div>
                  <p>{formatCurrency(info.getValue())}</p>
                  <p className="text-xs text-muted-foreground">
                    {formatCurrency(info.row.original.averageCost)} prom.
                  </p>
                </div>
              ),
              sortingFn: 'basic',
            }),
            columnHelper.display({
              id: 'actions',
              header: '',
              cell: (info) => (
                <ActionsCell
                  item={info.row.original}
                  canWrite={canWrite}
                  onView={onRowClick}
                  onEdit={onEditMaterial}
                  onAdjust={onAdjust}
                  onDelete={onDelete}
                />
              ),
            }),
          ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [mode, canWrite, getCategoryName, getSubcategoryName],
  )

  const table = useReactTable({
    data: filteredItems,
    columns,
    state: { sorting, pagination, columnVisibility },
    onSortingChange: setSorting,
    onPaginationChange: setPagination,
    onColumnVisibilityChange: setColumnVisibility,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    manualPagination: false,
  })

  const categoryOptions = useMemo(
    () => [
      { value: 'all', label: 'Todas' },
      ...categories.map((c) => ({ value: c.id, label: c.name })),
    ],
    [categories],
  )

  const isMobile = useIsMobile()

  if (items.length === 0) {
    return (
      <EmptyState
        title={mode === 'tires' ? 'No hay neumáticos en inventario' : 'No hay materiales en inventario'}
        subtitle="Crea un producto para comenzar a gestionar stock real."
      />
    )
  }

  const { pageIndex, pageSize } = table.getState().pagination
  const totalFiltered = filteredItems.length
  const from = pageIndex * pageSize + 1
  const to = Math.min((pageIndex + 1) * pageSize, totalFiltered)

  const paginatedItems = filteredItems.slice(pageIndex * pageSize, (pageIndex + 1) * pageSize)

  return (
    <div className="space-y-3">
      {/* Toolbar */}
      <PageToolbar className="rounded-control border px-2 py-2" filters={
        <>
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            className="h-11 rounded-control border bg-background pl-8 pr-3 text-base shadow-control placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring lg:h-[30px] lg:text-sm"
            placeholder="Buscar..."
            value={globalFilter}
            onChange={(e) => {
              setGlobalFilter(e.target.value)
              setPagination((p) => ({ ...p, pageIndex: 0 }))
            }}
          />
        </div>

        <FilterDropdown
          label="Estado"
          options={STATUS_OPTIONS}
          value={statusFilter}
          onChange={(v) => {
            setStatusFilter(v as typeof statusFilter)
            setPagination((p) => ({ ...p, pageIndex: 0 }))
          }}
        />

        <FilterDropdown
          label="Stock"
          options={STOCK_OPTIONS}
          value={stockFilter}
          onChange={(v) => {
            setStockFilter(v as typeof stockFilter)
            setPagination((p) => ({ ...p, pageIndex: 0 }))
          }}
        />

        {categories.length > 0 && (
          <FilterDropdown
            label="Categoría"
            options={categoryOptions}
            value={categoryFilterId}
            onChange={(v) => {
              setCategoryFilterId(v)
              setPagination((p) => ({ ...p, pageIndex: 0 }))
            }}
          />
        )}

        {!isMobile && <ColumnVisibilityDropdown table={table} />}
        </>
      }>

        <div className="ml-auto flex items-center gap-3 text-sm text-muted-foreground">
          <span>
            {totalFiltered} {mode === 'tires' ? 'neumáticos' : 'materiales'}
          </span>
          {lowCount > 0 ? <span className="font-medium text-amber-700">{lowCount} bajo stock</span> : null}
        </div>
      </PageToolbar>

      {/* Mobile cards */}
      {isMobile ? (
        <div className="space-y-2">
          {paginatedItems.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">Sin resultados para los filtros aplicados.</p>
          ) : (
            paginatedItems.map((item) => (
              <div
                key={item.id}
                onClick={() => onRowClick(item)}
                className="flex min-h-11 cursor-pointer items-start justify-between gap-2 rounded-surface border bg-card p-3 shadow-card active:bg-muted/40"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="truncate font-medium">{item.material.name}</p>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                    {item.material.brand ? <span>{item.material.brand}</span> : null}
                    {item.material.sku ? <span className="font-mono">{item.material.sku}</span> : null}
                    {mode === 'tires' && item.material.tireWidth ? (
                      <span className="font-mono">
                        {formatTireDimensions(item.material.tireWidth, item.material.tireProfile, item.material.tireRim)}
                      </span>
                    ) : null}
                  </div>
                  <div className="flex items-center gap-3 text-xs">
                    <StockBadge onHand={item.onHand ?? item.quantity} minStock={item.effectiveMinStock} />
                    <span className="text-muted-foreground">{formatCurrency(item.lastCost)}</span>
                  </div>
                </div>
                <div onClick={(e) => e.stopPropagation()}>
                  <ActionsCell
                    item={item}
                    canWrite={canWrite}
                    onView={onRowClick}
                    onEdit={onEditMaterial}
                    onAdjust={onAdjust}
                    onDelete={onDelete}
                  />
                </div>
              </div>
            ))
          )}
        </div>
      ) : (
      /* Desktop Table */
      <div className="max-w-full overflow-x-auto rounded-surface border bg-card">
        <table className="w-full min-w-[700px] text-sm">
          <thead className="bg-muted/50 text-left">
            {table.getHeaderGroups().map((headerGroup) => (
              <tr key={headerGroup.id}>
                {headerGroup.headers.map((header) => (
                  <th key={header.id} className="h-9 px-3 py-0">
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
            {table.getRowModel().rows.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className="px-3 py-8 text-center text-sm text-muted-foreground">
                  Sin resultados para los filtros aplicados.
                </td>
              </tr>
            ) : (
              table.getRowModel().rows.map((row) => (
                <tr
                  key={row.id}
                  onClick={() => onRowClick(row.original)}
                  className="h-10 cursor-pointer border-t transition-colors hover:bg-muted/30"
                >
                  {row.getVisibleCells().map((cell) => (
                    <td
                      key={cell.id}
                      className="px-3 py-0"
                      onClick={cell.column.id === 'actions' ? (e) => e.stopPropagation() : undefined}
                    >
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      )}

      {/* Pagination */}
      {totalFiltered > pageSize && (
        <div className="flex items-center justify-between px-1 text-sm text-muted-foreground">
          <span>
            {from}–{to} de {totalFiltered}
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

function ActionsCell({
  item,
  canWrite,
  onView,
  onEdit,
  onAdjust,
  onDelete,
}: {
  item: InventoryItem
  canWrite: boolean
  onView: (item: InventoryItem) => void
  onEdit: (item: InventoryItem) => void
  onAdjust: (item: InventoryItem) => void
  onDelete: (item: InventoryItem) => void
}) {
  return (
    <div className="flex justify-end">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="sm" className="h-11 w-11 p-0 lg:h-[30px] lg:w-[30px]">
            <MoreVertical className="h-4 w-4" />
            <span className="sr-only">Acciones</span>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onClick={() => onView(item)}>Ver detalle</DropdownMenuItem>
          {canWrite ? (
            <>
              <DropdownMenuItem onClick={() => onEdit(item)}>Editar</DropdownMenuItem>
              <DropdownMenuItem onClick={() => onAdjust(item)}>Ajustar stock</DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={() => onDelete(item)}
                className={item.material.isActive ? 'text-destructive focus:text-destructive' : ''}
              >
                {item.material.isActive ? 'Desactivar' : 'Activar'}
              </DropdownMenuItem>
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}

function FilterDropdown({
  label,
  options,
  value,
  onChange,
}: {
  label: string
  options: { value: string; label: string }[]
  value: string
  onChange: (value: string) => void
}) {
  const activeLabel = options.find((o) => o.value === value)?.label
  const isFiltered = value !== 'all'
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm" className="h-11 gap-1 lg:h-[30px]">
          {label}
          {isFiltered ? (
            <span className="rounded-sm bg-primary/10 px-1 text-xs font-medium">{activeLabel}</span>
          ) : null}
          <ChevronDown className="h-3.5 w-3.5 opacity-60" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        {options.map((opt) => (
          <DropdownMenuCheckboxItem
            key={opt.value}
            checked={value === opt.value}
            onCheckedChange={() => onChange(opt.value)}
          >
            {opt.label}
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function ColumnVisibilityDropdown({ table }: { table: ReturnType<typeof useReactTable<InventoryItem>> }) {
  const hideable = table.getAllColumns().filter((col) => col.getCanHide())
  if (hideable.length === 0) return null
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm" className="h-11 gap-1 lg:h-[30px]">
          <SlidersHorizontal className="h-3.5 w-3.5" />
          Columnas
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        {hideable.map((col) => (
          <DropdownMenuCheckboxItem
            key={col.id}
            checked={col.getIsVisible()}
            onCheckedChange={(val) => col.toggleVisibility(val)}
          >
            {col.id === 'sku'
              ? 'SKU'
              : col.id === 'name'
                ? 'Nombre'
                : col.id === 'category'
                  ? 'Categoría'
                  : col.id === 'dimensions'
                    ? 'Dimensiones'
                    : col.id === 'stock'
                      ? 'Stock'
                      : col.id === 'lastCost'
                        ? 'Coste'
                        : col.id}
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function StockBadge({ onHand, minStock }: { onHand: number; minStock?: number | null }) {
  const v = formatDecimal(onHand, 3)
  if (!minStock || minStock <= 0) {
    return (
      <span className="inline-flex rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
        {v}
      </span>
    )
  }
  const ratio = onHand / minStock
  if (ratio <= 0) {
    return (
      <span className="inline-flex rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-700">
        {v} · Crítico
      </span>
    )
  }
  if (ratio < 1) {
    return (
      <span className="inline-flex rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">
        {v} · Bajo
      </span>
    )
  }
  return (
    <span className="inline-flex rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-700">
      {v}
    </span>
  )
}

function TireSeasonBadge({ season }: { season: string }) {
  const cls = SEASON_CLASSES[season] ?? 'bg-slate-100 text-slate-700'
  const label = SEASON_LABELS[season] ?? season
  return (
    <span className={`mt-0.5 inline-flex rounded-full px-1.5 py-0.5 text-xs font-medium ${cls}`}>{label}</span>
  )
}
