import { UserCog } from 'lucide-react'
import { ActionCardShell } from '@/features/assistant/components/action-card-shell'
import { RefreshButton } from '@/features/assistant/components/refresh-button'
import type { DraftAction, PatchHandler } from '@/features/assistant/model/types'

/**
 * Tarjeta de `ASSIGN_APPOINTMENT_MECHANIC`: título, estado, avisos y «Buscar de nuevo» si falló. La cita
 * y el mecánico (obligatorio: no hay «Sin asignar») se ven y se corrigen en la lista de datos de la
 * orden. Los avisos de ocupado o ausente llegan en los avisos del backend.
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
  return (
    <ActionCardShell action={action} icon={UserCog} rejectReason={rejectReason} onNavigate={onNavigate}>
      {action.status === 'FAILED' ? <RefreshButton actionKey={action.key} disabled={disabled} onPatch={onPatch} /> : null}
    </ActionCardShell>
  )
}
