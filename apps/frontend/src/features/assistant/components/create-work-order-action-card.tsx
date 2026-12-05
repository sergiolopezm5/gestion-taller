import { ClipboardPlus } from 'lucide-react'
import { ActionCardShell } from '@/features/assistant/components/action-card-shell'
import type { DraftAction } from '@/features/assistant/model/types'

/**
 * Tarjeta de `CREATE_WORK_ORDER`: título, estado y avisos. Vehículo, contacto y trabajos se ven y se
 * corrigen en la lista de datos de la orden.
 */
export function CreateWorkOrderActionCard({
  action,
  rejectReason,
  onNavigate,
}: {
  action: DraftAction
  rejectReason?: string | null
  onNavigate?: () => void
}) {
  return <ActionCardShell action={action} icon={ClipboardPlus} rejectReason={rejectReason} onNavigate={onNavigate} />
}
