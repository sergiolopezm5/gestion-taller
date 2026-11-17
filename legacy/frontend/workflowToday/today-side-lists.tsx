import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  AlertTriangle,
  CalendarClock,
  CalendarPlus,
  CheckSquare,
  Clock,
  KeyRound,
  Package,
  Phone,
  ShoppingCart,
  Square,
  Timer,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { WorkOrderShelfControl } from '@/features/shelves/components/work-order-shelf-control'
import { APPOINTMENT_STATUS_LABELS } from '@/features/appointments/model/types'
import { WorkOrderPriorityBadge } from '@/features/workOrders/components/work-order-status-badge'
import { WorkOrderStatusMenu } from '@/features/workOrders/components/work-order-status-menu'
import { useSetJobDone } from '@/features/workflow/hooks/use-shop-day'
import type { ShopDayArrival, ShopDayVehicle } from '@/features/workflow/model/shop-day-types'
import { getErrorMessage } from '@/shared/api/http-client'
import { deadlineTone, formatClock, formatCountdown, formatDurationShort, formatRelativeDateTime } from '@/shared/lib/date-time'
import { EmptyState } from '@/shared/ui/states'
import { useAppAlert } from '@/shared/ui/use-app-alert'
import { cn } from '@/lib/utils'

const DEADLINE_TEXT = { ok: 'text-muted-foreground', soon: 'text-warning font-semibold', late: 'text-destructive font-semibold' } as const

export function TodayArrivals({
  arrivals,
  canPlan,
  onReceive,
  onOpen,
}: {
  arrivals: ShopDayArrival[]
  canPlan: boolean
  onReceive: (appointmentId: string) => void
  onOpen: (arrival: ShopDayArrival) => void
}) {
  if (arrivals.length === 0) {
    return <EmptyState title="No quedan llegadas" subtitle="Todas las citas de hoy ya se han recibido." />
  }
  return (
    <ul className="space-y-2">
      {arrivals.map((arrival) => (
        <li key={arrival.appointmentId} className="rounded-control border bg-card p-3 shadow-control">
          <div className="flex items-start justify-between gap-2">
            <button type="button" className="min-w-0 text-left" onClick={() => onOpen(arrival)}>
              <p className="flex items-center gap-2">
                <span className="font-mono text-base font-bold">{arrival.plate ?? 'Sin matrícula'}</span>
                {arrival.workOrderId ? (
                  <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">vuelve</span>
                ) : null}
              </p>
              <p className="truncate text-xs text-muted-foreground">{arrival.vehicleLabel ?? arrival.title}</p>
            </button>
            <span className={cn('flex shrink-0 items-center gap-1 text-sm font-semibold tabular-nums', arrival.isLate ? 'text-destructive' : 'text-foreground')}>
              <Clock className="h-3.5 w-3.5" />
              {arrival.startAt ? formatClock(arrival.startAt) : '—'}
            </span>
          </div>
          <ul className="mt-1.5 space-y-0.5 text-sm">
            {arrival.jobs.map((job) => (
              <li key={job.id} className="truncate">
                {job.name} <span className="text-xs text-muted-foreground">· {formatDurationShort(job.durationMinutes)}</span>
              </li>
            ))}
          </ul>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            {arrival.customerName ? <span>{arrival.customerName}</span> : null}
            {arrival.customerPhone ? (
              <a href={`tel:${arrival.customerPhone}`} className="inline-flex items-center gap-1 text-primary">
                <Phone className="h-3 w-3" /> {arrival.customerPhone}
              </a>
            ) : null}
            <span>{APPOINTMENT_STATUS_LABELS[arrival.status]}</span>
            {arrival.isLate ? <span className="font-medium text-destructive">Llega tarde</span> : null}
          </div>
          {canPlan ? (
            <Button type="button" size="sm" className="mt-2 w-full gap-1.5" onClick={() => onReceive(arrival.appointmentId)}>
              <KeyRound className="h-3.5 w-3.5" /> Recibir vehículo
            </Button>
          ) : null}
        </li>
      ))}
    </ul>
  )
}

