import { Info } from 'lucide-react'
import { actionStatusLabel, actionTypeLabel } from '@/features/assistant/lib/draft-rules'
import type { DraftAction } from '@/features/assistant/model/types'

/** Acción que no es un fichaje: solo se muestra (las tarjetas reales llegan con T-0019b). */
export function ReadOnlyActionCard({ action }: { action: DraftAction }) {
  return (
    <div className="flex gap-3 rounded-surface border bg-card p-3 text-sm shadow-card">
      <Info className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
      <div className="min-w-0 flex-1 space-y-0.5">
        <p className="font-medium">{actionTypeLabel(action.type)}</p>
        <p className="text-muted-foreground">{actionStatusLabel(action.status)}</p>
        {action.error ? <p className="text-destructive">{action.error}</p> : null}
        {action.warnings.map((warning) => (
          <p key={warning} className="text-muted-foreground">
            {warning}
          </p>
        ))}
      </div>
    </div>
  )
}
