import type { KeyboardEvent, MouseEvent, ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  AlarmClock,
  AlertTriangle,
  CalendarClock,
  CalendarPlus,
  CalendarX2,
  CarFront,
  CheckCircle2,
  Clock,
  KeyRound,
  ListChecks,
  Pause,
  Phone,
  Play,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ShelfLetter } from '@/features/shelves/components/shelf-letter'
import { WorkOrderPriorityBadge } from '@/features/workOrders/components/work-order-status-badge'
import { useCheckInWorkOrder, useCheckOutWorkOrder } from '@/features/workOrders/hooks/use-work-order-lifecycle'
import {
  arrivalJobsSummary,
  deliveryInfo,
  isDayOnlyArrival,
  vehicleSituation,
  vehicleTitle,
  type ArrivalItem,
  type SituationTone,
} from '@/features/workflow/lib/today-board'
import type { ShopDayVehicle } from '@/features/workflow/model/shop-day-types'
import { getErrorMessage } from '@/shared/api/http-client'
import { formatClock, formatRelativeDateTime, type DeadlineTone } from '@/shared/lib/date-time'
import { useAppAlert } from '@/shared/ui/use-app-alert'
import { cn } from '@/lib/utils'

const CARD = 'rounded-surface border bg-background p-3 shadow-card'

const SITUATION: Record<SituationTone, { icon: typeof Play; className: string }> = {
  working: { icon: Play, className: 'text-success' },
  paused: { icon: Pause, className: 'text-muted-foreground' },
  blocked: { icon: AlertTriangle, className: 'text-warning' },
  unplanned: { icon: CalendarX2, className: 'text-warning' },
  'late-start': { icon: AlarmClock, className: 'text-warning' },
  planned: { icon: CalendarClock, className: 'text-muted-foreground' },
}

const DEADLINE_TEXT: Record<DeadlineTone, string> = {
  ok: 'text-muted-foreground',
  soon: 'font-medium text-warning',
  late: 'font-medium text-destructive',
}

const stop = (event: MouseEvent) => event.stopPropagation()

/** Tarjeta que se abre al pulsarla (sin anidar botones dentro de un botón). */
function ClickableCard({
  onOpen,
  label,
  className,
  children,
}: {
  onOpen: () => void
  label: string
  className?: string
  children: ReactNode
}) {
  return (
    <article
      role="button"
      tabIndex={0}
      aria-label={label}
      onClick={onOpen}
      onKeyDown={(event: KeyboardEvent) => {
        if (event.target !== event.currentTarget) return
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          onOpen()
        }
      }}
      className={cn(
        CARD,
        'cursor-pointer space-y-2 text-left transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        className,
      )}
    >
      {children}
    </article>
  )
}

function Plate({ plate, label }: { plate: string | null; label?: string | null }) {
  return (
    <p className="flex min-w-0 flex-wrap items-baseline gap-x-2">
      <span className="font-mono text-sm font-bold text-foreground">{plate ?? 'Sin matrícula'}</span>
      {label ? <span className="min-w-0 truncate text-xs text-muted-foreground">{label}</span> : null}
    </p>
  )
}

function Contact({ name, phone }: { name: string | null; phone: string | null }) {
  if (!name && !phone) return null
  return (
    <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
      {name ? <span className="break-words">{name}</span> : null}
      {phone ? (
        <a href={`tel:${phone}`} onClick={stop} className="inline-flex items-center gap-1 text-primary hover:underline">
          <Phone className="h-3 w-3" aria-hidden="true" />
          {phone}
        </a>
      ) : null}
    </p>
  )
}

function CardAction({ children, onClick, disabled, variant = 'default' }: {
  children: ReactNode
  onClick: () => void
  disabled?: boolean
  variant?: 'default' | 'outline'
}) {
  return (
    <Button
      type="button"
      variant={variant}
      className="w-full gap-1.5"
      disabled={disabled}
      onClick={(event) => {
        event.stopPropagation()
        onClick()
      }}
    >
      {children}
    </Button>
  )
}

// ------------------------------------------------------------------ Llegan

