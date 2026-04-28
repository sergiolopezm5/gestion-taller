import { type ReactNode, useEffect, useMemo, useState } from 'react'
import {
  DndContext,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { GripVertical, Plus, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useIsMobile } from '@/shared/hooks/use-is-mobile'
import { cn } from '@/lib/utils'

type BreakpointKey = 'xl' | 'lg' | 'md' | 'sm'

const BREAKPOINT_MIN_WIDTH: Record<BreakpointKey, number> = {
  xl: 1280,
  lg: 1100,
  md: 1024,
  sm: 640,
}

export type EditableTableColumn = {
  key: string
  header: ReactNode
  width?: string
  minWidthPx?: number
  priority?: 'primary' | 'secondary' | 'optional'
  hideBelow?: BreakpointKey
  multiline?: boolean
  headerClassName?: string
  cellClassName?: string
  className?: string
}

export type TableRow = {
  id: string
  cells: ReactNode[]
  onClick?: () => void
  onDelete?: () => void
  deleting?: boolean
}

function SortableRow({
  row,
  compact,
  columns,
  visibleIndexes,
  hideDragHandleUntilHover,
}: {
  row: TableRow
  compact?: boolean
  columns: EditableTableColumn[]
  visibleIndexes: number[]
  hideDragHandleUntilHover?: boolean
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: row.id,
  })

  return (
    <tr
      ref={setNodeRef}
      style={{
        transform: transform
          ? `translate3d(${Math.round(transform.x)}px, ${Math.round(transform.y)}px, 0)`
          : undefined,
        transition,
      }}
      className={cn('group border-t transition-colors hover:bg-muted/20', isDragging && 'bg-muted/30')}
      onClick={(event) => {
        const target = event.target as HTMLElement
        if (target.closest('input,select,textarea,button,[data-stop-row-click="true"]')) return
        row.onClick?.()
      }}
    >
      <td className={cn('w-10 pl-2 pr-0 text-muted-foreground', compact ? 'py-1.5' : 'py-2')}>
        <button
          type="button"
          className={cn(
            'inline-flex h-7 w-7 items-center justify-center rounded-md border border-transparent transition hover:border-border hover:bg-white',
            hideDragHandleUntilHover && 'opacity-0 group-hover:opacity-100',
          )}
          {...attributes}
          {...listeners}
          onClick={(event) => event.stopPropagation()}
          aria-label="Reordenar fila"
        >
          <GripVertical className="h-4 w-4" />
        </button>
      </td>
      {visibleIndexes.map((columnIndex) => (
        <td
          key={`${row.id}-${columnIndex}`}
          className={cn(
            'px-2 align-top',
            compact ? 'py-1.5' : 'py-2',
            columns[columnIndex]?.multiline && 'min-w-0',
            columns[columnIndex]?.cellClassName,
          )}
        >
          {row.cells[columnIndex]}
        </td>
      ))}
      <td className={cn('w-11 pl-0 pr-2 text-right', compact ? 'py-1.5' : 'py-2')}>
        {row.onDelete ? (
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation()
              row.onDelete?.()
            }}
            disabled={row.deleting}
            className="text-lg leading-none text-muted-foreground hover:text-destructive"
            aria-label="Eliminar fila"
          >
            <X className="h-4 w-4" />
          </button>
        ) : null}
      </td>
    </tr>
  )
}

function SortableMobileCard({
  row,
  mobileCardRenderer,
}: {
  row: TableRow
  mobileCardRenderer: (row: TableRow) => ReactNode
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: row.id,
  })

  return (
    <div
      ref={setNodeRef}
      style={{
        transform: transform
          ? `translate3d(${Math.round(transform.x)}px, ${Math.round(transform.y)}px, 0)`
          : undefined,
        transition,
      }}
      className={cn('group relative', isDragging && 'z-10 opacity-80')}
    >
      <div className="relative rounded-lg border bg-card p-3 active:bg-muted/30">
        <button
          type="button"
          className="absolute left-1 top-1/2 -translate-y-1/2 touch-none p-1 text-muted-foreground"
          {...attributes}
          {...listeners}
          aria-label="Reordenar fila"
        >
          <GripVertical className="h-4 w-4" />
        </button>
        {row.onDelete ? (
          <button
            type="button"
            onClick={() => row.onDelete?.()}
            disabled={row.deleting}
            className="absolute right-2 top-2 p-1 text-muted-foreground"
            aria-label="Eliminar"
          >
            <X className="h-4 w-4" />
          </button>
        ) : null}
        <div className="pl-5 pr-5" onClick={() => row.onClick?.()}>
          {mobileCardRenderer(row)}
        </div>
      </div>
    </div>
  )
}

