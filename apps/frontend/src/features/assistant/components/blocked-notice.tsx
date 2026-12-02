import { Ban } from 'lucide-react'
import { actionTypeLabel } from '@/features/assistant/lib/draft-rules'
import type { DraftAction } from '@/features/assistant/model/types'

/** Acción que el rol (o el taller) no puede aplicar: se explica el motivo y no hay botón. */
export function BlockedNotice({ action }: { action: DraftAction }) {
  return (
    <div className="flex gap-3 rounded-surface border bg-muted/40 p-3 text-sm">
      <Ban className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
      <div className="min-w-0 space-y-0.5">
        <p className="font-medium">{actionTypeLabel(action.type)}</p>
        <p className="text-muted-foreground">{action.blockedReason ?? 'Esta acción no está disponible.'}</p>
      </div>
    </div>
  )
}