export function ArrivalCard({
  item,
  isToday,
  canReceive,
  onReceive,
  onOpenAppointment,
}: {
  item: ArrivalItem
  /** La entrada de un coche solo se registra el mismo día. */
  isToday: boolean
  canReceive: boolean
  onReceive: (appointmentId: string) => void
  onOpenAppointment: (item: Extract<ArrivalItem, { kind: 'appointment' }>) => void
}) {
  const navigate = useNavigate()
  const { alert } = useAppAlert()
  const checkIn = useCheckInWorkOrder()

  if (item.kind === 'check-in') {
    const vehicle = item.vehicle
    const handleCheckIn = async () => {
      try {
        await checkIn.mutateAsync(vehicle.workOrderId)
      } catch (error) {
        await alert({ tone: 'danger', title: 'No se pudo registrar la entrada', description: getErrorMessage(error) })
      }
    }
    return (
      <ClickableCard onOpen={() => navigate(`/work-orders/${vehicle.workOrderId}`)} label={`Abrir orden ${vehicle.internalNumber}`}>
        <div className="flex items-center justify-between gap-2 text-sm">
          <span className="inline-flex items-center gap-1 font-semibold tabular-nums">
            <Clock className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
            {item.startAt ? formatClock(item.startAt) : 'Sin hora'}
          </span>
          <span className="text-xs text-muted-foreground">{isToday ? 'Coche fuera del taller' : 'Pendiente de entrada'}</span>
        </div>
        <div>
          <Plate plate={vehicle.plate} label={vehicle.vehicleLabel} />
          <p className="break-words text-sm font-semibold leading-snug">{vehicleTitle(vehicle) ?? vehicle.internalNumber}</p>
        </div>
        <Contact name={vehicle.customerName} phone={vehicle.customerPhone} />
        {canReceive && isToday ? (
          <CardAction variant="outline" onClick={() => void handleCheckIn()} disabled={checkIn.isPending}>
            <KeyRound className="h-4 w-4" aria-hidden="true" />
            Registrar entrada
          </CardAction>
        ) : null}
      </ClickableCard>
    )
  }

  const arrival = item.arrival
  const dayOnly = isDayOnlyArrival(item)
  const jobs = arrivalJobsSummary(arrival)
  return (
    <ClickableCard onOpen={() => onOpenAppointment(item)} label={`Ver cita de ${arrival.plate ?? arrival.title}`}>
      <div className="flex items-center justify-between gap-2 text-sm">
        <span className={cn('inline-flex items-center gap-1 font-semibold tabular-nums', !dayOnly && arrival.isLate && 'text-destructive')}>
          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
          {!dayOnly && arrival.startAt ? formatClock(arrival.startAt) : 'Sin hora'}
        </span>
        {dayOnly ? (
          <span className="text-xs text-muted-foreground">
            {arrival.mechanicName ? `${arrival.mechanicName} · ` : ''}Llega durante el día
          </span>
        ) : arrival.isLate ? (
          <span className="text-xs font-medium text-destructive">Llega tarde</span>
        ) : arrival.workOrderId ? (
          <span className="text-xs text-muted-foreground">Vuelve · OT abierta</span>
        ) : null}
      </div>
      <div>
        <Plate plate={arrival.plate} label={arrival.vehicleLabel} />
        <p className="break-words text-sm font-semibold leading-snug">{arrival.title || arrival.jobs[0]?.name || 'Cita'}</p>
        {jobs ? <p className="text-xs text-muted-foreground">{jobs}</p> : null}
      </div>
      <Contact name={arrival.customerName} phone={arrival.customerPhone} />
      {canReceive ? (
        <CardAction onClick={() => onReceive(arrival.appointmentId)}>
          <KeyRound className="h-4 w-4" aria-hidden="true" />
          Recibir vehículo
        </CardAction>
      ) : null}
    </ClickableCard>
  )
}

// ------------------------------------------------------------ En el taller

function VehicleHeader({ vehicle, showJobs = false }: { vehicle: ShopDayVehicle; showJobs?: boolean }) {
  const showPriority = vehicle.priority === 'HIGH' || vehicle.priority === 'URGENT'
  const title = vehicleTitle(vehicle)
  const jobs = showJobs && vehicle.totalJobs > 0
  return (
    <header className="flex items-start justify-between gap-2">
      <div className="min-w-0">
        <Plate plate={vehicle.plate} label={vehicle.vehicleLabel} />
        {title ? (
          <p className="break-words text-sm font-semibold leading-snug text-foreground">{title}</p>
        ) : (
          <p className="text-xs text-muted-foreground">{vehicle.internalNumber}</p>
        )}
      </div>
      {showPriority || jobs || vehicle.shelf ? (
        <span className="flex shrink-0 items-center gap-1.5">
          {showPriority ? <WorkOrderPriorityBadge priority={vehicle.priority} /> : null}
          {jobs ? (
            <span className="inline-flex items-center gap-1 text-xs tabular-nums text-muted-foreground" title="Trabajos hechos">
              <ListChecks className="h-3.5 w-3.5" aria-hidden="true" />
              {vehicle.totalJobs - vehicle.pendingJobs}/{vehicle.totalJobs}
            </span>
          ) : null}
          {vehicle.shelf ? <ShelfLetter code={vehicle.shelf.code} /> : null}
        </span>
      ) : null}
    </header>
  )
}

