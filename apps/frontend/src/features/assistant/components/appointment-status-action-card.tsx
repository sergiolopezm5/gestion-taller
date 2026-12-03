import { CalendarX } from 'lucide-react'
import { ActionCardShell } from '@/features/assistant/components/action-card-shell'
import { AppointmentCandidates } from '@/features/assistant/components/appointment-candidates'
import { ChoiceList } from '@/features/assistant/components/choice-list'
import { RefreshButton } from '@/features/assistant/components/refresh-button'
import { isDestructiveStatus, newStatusPatch, readNewStatus, STATUS_CHANGES, statusSentence } from '@/features/assistant/lib/appointment-edits'
import { isEditableAction } from '@/features/assistant/lib/draft-rules'
import type { DraftAction, PatchHandler } from '@/features/assistant/model/types'
import { useCapacityResources } from '@/features/planning/hooks/use-planning'
import { cn } from '@/lib/utils'

/**
 * Tarjeta de `SET_APPOINTMENT_STATUS`: una frase explícita («Anular la cita de la 1234 BCD · jueves
 * 10:00») y un selector entre anular, «no se presentó» y reactivar. Un solo toque al confirmar (D-154);
 * los avisos de reactivar (hora pasada, choques) llegan en los avisos del backend.
 */
export function AppointmentStatusActionCard({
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
  const status = readNewStatus(action)
  const sentence = statusSentence(action, timeZone)
  const destructive = isDestructiveStatus(status)

  return (
    <ActionCardShell action={action} icon={CalendarX} rejectReason={rejectReason} onNavigate={onNavigate}>
      {sentence ? (
        <p
          className={cn(
            'rounded-control border p-2 text-sm font-semibold',
            destructive ? 'border-destructive/40 bg-destructive/10 text-destructive' : 'bg-muted/30',
          )}
        >
          {sentence}
        </p>
      ) : null}

      <AppointmentCandidates action={action} disabled={locked} onPatch={onPatch} />

      <div className="space-y-1">
        <p className="text-xs font-medium text-muted-foreground">Qué hacer con la cita</p>
        <ChoiceList
          legend="Estado de la cita"
          options={STATUS_CHANGES.map((change) => ({ id: change.id, label: change.label }))}
          selectedId={status}
          disabled={locked}
          onSelect={(id) => {
            const patch = newStatusPatch(action, id as (typeof STATUS_CHANGES)[number]['id'])
            if (patch) onPatch(action.key, patch)
          }}
        />
      </div>

      {action.status === 'FAILED' ? <RefreshButton actionKey={action.key} disabled={disabled} onPatch={onPatch} /> : null}
    </ActionCardShell>
  )
}