function VehicleCard({
  vehicle,
  canPlan,
  canWork,
  onPlan,
}: {
  vehicle: ShopDayVehicle
  canPlan: boolean
  canWork: boolean
  onPlan: (vehicle: ShopDayVehicle) => void
}) {
  const navigate = useNavigate()
  const { alert, confirm } = useAppAlert()
  const setJobDone = useSetJobDone()
  const [showAll, setShowAll] = useState(false)
  const finished = ['DONE', 'DELIVERED', 'CANCELLED'].includes(vehicle.status)
  const tone = finished ? null : vehicle.isOverdue ? 'late' : deadlineTone(vehicle.promisedAt)
  const pending = vehicle.jobs.filter((job) => !job.done)
  const visibleJobs = showAll ? vehicle.jobs : pending

  async function toggleJob(jobId: string, done: boolean) {
    try {
      const result = await setJobDone.mutateAsync({ workOrderId: vehicle.workOrderId, serviceId: jobId, done })
      if (result.allJobsDone && done && vehicle.status !== 'DONE' && canPlan) {
        await confirm({
          tone: 'success',
          title: 'Todos los trabajos hechos',
          description: 'Cambia el estado a “Lista para entregar” desde el menú de estado cuando el vehículo esté listo.',
          confirmAction: { label: 'Entendido' },
          cancelAction: { label: 'Cerrar' },
        })
      }
    } catch (error) {
      await alert({ tone: 'danger', title: 'No se pudo actualizar el trabajo', description: getErrorMessage(error) })
    }
  }

  return (
    <li
      className={cn(
        'rounded-control border border-l-4 bg-card p-3 shadow-control',
        tone === 'late' ? 'border-l-destructive' : tone === 'soon' ? 'border-l-warning' : vehicle.priority === 'URGENT' ? 'border-l-destructive' : 'border-l-transparent',
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <button type="button" className="min-w-0 text-left" onClick={() => navigate(`/work-orders/${vehicle.workOrderId}`)}>
          <p className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-base font-bold">{vehicle.plate ?? 'Sin matrícula'}</span>
            <WorkOrderPriorityBadge priority={vehicle.priority} />
          </p>
          <p className="truncate text-xs text-muted-foreground">
            {vehicle.internalNumber}
            {vehicle.vehicleLabel ? ` · ${vehicle.vehicleLabel}` : ''}
            {vehicle.customerName ? ` · ${vehicle.customerName}` : ''}
          </p>
        </button>
        <WorkOrderStatusMenu workOrderId={vehicle.workOrderId} status={vehicle.status} align="end" disabled={!canWork} />
      </div>

      {vehicle.promisedAt && !finished ? (
        <p className={cn('mt-1.5 flex items-center gap-1 text-xs', tone ? DEADLINE_TEXT[tone] : '')}>
          <CalendarClock className="h-3.5 w-3.5" />
          Entrega {formatRelativeDateTime(vehicle.promisedAt)}
          {tone && tone !== 'ok' ? ` (${formatCountdown(vehicle.promisedAt)})` : ''}
        </p>
      ) : null}

      {vehicle.blockedReason ? (
        <p className="mt-1 flex items-center gap-1 text-xs text-warning">
          <AlertTriangle className="h-3.5 w-3.5" /> {vehicle.blockedReason}
        </p>
      ) : null}

      {vehicle.jobs.length > 0 ? (
        <div className="mt-2">
          <p className="mb-1 text-xs text-muted-foreground">
            {pending.length === 0 ? 'Todos los trabajos hechos' : `Pendiente ${pending.length} de ${vehicle.totalJobs}`}
            {vehicle.jobs.length !== pending.length ? (
              <button type="button" className="ml-2 underline" onClick={() => setShowAll((v) => !v)}>
                {showAll ? 'ocultar hechos' : 'ver todos'}
              </button>
            ) : null}
          </p>
          <ul className="space-y-0.5">
            {visibleJobs.map((job) => (
              <li key={job.id}>
                <button
                  type="button"
                  disabled={!canWork || setJobDone.isPending}
                  onClick={() => void toggleJob(job.id, !job.done)}
                  className={cn('flex w-full items-center gap-1.5 text-left text-sm disabled:cursor-default', job.done && 'text-muted-foreground line-through')}
                >
                  {job.done ? <CheckSquare className="h-4 w-4 shrink-0 text-success" /> : <Square className="h-4 w-4 shrink-0 text-muted-foreground" />}
                  <span className="truncate">{job.name}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
        {vehicle.runningTimer ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-success/10 px-2 py-0.5 font-medium text-success">
            <Timer className="h-3 w-3" /> {vehicle.runningTimer.userName}
          </span>
        ) : vehicle.nextSlot ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-muted-foreground">
            <Clock className="h-3 w-3" />
            {vehicle.nextSlot.startAt ? formatClock(vehicle.nextSlot.startAt) : 'sin hora'}
            {vehicle.nextSlot.mechanicName ? ` · ${vehicle.nextSlot.mechanicName}` : ''}
          </span>
        ) : null}
        {vehicle.pendingPurchaseLines > 0 ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-warning/10 px-2 py-0.5 font-medium text-warning">
            <ShoppingCart className="h-3 w-3" /> {vehicle.pendingPurchaseLines} pieza{vehicle.pendingPurchaseLines === 1 ? '' : 's'}
          </span>
        ) : null}
        {vehicle.urgentInspectionItems > 0 ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-destructive/10 px-2 py-0.5 font-medium text-destructive">
            <AlertTriangle className="h-3 w-3" /> {vehicle.urgentInspectionItems} urgente{vehicle.urgentInspectionItems === 1 ? '' : 's'} en inspección
          </span>
        ) : null}
        {!canPlan && vehicle.shelf ? (
          <span className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5">
            <Package className="h-3 w-3" /> <span className="font-semibold">{vehicle.shelf.code}</span>
          </span>
        ) : null}
      </div>

      {canPlan ? (
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {!finished ? <WorkOrderShelfControl workOrderId={vehicle.workOrderId} /> : null}
          {!finished ? (
            <Button type="button" size="sm" variant="ghost" className="gap-1" onClick={() => onPlan(vehicle)}>
              <CalendarPlus className="h-3.5 w-3.5" /> Planificar
            </Button>
          ) : null}
        </div>
      ) : null}
    </li>
  )
}

export function TodayVehicles({
  vehicles,
  canPlan,
  canWork,
  onPlan,
}: {
  vehicles: ShopDayVehicle[]
  canPlan: boolean
  canWork: boolean
  onPlan: (vehicle: ShopDayVehicle) => void
}) {
  if (vehicles.length === 0) {
    return <EmptyState title="No hay vehículos en el taller" subtitle="Aparecerán aquí al recibirlos." />
  }
  return (
    <ul className="space-y-2">
      {vehicles.map((vehicle) => (
        <VehicleCard key={vehicle.workOrderId} vehicle={vehicle} canPlan={canPlan} canWork={canWork} onPlan={onPlan} />
      ))}
    </ul>
  )
}
