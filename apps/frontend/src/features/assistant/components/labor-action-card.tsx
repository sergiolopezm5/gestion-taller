import { Wrench } from 'lucide-react'
import { ActionCardShell } from '@/features/assistant/components/action-card-shell'
import type { DraftAction } from '@/features/assistant/model/types'

/**
 * Tarjeta de `ADD_LABOR`: título, estado y avisos. Orden, trabajo, tiempo, tarifa y nota se ven y se
 * corrigen en la lista de datos de la orden.
 */
export function LaborActionCard({
  action,
  rejectReason,
  onNavigate,
}: {
  action: DraftAction
  rejectReason?: string | null
  onNavigate?: () => void
}) {
  return <ActionCardShell action={action} icon={Wrench} rejectReason={rejectReason} onNavigate={onNavigate} />
}
