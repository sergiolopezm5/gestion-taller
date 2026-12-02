import { AlertTriangle, Play, Square } from 'lucide-react'
import { CommitInput } from '@/features/assistant/components/commit-input'
import { DoubtPicker } from '@/features/assistant/components/doubt-picker'
import { clockNotesPatch, validateClockNotes } from '@/features/assistant/lib/draft-edits'
import { actionStatusLabel, actionTypeLabel, isEditableAction, resolvedText } from '@/features/assistant/lib/draft-rules'
import type { DraftAction, ResolvedPatch } from '@/features/assistant/model/types'
import { cn } from '@/lib/utils'

/** Tarjeta de `CLOCK_START` / `CLOCK_STOP`: qué OT y trabajo se van a fichar. */
export function ClockActionCard({
  action,
  disabled,
  onResolve,
  onPatch,
}: {
  action: DraftAction
  disabled?: boolean
  onResolve: (actionKey: string, field: string, optionId: string) => void
  onPatch: (actionKey: string, resolved: ResolvedPatch) => void
}) {
  const isStart = action.type === 'CLOCK_START'
  const Icon = isStart ? Play : Square
  const order = resolvedText(action, 'workOrderLabel')
  const service = resolvedText(action, 'workOrderServiceName')
  const labor = resolvedText(action, 'workOrderServiceLaborName')
  const partial = action.resolved?.partialMatch === true
  const applied = action.status === 'APPLIED'
  const failed = action.status === 'FAILED'
  const notes = resolvedText(action, 'notes') ?? ''

  return (
    <div className={cn('space-y-3 rounded-surface border bg-card p-3 shadow-card', failed && 'border-destructive/40')}>
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">
          <Icon className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{actionTypeLabel(action.type)}</p>
          {order ? <p className="truncate text-sm">{order}</p> : null}
          {service ? <p className="truncate text-sm text-muted-foreground">{service}</p> : null}
          {labor ? <p className="truncate text-sm text-muted-foreground">{labor}</p> : null}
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

      {isStart && isEditableAction(action) ? (
        <CommitInput
          id={`${action.key}-notes`}
          label="Notas del fichaje (opcional)"
          value={notes}
          maxLength={300}
          disabled={disabled}
          validate={(text) => {
            const result = validateClockNotes(text)
            return result.ok ? null : result.error
          }}
          onCommit={(text) => {
            const patch = clockNotesPatch(action, text)
            if (patch) onPatch(action.key, patch)
          }}
        />
      ) : notes ? (
        <p className="text-sm text-muted-foreground">Notas: {notes}</p>
      ) : null}

      {failed && action.error ? <p className="text-sm text-destructive">{action.error}</p> : null}

      {action.status === 'NEEDS_INPUT'
        ? action.doubts.map((doubt) => (
            <DoubtPicker
              key={doubt.field}
              doubt={doubt}
              disabled={disabled}
              onResolve={(field, optionId) => onResolve(action.key, field, optionId)}
            />
          ))
        : null}
    </div>
  )
}
