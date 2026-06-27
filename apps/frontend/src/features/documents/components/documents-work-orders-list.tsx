import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
  type Column,
  type SortingState,
} from '@tanstack/react-table'
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronDown, Lock, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { WorkOrderStatusBadge } from '@/features/workOrders/components/work-order-status-badge'
import type { WorkOrderListItem, WorkOrderStatus } from '@/features/workOrders/model/types'
import { useIsMobile } from '@/shared/hooks/use-is-mobile'
import { EmptyState } from '@/shared/ui/states'
import { cn } from '@/lib/utils'

type Variant = 'repair-orders' | 'invoices'

const STATUS_FILTER_OPTIONS: Array<{ value: WorkOrderStatus | 'all'; label: string }> = [
  { value: 'all', label: 'Todos los estados' },
  { value: 'RECEIVED', label: 'Recibido' },
  { value: 'IN_PROGRESS', label: 'En progreso' },
  { value: 'WAITING_PARTS', label: 'Esperando piezas' },
  { value: 'PENDING_REPAIR', label: 'Pendiente reparación' },
  { value: 'DONE', label: 'Listo' },
  { value: 'CANCELLED', label: 'Cancelado' },
]

function formatDate(value?: string | null) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleDateString('es-ES', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  })
}

function vehicleLabel(vehicle: WorkOrderListItem['vehicle']) {
  if (!vehicle) return '—'
  const extra = [vehicle.brand, vehicle.model].filter(Boolean).join(' ')
  return extra ? `${vehicle.plate} · ${extra}` : vehicle.plate
}

function InvoicedBadge() {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700 ring-1 ring-indigo-200">
      <Lock className="h-3 w-3" aria-hidden="true" />
      Facturada
    </span>
  )
}

function SortHeader({
  column,
  label,
}: {
  column: Column<WorkOrderListItem, unknown>
  label: string
}) {
  const sorted = column.getIsSorted()
  return (
    <button
      type="button"
      onClick={column.getToggleSortingHandler()}
      className="flex items-center gap-1 font-medium text-muted-foreground hover:text-foreground"
    >
      {label}
      {sorted === 'asc' ? (
        <ArrowUp className="h-3.5 w-3.5" />
      ) : sorted === 'desc' ? (
        <ArrowDown className="h-3.5 w-3.5" />
      ) : (
        <ArrowUpDown className="h-3.5 w-3.5 opacity-40" />
      )}
    </button>
  )
}

