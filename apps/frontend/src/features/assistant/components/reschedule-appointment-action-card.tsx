import { CalendarClock } from 'lucide-react'
import { ActionCardShell } from '@/features/assistant/components/action-card-shell'
import { AppointmentCandidates } from '@/features/assistant/components/appointment-candidates'
import { EditDetails } from '@/features/assistant/components/edit-details'
import { MechanicSelect } from '@/features/assistant/components/mechanic-select'
import { RefreshButton } from '@/features/assistant/components/refresh-button'
import { SlotPicker } from '@/features/assistant/components/slot-picker'
import {
  formatDayShortName,
  formatZonedWhen,
  mechanicPatch,
  mechanicUnset,
  readAppointment,
  readMechanicId,
  readMechanicLabel,
  readVisit,
} from '@/features/assistant/lib/appointment-edits'
import { isEditableAction } from '@/features/assistant/lib/draft-rules'
import type { DraftAction, PatchHandler } from '@/features/assistant/model/types'
import { useCapacityResources } from '@/features/planning/hooks/use-planning'

/**
 * Tarjeta de `RESCHEDULE_APPOINTMENT`: la cita que se mueve y su hora actual, el hueco nuevo
 * (con «Otra hora») y el mecánico. El aviso de varias visitas llega en los avisos del backend.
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
  const locked = disabled || !isEditableAction(action)
  const appointment = readAppointment(action)
  const visit = readVisit(action)
  const mechanicId = readMechanicId(action)
  const mechanicDoubt = action.doubts.find((doubt) => doubt.field === 'mechanicId') ?? null
  const pickingAppointment = action.doubts.some((doubt) => doubt.field === 'appointmentId')
  const showSlot = !pickingAppointment || action.doubts.some((doubt) => doubt.field === 'slot')

  return (
    <ActionCardShell action={action} icon={CalendarClock} rejectReason={rejectReason} onNavigate={onNavigate}>
      <AppointmentCandidates action={action} disabled={locked} onPatch={onPatch} />
      {appointment && visit?.startAt ? (
        <p className="text-sm text-muted-foreground">Ahora está el {formatZonedWhen(visit.startAt, timeZone, true)}.</p>
      ) : appointment && visit?.scheduledDate ? (
        <p className="text-sm text-muted-foreground">Ahora está el {formatDayShortName(visit.scheduledDate)} · sin hora.</p>
      ) : null}

      {showSlot ? <SlotPicker action={action} disabled={locked} onPatch={onPatch} /> : null}

      {action.status === 'FAILED' ? <RefreshButton actionKey={action.key} disabled={disabled} onPatch={onPatch} /> : null}

      {appointment ? (
        <EditDetails
          summary={[{ label: 'Mecánico', value: readMechanicLabel(action) ?? (mechanicId ? 'El de la visita' : 'Sin asignar') }]}
          forceOpen={Boolean(mechanicDoubt)}
        >
          <MechanicSelect
            id={`${action.key}-mechanic`}
            value={mechanicId}
            allowNone
            onlyIds={mechanicDoubt?.options?.map((option) => option.id)}
            fallbackLabel={readMechanicLabel(action)}
            unset={mechanicUnset(action)}
            disabled={locked}
            onChange={(next) => {
              const patch = mechanicDoubt ? { mechanicId: next } : mechanicPatch(action, next, true)
              if (patch) onPatch(action.key, patch)
            }}
          />
        </EditDetails>
      ) : null}
    </ActionCardShell>
  )
}
