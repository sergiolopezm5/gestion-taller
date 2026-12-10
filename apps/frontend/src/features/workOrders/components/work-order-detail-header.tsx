import { CarFront, ChevronDown, ChevronLeft, ChevronUp, Info, KeyRound, Lock, EllipsisVertical, PackagePlus, Receipt, Trash2 } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { AssistantOrderButton } from '@/features/assistant/components/assistant-mic-button'
import { useAuth } from '@/features/auth/model/auth-store'
import { canChangeWorkOrderStatus, canManageShopFloor, isAdminLike, isSuperAdmin } from '@/features/auth/lib/permissions'
import type { WorkOrderDetail } from '@/features/workOrders/model/types'
import {
  WorkOrderPriorityBadge,
  WorkOrderStatusBadge,
} from '@/features/workOrders/components/work-order-status-badge'
import { WorkOrderStatusButton } from '@/features/workOrders/components/work-order-status-menu'
import {
  WorkOrderPrioritySelect,
  WorkOrderPromiseEditor,
} from '@/features/workOrders/components/work-order-planning-controls'
import { WorkOrderTitleEditor } from '@/features/workOrders/components/work-order-title-editor'
import {
  useCheckInWorkOrder,
  useCheckOutWorkOrder,
} from '@/features/workOrders/hooks/use-work-order-lifecycle'
import { WorkOrderShelfControl } from '@/features/shelves/components/work-order-shelf-control'
import { getErrorMessage } from '@/shared/api/http-client'
import { formatRelativeDateTime } from '@/shared/lib/date-time'
import { useAppAlert } from '@/shared/ui/use-app-alert'
import { cn } from '@/lib/utils'
import { useMobileDetailTopbar } from '@/shared/ui/app-shell/mobile-detail-topbar'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

/**
 * Cabecera de la OT: título editable con las acciones a la derecha y, debajo,
 * los controles de estado, prioridad, entrega y estantería.
 */
