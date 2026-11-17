import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCorners,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
  type UniqueIdentifier,
} from '@dnd-kit/core'
import { arrayMove, sortableKeyboardCoordinates } from '@dnd-kit/sortable'
import { cn } from '@/lib/utils'
import { useIsMobile } from '@/shared/hooks/use-is-mobile'
import type { KanbanColumnBase, KanbanCommitMeta, KanbanItemsByColumn } from '@/shared/ui/kanban/types'

type KanbanBoardProps<TColumn extends KanbanColumnBase, TItem> = {
  columns: TColumn[]
  itemsByColumn: KanbanItemsByColumn<TItem>
  getItemId: (item: TItem) => string
  renderColumn: (args: { column: TColumn; items: TItem[] }) => ReactNode
  renderOverlayCard?: (item: TItem) => ReactNode
  onItemsByColumnChange?: (next: KanbanItemsByColumn<TItem>) => void
  onCommit?: (meta: KanbanCommitMeta<TItem>) => void
  disabled?: boolean
  className?: string
}

const screenReaderInstructions = {
  draggable:
    'Para mover una orden, pulsa espacio o Intro. Usa las flechas para cambiar su posición o columna. Pulsa de nuevo espacio o Intro para soltarla, o Escape para cancelar.',
}

export function KanbanBoard<TColumn extends KanbanColumnBase, TItem>({
  columns,
  itemsByColumn,
  getItemId,
  renderColumn,
  renderOverlayCard,
  onItemsByColumnChange,
  onCommit,
  disabled = false,
  className,
}: KanbanBoardProps<TColumn, TItem>) {
  const isMobile = useIsMobile()
  const scrollContainerRef = useRef<HTMLDivElement>(null)
  const pointerSensor = useSensor(PointerSensor, {
    activationConstraint: { delay: 200, tolerance: 6 },
  })
  const touchSensor = useSensor(TouchSensor, {
    activationConstraint: { delay: 350, tolerance: 8 },
  })
  const keyboardSensor = useSensor(KeyboardSensor, {
    coordinateGetter: sortableKeyboardCoordinates,
  })
  const sensors = useSensors(isMobile ? touchSensor : pointerSensor, keyboardSensor)
  const [activeId, setActiveId] = useState<string | null>(null)
  const [dragStartSnapshot, setDragStartSnapshot] = useState<KanbanItemsByColumn<TItem> | null>(null)

  useEffect(() => {
    const scrollContainer = scrollContainerRef.current
    if (!scrollContainer) return

    const handleWheel = (event: WheelEvent) => {
      const horizontalDelta = getHorizontalWheelDelta(event, scrollContainer.clientWidth)
      if (horizontalDelta === 0) return

      const maxScrollLeft = Math.max(0, scrollContainer.scrollWidth - scrollContainer.clientWidth)
      const nextScrollLeft = Math.min(
        maxScrollLeft,
        Math.max(0, scrollContainer.scrollLeft + horizontalDelta),
      )

      if (Math.abs(nextScrollLeft - scrollContainer.scrollLeft) < 0.5) return

      event.preventDefault()
      scrollContainer.scrollLeft = nextScrollLeft
    }

    scrollContainer.addEventListener('wheel', handleWheel, { capture: true, passive: false })
    return () => scrollContainer.removeEventListener('wheel', handleWheel, true)
  }, [])

  const activeItem = useMemo(() => {
    if (!activeId) return null
    for (const list of Object.values(itemsByColumn)) {
      const found = list.find((item) => getItemId(item) === activeId)
      if (found) return found
    }
    return null
  }, [activeId, itemsByColumn, getItemId])

  const idToColumnId = useMemo(() => {
    const map = new Map<string, string>()
    for (const [columnId, list] of Object.entries(itemsByColumn)) {
      for (const item of list) map.set(getItemId(item), columnId)
    }
    return map
  }, [itemsByColumn, getItemId])

  function handleDragStart(event: DragStartEvent) {
    if (disabled) return
    setActiveId(String(event.active.id))
    setDragStartSnapshot(itemsByColumn)
  }

  function handleDragCancel() {
    if (dragStartSnapshot) onItemsByColumnChange?.(dragStartSnapshot)
    setActiveId(null)
  }

  function handleDragOver(event: DragOverEvent) {
    if (disabled || !event.over || !activeId) return

    const next = computeNextItems({
      itemsByColumn,
      activeId,
      overId: event.over.id,
      overType: String(event.over.data.current?.type ?? ''),
      overColumnId: event.over.data.current?.columnId as string | undefined,
      getItemId,
      idToColumnId,
    })

    if (next.changed) {
      onItemsByColumnChange?.(next.items)
    }
  }

  function handleDragEnd(event: DragEndEvent) {
    if (disabled || !activeId || !event.over) {
      handleDragCancel()
      return
    }

    const currentState = itemsByColumn
    const beforeState = dragStartSnapshot ?? currentState
    const fromColumnId = findColumnIdForItem(beforeState, activeId, getItemId)
    const toColumnId = findColumnIdForItem(currentState, activeId, getItemId)

    if (!fromColumnId || !toColumnId) {
      setActiveId(null)
      return
    }

    onCommit?.({
      itemId: activeId,
      fromColumnId,
      toColumnId,
      sameColumn: fromColumnId === toColumnId,
      previousItems: beforeState,
      nextItems: currentState,
    })

    setActiveId(null)
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCorners}
      accessibility={{ screenReaderInstructions }}
      onDragStart={handleDragStart}
      onDragOver={handleDragOver}
      onDragEnd={handleDragEnd}
      onDragCancel={handleDragCancel}
    >
      <div
        ref={scrollContainerRef}
        className={cn(
          'flex h-full min-h-0 snap-x snap-mandatory overflow-x-auto overscroll-x-contain [touch-action:pan-x_pan-y] [-webkit-overflow-scrolling:touch] lg:snap-none',
          className,
        )}
      >
        {columns.map((column) => renderColumn({ column, items: itemsByColumn[column.id] ?? [] }))}
      </div>
      <DragOverlay>{activeItem && renderOverlayCard ? renderOverlayCard(activeItem) : null}</DragOverlay>
    </DndContext>
  )
}

