import { useState } from 'react'
import type { ReactNode } from 'react'
import { Car, ChevronDown, ChevronUp, EllipsisVertical, Info, Mic, PackagePlus, Receipt, StickyNote, Trash2, User, Lock } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useAssistantPanel } from '@/features/assistant/hooks/assistant-context'
import { useAssistantEnabled } from '@/features/assistant/hooks/use-assistant'
import { useAuth } from '@/features/auth/model/auth-store'
import { canChangeWorkOrderStatus, canManageShopFloor, isAdminLike, isSuperAdmin } from '@/features/auth/lib/permissions'
import { WorkOrderShelfControl } from '@/features/shelves/components/work-order-shelf-control'
import { TagChip } from '@/features/workflow/components/tag-chip'
import type { WorkflowTagColorKey } from '@/features/workflow/model/types'
import {
  WorkOrderPriorityBadge,
  WorkOrderStatusBadge,
} from '@/features/workOrders/components/work-order-status-badge'
import { WorkOrderStatusButton } from '@/features/workOrders/components/work-order-status-menu'
import {
  WorkOrderPrioritySelect,
  WorkOrderPromiseEditor,
} from '@/features/workOrders/components/work-order-planning-controls'
import { WorkOrderSummaryCards } from '@/features/workOrders/components/work-order-summary-cards'
import { WorkOrderTagsBar } from '@/features/workOrders/components/work-order-tags-bar'
import { WorkOrderTitleEditor } from '@/features/workOrders/components/work-order-title-editor'
import {
  getWorkOrderCustomerName,
  getWorkOrderCustomerPhone,
  getWorkOrderPresence,
  getWorkOrderVehicleBrandModel,
  getWorkOrderVehiclePlate,
} from '@/features/workOrders/lib/work-order-display'
import type { WorkOrderDetail } from '@/features/workOrders/model/types'
import { useIsMobile } from '@/shared/hooks/use-is-mobile'
import { formatRelativeDateTime, formatShortDeadline } from '@/shared/lib/date-time'
import { useMobileDetailTopbar } from '@/shared/ui/app-shell/mobile-detail-topbar'
import { cn } from '@/lib/utils'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

/** Preferencia por dispositivo: cabecera compacta (por defecto) o ampliada. */
export const WORK_ORDER_HEADER_EXPANDED_KEY = 'gt:work-order-detail:header-expanded'

function readStoredExpanded() {
  if (typeof window === 'undefined') return false
  try {
    return window.localStorage.getItem(WORK_ORDER_HEADER_EXPANDED_KEY) === '1'
  } catch {
    return false
  }
}

function useHeaderExpanded() {
  const [expanded, setExpanded] = useState(readStoredExpanded)
  const toggle = () => {
    setExpanded((prev) => {
      const next = !prev
      try {
        window.localStorage.setItem(WORK_ORDER_HEADER_EXPANDED_KEY, next ? '1' : '0')
      } catch {
        // Sin almacenamiento (modo privado): la preferencia dura lo que la página.
      }
      return next
    })
  }
  return [expanded, toggle] as const
}

/** Línea de datos de la vista compacta: icono + texto en una línea recortada. */
function SummaryLine({ icon: Icon, text, empty }: { icon: LucideIcon; text: string; empty?: boolean }) {
  return (
    <p className="flex min-w-0 items-center gap-2 leading-5">
      <Icon className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
      <span className={cn('min-w-0 truncate', empty ? 'text-muted-foreground' : 'text-foreground')}>{text}</span>
    </p>
  )
}

/**
 * Cabecera de la OT (D-315, D-333).
 *
 * Escritorio: estado, prioridad, estantería y entrega siempre en una línea y
 * los tags siempre a la vista. Móvil: los controles compactos en una línea
 * (estantería y entrega solo si las hay) y los tags editables solo en la
 * ampliada. En ambos, la vista compacta enseña tres líneas de datos (cliente,
 * vehículo, notas) y «Más información» las cambia por las tarjetas completas.
 */