function StatusFilter({
  value,
  onChange,
}: {
  value: WorkOrderStatus | 'all'
  onChange: (value: WorkOrderStatus | 'all') => void
}) {
  const active = STATUS_FILTER_OPTIONS.find((option) => option.value === value)
  const isFiltered = value !== 'all'
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm" className="h-11 gap-1 md:h-9">
          Estado
          {isFiltered ? (
            <span className="rounded-sm bg-primary/10 px-1 text-xs font-medium text-primary">
              {active?.label}
            </span>
          ) : null}
          <ChevronDown className="h-3.5 w-3.5 opacity-60" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {STATUS_FILTER_OPTIONS.map((option) => (
          <DropdownMenuCheckboxItem
            key={option.value}
            checked={value === option.value}
            onCheckedChange={() => onChange(option.value)}
          >
            {option.label}
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function DocumentsWorkOrdersList({
  items,
  variant,
}: {
  items: WorkOrderListItem[]
  variant: Variant
}) {
  const navigate = useNavigate()
  const isMobile = useIsMobile()
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<WorkOrderStatus | 'all'>('all')
  const [sorting, setSorting] = useState<SortingState>([
    variant === 'invoices'
      ? { id: 'invoicedAt', desc: true }
      : { id: 'createdAt', desc: true },
  ])

  const filteredItems = useMemo(() => {
    const term = search.trim().toLowerCase()
    return items.filter((item) => {
      if (statusFilter !== 'all' && item.status !== statusFilter) return false
      if (!term) return true
      const haystack = [
        item.internalNumber,
        item.invoiceNumber ?? '',
        item.customer?.name ?? '',
        item.vehicle?.plate ?? '',
        item.vehicle?.brand ?? '',
        item.vehicle?.model ?? '',
      ]
        .join(' ')
        .toLowerCase()
      return haystack.includes(term)
    })
  }, [items, search, statusFilter])

  const columns = useMemo(() => {
    const helper = createColumnHelper<WorkOrderListItem>()
    const customerColumn = helper.accessor((row) => row.customer?.name ?? '', {
      id: 'customer',
      header: ({ column }) => <SortHeader column={column} label="Cliente" />,
      cell: (info) => <span>{info.getValue() || '—'}</span>,
    })
    const vehicleColumn = helper.accessor((row) => row.vehicle?.plate ?? '', {
      id: 'vehicle',
      header: 'Vehículo',
      enableSorting: false,
      cell: (info) => (
        <span className="text-muted-foreground">{vehicleLabel(info.row.original.vehicle)}</span>
      ),
    })
    const statusColumn = helper.accessor('status', {
      id: 'status',
      header: ({ column }) => <SortHeader column={column} label="Estado" />,
      cell: (info) => <WorkOrderStatusBadge status={info.getValue()} showDot={false} />,
    })

    if (variant === 'invoices') {
      return [
        helper.accessor((row) => row.invoiceNumber ?? '', {
          id: 'invoiceNumber',
          header: ({ column }) => <SortHeader column={column} label="Nº factura" />,
          cell: (info) => (
            <span className="font-medium text-foreground">{info.getValue() || '—'}</span>
          ),
        }),
        helper.accessor((row) => row.invoicedAt ?? '', {
          id: 'invoicedAt',
          header: ({ column }) => <SortHeader column={column} label="Fecha" />,
          cell: (info) => (
            <span className="text-muted-foreground">{formatDate(info.row.original.invoicedAt)}</span>
          ),
        }),
        customerColumn,
        vehicleColumn,
        helper.accessor('internalNumber', {
          id: 'internalNumber',
          header: ({ column }) => <SortHeader column={column} label="Orden" />,
          cell: (info) => <span className="text-muted-foreground">#{info.getValue()}</span>,
        }),
        statusColumn,
      ]
    }

    return [
      helper.accessor('internalNumber', {
        id: 'internalNumber',
        header: ({ column }) => <SortHeader column={column} label="Orden" />,
        cell: (info) => <span className="font-medium text-foreground">#{info.getValue()}</span>,
      }),
      customerColumn,
      vehicleColumn,
      statusColumn,
      helper.accessor('createdAt', {
        id: 'createdAt',
        header: ({ column }) => <SortHeader column={column} label="Fecha" />,
        cell: (info) => (
          <span className="text-muted-foreground">{formatDate(info.getValue())}</span>
        ),
      }),
      helper.display({
        id: 'invoiced',
        header: '',
        cell: (info) => (info.row.original.invoicedAt ? <InvoicedBadge /> : null),
      }),
    ]
  }, [variant])

  const table = useReactTable({
    data: filteredItems,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  })

  const sortedItems = table.getRowModel().rows.map((row) => row.original)

  const toolbar = (
    <div className="flex flex-wrap items-center gap-2">
      <div className="relative min-w-0 flex-1 md:max-w-xs md:flex-none">
        <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Buscar por orden, cliente, matrícula..."
          className="h-11 w-full rounded-md border bg-background pl-8 pr-3 text-sm md:h-9"
        />
      </div>
      <StatusFilter value={statusFilter} onChange={setStatusFilter} />
      <span className="ml-auto hidden text-sm text-muted-foreground md:inline">
        {filteredItems.length}{' '}
        {variant === 'invoices' ? 'facturas' : 'órdenes'}
      </span>
    </div>
  )

  return (
    <div className="space-y-3">
      {toolbar}

      {sortedItems.length === 0 ? (
        <EmptyState
          title={variant === 'invoices' ? 'Sin facturas' : 'Sin órdenes'}
          subtitle="No hay documentos que coincidan con los filtros."
        />
      ) : isMobile ? (
        <div className="space-y-2">
          {sortedItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => navigate(`/work-orders/${item.id}`)}
              className="block w-full rounded-lg border bg-card p-3 text-left active:bg-muted/30"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-sm font-medium">
                  {variant === 'invoices' ? item.invoiceNumber ?? '—' : `#${item.internalNumber}`}
                </span>
                <div className="flex shrink-0 items-center gap-1.5">
                  {variant === 'repair-orders' && item.invoicedAt ? <InvoicedBadge /> : null}
                  <WorkOrderStatusBadge status={item.status} showDot={false} />
                </div>
              </div>
              <p className="mt-1 truncate text-sm text-muted-foreground">
                {item.customer?.name ?? 'Sin cliente'}
              </p>
              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                <span>{vehicleLabel(item.vehicle)}</span>
                {variant === 'invoices' ? <span>OT #{item.internalNumber}</span> : null}
                <span>
                  {formatDate(variant === 'invoices' ? item.invoicedAt : item.createdAt)}
                </span>
              </div>
            </button>
          ))}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border bg-card">
          <table className="w-full min-w-[760px] text-sm">
            <thead className="bg-muted/50 text-left">
              {table.getHeaderGroups().map((headerGroup) => (
                <tr key={headerGroup.id}>
                  {headerGroup.headers.map((header) => (
                    <th key={header.id} className="px-3 py-2.5">
                      {header.isPlaceholder
                        ? null
                        : flexRender(header.column.columnDef.header, header.getContext())}
                    </th>
                  ))}
                </tr>
              ))}
            </thead>
            <tbody>
              {table.getRowModel().rows.map((row) => (
                <tr
                  key={row.id}
                  onClick={() => navigate(`/work-orders/${row.original.id}`)}
                  className={cn(
                    'cursor-pointer border-t transition-colors hover:bg-muted/30',
                  )}
                >
                  {row.getVisibleCells().map((cell) => (
                    <td key={cell.id} className="px-3 py-2.5 align-middle">
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
