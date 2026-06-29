import { ChevronDown, ChevronLeft, ChevronUp, Lock, MoreHorizontal, PackagePlus, Printer, Receipt, Trash2 } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/features/auth/model/auth-store'
import { isAdminLike } from '@/features/auth/lib/permissions'
import type { WorkOrderDetail, WorkOrderPriority } from '@/features/workOrders/model/types'
import { WorkOrderStatusBadge } from '@/features/workOrders/components/work-order-status-badge'
import { cn } from '@/lib/utils'
import { useMobileDetailTopbar } from '@/shared/ui/app-shell/mobile-detail-topbar'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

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
  onInvoice,
  onDelete,
  isDeleting = false,
}: {
  order: WorkOrderDetail
  collapsed?: boolean
  variant?: 'card' | 'inline'
  canToggleCollapse?: boolean
  onToggleCollapse?: () => void
  isAutoCollapse?: boolean
  onResetAutoCollapse?: () => void
  onOpenPurchaseRequest?: () => void
  onInvoice?: () => void
  onDelete?: () => void
  isDeleting?: boolean
}) {
  const navigate = useNavigate()
  const { user } = useAuth()
  const isInline = variant === 'inline'
  const isInvoiced = Boolean(order.invoicedAt)
  const canInvoice = !isInvoiced && isAdminLike(user?.role)
  useMobileDetailTopbar(`#${order.internalNumber}`)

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
            : 'px-0 py-2 md:py-3'
          : cn('border shadow-sm', collapsed ? 'rounded-xl px-3 py-2' : 'rounded-2xl p-3 md:p-4'),
      )}
    >
      <div
        className={cn(
          'flex gap-3 md:gap-4',
          collapsed ? 'items-center justify-between' : 'items-start justify-between',
        )}
      >
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={goBack}
              className={cn(
                'hidden h-8 w-8 shrink-0 rounded-full md:inline-flex',
                collapsed && 'md:h-7 md:w-7',
              )}
            >
              <ChevronLeft className="h-4 w-4" />
              <span className="sr-only">Volver</span>
            </Button>
            <h2
              className={cn(
                'hidden truncate font-semibold tracking-tight text-foreground md:block',
                collapsed ? 'text-base md:text-lg' : isInline ? 'text-lg md:text-2xl' : 'text-lg md:text-2xl',
              )}
            >
              #{order.internalNumber}
            </h2>
            <WorkOrderStatusBadge status={order.status} showDot={false} />
            {!collapsed ? <PriorityBadge priority={order.priority} /> : null}
            {isInvoiced ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-700 ring-1 ring-indigo-200">
                <Lock className="h-3 w-3" aria-hidden="true" />
                Facturada{order.invoiceNumber ? ` · ${order.invoiceNumber}` : ''}
              </span>
            ) : null}
          </div>
        </div>

        <div className={cn('flex shrink-0 items-center gap-1.5 md:gap-2', collapsed ? '' : 'flex-wrap')}>
          {canInvoice ? (
            <Button size="sm" onClick={onInvoice} className="gap-1.5">
              <Receipt className="h-4 w-4" />
              Facturar
            </Button>
          ) : null}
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
              <Button variant="outline" size="icon" onClick={onToggleCollapse} className="h-8 w-8 bg-white">
                {collapsed ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
                <span className="sr-only">{collapsed ? 'Expandir header' : 'Colapsar header'}</span>
              </Button>
            </>
          ) : null}
          <Button
            variant="outline"
            size="icon"
            disabled
            className={cn('h-8 w-8 bg-blue-50/40 text-primary', collapsed && 'hidden md:inline-flex')}
          >
            <Printer className="h-4 w-4" />
            <span className="sr-only">Print</span>
          </Button>
          <Button
            variant="outline"
            size="icon"
            className={cn('h-8 w-8 bg-amber-50/40 text-amber-900', collapsed && 'hidden md:inline-flex')}
            onClick={onOpenPurchaseRequest}
          >
            <PackagePlus className="h-4 w-4" />
            <span className="sr-only">Solicitud de compra</span>
          </Button>
          {isAdminLike(user?.role) && onDelete && !isInvoiced ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="icon" disabled={isDeleting} className="h-8 w-8 bg-blue-50/40 text-primary">
                  <MoreHorizontal className="h-4 w-4" />
                  <span className="sr-only">Más acciones</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem
                  className="text-destructive focus:bg-destructive/10 focus:text-destructive"
                  onSelect={onDelete}
                >
                  <Trash2 className="mr-2 h-4 w-4" />
                  Eliminar orden
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
        </div>
      </div>
      {isInvoiced && !collapsed ? (
        <div className="mt-2 flex items-center gap-2 rounded-md border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs text-indigo-800">
          <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Esta orden está facturada. La edición está bloqueada.</span>
        </div>
      ) : null}
    </header>
  )
}
