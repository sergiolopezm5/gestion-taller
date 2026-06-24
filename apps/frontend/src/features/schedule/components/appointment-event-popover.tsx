import { createPortal } from 'react-dom'
import { X, Clock, User, Car, Pencil, Trash2, FileText } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import type { Appointment, AppointmentStatus } from '@/features/appointments/model/types'
import { getAppointmentDisplayTitle } from '@/features/appointments/lib/appointment-display'

const STATUS_LABELS: Record<AppointmentStatus, string> = {
  SCHEDULED: 'Programada',
  CONFIRMED: 'Confirmada',
  COMPLETED: 'Completada',
  CANCELLED: 'Cancelada',
  NO_SHOW: 'No presentado',
}

function statusBadgeClass(status: AppointmentStatus): string {
  switch (status) {
    case 'CONFIRMED':
      return 'border-primary/20 bg-primary/10 text-primary'
    case 'CANCELLED':
      return ''
    case 'NO_SHOW':
      return 'border-destructive/20 bg-destructive/15 text-destructive'
    case 'COMPLETED':
      return 'text-muted-foreground'
    default:
      return ''
  }
}

function statusBadgeVariant(status: AppointmentStatus): 'default' | 'secondary' | 'outline' {
  switch (status) {
    case 'SCHEDULED':
      return 'default'
    case 'CANCELLED':
      return 'secondary'
    case 'COMPLETED':
      return 'outline'
    default:
      return 'outline'
  }
}

function formatTimeRange(startAt: string, endAt: string) {
  const start = new Date(startAt)
  const end = new Date(endAt)
  const dateStr = start.toLocaleDateString('es-ES', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  })
  const timeStr = `${start.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })} – ${end.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}`
  return { dateStr, timeStr }
}

function computePosition(rect: DOMRect): { top: number; left: number } {
  const W = 320
  const H = 310
  const M = 8

  let left = rect.right + M
  let top = rect.top

  if (left + W > window.innerWidth - M) {
    left = rect.left - W - M
  }
  if (left < M) left = M

  if (top + H > window.innerHeight - M) {
    top = window.innerHeight - H - M
  }
  if (top < M) top = M

  return { top, left }
}

export function AppointmentEventPopover({
  appointment,
  anchorRect,
  onClose,
  onEdit,
  onDelete,
  onConvert,
  onOpenWorkOrder,
  isConverting,
}: {
  appointment: Appointment
  anchorRect: DOMRect
  onClose: () => void
  onEdit: () => void
  onDelete: () => void
  onConvert: () => void
  onOpenWorkOrder: (workOrderId: string) => void
  isConverting?: boolean
}) {
  const { top, left } = computePosition(anchorRect)
  const { dateStr, timeStr } = formatTimeRange(appointment.startAt, appointment.endAt)

  const customerName = appointment.customer?.name ?? appointment.customerContactName ?? null
  const customerPhone = appointment.customerContactPhone ?? null
  const vehicleLabel = appointment.vehicle
    ? `${appointment.vehicle.brand ?? ''} ${appointment.vehicle.model ?? ''}`.trim() || appointment.vehicle.plate
    : appointment.vehiclePlateText ?? null
  const vehiclePlate = appointment.vehicle?.plate ?? appointment.vehiclePlateText ?? null

  return createPortal(
    <>
      {/* Backdrop */}
      <div className="fixed inset-0 z-[80]" onClick={onClose} aria-hidden="true" />

      {/* Popover card */}
      <div
        style={{ top, left, position: 'fixed', zIndex: 90, width: 320 }}
        className="rounded-xl border bg-card text-card-foreground shadow-xl"
        role="dialog"
        aria-modal="true"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-2 border-b px-4 py-3">
          <p className="text-sm font-semibold leading-snug">{getAppointmentDisplayTitle(appointment)}</p>
          <Button
            variant="ghost"
            size="icon"
            className="h-6 w-6 shrink-0 text-muted-foreground"
            onClick={onClose}
          >
            <X className="h-3.5 w-3.5" />
          </Button>
        </div>

        {/* Body */}
        <div className="space-y-2.5 px-4 py-3">
          {/* Status */}
          <Badge
            variant={statusBadgeVariant(appointment.status)}
            className={statusBadgeClass(appointment.status)}
          >
            {STATUS_LABELS[appointment.status]}
          </Badge>

          {/* Time */}
          <div className="flex items-start gap-2 text-sm">
            <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
            <div className="leading-snug">
              <p className="capitalize">{dateStr}</p>
              <p className="text-muted-foreground">{timeStr}</p>
            </div>
          </div>

          {/* Customer */}
          {customerName ? (
            <div className="flex items-start gap-2 text-sm">
              <User className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              <div className="leading-snug">
                <p>{customerName}</p>
                {customerPhone ? (
                  <p className="text-muted-foreground">{customerPhone}</p>
                ) : null}
              </div>
            </div>
          ) : null}

          {/* Vehicle */}
          {(vehicleLabel ?? vehiclePlate) ? (
            <div className="flex items-start gap-2 text-sm">
              <Car className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              <div className="leading-snug">
                {vehicleLabel ? <p>{vehicleLabel}</p> : null}
                {vehiclePlate && vehiclePlate !== vehicleLabel ? (
                  <p className="text-muted-foreground">{vehiclePlate}</p>
                ) : null}
              </div>
            </div>
          ) : null}

          {/* Notes */}
          {appointment.notes ? (
            <div className="flex items-start gap-2 text-sm">
              <FileText className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              <p className="line-clamp-3 text-muted-foreground">{appointment.notes}</p>
            </div>
          ) : null}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t px-4 py-2">
          <div className="flex gap-1">
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8"
              onClick={onEdit}
              title="Editar"
            >
              <Pencil className="h-3.5 w-3.5" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 text-destructive hover:text-destructive"
              onClick={onDelete}
              title="Eliminar"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </div>

          {appointment.workOrderId ? (
            <Button
              size="sm"
              variant="outline"
              onClick={() => onOpenWorkOrder(appointment.workOrderId!)}
            >
              Ver OT
            </Button>
          ) : (
            <Button
              size="sm"
              variant="outline"
              onClick={onConvert}
              disabled={isConverting}
            >
              {isConverting ? 'Convirtiendo...' : 'Convertir a OT'}
            </Button>
          )}
        </div>
      </div>
    </>,
    document.body,
  )
}
