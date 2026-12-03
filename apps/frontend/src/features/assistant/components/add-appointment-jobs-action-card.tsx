import { ListPlus } from 'lucide-react'
import { ActionCardShell } from '@/features/assistant/components/action-card-shell'
import { AppointmentCandidates } from '@/features/assistant/components/appointment-candidates'
import { JobsEditor } from '@/features/assistant/components/jobs-editor'
import { RefreshButton } from '@/features/assistant/components/refresh-button'
import { appointmentJobsPatch, readAppointment, readAppointmentJobs } from '@/features/assistant/lib/appointment-edits'
import { isEditableAction } from '@/features/assistant/lib/draft-rules'
import type { DraftAction, PatchHandler } from '@/features/assistant/model/types'

/**
 * Tarjeta de `ADD_APPOINTMENT_JOBS`: la cita y los trabajos nuevos (nombre y minutos). El minuto que
 * falta (`jobs[i].estimatedMinutes`) es un campo abierto del editor. El aviso de que la visita no
 * se alarga llega en los avisos del backend.
 */
export function AddAppointmentJobsActionCard({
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
  const locked = disabled || !isEditableAction(action)
  const jobs = readAppointmentJobs(action)
  const identified = readAppointment(action) !== null

  return (
    <ActionCardShell action={action} icon={ListPlus} rejectReason={rejectReason} onNavigate={onNavigate}>
      <AppointmentCandidates action={action} disabled={locked} onPatch={onPatch} />

      {identified ? (
        <JobsEditor
          // Se remonta cuando el borrador cambia desde fuera (una corrección o una recarga).
          key={JSON.stringify(jobs)}
          idPrefix={action.key}
          jobs={jobs}
          minJobs={1}
          disabled={locked}
          onCommit={(next) => {
            const patch = appointmentJobsPatch(action, next)
            if (patch) onPatch(action.key, patch)
          }}
        />
      ) : null}

      {action.status === 'FAILED' ? <RefreshButton actionKey={action.key} disabled={disabled} onPatch={onPatch} /> : null}
    </ActionCardShell>
  )
}
