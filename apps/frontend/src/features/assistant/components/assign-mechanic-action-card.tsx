import { UserCog } from 'lucide-react'
import { ActionCardShell } from '@/features/assistant/components/action-card-shell'
import { AppointmentCandidates } from '@/features/assistant/components/appointment-candidates'
import { MechanicSelect } from '@/features/assistant/components/mechanic-select'
import { RefreshButton } from '@/features/assistant/components/refresh-button'
import { mechanicPatch, readAppointment, readMechanicId, readMechanicLabel } from '@/features/assistant/lib/appointment-edits'
import { isEditableAction } from '@/features/assistant/lib/draft-rules'
import type { DraftAction, PatchHandler } from '@/features/assistant/model/types'

/**
 * Tarjeta de `ASSIGN_APPOINTMENT_MECHANIC`: la cita y el mecánico (obligatorio: no hay «Sin asignar»).
 * Los avisos de ocupado o ausente llegan en los avisos del backend.
 */
export function AssignMechanicActionCard({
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
  const doubt = action.doubts.find((item) => item.field === 'mechanicId') ?? null
  const mechanicId = readMechanicId(action)
  const hasAppointment = readAppointment(action) !== null

  return (
    <ActionCardShell action={action} icon={UserCog} rejectReason={rejectReason} onNavigate={onNavigate}>
      <AppointmentCandidates action={action} disabled={locked} onPatch={onPatch} />

      {hasAppointment ? (
        <div className="space-y-2">
          {doubt?.message ? <p className="text-sm text-muted-foreground">{doubt.message}</p> : null}
          <MechanicSelect
            id={`${action.key}-mechanic`}
            value={mechanicId}
            allowNone={false}
            onlyIds={doubt?.kind === 'MULTIPLE' ? doubt.options?.map((option) => option.id) : undefined}
            fallbackLabel={readMechanicLabel(action)}
            disabled={locked}
            onChange={(next) => {
              const patch = mechanicPatch(action, next, false)
              if (patch) onPatch(action.key, patch)
            }}
          />
        </div>
      ) : null}

      {action.status === 'FAILED' ? <RefreshButton actionKey={action.key} disabled={disabled} onPatch={onPatch} /> : null}
    </ActionCardShell>
  )
}
