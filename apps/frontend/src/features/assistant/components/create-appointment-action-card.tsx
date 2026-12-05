import { CalendarPlus } from 'lucide-react'
import { ActionCardShell } from '@/features/assistant/components/action-card-shell'
import { RefreshButton } from '@/features/assistant/components/refresh-button'
import type { DraftAction, PatchHandler } from '@/features/assistant/model/types'

/**
 * Tarjeta de `CREATE_APPOINTMENT`: título, estado, avisos y «Buscar de nuevo» si falló. El día y la
 * hora (huecos y «Otra hora»), el vehículo, los trabajos, el mecánico y las notas se ven y se corrigen
 * en la lista de datos de la orden.
 */
export function CreateAppointmentActionCard({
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
  return (
    <ActionCardShell action={action} icon={CalendarPlus} rejectReason={rejectReason} onNavigate={onNavigate}>
      {action.status === 'FAILED' ? <RefreshButton actionKey={action.key} disabled={disabled} onPatch={onPatch} /> : null}
    </ActionCardShell>
  )
}
