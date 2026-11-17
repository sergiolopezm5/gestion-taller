import { useMemo, useState, type KeyboardEvent, type MouseEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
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
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronDown, Lock, MoreHorizontal, Search, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { WorkOrderStatusBadge } from '@/features/workOrders/components/work-order-status-badge'
import { getWorkOrderCustomerName, getWorkOrderVehiclePlate } from '@/features/workOrders/lib/work-order-display'
import type { WorkOrderListItem, WorkOrderStatus } from '@/features/workOrders/model/types'
import { useIsMobile } from '@/shared/hooks/use-is-mobile'
import { EmptyState } from '@/shared/ui/states'
import { cn } from '@/lib/utils'
import { deleteWorkOrderRequest } from '@/features/workOrders/api/work-orders-api'
import { useAuth } from '@/features/auth/model/auth-store'
import { isAdminLike } from '@/features/auth/lib/permissions'
import { useAppAlert } from '@/shared/ui/use-app-alert'
import { PageToolbar } from '@/shared/ui/page-toolbar'
import { WORK_ORDER_STATUS_LABELS, WORK_ORDER_STATUS_ORDER } from '@/features/workOrders/model/status'

type Variant = 'repair-orders' | 'invoices'

const STATUS_FILTER_OPTIONS: Array<{ value: WorkOrderStatus | 'all'; label: string }> = [
  { value: 'all', label: 'Todos los estados' },
  ...WORK_ORDER_STATUS_ORDER.map((status) => ({ value: status, label: WORK_ORDER_STATUS_LABELS[status] })),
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

function vehicleLabel(order: WorkOrderListItem) {
  const plate = getWorkOrderVehiclePlate(order)
  if (!plate) return '—'
  const extra = [order.vehicle?.brand, order.vehicle?.model].filter(Boolean).join(' ')
  return extra ? `${plate} · ${extra}` : plate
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
        <Button variant="outline" size="sm" className="h-11 gap-1 lg:h-[30px]">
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
  const queryClient = useQueryClient()
  const { user } = useAuth()
  const { alert, confirm } = useAppAlert()
  const isMobile = useIsMobile()
  const canDelete = variant === 'repair-orders' && isAdminLike(user?.role)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<WorkOrderStatus | 'all'>('all')
  const [sorting, setSorting] = useState<SortingState>([
    variant === 'invoices'
      ? { id: 'invoicedAt', desc: true }
      : { id: 'createdAt', desc: true },
  ])

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteWorkOrderRequest(id),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['documents-work-orders'] }),
        queryClient.invalidateQueries({ queryKey: ['work-orders'] }),
        queryClient.invalidateQueries({ queryKey: ['workflow-board'] }),
        queryClient.invalidateQueries({ queryKey: ['appointments'] }),
        queryClient.invalidateQueries({ queryKey: ['inventory'] }),
      ])
    },
  })

  async function requestDelete(item: WorkOrderListItem) {
    const accepted = await confirm({
      tone: 'danger',
      title: `Eliminar orden #${item.internalNumber}`,
      description:
        'Esta acción es definitiva. Se eliminarán sus servicios, tiempos, materiales e inspecciones. No se puede deshacer.',
      confirmAction: { label: 'Eliminar orden', variant: 'destructive' },
    })
    if (!accepted) return
    try {
      await deleteMutation.mutateAsync(item.id)
    } catch (error) {
      await alert({
        tone: 'danger',
        title: 'No se pudo eliminar la orden',
        description: error instanceof Error ? error.message : 'Se produjo un error inesperado.',
      })
    }
  }

  function DeleteMenu({ item }: { item: WorkOrderListItem }) {
    if (!canDelete || item.invoicedAt) return null
    return (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            disabled={deleteMutation.isPending && deleteMutation.variables === item.id}
            onClick={(event) => event.stopPropagation()}
            className="h-11 w-11 lg:h-[30px] lg:w-[30px]"
          >
            <MoreHorizontal className="h-4 w-4" />
            <span className="sr-only">Acciones de la orden</span>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" onClick={(event) => event.stopPropagation()}>
          <DropdownMenuItem
            className="text-destructive focus:bg-destructive/10 focus:text-destructive"
            onSelect={() => { void requestDelete(item) }}
          >
            <Trash2 className="mr-2 h-4 w-4" />
            Eliminar orden
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    )
  }

  const filteredItems = useMemo(() => {
    const term = search.trim().toLowerCase()
    return items.filter((item) => {
      if (statusFilter !== 'all' && item.status !== statusFilter) return false
      if (!term) return true
      const haystack = [
        item.internalNumber,
        item.invoiceNumber ?? '',
        getWorkOrderCustomerName(item) ?? '',
        getWorkOrderVehiclePlate(item) ?? '',
        item.vehicle?.brand ?? '',
        item.vehicle?.model ?? '',
      ]
        .join(' ')
        .toLowerCase()
      return haystack.includes(term)
    })
  }, [items, search, statusFilter])

  const columns = (() => {
    const helper = createColumnHelper<WorkOrderListItem>()
    const customerColumn = helper.accessor((row) => getWorkOrderCustomerName(row) ?? '', {
      id: 'customer',
      header: ({ column }) => <SortHeader column={column} label="Cliente" />,
      cell: (info) => <span>{info.getValue() || '—'}</span>,
    })
    const vehicleColumn = helper.accessor((row) => getWorkOrderVehiclePlate(row) ?? '', {
      id: 'vehicle',
      header: 'Vehículo',
      enableSorting: false,
      cell: (info) => (
        <span className="text-muted-foreground">{vehicleLabel(info.row.original)}</span>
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
      ...(canDelete
        ? [helper.display({
            id: 'actions',
            header: '',
            cell: (info) => <DeleteMenu item={info.row.original} />,
          })]
        : []),
    ]
  })()

  // TanStack Table intentionally exposes stable imperative helpers that the React compiler skips.
  // eslint-disable-next-line react-hooks/incompatible-library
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
    <PageToolbar className="rounded-control border px-2 py-2" filters={
      <>
      <div className="relative min-w-0 flex-1 md:max-w-xs md:flex-none">
        <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Buscar por orden, cliente, matrícula..."
          className="h-11 w-full rounded-control border bg-background pl-8 pr-3 text-base shadow-control lg:h-[30px] lg:text-sm"
        />
      </div>
      <StatusFilter value={statusFilter} onChange={setStatusFilter} />
      </>
    }>
      <span className="ml-auto hidden text-sm text-muted-foreground md:inline">
        {filteredItems.length}{' '}
        {variant === 'invoices' ? 'facturas' : 'órdenes'}
      </span>
    </PageToolbar>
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
            <div
              key={item.id}
              role="button"
              tabIndex={0}
              onClick={() => navigate(`/work-orders/${item.id}`)}
              onKeyDown={(event: KeyboardEvent<HTMLDivElement>) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault()
                  navigate(`/work-orders/${item.id}`)
                }
              }}
              className="block min-h-11 w-full rounded-surface border bg-card p-3 text-left shadow-card active:bg-muted/30"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-sm font-medium">
                  {variant === 'invoices' ? item.invoiceNumber ?? '—' : `#${item.internalNumber}`}
                </span>
                <div className="flex shrink-0 items-center gap-1.5">
                  {variant === 'repair-orders' && item.invoicedAt ? <InvoicedBadge /> : null}
                  <WorkOrderStatusBadge status={item.status} showDot={false} />
                  <span onClick={(event: MouseEvent<HTMLSpanElement>) => event.stopPropagation()}>
                    <DeleteMenu item={item} />
                  </span>
                </div>
              </div>
              <p className="mt-1 truncate text-sm text-muted-foreground">
                {getWorkOrderCustomerName(item) ?? 'Sin cliente'}
              </p>
              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                <span>{vehicleLabel(item)}</span>
                {variant === 'invoices' ? <span>OT #{item.internalNumber}</span> : null}
                <span>
                  {formatDate(variant === 'invoices' ? item.invoicedAt : item.createdAt)}
                </span>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="max-w-full overflow-x-auto rounded-surface border bg-card">
          <table className="w-full min-w-[760px] text-sm">
            <thead className="bg-muted/50 text-left">
              {table.getHeaderGroups().map((headerGroup) => (
                <tr key={headerGroup.id}>
                  {headerGroup.headers.map((header) => (
                    <th key={header.id} className="h-9 px-3 py-0">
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
                    'h-10 cursor-pointer border-t transition-colors hover:bg-muted/30',
                  )}
                >
                  {row.getVisibleCells().map((cell) => (
                    <td key={cell.id} className="px-3 py-0 align-middle">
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