export function WorkOrderDetailHeader({
  order,
  onOpenPurchaseRequest,
  onOpenDetails,
  onInvoice,
  onDelete,
  isDeleting = false,
  summaryAddon,
}: {
  order: WorkOrderDetail
  onOpenPurchaseRequest?: () => void
  /** Abrir el panel "Detalles de la OT" (cuando no se ve al lado). */
  onOpenDetails?: () => void
  onInvoice?: () => void
  onDelete?: () => void
  isDeleting?: boolean
  /** Hueco junto a las líneas de datos (aviso de datos que faltan, T-0053). */
  summaryAddon?: ReactNode
}) {
  const { user } = useAuth()
  const isMobile = useIsMobile()
  const assistantEnabled = useAssistantEnabled()
  const { open: openAssistant } = useAssistantPanel()
  const [expanded, toggleExpanded] = useHeaderExpanded()
  const isInvoiced = Boolean(order.invoicedAt)
  const canInvoice = !isInvoiced && isAdminLike(user?.role) && Boolean(onInvoice)
  const canEditLifecycle = !isInvoiced && canChangeWorkOrderStatus(user?.role)
  const canShopFloor = !isInvoiced && canManageShopFloor(user?.role)
  // Una orden facturada solo la puede borrar (forzando) un superadministrador.
  const canDelete = Boolean(onDelete) && (isSuperAdmin(user?.role) || (isAdminLike(user?.role) && !isInvoiced))
  const showAssistant = assistantEnabled && !isInvoiced
  const showPurchaseRequest = Boolean(onOpenPurchaseRequest) && !isInvoiced
  const priority = order.priority ?? 'NORMAL'
  const isClosed = order.status === 'DELIVERED' || order.status === 'CANCELLED'
  const showShelf = !isClosed && order.status !== 'DONE'
  const tags = order.tags ?? []
  const tagColors = (order.tagColors ?? {}) as Record<string, WorkflowTagColorKey | undefined>
  useMobileDetailTopbar(`#${order.internalNumber}`)

  // Móvil en compacta: solo lo que tiene valor, para que quepa en una línea.
  const mobileCompact = isMobile && !expanded

  const statusControl = canEditLifecycle ? (
    <WorkOrderStatusButton workOrderId={order.id} status={order.status} compact={isMobile} className="shrink" />
  ) : (
    <WorkOrderStatusBadge status={order.status} className="min-w-0 truncate" />
  )
  const priorityControl = canEditLifecycle ? (
    <WorkOrderPrioritySelect workOrderId={order.id} priority={priority} compact={isMobile} className="shrink-0" />
  ) : (
    <WorkOrderPriorityBadge priority={priority} className="shrink-0" />
  )
  const shelfControl = showShelf ? (
    <WorkOrderShelfControl
      workOrderId={order.id}
      readOnly={!canShopFloor}
      hideWhenEmpty={mobileCompact}
      compact={isMobile}
      className="shrink-0"
    />
  ) : null
  const promiseControl = canEditLifecycle ? (
    mobileCompact && !order.promisedAt ? null : (
      <WorkOrderPromiseEditor
        workOrderId={order.id}
        promisedAt={order.promisedAt}
        compact={isMobile}
        className={isMobile ? 'shrink-0' : undefined}
      />
    )
  ) : order.promisedAt ? (
    <span className="shrink-0 text-xs text-muted-foreground" title={formatRelativeDateTime(order.promisedAt)}>
      Entrega: {isMobile ? formatShortDeadline(order.promisedAt) : formatRelativeDateTime(order.promisedAt)}
    </span>
  ) : null

  const customerName = getWorkOrderCustomerName(order)
  const customerPhone = getWorkOrderCustomerPhone(order)
  const plate = getWorkOrderVehiclePlate(order)
  const brandModel = getWorkOrderVehicleBrandModel(order)
  const vin = order.vehicle?.vin?.trim()
  const hasCustomer = Boolean(customerName || customerPhone)
  const hasVehicle = Boolean(plate || brandModel || vin)
  const customerLine = [customerName, customerPhone].filter(Boolean).join(' · ')
  const vehicleLine = [plate, brandModel, vin ? `VIN ${vin}` : null].filter(Boolean).join(' · ')
  const notes = order.notes?.trim().replace(/\s+/g, ' ')

  // Tags: en escritorio siempre editables; en móvil, chips de solo lectura en
  // compacta (si hay) y la barra con «Nuevo tag» en ampliada.
  const tagsRow = mobileCompact ? (
    tags.length > 0 ? (
      <div className="flex flex-wrap items-center gap-2">
        {tags.map((tag) => (
          <TagChip key={tag} tag={tag} colorKey={tagColors[tag]} editable={false} />
        ))}
      </div>
    ) : null
  ) : (
    <div>
      <WorkOrderTagsBar variant="inline" order={order} />
    </div>
  )

  return (
    // Ritmo vertical constante: 12 px entre bloques (gap-3), sin márgenes sueltos.
    <header className="flex flex-col gap-3 bg-background py-2 md:py-3" data-expanded={expanded ? 'true' : 'false'}>
      {/* Fila 1: título y ⋮ */}
      <div className="flex items-start gap-2">
        <WorkOrderTitleEditor order={order} readOnly={isInvoiced} className="min-w-0 flex-1" />
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              disabled={isDeleting}
              className="-mr-2 shrink-0 text-muted-foreground"
              aria-label="Más acciones"
            >
              <EllipsisVertical className="h-5 w-5" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            {showAssistant ? (
              <DropdownMenuItem onSelect={() => openAssistant({ contextWorkOrderId: order.id })}>
                <Mic className="mr-2 h-4 w-4" aria-hidden="true" />
                Asistente
              </DropdownMenuItem>
            ) : null}
            {canInvoice ? (
              <DropdownMenuItem onSelect={onInvoice}>
                <Receipt className="mr-2 h-4 w-4" aria-hidden="true" />
                Facturar
              </DropdownMenuItem>
            ) : null}
            {onOpenDetails ? (
              <DropdownMenuItem onSelect={onOpenDetails}>
                <Info className="mr-2 h-4 w-4" aria-hidden="true" />
                Detalles de la OT
              </DropdownMenuItem>
            ) : null}
            {showPurchaseRequest ? (
              <DropdownMenuItem onSelect={onOpenPurchaseRequest}>
                <PackagePlus className="mr-2 h-4 w-4" aria-hidden="true" />
                Solicitud de compra
              </DropdownMenuItem>
            ) : null}
            {canDelete ? (
              <>
                {showAssistant || canInvoice || onOpenDetails || showPurchaseRequest ? <DropdownMenuSeparator /> : null}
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

      {/* Fila 2: estado, prioridad, estantería y entrega */}
      <div
        className={cn('flex min-w-0 items-center gap-2', mobileCompact ? 'flex-nowrap' : 'flex-wrap')}
        data-testid="wo-header-controls"
      >
        {statusControl}
        {priorityControl}
        {shelfControl}
        {promiseControl}
      </div>

      {/* Fila 3: tags */}
      {tagsRow}

      {isInvoiced ? (
        <div className="flex items-center gap-2 rounded-md border border-primary/25 bg-primary/5 px-2.5 py-1.5 text-xs text-primary">
          <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="min-w-0 truncate">
            Facturada{order.invoiceNumber ? ` · ${order.invoiceNumber}` : ''}. La edición está bloqueada.
          </span>
        </div>
      ) : null}

      {/* Datos: líneas con icono (compacta) o tarjetas (ampliada), nunca las dos */}
      {expanded ? (
        <>
          {isMobile ? (
            <p className="text-xs text-muted-foreground" data-testid="wo-header-presence">
              {getWorkOrderPresence(order)}
            </p>
          ) : null}
          <div>
            <WorkOrderSummaryCards variant="inline" order={order} />
          </div>
        </>
      ) : (
        <div className="flex min-w-0 items-start gap-2 text-sm" data-testid="wo-header-summary">
          {summaryAddon}
          <div className="min-w-0 flex-1 space-y-1.5">
            <SummaryLine icon={User} text={hasCustomer ? customerLine : 'Cliente sin asignar'} empty={!hasCustomer} />
            <SummaryLine icon={Car} text={hasVehicle ? vehicleLine : 'Vehículo sin asignar'} empty={!hasVehicle} />
            {notes ? <SummaryLine icon={StickyNote} text={notes} /> : null}
          </div>
        </div>
      )}

      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={toggleExpanded}
        aria-expanded={expanded}
        // 44 px táctiles, pero -my-2 para que el hueco visual siga el ritmo de 12 px.
        className="-my-2 -ml-3 gap-1.5 self-start font-medium text-primary hover:text-primary active:text-primary"
      >
        {expanded ? <ChevronUp className="h-4 w-4" aria-hidden="true" /> : <ChevronDown className="h-4 w-4" aria-hidden="true" />}
        {expanded ? 'Menos información' : 'Más información'}
      </Button>
    </header>
  )
}
