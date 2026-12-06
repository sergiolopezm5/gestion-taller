import { CalendarX } from 'lucide-react'
import { ActionCardShell } from '@/features/assistant/components/action-card-shell'
import { RefreshButton } from '@/features/assistant/components/refresh-button'
import { isDestructiveStatus, readNewStatus, statusSentence } from '@/features/assistant/lib/appointment-edits'
import type { DraftAction, PatchHandler } from '@/features/assistant/model/types'
import { useCapacityResources } from '@/features/planning/hooks/use-planning'
import { cn } from '@/lib/utils'

/**
 * Tarjeta de `SET_APPOINTMENT_STATUS`: una frase explícita («Anular la cita de la 1234 BCD · jueves
 * 10:00»). La cita y el cambio de estado (anular, «no se presentó», reactivar) se corrigen en la lista
 * de datos de la orden. Un solo toque al confirmar (D-154); los avisos de reactivar (hora pasada,
 * choques) llegan en los avisos del backend.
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
  const sentence = statusSentence(action, timeZone)
  const destructive = isDestructiveStatus(readNewStatus(action))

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

      {action.status === 'FAILED' ? <RefreshButton actionKey={action.key} disabled={disabled} onPatch={onPatch} /> : null}
    </ActionCardShell>
  )
}
