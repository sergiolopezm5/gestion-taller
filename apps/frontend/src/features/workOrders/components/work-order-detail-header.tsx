import { useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Car, ChevronDown, ChevronUp, EllipsisVertical, Info, Mic, PackagePlus, Receipt, StickyNote, Trash2, User, Lock } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useAssistantPanel } from '@/features/assistant/hooks/assistant-context'
import { useAssistantEnabled } from '@/features/assistant/hooks/use-assistant'
import { useAuth } from '@/features/auth/model/auth-store'
import { canChangeWorkOrderStatus, canManageShopFloor, isAdminLike, isSuperAdmin } from '@/features/auth/lib/permissions'
import { WorkOrderShelfControl } from '@/features/shelves/components/work-order-shelf-control'
import { useWorkOrderShelf } from '@/features/shelves/hooks/use-shelves'
import { TagChip } from '@/features/workflow/components/tag-chip'
import type { WorkflowTagColorKey } from '@/features/workflow/model/types'
import {
  WorkOrderPriorityBadge,
  WorkOrderStatusBadge,
} from '@/features/workOrders/components/work-order-status-badge'
import { FluidsQuickButton } from '@/features/vehicleFluids/components/fluids-quick-access'
import { WorkOrderConsentSection } from '@/features/workOrders/components/work-order-consent-section'
import { WorkOrderStatusButton } from '@/features/workOrders/components/work-order-status-menu'
import {
  WorkOrderPrioritySelect,
  WorkOrderPromiseEditor,
} from '@/features/workOrders/components/work-order-planning-controls'
import { WorkOrderSummaryCards } from '@/features/workOrders/components/work-order-summary-cards'
import { WorkOrderTagsBar } from '@/features/workOrders/components/work-order-tags-bar'
import { WorkOrderTitleEditor } from '@/features/workOrders/components/work-order-title-editor'
import { useCompactHeaderLayout } from '@/features/workOrders/hooks/use-compact-header-layout'
import {
  getWorkOrderCustomerName,
  getWorkOrderCustomerPhone,
  getWorkOrderPresence,
  getWorkOrderVehicleBrandModel,
  getWorkOrderVehiclePlate,
} from '@/features/workOrders/lib/work-order-display'
import { formatMissingInfo, getWorkOrderMissingInfo } from '@/features/workOrders/lib/work-order-missing-info'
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

/**
 * Línea de datos de la vista compacta: icono + texto en una línea recortada.
 * Con `warning` (datos que faltan, D-317) el icono va en amarillo y el aviso
 * queda en `title` y para lectores de pantalla.
 */
function SummaryLine({
  icon: Icon,
  text,
  empty,
  warning,
  trailing,
}: {
  icon: LucideIcon
  text: string
  empty?: boolean
  warning?: string
  /** Acción al final de la línea (p. ej. el acceso rápido a fluidos). */
  trailing?: ReactNode
}) {
  const line = (
    <p className="flex min-w-0 items-center gap-2 leading-5" title={warning || undefined}>
      <Icon className={cn('h-4 w-4 shrink-0', warning ? 'text-warning' : 'text-primary')} aria-hidden="true" />
      <span className={cn('min-w-0 truncate', empty ? 'text-muted-foreground' : 'text-foreground')}>{text}</span>
      {warning ? <span className="sr-only">. {warning}</span> : null}
    </p>
  )
  if (trailing == null) return line
  return (
    <div className="flex min-w-0 items-center gap-1">
      <div className="min-w-0 flex-1">{line}</div>
      {trailing}
    </div>
  )
}

/**
 * Cabecera de la OT (D-315, D-333, D-335).
 *
 * Escritorio: estado, prioridad, estantería, entrega y tags en una fila que
 * salta de línea si no cabe. Móvil: los controles compactos en una línea
 * (estantería y entrega solo si las hay; sin ellas, la prioridad con texto si
 * cabe) y los tags editables solo en la ampliada. La vista compacta enseña
 * cliente y vehículo (al 50 % en escritorio) y las notas, con aviso amarillo
 * de lo que falta (D-317); «Más información», debajo de la firma pendiente,
 * las cambia por las tarjetas completas.
 */
