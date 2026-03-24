import type { WorkOrderStatus } from '@/features/workOrders/model/types'
import { cn } from '@/lib/utils'

const labels: Record<WorkOrderStatus, string> = {
  RECEIVED: 'Recibido',
  IN_PROGRESS: 'En progreso',
  WAITING_PARTS: 'Esperando piezas',
  PENDING_REPAIR: 'Pendiente reparación',
  DONE: 'Listo',
  CANCELLED: 'Cancelado',
}

const dotStyles: Record<WorkOrderStatus, string> = {
  RECEIVED: 'bg-slate-500',
  IN_PROGRESS: 'bg-blue-500',
  WAITING_PARTS: 'bg-amber-500',
  PENDING_REPAIR: 'bg-violet-500',
  DONE: 'bg-emerald-500',
  CANCELLED: 'bg-rose-500',
}

const badgeStyles: Record<WorkOrderStatus, string> = {
  RECEIVED: 'bg-slate-100 text-slate-700 ring-1 ring-slate-200',
  IN_PROGRESS: 'bg-blue-50 text-blue-700 ring-1 ring-blue-200',
  WAITING_PARTS: 'bg-amber-50 text-amber-700 ring-1 ring-amber-200',
  PENDING_REPAIR: 'bg-violet-50 text-violet-700 ring-1 ring-violet-200',
  DONE: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200',
  CANCELLED: 'bg-rose-50 text-rose-700 ring-1 ring-rose-200',
}

export function WorkOrderStatusBadge({ status, showDot = true }: { status: WorkOrderStatus; showDot?: boolean }) {
  return (
    <span className={cn('inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium', badgeStyles[status])}>
      {showDot && <span className={cn('h-1.5 w-1.5 rounded-full', dotStyles[status])} aria-hidden="true" />}
      {labels[status]}
    </span>
  )
}
