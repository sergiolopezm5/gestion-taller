import { useMemo } from 'react'
import { Clock } from 'lucide-react'
import { formatStatusAlert, liveStatusAlert } from '@/shared/lib/status-alert'
import { StatusBadge } from '@/shared/ui/status-badge'
import { WorkOrderPriorityBadge } from '@/features/workOrders/components/work-order-status-badge'
import { WorkOrderStatusMenu } from '@/features/workOrders/components/work-order-status-menu'
import { WorkOrderWorkflowCard } from '@/features/workflow/components/work-order-workflow-card'
import {
  cardCustomer,
  cardPlate,
  cardVehicle,
  flattenBoard,
} from '@/features/workflow/model/card-display'
import type { WorkflowBoardResponse, WorkflowCardPrefs } from '@/features/workflow/model/types'
import { daysSince, deadlineTone, formatRelativeDateTime } from '@/shared/lib/date-time'
import { useIsMobile } from '@/shared/hooks/use-is-mobile'
import { EmptyState } from '@/shared/ui/states'
import { cn } from '@/lib/utils'

const DEADLINE_TEXT = { ok: '', soon: 'text-warning font-semibold', late: 'text-destructive font-semibold' } as const

export function WorkflowListView({
  board,
  prefs,
  canChangeStatus,
  onOpen,
}: {
  board: WorkflowBoardResponse
  prefs?: WorkflowCardPrefs | null
  canChangeStatus: boolean
  onOpen: (workOrderId: string) => void
}) {
  const isMobile = useIsMobile()
  const cards = useMemo(() => flattenBoard(board), [board])
  const now = new Date()

  if (cards.length === 0) {
    return (
      <div className="flex flex-1 items-center justify-center p-6">
        <EmptyState title="No hay órdenes" subtitle="Prueba a cambiar la búsqueda o los filtros." />
      </div>
    )
  }

  if (isMobile) {
    return (
      <div className="min-h-0 flex-1 space-y-2 overflow-auto p-3">
        {cards.map((card) => (
          <div
            key={card.id}
            role="button"
            tabIndex={0}
            onClick={() => onOpen(card.id)}
            onKeyDown={(event) => event.key === 'Enter' && onOpen(card.id)}
            className="rounded-surface focus-visible:outline-none focus-visible:shadow-focus"
          >
            <WorkOrderWorkflowCard
              card={card}
              prefs={prefs}
              showStatus
              onOpen={() => onOpen(card.id)}
              canChangeStatus={canChangeStatus}
              now={now}
            />
          </div>
        ))}
      </div>
    )
  }

  return (
    <div className="min-h-0 flex-1 overflow-auto p-3 lg:p-4">
      <div className="overflow-hidden rounded-surface border bg-card">
        <table className="min-w-full text-sm">
          <thead className="bg-muted/60 text-left text-xs uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="px-3 py-2.5 font-medium">Vehículo</th>
              <th className="px-3 py-2.5 font-medium">Cliente</th>
              <th className="px-3 py-2.5 font-medium">Estado</th>
              <th className="px-3 py-2.5 font-medium">Entrega</th>
              <th className="px-3 py-2.5 font-medium">Progreso</th>
              <th className="px-3 py-2.5 font-medium">Mecánicos</th>
              <th className="px-3 py-2.5 font-medium">Estantería</th>
              <th className="px-3 py-2.5 text-right font-medium">En estado</th>
            </tr>
          </thead>
          <tbody>
            {cards.map((card) => {
              const tone = ['DONE', 'DELIVERED', 'CANCELLED'].includes(card.status)
                ? null
                : card.isOverdue
                  ? 'late'
                  : deadlineTone(card.promisedAt, now)
              const live = ['DELIVERED', 'CANCELLED'].includes(card.status) ? null : liveStatusAlert(card, now)
              const alert = live?.overdue ? live : null
              return (
                <tr
                  key={card.id}
                  className="cursor-pointer border-t align-top hover:bg-muted/40"
                  onClick={() => onOpen(card.id)}
                >
                  <td className="px-3 py-2.5">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold">{cardPlate(card) ?? 'Sin matrícula'}</span>
                      <WorkOrderPriorityBadge priority={card.priority} />
                    </div>
                    {card.title?.trim() ? <p className="break-words text-sm font-medium">{card.title.trim()}</p> : null}
                    <p className="text-xs text-muted-foreground">
                      {card.internalNumber}
                      {cardVehicle(card) ? ` · ${cardVehicle(card)}` : ''}
                    </p>
                  </td>
                  <td className="px-3 py-2.5 text-muted-foreground">{cardCustomer(card) ?? '—'}</td>
                  <td className="px-3 py-2.5" onClick={(event) => event.stopPropagation()}>
                    <WorkOrderStatusMenu workOrderId={card.id} status={card.status} disabled={!canChangeStatus} />
                  </td>
                  <td className={cn('whitespace-nowrap px-3 py-2.5', tone ? DEADLINE_TEXT[tone] : 'text-muted-foreground')}>
                    {card.promisedAt ? formatRelativeDateTime(card.promisedAt, now) : '—'}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-muted-foreground">
                    {card.laborProgress.total > 0 ? `${card.laborProgress.done}/${card.laborProgress.total}` : '—'}
                  </td>
                  <td className="px-3 py-2.5 text-muted-foreground">
                    {card.mechanics.map((mechanic) => mechanic.name).join(', ') || '—'}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-muted-foreground">
                    {card.shelf ? <span className="font-semibold text-foreground">{card.shelf.code}</span> : '—'}
                  </td>
                  <td className="px-3 py-2.5 text-right text-muted-foreground">
                    {alert ? (
                      <StatusBadge tone="warning" icon={<Clock aria-hidden="true" />} className="text-left">
                        {formatStatusAlert(alert)}
                      </StatusBadge>
                    ) : (
                      <span className="whitespace-nowrap">{daysSince(card.statusChangedAt, now)} d</span>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
