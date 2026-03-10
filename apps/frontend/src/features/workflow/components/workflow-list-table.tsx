import { useMemo, useState, type MouseEventHandler } from 'react'
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  type SortingState,
  useReactTable,
} from '@tanstack/react-table'
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react'
import { WorkOrderStatusBadge } from '@/features/workOrders/components/work-order-status-badge'
import type { WorkOrderListItem, WorkOrderStatus } from '@/features/workOrders/model/types'
import { AddTagMenu, TagChip } from '@/features/workflow/components/work-order-workflow-card'
import type { WorkflowTagColorKey } from '@/features/workflow/model/types'
import {
  WORKFLOW_LIST_COLUMNS,
  type WorkflowListColumnKey,
} from '@/features/workflow/model/workflow-list-columns'
import { WorkflowListColumnsMenu } from '@/features/workflow/components/workflow-list-columns-menu'
import { EmptyState } from '@/shared/ui/states'

function formatDate(value: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '-'
  return new Intl.DateTimeFormat('es-ES', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date)
}

function getVehicleBrandModel(item: WorkOrderListItem) {
  const brandModel = [item.vehicle?.brand, item.vehicle?.model].filter(Boolean).join(' ')
  return brandModel || 'Pendiente asignar'
}

function SortHeader({
  label,
  sorted,
  onClick,
}: {
  label: string
  sorted: false | 'asc' | 'desc'
  onClick?: MouseEventHandler<HTMLButtonElement>
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!onClick}
      className="inline-flex items-center gap-1 font-medium text-slate-700 hover:text-slate-900"
    >
      <span>{label}</span>
      {sorted === 'asc' ? (
        <ArrowUp className="h-3.5 w-3.5" />
      ) : sorted === 'desc' ? (
        <ArrowDown className="h-3.5 w-3.5" />
      ) : (
        <ArrowUpDown className="h-3.5 w-3.5 opacity-60" />
      )}
    </button>
  )
}

const columnHelper = createColumnHelper<WorkOrderListItem>()