export function ReorderableEditableTable({
  icon,
  columns,
  rows,
  placeholderRow,
  addLabel,
  onAdd,
  onReorder,
  tableLayout = 'fixed',
  compact = true,
  headerAlign = 'center',
  hideDragHandleUntilHover = true,
  allowHorizontalScrollFallback = true,
  responsiveMode = 'hide-secondary',
  mobileCardRenderer,
}: {
  title?: ReactNode
  icon?: ReactNode
  columns: EditableTableColumn[]
  rows: TableRow[]
  placeholderRow?: ReactNode
  addLabel: string
  onAdd: () => void
  onReorder?: (orderedIds: string[]) => void
  tableLayout?: 'fixed' | 'auto'
  compact?: boolean
  headerAlign?: 'left' | 'center' | 'right'
  hideDragHandleUntilHover?: boolean
  allowHorizontalScrollFallback?: boolean
  responsiveMode?: 'hide-secondary' | 'scroll' | 'expandable'
  mobileCardRenderer?: (row: TableRow) => ReactNode
}) {
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }))
  const rowIds = rows.map((row) => row.id)
  const isMobile = useIsMobile()
  const [viewportWidth, setViewportWidth] = useState<number | null>(null)

  useEffect(() => {
    const handleResize = () => setViewportWidth(window.innerWidth)
    handleResize()
    window.addEventListener('resize', handleResize)
    return () => window.removeEventListener('resize', handleResize)
  }, [])

  const visibleIndexes = useMemo(() => {
    return columns
      .map((column, index) => ({ column, index }))
      .filter(({ column }) => {
        if (responsiveMode !== 'hide-secondary') return true
        if (!column.hideBelow || viewportWidth == null) return true
        return viewportWidth >= BREAKPOINT_MIN_WIDTH[column.hideBelow]
      })
      .map(({ index }) => index)
  }, [columns, responsiveMode, viewportWidth])

  const visibleColumns = useMemo(
    () => visibleIndexes.map((index) => columns[index]),
    [columns, visibleIndexes],
  )

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event
    if (!over || active.id === over.id) return
    const from = rowIds.findIndex((id) => id === active.id)
    const to = rowIds.findIndex((id) => id === over.id)
    if (from < 0 || to < 0) return
    const next = [...rowIds]
    const [moved] = next.splice(from, 1)
    next.splice(to, 0, moved)
    onReorder?.(next)
  }

  if (isMobile && mobileCardRenderer) {
    return (
      <div className="rounded-xl border bg-white">
        <div className="space-y-2 p-2">
          {rows.length === 0 && placeholderRow ? (
            <div className="px-2 py-4 text-center text-sm text-muted-foreground">Sin elementos</div>
          ) : null}
          {rows.length > 0 ? (
            <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
              <SortableContext items={rowIds} strategy={verticalListSortingStrategy}>
                {rows.map((row) => (
                  <SortableMobileCard
                    key={row.id}
                    row={row}
                    mobileCardRenderer={mobileCardRenderer}
                  />
                ))}
              </SortableContext>
            </DndContext>
          ) : null}
          <Button className="w-full text-primary" type="button" variant="ghost" size="sm" onClick={onAdd}>
            <Plus className="h-4 w-4 text-primary" />
            {addLabel}
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div className="rounded-xl border bg-white">
      <div className={cn(allowHorizontalScrollFallback && 'overflow-x-auto')}>
        <table className={cn('w-full text-sm', tableLayout === 'fixed' ? 'table-fixed' : 'table-auto')}>
          <colgroup>
            <col style={{ width: '40px', minWidth: '40px' }} />
            {visibleColumns.map((column) => (
              <col
                key={column.key}
                style={{
                  width: column.width,
                  minWidth: column.minWidthPx ? `${column.minWidthPx}px` : undefined,
                }}
              />
            ))}
            <col style={{ width: '44px', minWidth: '44px' }} />
          </colgroup>

          <thead className="bg-muted/30 text-left">
            <tr>
              <th className="w-10 pl-4 pr-2 py-2 text-center text-primary">{icon}</th>
              {visibleColumns.map((column) => (
                <th
                  key={column.key}
                  className={cn(
                    'px-2 py-2 font-semibold whitespace-nowrap',
                    headerAlign === 'center' && 'text-center',
                    headerAlign === 'right' && 'text-right',
                    column.className,
                    column.headerClassName,
                  )}
                >
                  {column.header}
                </th>
              ))}
              <th className="w-11 px-2 py-2" />
            </tr>
          </thead>

          <tbody>
            {rows.length === 0 && placeholderRow ? placeholderRow : null}
            {rows.length > 0 ? (
              <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
                <SortableContext items={rowIds} strategy={verticalListSortingStrategy}>
                  {rows.map((row) => (
                    <SortableRow
                      key={row.id}
                      row={row}
                      columns={columns}
                      visibleIndexes={visibleIndexes}
                      compact={compact}
                      hideDragHandleUntilHover={hideDragHandleUntilHover}
                    />
                  ))}
                </SortableContext>
              </DndContext>
            ) : null}

            <tr className="border-t">
              <td colSpan={visibleColumns.length + 2} className="px-2 py-2">
                <Button className="text-primary" type="button" variant="ghost" size="sm" onClick={onAdd}>
                  <Plus className="h-4 w-4 text-primary" />
                  {addLabel}
                </Button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  )
}
