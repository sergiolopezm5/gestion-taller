import { useEffect, useMemo, useState } from 'react'
import { Clock, Info } from 'lucide-react'
import {
  TONE_CLASSES,
  WORK_ORDER_STATUS_HINTS,
  WORK_ORDER_STATUS_TONES,
} from '@/features/workOrders/model/status'
import { useWorkOrderStatusChanger } from '@/features/workOrders/hooks/use-work-order-status-changer'
import { WorkOrderWorkflowCard } from '@/features/workflow/components/work-order-workflow-card'
import { useWorkflowCardTagActions } from '@/features/workflow/hooks/use-workflow-queries'
import type {
  WorkflowBoardResponse,
  WorkflowCard as WorkflowCardData,
  WorkflowCardPrefs,
  WorkflowColumn,
} from '@/features/workflow/model/types'
import { countAlerts } from '@/shared/lib/status-alert'
import { StatusBadge } from '@/shared/ui/status-badge'
import { KanbanBoard } from '@/shared/ui/kanban/kanban-board'
import { KanbanCard } from '@/shared/ui/kanban/kanban-card'
import { KanbanColumn } from '@/shared/ui/kanban/kanban-column'
import type { KanbanItemsByColumn } from '@/shared/ui/kanban/types'
import { cn } from '@/lib/utils'

function toItems(board: WorkflowBoardResponse | undefined, columns: WorkflowColumn[]) {
  const next: KanbanItemsByColumn<WorkflowCardData> = {}
  for (const column of columns) next[column.id] = [...(board?.cardsByColumn[column.id] ?? [])]
  return next
}

export function WorkflowBoardView({
  board,
  prefs,
  canMove,
  canEditTags,
  onOpen,
}: {
  board: WorkflowBoardResponse
  prefs: WorkflowCardPrefs | null | undefined
  canMove: boolean
  canEditTags: boolean
  onOpen: (workOrderId: string) => void
}) {
  const columns = useMemo(
    () => board.columns.filter((column) => !column.isArchived).sort((a, b) => a.position - b.position),
    [board.columns],
  )
  const serverItems = useMemo(() => toItems(board, columns), [board, columns])
  const [items, setItems] = useState(serverItems)
  const { change } = useWorkOrderStatusChanger()
  const tagActions = useWorkflowCardTagActions()
  const now = new Date()

  useEffect(() => {
    setItems(serverItems)
  }, [serverItems])

  const columnById = useMemo(() => new Map(columns.map((column) => [column.id, column])), [columns])

  return (
    <div className="min-h-0 min-w-0 flex-1 overflow-hidden">
      <KanbanBoard
        className="px-3 lg:px-4"
        columns={columns}
        itemsByColumn={items}
        getItemId={(item) => item.id}
        disabled={!canMove}
        onItemsByColumnChange={setItems}
        onCommit={async (meta) => {
          // El orden dentro de una columna es automático (prioridad, entrega, antigüedad).
          if (meta.sameColumn) {
            setItems(meta.previousItems)
            return
          }
          const from = columnById.get(meta.fromColumnId)
          const to = columnById.get(meta.toColumnId)
          if (!from || !to) {
            setItems(meta.previousItems)
            return
          }
          const ok = await change(meta.itemId, from.mappedStatus, to.mappedStatus, { source: 'BOARD' })
          if (!ok) setItems(meta.previousItems)
        }}
        renderOverlayCard={(item) => <WorkOrderWorkflowCard card={item} prefs={prefs} isOverlay now={now} />}
        renderColumn={({ column, items: columnItems }) => {
          const tone = TONE_CLASSES[WORK_ORDER_STATUS_TONES[column.mappedStatus]]
          const alertCount = countAlerts(columnItems, now)
          return (
            <KanbanColumn
              key={column.id}
              id={column.id}
              itemIds={columnItems.map((item) => item.id)}
              header={
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className={cn('h-2.5 w-2.5 shrink-0 rounded-full', tone.dot)} aria-hidden="true" />
                    <p className="truncate text-sm font-semibold text-foreground">{column.name}</p>
                    <span title={WORK_ORDER_STATUS_HINTS[column.mappedStatus]} className="text-muted-foreground">
                      <Info className="h-3.5 w-3.5" aria-hidden="true" />
                      <span className="sr-only">{WORK_ORDER_STATUS_HINTS[column.mappedStatus]}</span>
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                  {alertCount > 0 ? (
                    <StatusBadge tone="warning" icon={<Clock aria-hidden="true" />} className="py-0.5">
                      {alertCount} con alerta
                    </StatusBadge>
                  ) : null}
                  <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full border bg-muted px-1.5 text-[11px] font-medium text-muted-foreground">
                    {columnItems.length}
                  </span>
                  </div>
                </div>
              }
            >
              {columnItems.length === 0 ? (
                <div className="rounded-control border border-dashed p-4 text-center text-xs text-muted-foreground">
                  Sin órdenes
                </div>
              ) : (
                columnItems.map((card) => (
                  <KanbanCard
                    key={card.id}
                    id={card.id}
                    columnId={column.id}
                    disabled={!canMove}
                    onClick={() => onOpen(card.id)}
                    className="cursor-pointer"
                  >
                    <WorkOrderWorkflowCard
                      card={card}
                      prefs={prefs}
                      onOpen={() => onOpen(card.id)}
                      canChangeStatus={canMove}
                      canEditTags={canEditTags}
                      onAddTag={(target, payload) => tagActions.addTag(target.id, payload)}
                      onRemoveTag={(target, tag) => tagActions.removeTag(target.id, tag)}
                      now={now}
                    />
                  </KanbanCard>
                ))
              )}
            </KanbanColumn>
          )
        }}
      />
    </div>
  )
}