export function WorkflowListTable({
  items,
  visibleColumns,
  onVisibleColumnsChange,
  onRowClick,
  onStatusChange,
  onAddTag,
  onRemoveTag,
  changingStatusId,
}: {
  items: WorkOrderListItem[]
  visibleColumns: WorkflowListColumnKey[]
  onVisibleColumnsChange: (next: WorkflowListColumnKey[]) => void
  onRowClick: (workOrderId: string) => void
  onStatusChange: (id: string, status: WorkOrderStatus) => void
  onAddTag: (item: WorkOrderListItem, payload: { tag: string; colorKey: WorkflowTagColorKey }) => void | Promise<void>
  onRemoveTag: (item: WorkOrderListItem, tag: string) => void | Promise<void>
  changingStatusId?: string
}) {
  const [sorting, setSorting] = useState<SortingState>([{ id: 'createdAt', desc: true }])

  const columns = useMemo(
    () => [
      columnHelper.accessor((row) => row.internalNumber, {
        id: 'orderId',
        header: ({ column }) => (
          <SortHeader
            label="OT"
            sorted={column.getIsSorted()}
            onClick={column.getToggleSortingHandler()}
          />
        ),
        cell: ({ row }) => (
          <span className="font-medium text-primary">{row.original.internalNumber}</span>
        ),
      }),
      columnHelper.accessor((row) => row.customer?.name ?? '', {
        id: 'customerName',
        header: ({ column }) => (
          <SortHeader
            label="Cliente"
            sorted={column.getIsSorted()}
            onClick={column.getToggleSortingHandler()}
          />
        ),
        cell: ({ row }) => row.original.customer?.name ?? 'Pendiente asignar',
      }),
      columnHelper.accessor((row) => row.vehicle?.plate ?? '', {
        id: 'vehiclePlate',
        header: ({ column }) => (
          <SortHeader
            label="Matrícula"
            sorted={column.getIsSorted()}
            onClick={column.getToggleSortingHandler()}
          />
        ),
        cell: ({ row }) => row.original.vehicle?.plate ?? 'Pendiente asignar',
      }),
      columnHelper.accessor((row) => getVehicleBrandModel(row), {
        id: 'vehicleBrandModel',
        header: ({ column }) => (
          <SortHeader
            label="Vehículo"
            sorted={column.getIsSorted()}
            onClick={column.getToggleSortingHandler()}
          />
        ),
        cell: ({ row }) => getVehicleBrandModel(row.original),
      }),
      columnHelper.accessor((row) => row.status, {
        id: 'status',
        header: ({ column }) => (
          <SortHeader
            label="Estado"
            sorted={column.getIsSorted()}
            onClick={column.getToggleSortingHandler()}
          />
        ),
        cell: ({ row }) => (
          <div className="flex items-center gap-2">
            <WorkOrderStatusBadge status={row.original.status} />
            <select
              value={row.original.status}
              onClick={(event) => event.stopPropagation()}
              onChange={(event) => {
                event.stopPropagation()
                onStatusChange(row.original.id, event.target.value as WorkOrderStatus)
              }}
              disabled={changingStatusId === row.original.id}
              className="rounded-md border bg-background px-2 py-1 text-xs"
            >
              {(
                ['RECEIVED', 'IN_PROGRESS', 'WAITING_PARTS', 'PENDING_REPAIR', 'DONE', 'CANCELLED'] as const
              ).map((status) => (
                <option key={status} value={status}>
                  {status}
                </option>
              ))}
            </select>
          </div>
        ),
      }),
      columnHelper.accessor((row) => row.tags.join(' | '), {
        id: 'tags',
        header: ({ column }) => (
          <SortHeader
            label="Tags"
            sorted={column.getIsSorted()}
            onClick={column.getToggleSortingHandler()}
          />
        ),
        sortingFn: (rowA, rowB) => rowA.original.tags.length - rowB.original.tags.length,
        cell: ({ row }) => (
          <div className="flex flex-wrap items-center gap-1.5" onClick={(event) => event.stopPropagation()}>
            {row.original.tags.map((tag) => (
              <TagChip
                key={tag}
                tag={tag}
                colorKey={row.original.tagColors?.[tag] as WorkflowTagColorKey | undefined}
                editable
                onRemove={() => onRemoveTag(row.original, tag)}
              />
            ))}
            <AddTagMenu
              label="Nuevo tag"
              onAdd={(payload) => onAddTag(row.original, payload)}
            />
          </div>
        ),
      }),
      columnHelper.accessor((row) => row.km ?? -1, {
        id: 'km',
        header: ({ column }) => (
          <SortHeader
            label="KM"
            sorted={column.getIsSorted()}
            onClick={column.getToggleSortingHandler()}
          />
        ),
        cell: ({ row }) => (row.original.km == null ? '-' : row.original.km.toLocaleString('es-ES')),
      }),
      columnHelper.accessor((row) => row.consentGiven, {
        id: 'consentGiven',
        header: ({ column }) => (
          <SortHeader
            label="Consentimiento"
            sorted={column.getIsSorted()}
            onClick={column.getToggleSortingHandler()}
          />
        ),
        cell: ({ row }) => (
          <span className={row.original.consentGiven ? 'text-emerald-700' : 'text-slate-500'}>
            {row.original.consentGiven ? 'Firmado' : 'Pendiente'}
          </span>
        ),
      }),
      columnHelper.accessor((row) => row.createdAt, {
        id: 'createdAt',
        header: ({ column }) => (
          <SortHeader
            label="Creada"
            sorted={column.getIsSorted()}
            onClick={column.getToggleSortingHandler()}
          />
        ),
        cell: ({ row }) => formatDate(row.original.createdAt),
      }),
      columnHelper.accessor((row) => row.updatedAt, {
        id: 'updatedAt',
        header: ({ column }) => (
          <SortHeader
            label="Actualizada"
            sorted={column.getIsSorted()}
            onClick={column.getToggleSortingHandler()}
          />
        ),
        cell: ({ row }) => formatDate(row.original.updatedAt),
      }),
    ],
    [changingStatusId, onAddTag, onRemoveTag, onStatusChange],
  )

  const columnVisibility = useMemo(
    () =>
      Object.fromEntries(
        WORKFLOW_LIST_COLUMNS.map((column) => [column.key, visibleColumns.includes(column.key)]),
      ),
    [visibleColumns],
  )

  const table = useReactTable({
    data: items,
    columns,
    state: {
      sorting,
      columnVisibility,
    },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  })

  function handleToggleColumn(key: WorkflowListColumnKey) {
    if (visibleColumns.includes(key)) {
      if (visibleColumns.length === 1) return
      onVisibleColumnsChange(visibleColumns.filter((current) => current !== key))
      return
    }
    onVisibleColumnsChange([...visibleColumns, key])
  }

  if (items.length === 0) {
    return <EmptyState title="No hay órdenes" subtitle="No hay resultados para la búsqueda actual." />
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-end">
        <WorkflowListColumnsMenu
          columns={WORKFLOW_LIST_COLUMNS}
          visibleColumnKeys={visibleColumns}
          onToggleColumn={handleToggleColumn}
        />
      </div>

      <div className="overflow-x-auto rounded-xl border bg-white">
        <table className="w-full min-w-[980px] text-sm">
          <thead className="border-b bg-slate-50/80 text-left">
            {table.getHeaderGroups().map((headerGroup) => (
              <tr key={headerGroup.id}>
                {headerGroup.headers.map((header) => (
                  <th key={header.id} className="px-3 py-2.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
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
                onClick={() => onRowClick(row.original.id)}
                className="cursor-pointer border-b last:border-b-0 hover:bg-slate-50"
              >
                {row.getVisibleCells().map((cell) => (
                  <td key={cell.id} className="px-3 py-3 align-top text-slate-700">
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
