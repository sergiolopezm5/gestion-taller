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
import { AlertTriangle, EllipsisVertical, GripVertical, Pencil, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { AddButton } from '@/shared/ui/add-button'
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
  onEdit?: () => void
  onDelete?: () => void
  deleting?: boolean
  /** Con `menu`, el lápiz y la X se sustituyen por un ⋮ con estos `DropdownMenuItem`. */
  menu?: ReactNode
  /** `warning` pinta la fila en amarillo; `warning` es el texto de lo que falta. */
  tone?: 'warning'
  warning?: string
}

function RowWarning({ text }: { text: string }) {
  return (
    <p className="mt-0.5 flex items-center gap-1 px-2 text-xs font-medium text-warning">
      <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      {text}
    </p>
  )
}

function RowMenu({ row, hideUntilHover }: { row: TableRow; hideUntilHover?: boolean }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className={cn('text-muted-foreground', hideUntilHover && 'md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100 md:data-[state=open]:opacity-100')}
          aria-label="Acciones de la línea"
          onClick={(event) => event.stopPropagation()}
        >
          <EllipsisVertical className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">{row.menu}</DropdownMenuContent>
    </DropdownMenu>
  )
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
      className={cn(
        'group border-t transition-colors',
        row.tone === 'warning' ? 'bg-warning/10 hover:bg-warning/15' : 'hover:bg-muted/20',
        isDragging && 'bg-muted/30',
      )}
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
            'inline-flex h-11 w-11 touch-none items-center justify-center rounded-md border border-transparent transition hover:border-border hover:bg-card lg:h-[30px] lg:w-[30px]',
            hideDragHandleUntilHover && 'md:opacity-0 md:group-hover:opacity-100',
          )}
          {...attributes}
          {...listeners}
          onClick={(event) => event.stopPropagation()}
          aria-label="Reordenar fila"
        >
          <GripVertical className="h-4 w-4" />
        </button>
      </td>
      {visibleIndexes.map((columnIndex, position) => (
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
          {position === 0 && row.warning ? <RowWarning text={row.warning} /> : null}
        </td>
      ))}
      <td className={cn('whitespace-nowrap pl-0 pr-2 text-right', compact ? 'py-1.5' : 'py-2')}>
        {row.menu ? <RowMenu row={row} hideUntilHover={hideDragHandleUntilHover} /> : null}
        {!row.menu && row.onEdit ? (
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation()
              row.onEdit?.()
            }}
            className={cn(
              'inline-flex h-11 w-11 touch-manipulation items-center justify-center text-muted-foreground transition hover:text-primary lg:h-[30px] lg:w-[30px]',
              hideDragHandleUntilHover && 'md:opacity-0 md:group-hover:opacity-100',
            )}
            aria-label="Editar fila"
          >
            <Pencil className="h-4 w-4" />
          </button>
        ) : null}
        {!row.menu && row.onDelete ? (
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation()
              row.onDelete?.()
            }}
            disabled={row.deleting}
            className="inline-flex h-11 w-11 touch-manipulation items-center justify-center text-lg leading-none text-muted-foreground hover:text-destructive lg:h-[30px] lg:w-[30px]"
            aria-label="Eliminar fila"
          >
            <X className="h-4 w-4" />
          </button>
        ) : null}
      </td>
    </tr>
  )
}

function StaticRow({
  row,
  compact,
  columns,
  visibleIndexes,
}: {
  row: TableRow
  compact?: boolean
  columns: EditableTableColumn[]
  visibleIndexes: number[]
}) {
  return (
    <tr className={cn('border-t', row.tone === 'warning' && 'bg-warning/10')}>
      <td className={cn('w-10', compact ? 'py-1.5' : 'py-2')} />
      {visibleIndexes.map((columnIndex, position) => (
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
          {position === 0 && row.warning ? <RowWarning text={row.warning} /> : null}
        </td>
      ))}
      <td className={cn(compact ? 'py-1.5' : 'py-2')} />
    </tr>
  )
}