export function VehicleCard({
  vehicle,
  now,
  canPlan,
  onPlan,
}: {
  vehicle: ShopDayVehicle
  now: Date
  canPlan: boolean
  onPlan: (vehicle: ShopDayVehicle) => void
}) {
  const navigate = useNavigate()
  const situation = vehicleSituation(vehicle, now)
  const delivery = deliveryInfo(vehicle, now)
  const { icon: Icon, className: toneClass } = SITUATION[situation.tone]
  return (
    <ClickableCard
      onOpen={() => navigate(`/work-orders/${vehicle.workOrderId}`)}
      label={`Abrir orden ${vehicle.internalNumber}`}
      className={cn(delivery?.tone === 'late' && 'border-destructive/40')}
    >
      <VehicleHeader vehicle={vehicle} showJobs />
      <div className="flex items-center justify-between gap-2">
        <p className={cn('flex min-w-0 items-start gap-1.5 text-sm', toneClass)}>
          <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="min-w-0">
            <span className="font-medium">{situation.text}</span>
            {situation.detail ? <span className="text-muted-foreground"> · {situation.detail}</span> : null}
          </span>
        </p>
        {canPlan && situation.needsPlanning ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="shrink-0 gap-1.5"
            onClick={(event) => {
              event.stopPropagation()
              onPlan(vehicle)
            }}
          >
            <CalendarPlus className="h-3.5 w-3.5" aria-hidden="true" />
            Planificar
          </Button>
        ) : null}
      </div>
      {delivery ? <p className={cn('text-xs', DEADLINE_TEXT[delivery.tone])}>{delivery.text}</p> : null}
      {vehicle.urgentInspectionItems > 0 ? (
        <p className="text-xs font-medium text-destructive">
          {vehicle.urgentInspectionItems} punto{vehicle.urgentInspectionItems === 1 ? '' : 's'} urgente
          {vehicle.urgentInspectionItems === 1 ? '' : 's'} en la inspección
        </p>
      ) : null}
    </ClickableCard>
  )
}

// ----------------------------------------------------------- Para entregar

export function ReadyCard({ vehicle, now, canDeliver }: { vehicle: ShopDayVehicle; now: Date; canDeliver: boolean }) {
  const navigate = useNavigate()
  const { confirm, alert } = useAppAlert()
  const checkOut = useCheckOutWorkOrder()
  const delivery = deliveryInfo(vehicle, now)
  const readySince = formatRelativeDateTime(vehicle.statusChangedAt, now)

  async function handleDeliver() {
    const accepted = await confirm({
      tone: 'success',
      title: 'Entregar vehículo',
      description: `La orden ${vehicle.internalNumber} pasará a "Entregada" y el vehículo dejará de contar como en el taller.`,
      confirmAction: { label: 'Entregar' },
    })
    if (!accepted) return
    try {
      await checkOut.mutateAsync(vehicle.workOrderId)
    } catch (error) {
      await alert({ tone: 'danger', title: 'No se pudo registrar la entrega', description: getErrorMessage(error) })
    }
  }

  return (
    <ClickableCard onOpen={() => navigate(`/work-orders/${vehicle.workOrderId}`)} label={`Abrir orden ${vehicle.internalNumber}`}>
      <VehicleHeader vehicle={vehicle} />
      <p className="flex items-center gap-1.5 text-sm text-success">
        <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span className="font-medium">Lista</span>
        <span className="text-muted-foreground">· {readySince.charAt(0).toLowerCase() + readySince.slice(1)}</span>
      </p>
      {delivery ? <p className={cn('text-xs', DEADLINE_TEXT[delivery.tone])}>{delivery.text}</p> : null}
      <Contact name={vehicle.customerName} phone={vehicle.customerPhone} />
      {canDeliver ? (
        <CardAction onClick={() => void handleDeliver()} disabled={checkOut.isPending}>
          <CarFront className="h-4 w-4" aria-hidden="true" />
          Entregar vehículo
        </CardAction>
      ) : null}
    </ClickableCard>
  )
}
