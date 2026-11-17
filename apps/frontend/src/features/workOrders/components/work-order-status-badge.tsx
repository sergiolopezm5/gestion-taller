import type { WorkOrderPriority, WorkOrderStatus } from '@/features/workOrders/model/types'
import {
  TONE_CLASSES,
  WORK_ORDER_PRIORITY_LABELS,
  WORK_ORDER_PRIORITY_TONES,
  WORK_ORDER_STATUS_LABELS,
  WORK_ORDER_STATUS_TONES,
} from '@/features/workOrders/model/status'
import { cn } from '@/lib/utils'

export function WorkOrderStatusBadge({
  status,
  showDot = true,
  className,
}: {
  status: WorkOrderStatus
  showDot?: boolean
  className?: string
}) {
  const tone = TONE_CLASSES[WORK_ORDER_STATUS_TONES[status]]
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium',
        tone.badge,
        className,
      )}
    >
      {showDot && <span className={cn('h-1.5 w-1.5 rounded-full', tone.dot)} aria-hidden="true" />}
      {WORK_ORDER_STATUS_LABELS[status]}
    </span>
  )
}

export function WorkOrderPriorityBadge({
  priority,
  hideNormal = true,
  className,
}: {
  priority: WorkOrderPriority
  hideNormal?: boolean
  className?: string
}) {
  if (hideNormal && priority === 'NORMAL') return null
  const tone = TONE_CLASSES[WORK_ORDER_PRIORITY_TONES[priority]]
  return (
    <span
      className={cn(
        'inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide',
        tone.badge,
        className,
      )}
    >
      {WORK_ORDER_PRIORITY_LABELS[priority]}
    </span>
  )
}
