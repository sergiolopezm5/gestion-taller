import { Package } from 'lucide-react'
import { ActionCardShell } from '@/features/assistant/components/action-card-shell'
import type { DraftAction } from '@/features/assistant/model/types'

/**
 * Tarjeta de `ADD_MATERIAL`: título, estado y avisos. Orden, trabajo, material y cantidad se ven y se
 * corrigen en la lista de datos de la orden.
 */
export function MaterialActionCard({
  action,
  rejectReason,
  onNavigate,
}: {
  action: DraftAction
  rejectReason?: string | null
  onNavigate?: () => void
}) {
  return <ActionCardShell action={action} icon={Package} rejectReason={rejectReason} onNavigate={onNavigate} />
}
