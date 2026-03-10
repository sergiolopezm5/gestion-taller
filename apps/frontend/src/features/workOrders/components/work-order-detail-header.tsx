import { ArrowLeft, ChevronDown, ChevronUp, MoreHorizontal, PackagePlus, Printer, Send, MessageSquare } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import type { WorkOrderDetail } from '@/features/workOrders/model/types'
import { cn } from '@/lib/utils'

function buildTitle(order: WorkOrderDetail) {
  const plate = order.vehicle?.plate?.trim()
  const customer = order.customer?.name?.trim()
  if (plate && customer) return `OT ${plate} · ${customer}`
  if (plate) return `OT ${plate}`
  if (customer) return `OT · ${customer}`
  return `OT ${order.internalNumber}`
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
  const isInline = variant === 'inline'

  return (
    <header
      className={cn(
        'bg-white',
        isInline
          ? (collapsed ? 'px-0 py-2' : 'px-0 py-3')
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
          <Link
            to="/workflow"
            className={cn(
              'inline-flex items-center gap-2 text-muted-foreground hover:text-foreground',
              collapsed ? 'mb-1 text-xs' : isInline ? 'mb-1.5 text-sm' : 'mb-2 text-sm',
            )}
          >
            <ArrowLeft className="h-4 w-4" />
            Volver
          </Link>
          <h2
            className={cn(
              'font-semibold tracking-tight text-slate-900',
              collapsed ? 'text-base md:text-lg' : isInline ? 'text-xl md:text-2xl' : 'text-xl md:text-3xl',
            )}
          >
            {buildTitle(order)}
          </h2>
          {!collapsed ? (
            <p className="mt-1 text-sm text-muted-foreground">
              #{order.internalNumber} · Estado: {order.status}
            </p>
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
            disabled
            className={cn('bg-blue-50/40 text-primary', collapsed && 'hidden lg:inline-flex')}
          >
            <Send className="h-4 w-4" />
            Send
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled
            className={cn('bg-blue-50/40 text-primary', collapsed && 'hidden xl:inline-flex')}
          >
            <MessageSquare className="h-4 w-4" />
            Message
          </Button>
          <Button
            variant="outline"
            size="sm"
            className={cn('bg-amber-50/40 text-amber-900', collapsed && 'hidden md:inline-flex')}
            onClick={onOpenPurchaseRequest}
          >
            <PackagePlus className="h-4 w-4" />
            Solicitud compra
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