export function WorkOrderDetailHeader({
  order,
  collapsed = false,
  variant = 'card',
  canToggleCollapse = false,
  onToggleCollapse,
  isAutoCollapse = true,
  onResetAutoCollapse,
  onOpenPurchaseRequest,
  onOpenDetails,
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
  /** Abrir el panel "Detalles de la OT" (cuando no se ve al lado). */
  onOpenDetails?: () => void
  onInvoice?: () => void
  onDelete?: () => void
  isDeleting?: boolean
}) {
  const navigate = useNavigate()
  const { user } = useAuth()
  const { confirm, alert } = useAppAlert()
  const checkIn = useCheckInWorkOrder()
  const checkOut = useCheckOutWorkOrder()
  const isInline = variant === 'inline'
  const isInvoiced = Boolean(order.invoicedAt)
  const canInvoice = !isInvoiced && isAdminLike(user?.role)
  const canEditLifecycle = !isInvoiced && canChangeWorkOrderStatus(user?.role)
  const canShopFloor = !isInvoiced && canManageShopFloor(user?.role)
  // Una orden facturada solo la puede borrar (forzando) un superadministrador.
  const canDelete = Boolean(onDelete) && (isSuperAdmin(user?.role) || (isAdminLike(user?.role) && !isInvoiced))
  const priority = order.priority ?? 'NORMAL'
  const isClosed = order.status === 'DELIVERED' || order.status === 'CANCELLED'
  const showCheckIn = canShopFloor && !order.checkedInAt && !isClosed
  const showCheckOut = canShopFloor && order.status === 'DONE'
  const showShelf = !isClosed && order.status !== 'DONE'
  useMobileDetailTopbar(`#${order.internalNumber}`)

  async function handleCheckIn() {
    try {
      await checkIn.mutateAsync(order.id)
    } catch (error) {
      await alert({ tone: 'danger', title: 'No se pudo registrar la entrada', description: getErrorMessage(error) })
    }
  }

  async function handleCheckOut() {
    const accepted = await confirm({
      tone: 'success',
      title: 'Entregar vehículo',
      description: 'La orden pasará a "Entregada" y el vehículo dejará de contar como en el taller.',
      confirmAction: { label: 'Entregar' },
    })
    if (!accepted) return
    try {
      await checkOut.mutateAsync(order.id)
    } catch (error) {
      await alert({ tone: 'danger', title: 'No se pudo registrar la entrega', description: getErrorMessage(error) })
    }
  }

  const goBack = () => {
    if (typeof window !== 'undefined' && window.history.length > 1) {
      navigate(-1)
      return
    }
    navigate('/workflow')
  }

  const lifecycleAction = showCheckIn ? (
    <Button type="button" size="sm" variant="outline" className="gap-1.5" onClick={() => void handleCheckIn()} disabled={checkIn.isPending}>
      <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
      Registrar entrada
    </Button>
  ) : showCheckOut ? (
    <Button type="button" size="sm" className="gap-1.5" onClick={() => void handleCheckOut()} disabled={checkOut.isPending}>
      <CarFront className="h-3.5 w-3.5" aria-hidden="true" />
      Entregar vehículo
    </Button>
  ) : null

  const presence = order.checkedOutAt
    ? `Entregado ${formatRelativeDateTime(order.checkedOutAt)}`
    : order.checkedInAt
      ? `En el taller desde ${formatRelativeDateTime(order.checkedInAt)}`
      : 'Vehículo fuera del taller'

  return (
    <header
      className={cn(
        'bg-background',
        isInline
          ? collapsed
            ? 'px-0 py-2'
            : 'px-0 py-2 md:py-3'
          : cn('border shadow-card', collapsed ? 'rounded-surface px-3 py-2' : 'rounded-surface p-3'),
      )}
    >
      {/* Fila 1: título y acciones */}
      <div className={cn('flex gap-2 md:gap-3', collapsed ? 'items-center' : 'items-start')}>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={goBack}
          className={cn('hidden h-8 w-8 shrink-0 rounded-full lg:inline-flex lg:h-8 lg:w-8', !collapsed && 'mt-0.5')}
        >
          <ChevronLeft className="h-4 w-4" />
          <span className="sr-only">Volver</span>
        </Button>

        <div className={cn('flex min-w-0 flex-1 gap-2', collapsed ? 'items-center' : 'items-start')}>
          <WorkOrderTitleEditor
            order={order}
            readOnly={isInvoiced}
            collapsed={collapsed}
            className={cn('min-w-0', collapsed ? 'shrink' : 'flex-1')}
          />
          {collapsed ? (
            <span className="hidden shrink-0 items-center gap-1.5 md:flex">
              <WorkOrderStatusBadge status={order.status} />
              <WorkOrderPriorityBadge priority={priority} />
            </span>
          ) : null}
        </div>

        <div className="flex shrink-0 items-center gap-1.5 md:gap-2">
          {isInvoiced ? null : <AssistantOrderButton workOrderId={order.id} />}
          {lifecycleAction ? <span className="hidden md:contents">{lifecycleAction}</span> : null}
          {canInvoice ? (
            <Button size="sm" onClick={onInvoice} className="gap-1.5">
              <Receipt className="h-4 w-4" aria-hidden="true" />
              Facturar
            </Button>
          ) : null}
          {canToggleCollapse ? (
            <>
              {!isAutoCollapse ? (
                <Button variant="outline" size="sm" onClick={onResetAutoCollapse} className="border-dashed text-xs">
                  Auto
                </Button>
              ) : null}
              <Button variant="outline" size="icon" onClick={onToggleCollapse} className="bg-background">
                {collapsed ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
                <span className="sr-only">{collapsed ? 'Expandir cabecera' : 'Plegar cabecera'}</span>
              </Button>
            </>
          ) : null}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="icon" disabled={isDeleting} className="bg-background" aria-label="Más acciones">
                <EllipsisVertical className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              {onOpenDetails ? (
                <DropdownMenuItem onSelect={onOpenDetails}>
                  <Info className="mr-2 h-4 w-4" aria-hidden="true" />
                  Detalles de la OT
                </DropdownMenuItem>
              ) : null}
              {onOpenPurchaseRequest && !isInvoiced ? (
                <DropdownMenuItem onSelect={onOpenPurchaseRequest}>
                  <PackagePlus className="mr-2 h-4 w-4" aria-hidden="true" />
                  Solicitud de compra
                </DropdownMenuItem>
              ) : null}
              {canDelete ? (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    className="text-destructive focus:bg-destructive/10 focus:text-destructive"
                    onSelect={onDelete}
                  >
                    <Trash2 className="mr-2 h-4 w-4" aria-hidden="true" />
                    Eliminar orden
                  </DropdownMenuItem>
                </>
              ) : null}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* Fila 2: estado, prioridad, entrega y estantería */}
      {!collapsed ? (
        <div className="mt-2 flex flex-wrap items-center gap-2 lg:pl-11">
          {canEditLifecycle ? (
            <>
              <WorkOrderStatusButton workOrderId={order.id} status={order.status} />
              <WorkOrderPrioritySelect workOrderId={order.id} priority={priority} />
              <WorkOrderPromiseEditor workOrderId={order.id} promisedAt={order.promisedAt} />
            </>
          ) : (
            <>
              <WorkOrderStatusBadge status={order.status} />
              <WorkOrderPriorityBadge priority={priority} />
              {order.promisedAt ? (
                <span className="text-xs text-muted-foreground">Entrega: {formatRelativeDateTime(order.promisedAt)}</span>
              ) : null}
            </>
          )}
          {showShelf ? <WorkOrderShelfControl workOrderId={order.id} readOnly={!canShopFloor} /> : null}
          {isInvoiced ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary ring-1 ring-primary/25">
              <Lock className="h-3 w-3" aria-hidden="true" />
              Facturada{order.invoiceNumber ? ` · ${order.invoiceNumber}` : ''}
            </span>
          ) : null}
          <span className="basis-full text-xs text-muted-foreground md:basis-auto">{presence}</span>
        </div>
      ) : null}

      {/* Móvil: la acción de entrada/entrega ocupa su propia fila */}
      {!collapsed && lifecycleAction ? <div className="mt-2 grid md:hidden [&>button]:w-full">{lifecycleAction}</div> : null}

      {isInvoiced && !collapsed ? (
        <div className="mt-2 flex items-center gap-2 rounded-md border border-primary/25 bg-primary/5 px-2.5 py-1.5 text-xs text-primary">
          <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Esta orden está facturada. La edición está bloqueada.</span>
        </div>
      ) : null}
    </header>
  )
}
