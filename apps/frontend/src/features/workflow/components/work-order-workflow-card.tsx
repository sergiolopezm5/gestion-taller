import type { ReactNode } from 'react'
import {
  CalendarClock,
  Car,
  CircleCheckBig,
  Clock,
  History,
  ListChecks,
  EllipsisVertical,
  Phone,
  RectangleEllipsis,
  ScanBarcode,
  ShoppingCart,
  Timer,
  User,
  Wrench,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { WorkOrderStatusBadge } from '@/features/workOrders/components/work-order-status-badge'
import { useUpdateWorkOrderPlanningInfo } from '@/features/workOrders/hooks/use-work-order-lifecycle'
import { useWorkOrderStatusChanger } from '@/features/workOrders/hooks/use-work-order-status-changer'
import {
  TONE_CLASSES,
  WORK_ORDER_PRIORITY_LABELS,
  WORK_ORDER_PRIORITY_ORDER,
  WORK_ORDER_PRIORITY_TONES,
  WORK_ORDER_STATUS_LABELS,
  WORK_ORDER_STATUS_TONES,
  WORK_ORDER_TRANSITIONS,
} from '@/features/workOrders/model/status'
import { AddTagMenu, TagChip } from '@/features/workflow/components/tag-chip'
import { cardCustomer, cardCustomerPhone, cardPlate, cardVehicle } from '@/features/workflow/model/card-display'
import { resolveVisibleFieldKeys } from '@/features/workflow/model/card-fields-catalog'
import type { WorkflowCard, WorkflowCardPrefs, WorkflowTagColorKey } from '@/features/workflow/model/types'
import {
  daysSince,
  deadlineTone,
  formatCountdown,
  formatDayOnly,
  formatDurationShort,
  formatRelativeDateTime,
  isDayOnly,
} from '@/shared/lib/date-time'
import { cn } from '@/lib/utils'
import { liveStatusAlert, formatMinutesShort } from '@/shared/lib/status-alert'
import { StatusBadge } from '@/shared/ui/status-badge'
import { ShelfLetter } from '@/features/shelves/components/shelf-letter'

const FINISHED_STATUSES = ['DONE', 'DELIVERED', 'CANCELLED']

const PRIORITY_CHIP: Record<WorkflowCard['priority'], string> = {
  LOW: 'border-border bg-muted text-muted-foreground',
  NORMAL: 'border-info/25 bg-info/10 text-info',
  HIGH: 'border-warning/30 bg-warning/10 text-warning',
  URGENT: 'border-destructive/30 bg-destructive/10 text-destructive',
}

const DEADLINE_TEXT = {
  ok: undefined,
  soon: 'font-semibold text-warning',
  late: 'font-semibold text-destructive',
} as const

function stopCardPropagation(event: { stopPropagation: () => void }) {
  event.stopPropagation()
}

function formatWorkflowCardDate(value: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return null
  return new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short' }).format(date)
}

function Row({ icon, children, action }: { icon: ReactNode; children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex items-start gap-2 text-[13px] text-foreground">
      <span className="mt-0.5 shrink-0 text-muted-foreground">{icon}</span>
      <span className="min-w-0 flex-1 leading-[18px]">{children}</span>
      {action}
    </div>
  )
}

type CardRow = {
  key: string
  icon: ReactNode
  content: ReactNode
  contentClassName?: string
}

function compactRows(rows: Array<CardRow | null | false>): CardRow[] {
  return rows.filter((row): row is CardRow => Boolean(row))
}

/** Menú "⋯" de la tarjeta: abrir, cambiar estado y prioridad. */
export function WorkflowCardActions({
  card,
  onOpen,
  canChangeStatus = true,
}: {
  card: WorkflowCard
  onOpen?: () => void
  canChangeStatus?: boolean
}) {
  const { change, isPending } = useWorkOrderStatusChanger()
  const planning = useUpdateWorkOrderPlanningInfo()
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="-mr-1.5 -mt-1 h-7 w-7 shrink-0 text-muted-foreground"
          onClick={stopCardPropagation}
          onPointerDown={stopCardPropagation}
          onTouchStart={stopCardPropagation}
          disabled={isPending}
          aria-label={`Acciones de ${card.internalNumber}`}
        >
          <EllipsisVertical className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60" onClick={stopCardPropagation}>
        {onOpen ? <DropdownMenuItem onSelect={onOpen}>Abrir orden</DropdownMenuItem> : null}
        {canChangeStatus ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuLabel className="text-xs font-medium text-muted-foreground">Pasar a…</DropdownMenuLabel>
            {WORK_ORDER_TRANSITIONS[card.status].map((to) => (
              <DropdownMenuItem key={to} onSelect={() => void change(card.id, card.status, to)} className="gap-2">
                <span className={cn('h-2 w-2 rounded-full', TONE_CLASSES[WORK_ORDER_STATUS_TONES[to]].dot)} />
                {WORK_ORDER_STATUS_LABELS[to]}
              </DropdownMenuItem>
            ))}
            <DropdownMenuSeparator />
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>Prioridad: {WORK_ORDER_PRIORITY_LABELS[card.priority]}</DropdownMenuSubTrigger>
              <DropdownMenuSubContent>
                {WORK_ORDER_PRIORITY_ORDER.map((priority) => (
                  <DropdownMenuItem
                    key={priority}
                    disabled={priority === card.priority}
                    onSelect={() => planning.mutate({ id: card.id, payload: { priority } })}
                    className="gap-2"
                  >
                    <span className={cn('h-2 w-2 rounded-full', TONE_CLASSES[WORK_ORDER_PRIORITY_TONES[priority]].dot)} />
                    {WORK_ORDER_PRIORITY_LABELS[priority]}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuSubContent>
            </DropdownMenuSub>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function WorkOrderWorkflowCard({
  card,
  prefs,
  className,
  isOverlay = false,
  showStatus = false,
  canEditTags = false,
  canChangeStatus = false,
  onOpen,
  onAddTag,
  onRemoveTag,
  now = new Date(),
}: {
  card: WorkflowCard
  prefs?: Pick<WorkflowCardPrefs, 'mode' | 'visibleFields' | 'fieldOrder'> | null
  className?: string
  isOverlay?: boolean
  /** Muestra siempre el estado (lista en móvil). */
  showStatus?: boolean
  canEditTags?: boolean
  canChangeStatus?: boolean
  onOpen?: () => void
  onAddTag?: (card: WorkflowCard, payload: { tag: string; colorKey: WorkflowTagColorKey }) => void | Promise<void>
  onRemoveTag?: (card: WorkflowCard, tag: string) => void | Promise<void>
  now?: Date
}) {
  const mode = prefs?.mode ?? 'STANDARD'
  const visible = resolveVisibleFieldKeys(prefs, mode)

  const showPriority = visible.has('priority')
  const showTags = visible.has('tags')
  // En el tablero la columna ya indica el estado: solo se muestra en la lista.
  const showStatusChip = showStatus
  const showBrandModel = visible.has('vehicle.brandModel')
  const showPlate = visible.has('vehicle.plate')
  const showVin = visible.has('vehicle.vin')
  const showKm = visible.has('km')
  const showCustomer = visible.has('customer.name')
  const showCustomerPhone = visible.has('customer.phone')
  const showCreatedAt = visible.has('createdAt')
  const showConsent = visible.has('consentGiven')

  const finished = FINISHED_STATUSES.includes(card.status)
  const vehiclePlate = cardPlate(card)
  const customerName = cardCustomer(card)
  const customerPhone = cardCustomerPhone(card)
  const title = card.title?.trim() || vehiclePlate || customerName || `OT ${card.internalNumber}`
  const brandModel = cardVehicle(card) ?? ''
  const createdAtLabel = showCreatedAt ? formatWorkflowCardDate(card.createdAt) : null
  const canEditTagsHere = canEditTags && !isOverlay && Boolean(onAddTag && onRemoveTag)

  // Planificación y taller
  const tone = finished ? null : card.isOverdue ? 'late' : deadlineTone(card.promisedAt, now)
  const runningTimer = card.activeTimers[0] ?? null
  const progress = card.laborProgress
  const progressPct = progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0
  const daysInStatus = daysSince(card.statusChangedAt, now)
  // El servidor ya deja sin límite los estados finales y las facturadas; DONE sí puede alertar (D-220).
  const liveAlert = liveStatusAlert(card, now)
  const alert = liveAlert?.overdue ? liveAlert : null

  const planningRows = compactRows([
    visible.has('promisedAt') && card.promisedAt && !finished
      ? {
          key: 'promisedAt',
          icon: <CalendarClock className={cn('h-4 w-4', tone ? DEADLINE_TEXT[tone] : undefined)} />,
          content: (
            <>
              Entrega {formatRelativeDateTime(card.promisedAt, now)}
              {tone && tone !== 'ok' ? ` (${formatCountdown(card.promisedAt, now)})` : ''}
            </>
          ),
          contentClassName: tone ? DEADLINE_TEXT[tone] : undefined,
        }
      : null,
    visible.has('nextSlot') && card.nextSlot
      ? {
          key: 'nextSlot',
          icon: <Clock className="h-4 w-4" />,
          content: [
            card.nextSlot.label,
            isDayOnly(card.nextSlot) && card.nextSlot.scheduledDate
              ? formatDayOnly(card.nextSlot.scheduledDate, now)
              : card.nextSlot.startAt
                ? formatRelativeDateTime(card.nextSlot.startAt, now)
                : null,
            card.nextSlot.mechanicName,
          ]
            .filter(Boolean)
            .join(' · '),
        }
      : null,
    visible.has('mechanics') && (runningTimer || card.mechanics.length > 0)
      ? {
          key: 'mechanics',
          icon: <Wrench className={cn('h-4 w-4', runningTimer && 'text-info')} />,
          content: runningTimer
            ? `${runningTimer.userName} trabajando ahora`
            : card.mechanics.map((mechanic) => mechanic.name).join(', '),
          contentClassName: runningTimer ? 'font-medium text-info' : undefined,
        }
      : null,
    !alert && visible.has('daysInStatus') && daysInStatus > 0
      ? {
          key: 'daysInStatus',
          icon: <History className="h-4 w-4" />,
          content: `${daysInStatus} ${daysInStatus === 1 ? 'día' : 'días'} en «${WORK_ORDER_STATUS_LABELS[card.status]}»`,
        }
      : null,
  ])

  const mobileVehicle = [showBrandModel ? brandModel : null, showPlate ? vehiclePlate : null].filter(Boolean).join(' - ')
  const mobileCustomer = [showCustomer ? customerName : null, showCustomerPhone ? customerPhone : null]
    .filter(Boolean)
    .join(' - ')

  const mobileRows = compactRows([
    mobileVehicle ? { key: 'vehicle', icon: <Car className="h-4 w-4" />, content: mobileVehicle } : null,
    showVin && card.vehicle?.vin
      ? { key: 'vin', icon: <ScanBarcode className="h-4 w-4" />, content: card.vehicle.vin, contentClassName: 'break-all' }
      : null,
    showKm && card.km != null ? { key: 'km', icon: <Wrench className="h-4 w-4" />, content: `${card.km.toLocaleString()} km` } : null,
    mobileCustomer ? { key: 'customer', icon: <User className="h-4 w-4" />, content: mobileCustomer } : null,
    ...planningRows,
    createdAtLabel
      ? { key: 'createdAt', icon: <Timer className="h-4 w-4" />, content: createdAtLabel, contentClassName: 'capitalize' }
      : null,
  ])

  const desktopRows = compactRows([
    showBrandModel && brandModel ? { key: 'brandModel', icon: <Car className="h-4 w-4" />, content: brandModel } : null,
    showPlate && vehiclePlate
      ? { key: 'plate', icon: <RectangleEllipsis className="h-4 w-4" />, content: vehiclePlate }
      : null,
    showVin && card.vehicle?.vin
      ? { key: 'vin', icon: <ScanBarcode className="h-4 w-4" />, content: card.vehicle.vin, contentClassName: 'break-all' }
      : null,
    showKm && card.km != null ? { key: 'km', icon: <Wrench className="h-4 w-4" />, content: `${card.km.toLocaleString()} km` } : null,
    showCustomer && customerName ? { key: 'customer', icon: <User className="h-4 w-4" />, content: customerName } : null,
    showCustomerPhone && customerPhone ? { key: 'phone', icon: <Phone className="h-4 w-4" />, content: customerPhone } : null,
    ...planningRows,
    createdAtLabel
      ? { key: 'createdAt', icon: <Timer className="h-4 w-4" />, content: createdAtLabel, contentClassName: 'capitalize' }
      : null,
  ])

  const showProgress = visible.has('progress') && progress.total > 0
  const showShelf = visible.has('shelf') && Boolean(card.shelf)
  // Al final de la última fila: la letra de la estantería y el consentimiento.
  const trailing =
    showShelf || showConsent ? (
      <span className="flex shrink-0 items-center gap-1.5">
        {showShelf && card.shelf ? <ShelfLetter code={card.shelf.code} /> : null}
        {showConsent ? (
          <CircleCheckBig
            className={cn('h-4 w-4 shrink-0', card.consentGiven ? 'text-success' : 'text-muted-foreground/50')}
            aria-label={card.consentGiven ? 'Consentimiento concedido' : 'Consentimiento pendiente'}
          />
        ) : null}
      </span>
    ) : null
  const showPendingParts = visible.has('pendingParts') && card.pendingPurchaseLines > 0
  const showOffSite = !card.isOnSite && !finished && Boolean(card.checkedOutAt)

  return (
    <article
      className={cn(
        'rounded-surface border bg-background p-3 shadow-card transition-shadow',
        mode === 'CONDENSED' ? 'space-y-2' : 'space-y-2.5',
        tone === 'late' && 'border-destructive/40',
        isOverlay && 'w-[min(85vw,340px)] shadow-lg',
        className,
      )}
    >
      <header className="flex items-start justify-between gap-2">
        <h3 className="min-w-0 text-sm font-semibold leading-5 text-foreground">{title}</h3>
        {!isOverlay && (onOpen || canChangeStatus) ? (
          <WorkflowCardActions card={card} onOpen={onOpen} canChangeStatus={canChangeStatus} />
        ) : null}
      </header>

      {alert ? (
        <StatusBadge
          tone="warning"
          icon={<Clock aria-hidden="true" />}
          title={`Límite de ${formatMinutesShort(alert.limitMinutes ?? 0)} superado en ${formatMinutesShort(alert.overdueMinutes)}`}
        >
          {formatMinutesShort(alert.minutesInStatus)} en {WORK_ORDER_STATUS_LABELS[card.status]} · límite{' '}
          {formatMinutesShort(alert.limitMinutes ?? 0)}
        </StatusBadge>
      ) : null}

      {showStatusChip || showPriority || showTags ? (
        <div className="flex flex-wrap items-center gap-1 md:gap-1.5">
          {showStatusChip ? <WorkOrderStatusBadge status={card.status} /> : null}
          {showPriority ? (
            <Badge
              variant="outline"
              className={cn(
                'h-7 rounded-md border px-2 py-0 text-[11px] font-semibold shadow-none md:h-auto md:py-1 md:text-xs',
                PRIORITY_CHIP[card.priority],
              )}
            >
              {WORK_ORDER_PRIORITY_LABELS[card.priority]}
            </Badge>
          ) : null}
          {showTags
            ? card.tags.map((tag) => (
                <TagChip
                  key={tag}
                  tag={tag}
                  colorKey={card.tagColors?.[tag]}
                  editable={canEditTagsHere}
                  onRemove={canEditTagsHere ? () => onRemoveTag?.(card, tag) : undefined}
                />
              ))
            : null}
          {showTags && canEditTagsHere && onAddTag ? <AddTagMenu onAdd={(payload) => onAddTag(card, payload)} /> : null}
        </div>
      ) : null}

      <div className="flex flex-col gap-1.5 md:hidden">
        {mobileRows.map((row, index) => (
          <Row
            key={row.key}
            icon={row.icon}
            action={index === mobileRows.length - 1 ? trailing : undefined}
          >
            <span className={row.contentClassName}>{row.content}</span>
          </Row>
        ))}
        {mobileRows.length === 0 && trailing ? <div className="flex justify-end">{trailing}</div> : null}
      </div>

      <div className={cn('hidden flex-col md:flex', mode === 'CONDENSED' ? 'gap-1.5' : 'gap-2')}>
        {desktopRows.map((row, index) => (
          <Row
            key={row.key}
            icon={row.icon}
            action={index === desktopRows.length - 1 ? trailing : undefined}
          >
            <span className={row.contentClassName}>{row.content}</span>
          </Row>
        ))}
        {desktopRows.length === 0 && trailing ? <div className="flex justify-end">{trailing}</div> : null}
      </div>

      {showProgress ? (
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              <ListChecks className="h-3.5 w-3.5" aria-hidden="true" />
              {progress.done}/{progress.total} tareas
            </span>
            {card.estimatedMinutes > 0 ? (
              <span className={cn('tabular-nums', card.workedMinutes > card.estimatedMinutes && 'font-semibold text-warning')}>
                {formatDurationShort(card.workedMinutes)} / {formatDurationShort(card.estimatedMinutes)}
              </span>
            ) : null}
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden="true">
            <div className="h-full rounded-full bg-success transition-[width]" style={{ width: `${progressPct}%` }} />
          </div>
        </div>
      ) : null}

      {showPendingParts || showOffSite ? (
        <div className="flex flex-wrap items-center gap-1.5">
          {showPendingParts ? (
            <span className="inline-flex items-center gap-1 rounded-md border border-warning/30 px-1.5 py-0.5 text-[11px] font-medium text-warning">
              <ShoppingCart className="h-3 w-3" aria-hidden="true" />
              {card.pendingPurchaseLines} {card.pendingPurchaseLines === 1 ? 'pieza pendiente' : 'piezas pendientes'}
            </span>
          ) : null}
          {showOffSite ? (
            <span className="rounded-md border border-dashed px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground">
              Fuera del taller
            </span>
          ) : null}
        </div>
      ) : null}
    </article>
  )
}