function SortableMobileCard({
  row,
  mobileCardRenderer,
  showDelete,
}: {
  row: TableRow
  mobileCardRenderer: (row: TableRow) => ReactNode
  showDelete: boolean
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
      className={cn(
        'group relative',
        row.tone === 'warning' ? 'bg-warning/10' : 'bg-card',
        isDragging && 'z-10 opacity-80 shadow-lg',
      )}
    >
      <div className="relative min-h-20 active:bg-muted/30">
        <button
          type="button"
          className="absolute inset-y-0 left-0 flex w-11 touch-none items-center justify-center text-muted-foreground"
          {...attributes}
          {...listeners}
          aria-label="Reordenar fila"
        >
          <GripVertical className="h-4 w-4" />
        </button>
        {row.menu ? (
          <div className="absolute right-0 top-0">
            <RowMenu row={row} />
          </div>
        ) : null}
        {!row.menu && row.onDelete && showDelete ? (
          <button
            type="button"
            onClick={() => row.onDelete?.()}
            disabled={row.deleting}
            className="absolute right-0 top-0 flex h-11 w-11 touch-manipulation items-center justify-center text-muted-foreground"
            aria-label="Eliminar"
          >
            <X className="h-4 w-4" />
          </button>
        ) : null}
        <div
          className={cn('min-h-20 py-3 pl-11 pr-3', (row.menu || (showDelete && row.onDelete)) && 'pr-11')}
          onClick={() => (row.onClick ?? row.onEdit)?.()}
        >
          {mobileCardRenderer(row)}
          {row.warning ? <RowWarning text={row.warning} /> : null}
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
  hideHeaderWhenEmpty = false,
  addInSummary = false,
  addLabelCompact,
  allowHorizontalScrollFallback = true,
  responsiveMode = 'hide-secondary',
  mobileCardRenderer,
  showMobileDelete = true,
  summary,
  readOnly = false,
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
  /** Sin filas no se pinta la cabecera de columnas (solo queda el botón de añadir). */
  hideHeaderWhenEmpty?: boolean
  /** Con filas y `summary`, el botón de añadir va a la izquierda de la fila de totales (sin fila propia). */
  addInSummary?: boolean
  /** Texto corto del botón de añadir en móvil con `addInSummary` («M.O.»); el nombre accesible sigue siendo `addLabel`. */
  addLabelCompact?: string
  allowHorizontalScrollFallback?: boolean
  responsiveMode?: 'hide-secondary' | 'scroll' | 'expandable'
  mobileCardRenderer?: (row: TableRow) => ReactNode
  showMobileDelete?: boolean
  summary?: {
    desktop: ReactNode
    mobile: ReactNode
  }
  /** Sin asas de arrastre, sin añadir y sin editar ni borrar filas. */
  readOnly?: boolean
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

  // Rows with both edit and delete need a wider trailing actions column.
  const trailingColWidth =
    !rows.some((row) => row.menu) && rows.some((row) => row.onEdit && row.onDelete) ? '76px' : '44px'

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
      <div className="overflow-hidden rounded-xl border bg-card">
        <div className="divide-y">
          {rows.length === 0 && placeholderRow ? (
            <div className="px-3 py-4 text-center text-sm text-muted-foreground">Sin elementos</div>
          ) : null}
          {rows.length > 0 && readOnly
            ? rows.map((row) => (
                <div key={row.id} className={cn('px-3 py-3', row.tone === 'warning' ? 'bg-warning/10' : 'bg-card')}>
                  {mobileCardRenderer(row)}
                  {row.warning ? <RowWarning text={row.warning} /> : null}
                </div>
              ))
            : null}
          {rows.length > 0 && !readOnly ? (
            <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
              <SortableContext items={rowIds} strategy={verticalListSortingStrategy}>
                {rows.map((row) => (
                  <SortableMobileCard
                    key={row.id}
                    row={row}
                    mobileCardRenderer={mobileCardRenderer}
                    showDelete={showMobileDelete}
                  />
                ))}
              </SortableContext>
            </DndContext>
          ) : null}
          {rows.length > 0 && summary && addInSummary ? (
            <div className="flex items-center gap-2 p-2">
              {readOnly ? null : (
                <AddButton aria-label={addLabel} className="shrink-0" onClick={onAdd}>
                  {addLabelCompact ?? addLabel}
                </AddButton>
              )}
              <div className="min-w-0 flex-1 overflow-hidden rounded-control">{summary.mobile}</div>
            </div>
          ) : null}
          {rows.length > 0 && summary && !addInSummary ? summary.mobile : null}
          {readOnly || (addInSummary && summary && rows.length > 0) ? null : (
            <div className="p-2">
              <AddButton className="w-full" onClick={onAdd}>
                {addLabel}
              </AddButton>
            </div>
          )}
        </div>
      </div>
    )
  }

  return (
    <div className="rounded-xl border bg-card">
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
            <col style={{ width: trailingColWidth, minWidth: trailingColWidth }} />
          </colgroup>

          <thead className={cn('bg-muted/30 text-left', hideHeaderWhenEmpty && rows.length === 0 && 'hidden')}>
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
            {rows.length > 0 && readOnly
              ? rows.map((row) => (
                  <StaticRow
                    key={row.id}
                    row={row}
                    columns={columns}
                    visibleIndexes={visibleIndexes}
                    compact={compact}
                  />
                ))
              : null}
            {rows.length > 0 && !readOnly ? (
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

            {rows.length > 0 && summary ? (
              <tr className="border-t bg-muted/20">
                <td colSpan={visibleColumns.length + 2} className="px-2 py-2">
                  {addInSummary ? (
                    <div className="flex items-center gap-4">
                      {readOnly ? null : <AddButton onClick={onAdd}>{addLabel}</AddButton>}
                      <div className="min-w-0 flex-1">{summary.desktop}</div>
                    </div>
                  ) : (
                    summary.desktop
                  )}
                </td>
              </tr>
            ) : null}

            {readOnly || (addInSummary && summary && rows.length > 0) ? null : (
              <tr className="border-t">
                <td colSpan={visibleColumns.length + 2} className="px-2 py-2">
                  <AddButton onClick={onAdd}>{addLabel}</AddButton>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
