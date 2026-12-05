import { AlertTriangle, Play, Square } from 'lucide-react'
import { actionStatusLabel, actionTypeLabel } from '@/features/assistant/lib/draft-rules'
import type { DraftAction } from '@/features/assistant/model/types'
import { cn } from '@/lib/utils'

/**
 * Tarjeta de `CLOCK_START` / `CLOCK_STOP`: título, estado y avisos. Los datos (orden, trabajo, labor,
 * notas) se ven y se corrigen en la lista de datos de la orden.
 */
export function ClockActionCard({ action }: { action: DraftAction }) {
  const Icon = action.type === 'CLOCK_START' ? Play : Square
  const partial = action.resolved?.partialMatch === true
  const applied = action.status === 'APPLIED'
  const failed = action.status === 'FAILED'

  return (
    <div className={cn('space-y-3 rounded-surface border bg-card p-3 shadow-card', failed && 'border-destructive/40')}>
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">
          <Icon className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{actionTypeLabel(action.type)}</p>
        </div>
        {applied ? <span className="shrink-0 text-sm font-medium text-success">{actionStatusLabel(action.status)}</span> : null}
      </div>

      {partial ? (
        <p className="flex gap-2 rounded-control border border-warning/40 bg-warning/10 p-2 text-sm">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
          Coincidencia aproximada: comprueba que es la orden correcta antes de confirmar.
        </p>
      ) : null}

      {action.warnings.map((warning) => (
        <p key={warning} className="flex gap-2 text-sm text-muted-foreground">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
          {warning}
        </p>
      ))}

      {failed && action.error ? <p className="text-sm text-destructive">{action.error}</p> : null}
    </div>
  )
}
