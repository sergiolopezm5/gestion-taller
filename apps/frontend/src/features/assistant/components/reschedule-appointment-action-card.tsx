import { CalendarClock } from 'lucide-react'
import { ActionCardShell } from '@/features/assistant/components/action-card-shell'
import { RefreshButton } from '@/features/assistant/components/refresh-button'
import { formatDayShortName, formatZonedWhen, readAppointment, readVisit } from '@/features/assistant/lib/appointment-edits'
import type { DraftAction, PatchHandler } from '@/features/assistant/model/types'
import { useCapacityResources } from '@/features/planning/hooks/use-planning'

/**
 * Tarjeta de `RESCHEDULE_APPOINTMENT`: título, estado, avisos y la hora actual de la cita que se
 * mueve. La cita, el hueco nuevo (con «Otra hora») y el mecánico se ven y se corrigen en la lista de
 * datos de la orden. El aviso de varias visitas llega en los avisos del backend.
 */
export function RescheduleAppointmentActionCard({
  action,
  disabled,
  rejectReason,
  onPatch,
  onNavigate,
}: {
  action: DraftAction
  disabled?: boolean
  rejectReason?: string | null
  onPatch: PatchHandler
  onNavigate?: () => void
}) {
  const timeZone = useCapacityResources().data?.timeZone
  const appointment = readAppointment(action)
  const visit = readVisit(action)

  return (
    <ActionCardShell action={action} icon={CalendarClock} rejectReason={rejectReason} onNavigate={onNavigate}>
      {appointment && visit?.startAt ? (
        <p className="text-sm text-muted-foreground">Ahora está el {formatZonedWhen(visit.startAt, timeZone, true)}.</p>
      ) : appointment && visit?.scheduledDate ? (
        <p className="text-sm text-muted-foreground">Ahora está el {formatDayShortName(visit.scheduledDate)} · sin hora.</p>
      ) : null}

      {action.status === 'FAILED' ? <RefreshButton actionKey={action.key} disabled={disabled} onPatch={onPatch} /> : null}
    </ActionCardShell>
  )
}
