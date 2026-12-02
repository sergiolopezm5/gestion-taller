import { Info } from 'lucide-react'
import { ActionCardShell } from '@/features/assistant/components/action-card-shell'
import { actionStatusLabel } from '@/features/assistant/lib/draft-rules'
import type { DraftAction } from '@/features/assistant/model/types'

/** Tipo de acción que esta versión no conoce: se muestra su estado sin romper la pantalla. */
export function GenericActionCard({
  action,
  rejectReason,
  onNavigate,
}: {
  action: DraftAction
  rejectReason?: string | null
  onNavigate?: () => void
}) {
  return (
    <ActionCardShell action={action} icon={Info} rejectReason={rejectReason} onNavigate={onNavigate}>
      <p className="text-sm text-muted-foreground">{actionStatusLabel(action.status)}</p>
    </ActionCardShell>
  )
}
