import { ChevronDown, ChevronLeft, ChevronUp, MoreHorizontal, PackagePlus, Printer } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import type { WorkOrderDetail, WorkOrderPriority } from '@/features/workOrders/model/types'
import { WorkOrderStatusBadge } from '@/features/workOrders/components/work-order-status-badge'
import { cn } from '@/lib/utils'

const PRIORITY_CONFIG: Record<WorkOrderPriority, { label: string; className: string } | null> = {
  LOW: { label: 'Prioridad baja', className: 'bg-muted text-muted-foreground ring-1 ring-border' },
  NORMAL: null,
  HIGH: { label: 'Alta prioridad', className: 'bg-orange-50 text-orange-700 ring-1 ring-orange-200' },
  URGENT: { label: '⚡ Urgente', className: 'bg-red-50 text-red-700 ring-1 ring-red-200' },
}

function PriorityBadge({ priority }: { priority?: WorkOrderPriority | null }) {
  if (!priority) return null
  const config = PRIORITY_CONFIG[priority]
  if (!config) return null
  return (
    <span className={cn('inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium', config.className)}>
      {config.label}
    </span>
  )
}

export function WorkOrderDetailHeader({
  order,
  collapsed = false,
  variant = 'card',
  canToggleCollapse = false,
  onToggleCollapse,
  isAutoCollapse = true,
  onResetAutoCollapse,
  onOpenPurchaseRequest,
}: {
  order: WorkOrderDetail
  collapsed?: boolean
  variant?: 'card' | 'inline'
  canToggleCollapse?: boolean
  onToggleCollapse?: () => void
  isAutoCollapse?: boolean
  onResetAutoCollapse?: () => void
  onOpenPurchaseRequest?: () => void
}) {
  const navigate = useNavigate()
  const isInline = variant === 'inline'

  const goBack = () => {
    if (typeof window !== 'undefined' && window.history.length > 1) {
      navigate(-1)
      return
    }
    navigate('/workflow')
  }

  return (
    <header
      className={cn(
        'bg-white',
        isInline
          ? collapsed
            ? 'px-0 py-2'
            : 'px-0 py-3'
          : cn('border shadow-sm', collapsed ? 'rounded-xl px-3 py-2' : 'rounded-2xl p-4'),
      )}
    >
      <div
        className={cn(
          'flex gap-4',
          collapsed ? 'items-center justify-between' : 'flex-col lg:flex-row lg:items-start lg:justify-between',
        )}
      >
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={goBack}
              className={cn('h-8 w-8 shrink-0 rounded-full', collapsed && 'h-7 w-7')}
            >
              <ChevronLeft className="h-4 w-4" />
              <span className="sr-only">Volver</span>
            </Button>
            <h2
              className={cn(
                'truncate font-semibold tracking-tight text-foreground',
                collapsed ? 'text-base md:text-lg' : isInline ? 'text-xl md:text-2xl' : 'text-xl md:text-3xl',
              )}
            >
              #{order.internalNumber}
            </h2>
            {collapsed ? <WorkOrderStatusBadge status={order.status} showDot={false} /> : null}
          </div>
          {!collapsed ? (
            <div className="mt-2 flex flex-wrap items-center gap-1.5 pl-10">
              <WorkOrderStatusBadge status={order.status} showDot={false} />
              <PriorityBadge priority={order.priority} />
            </div>
          ) : null}
        </div>

        <div className={cn('flex items-center gap-2', collapsed ? 'shrink-0' : 'flex-wrap')}>
          {canToggleCollapse ? (
            <>
              {!isAutoCollapse ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={onResetAutoCollapse}
                  className="border-dashed text-xs"
                >
                  Auto
                </Button>
              ) : null}
              <Button variant="outline" size="icon" onClick={onToggleCollapse} className="bg-white">
                {collapsed ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
                <span className="sr-only">{collapsed ? 'Expandir header' : 'Colapsar header'}</span>
              </Button>
            </>
          ) : null}
          <Button
            variant="outline"
            size="sm"
            disabled
            className={cn('bg-blue-50/40 text-primary', collapsed && 'hidden md:inline-flex')}
          >
            <Printer className="h-4 w-4" />
            Print
          </Button>
          <Button
            variant="outline"
            size="sm"
            className={cn('bg-amber-50/40 text-amber-900', collapsed && 'hidden md:inline-flex')}
            onClick={onOpenPurchaseRequest}
          >
            <PackagePlus className="h-4 w-4" />
            Solicitud de compra
          </Button>
          <Button variant="outline" size="icon" disabled className="bg-blue-50/40 text-primary">
            <MoreHorizontal className="h-4 w-4" />
            <span className="sr-only">Más acciones</span>
          </Button>
        </div>
      </div>
    </header>
  )
}