export function WorkOrderDetailHeader({
  order,
  onOpenPurchaseRequest,
  onOpenDetails,
  onInvoice,
  onDelete,
  isDeleting = false,
}: {
  order: WorkOrderDetail
  onOpenPurchaseRequest?: () => void
  /** Abrir el panel "Detalles de la OT" (cuando no se ve al lado). */
  onOpenDetails?: () => void
  onInvoice?: () => void
  onDelete?: () => void
  isDeleting?: boolean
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

  // Móvil compacto (D-335): se mide la línea de estado y se decide si caben en
  // ella los tags, el texto de la prioridad (sin estantería ni fecha) y «Nuevo tag».
  const controlsRowRef = useRef<HTMLDivElement>(null)
  const shelfQuery = useWorkOrderShelf(order.id, mobileCompact && showShelf)
  const hasShelf = showShelf && Boolean(shelfQuery.data?.stagingSlot)
  const canAddTags = !isInvoiced
  const priorityTextCandidate = mobileCompact && canEditLifecycle && !hasShelf && !order.promisedAt
  const { measuring, layout } = useCompactHeaderLayout(controlsRowRef, {
    enabled: mobileCompact,
    priorityCandidate: priorityTextCandidate,
    tagCount: tags.length,
    trialKey: [order.status, priority, tags.join(','), order.promisedAt ?? '', hasShelf, canAddTags, canEditLifecycle].join('|'),
  })
  const priorityText = priorityTextCandidate && (measuring || layout.priorityText)

  const statusControl = canEditLifecycle ? (
    <WorkOrderStatusButton workOrderId={order.id} status={order.status} compact={isMobile} className="min-w-0 shrink" />
  ) : (
    <WorkOrderStatusBadge status={order.status} className="min-w-0 truncate" />
  )
  const priorityControl = canEditLifecycle ? (
    <WorkOrderPrioritySelect
      workOrderId={order.id}
      priority={priority}
      compact={isMobile && !priorityText}
      className="shrink-0"
    />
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
  const missing = getWorkOrderMissingInfo(order)

  // Tags: en escritorio y en móvil ampliado, editables y en la misma fila que los
  // controles (detrás de la entrega, bajan de línea si no caben). En móvil
  // compacto, chips de solo lectura (se borran en la ampliada) en la línea de
  // estado o en la suya, y «Nuevo tag» solo si cabe sin abrir otra línea.
  const compactChips = tags.map((tag) => (
    <div key={tag} data-hl="tag" className="flex shrink-0">
      <TagChip tag={tag} colorKey={tagColors[tag]} editable={false} size="control" />
    </div>
  ))
  const compactAdd = canAddTags ? (
    <div data-hl="add" className="flex shrink-0">
      <WorkOrderTagsBar variant="flow" parts="add" order={order} />
    </div>
  ) : null
  // En la pasada de medida todo va en la línea de estado y sin encoger.
  const compactSlot = (name: string, node: ReactNode, shrink = false) =>
    node ? (
      <div data-hl={name} className={cn('flex min-w-0', shrink && !measuring ? 'shrink' : 'shrink-0')}>
        {node}
      </div>
    ) : null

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
              // -my-2 hasta lg (44 px): centra el ⋮ con la primera línea del título.
              className="-my-2 -mr-2 shrink-0 text-muted-foreground lg:my-0"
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

      {/* Fila 2: estado, prioridad, estantería, entrega y tags (salvo móvil compacto) */}
      <div
        ref={controlsRowRef}
        className={cn('flex min-w-0 items-center gap-2', mobileCompact ? 'flex-nowrap' : 'flex-wrap')}
        data-testid="wo-header-controls"
      >
        {mobileCompact ? (
          <>
            {compactSlot('status', statusControl, true)}
            {compactSlot('priority', priorityControl)}
            {hasShelf ? compactSlot('shelf', shelfControl) : null}
            {compactSlot('date', promiseControl)}
            {measuring || layout.tagsLine === 1 ? compactChips : null}
            {measuring || layout.addLine === 1 ? compactAdd : null}
          </>
        ) : (
          <>
            {statusControl}
            {priorityControl}
            {shelfControl}
            {promiseControl}
            <WorkOrderTagsBar variant="flow" order={order} />
          </>
        )}
      </div>

      {mobileCompact && !measuring && layout.tagsLine === 2 ? (
        <div className="flex flex-wrap items-center gap-2" data-testid="wo-header-tags">
          {compactChips}
          {layout.addLine === 2 ? compactAdd : null}
        </div>
      ) : null}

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
        // Escritorio: cliente y vehículo al 50 % en una fila y las notas debajo; móvil, apilado.
        <div className="grid min-w-0 gap-x-4 gap-y-1.5 text-sm md:grid-cols-2" data-testid="wo-header-summary">
            <SummaryLine
              icon={User}
              text={hasCustomer ? customerLine : 'Cliente sin asignar'}
              empty={!hasCustomer}
              warning={formatMissingInfo(missing.customer)}
            />
            <SummaryLine
              icon={Car}
              text={hasVehicle ? vehicleLine : 'Vehículo sin asignar'}
              empty={!hasVehicle}
              warning={formatMissingInfo(missing.vehicle)}
              trailing={<FluidsQuickButton className="-my-3 lg:-my-1" />}
            />
            {notes ? (
              <div className="min-w-0 md:col-span-2">
                <SummaryLine icon={StickyNote} text={notes} />
              </div>
            ) : null}
        </div>
      )}

      {/* Firma pendiente: tarjeta plegada, encima de «Más información» (no sale en OT facturada) */}
      {order.consent ? null : <WorkOrderConsentSection order={order} />}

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
