import { Clock, User, Car } from 'lucide-react'
import type { Appointment } from '@/features/appointments/model/types'
import { getAppointmentDisplayTitle } from '@/features/appointments/lib/appointment-display'
import { STATUS_DOT_COLORS, STATUS_LABELS } from '@/features/schedule/lib/status-colors'
import { cn } from '@/lib/utils'

function formatTime(iso: string) {
  return new Date(iso).toLocaleTimeString('es-ES', {
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function MobileAgendaEventCard({
  appointment,
  onClick,
}: {
  appointment: Appointment
  onClick: () => void
}) {
  const customerName =
    appointment.customer?.name ?? appointment.customerContactName ?? null
  const plate =
    appointment.vehicle?.plate ?? appointment.vehiclePlateText ?? null

  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full gap-3 rounded-xl border bg-card p-3 text-left shadow-sm transition-colors active:bg-accent"
    >
      {/* Time column */}
      <div className="flex shrink-0 flex-col items-center gap-0.5 pt-0.5">
        <Clock className="h-3.5 w-3.5 text-muted-foreground" />
        <span className="text-xs font-semibold tabular-nums">
          {formatTime(appointment.startAt)}
        </span>
        <span className="text-[10px] text-muted-foreground tabular-nums">
          {formatTime(appointment.endAt)}
        </span>
      </div>

      {/* Content column */}
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <span
            className={cn('h-2 w-2 shrink-0 rounded-full', STATUS_DOT_COLORS[appointment.status])}
          />
          <span className="truncate text-sm font-medium">{getAppointmentDisplayTitle(appointment)}</span>
        </div>

        {customerName ? (
          <div className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
            <User className="h-3 w-3 shrink-0" />
            <span className="truncate">{customerName}</span>
          </div>
        ) : null}

        {plate ? (
          <div className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
            <Car className="h-3 w-3 shrink-0" />
            <span className="truncate font-mono">{plate}</span>
          </div>
        ) : null}

        <span className="mt-1 inline-block text-[10px] text-muted-foreground/70">
          {STATUS_LABELS[appointment.status]}
        </span>
      </div>
    </button>
  )
}
