import { ListPlus } from 'lucide-react'
import { ActionCardShell } from '@/features/assistant/components/action-card-shell'
import { RefreshButton } from '@/features/assistant/components/refresh-button'
import type { DraftAction, PatchHandler } from '@/features/assistant/model/types'

/**
 * Tarjeta de `ADD_APPOINTMENT_JOBS`: título, estado, avisos y «Buscar de nuevo» si falló. La cita y los
 * trabajos nuevos (nombre y minutos) se ven y se corrigen en la lista de datos de la orden. El aviso de
 * que la visita no se alarga llega en los avisos del backend.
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
  return (
    <ActionCardShell action={action} icon={ListPlus} rejectReason={rejectReason} onNavigate={onNavigate}>
      {action.status === 'FAILED' ? <RefreshButton actionKey={action.key} disabled={disabled} onPatch={onPatch} /> : null}
    </ActionCardShell>
  )
}