function getHorizontalWheelDelta(event: WheelEvent, pageSize: number) {
  const horizontalMagnitude = Math.abs(event.deltaX)
  const verticalMagnitude = Math.abs(event.deltaY)

  let delta = 0
  if (event.shiftKey && verticalMagnitude > horizontalMagnitude) {
    delta = event.deltaY
  } else if (horizontalMagnitude > 0 && horizontalMagnitude >= verticalMagnitude) {
    delta = event.deltaX
  }

  if (delta === 0) return 0

  if (event.deltaMode === WheelEvent.DOM_DELTA_LINE) return delta * 16
  if (event.deltaMode === WheelEvent.DOM_DELTA_PAGE) return delta * pageSize
  return delta
}

function findColumnIdForItem<TItem>(
  itemsByColumn: KanbanItemsByColumn<TItem>,
  itemId: string,
  getItemId: (item: TItem) => string,
) {
  for (const [columnId, items] of Object.entries(itemsByColumn)) {
    if (items.some((item) => getItemId(item) === itemId)) return columnId
  }
  return null
}

function computeNextItems<TItem>({
  itemsByColumn,
  activeId,
  overId,
  overType,
  overColumnId,
  getItemId,
  idToColumnId,
}: {
  itemsByColumn: KanbanItemsByColumn<TItem>
  activeId: string
  overId: UniqueIdentifier
  overType: string
  overColumnId?: string
  getItemId: (item: TItem) => string
  idToColumnId: Map<string, string>
}) {
  const sourceColumnId = idToColumnId.get(activeId)
  if (!sourceColumnId) return { changed: false, items: itemsByColumn }

  const resolvedOverId = String(overId)
  const destinationColumnId = overType === 'column' ? overColumnId : idToColumnId.get(resolvedOverId)
  if (!destinationColumnId) return { changed: false, items: itemsByColumn }

  const sourceItems = itemsByColumn[sourceColumnId] ?? []
  const destinationItems = itemsByColumn[destinationColumnId] ?? []
  const sourceIndex = sourceItems.findIndex((item) => getItemId(item) === activeId)
  if (sourceIndex < 0) return { changed: false, items: itemsByColumn }

  if (sourceColumnId === destinationColumnId) {
    const overIndex = overType === 'column'
      ? destinationItems.length - 1
      : destinationItems.findIndex((item) => getItemId(item) === resolvedOverId)

    if (overIndex < 0 || overIndex === sourceIndex) return { changed: false, items: itemsByColumn }

    return {
      changed: true,
      items: {
        ...itemsByColumn,
        [sourceColumnId]: arrayMove(sourceItems, sourceIndex, overIndex),
      },
    }
  }

  const movingItem = sourceItems[sourceIndex]
  const nextSource = sourceItems.filter((item) => getItemId(item) !== activeId)

  const insertIndex = (() => {
    if (overType === 'column') return destinationItems.length
    const idx = destinationItems.findIndex((item) => getItemId(item) === resolvedOverId)
    return idx < 0 ? destinationItems.length : idx
  })()

  const nextDestination = [...destinationItems]
  nextDestination.splice(insertIndex, 0, movingItem)

  return {
    changed: true,
    items: {
      ...itemsByColumn,
      [sourceColumnId]: nextSource,
      [destinationColumnId]: nextDestination,
    },
  }
}
