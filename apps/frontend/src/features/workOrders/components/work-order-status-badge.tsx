import type { WorkOrderStatus } from '@/features/workOrders/model/types'
import { cn } from '@/lib/utils'

const labels: Record<WorkOrderStatus, string> = {
  RECEIVED: 'Received',
  IN_PROGRESS: 'In progress',
  WAITING_PARTS: 'Waiting parts',
  PENDING_REPAIR: 'Pending repair',
  DONE: 'Done',
  CANCELLED: 'Cancelled',
}

const styles: Record<WorkOrderStatus, string> = {
  RECEIVED: 'bg-slate-200 text-slate-800',
  IN_PROGRESS: 'bg-blue-200 text-blue-900',
  WAITING_PARTS: 'bg-amber-200 text-amber-900',
  PENDING_REPAIR: 'bg-violet-200 text-violet-900',
  DONE: 'bg-emerald-200 text-emerald-900',
  CANCELLED: 'bg-rose-200 text-rose-900',
}

export function WorkOrderStatusBadge({ status }: { status: WorkOrderStatus }) {
  return <span className={cn('rounded-full px-2 py-1 text-xs font-medium', styles[status])}>{labels[status]}</span>
}
