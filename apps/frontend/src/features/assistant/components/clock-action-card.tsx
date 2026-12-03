import { AlertTriangle, Play, Square } from 'lucide-react'
import { ClockTargetSelect } from '@/features/assistant/components/clock-target-select'
import { CommitInput } from '@/features/assistant/components/commit-input'
import { DoubtPicker } from '@/features/assistant/components/doubt-picker'
import { EditDetails } from '@/features/assistant/components/edit-details'
import { clockNotesPatch, validateClockNotes } from '@/features/assistant/lib/draft-edits'
import { actionStatusLabel, actionTypeLabel, isEditableAction, resolvedText } from '@/features/assistant/lib/draft-rules'
import { clockLaborPatch, clockServicePatch, workOrderPatch } from '@/features/assistant/lib/target-edits'
import type { DraftAction, PatchHandler, ResolvedPatch } from '@/features/assistant/model/types'
import { useAuth } from '@/features/auth/model/auth-store'
import { cn } from '@/lib/utils'

const TARGET_FIELDS = ['workOrderServiceId', 'workOrderServiceLaborId']

/**
 * Tarjeta de `CLOCK_START` / `CLOCK_STOP`. Empezar: OT, trabajo, labor y notas en «Editar datos»
 * (abierto si falta algo). Parar: el fichaje en marcha, sin nada que elegir (el backend lo toma solo).
 */
export function ClockActionCard({
  action,
  disabled,
  onResolve,
  onPatch,
}: {
  action: DraftAction
  disabled?: boolean
  onResolve: (actionKey: string, field: string, optionId: string) => void
  onPatch: PatchHandler
}) {
  const { user } = useAuth()
  const isStart = action.type === 'CLOCK_START'
  const Icon = isStart ? Play : Square
  const order = resolvedText(action, 'workOrderLabel')
  const service = resolvedText(action, 'workOrderServiceName')
  const labor = resolvedText(action, 'workOrderServiceLaborName')
  const partial = action.resolved?.partialMatch === true
  const applied = action.status === 'APPLIED'
  const failed = action.status === 'FAILED'
  const notes = resolvedText(action, 'notes') ?? ''
  const editable = isStart && isEditableAction(action)
  const locked = disabled || !isEditableAction(action)
  const pending = action.status === 'NEEDS_INPUT'
  const workOrderId = resolvedText(action, 'workOrderId')

  function send(patch: ResolvedPatch | null) {
    if (patch) onPatch(action.key, patch)
  }

  const summary = [
    { label: 'Orden', value: order ?? 'Sin elegir' },
    ...(isStart
      ? [
          { label: 'Trabajo', value: service ?? 'Sin elegir' },
          ...(labor ? [{ label: 'Labor', value: labor }] : []),
          ...(notes ? [{ label: 'Notas', value: notes }] : []),
        ]
      : []),
  ]

  // Con los selectores de trabajo y labor a la vista, sus dudas no se repiten como lista aparte.
  const shownDoubts = editable ? action.doubts.filter((doubt) => !TARGET_FIELDS.includes(doubt.field)) : action.doubts
  const doubts = pending
    ? shownDoubts.map((doubt) => (
        <DoubtPicker
          key={doubt.field}
          doubt={doubt}
          disabled={disabled}
          onResolve={(field, optionId) => onResolve(action.key, field, optionId)}
        />
      ))
    : null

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

      {editable ? (
        <EditDetails summary={summary} forceOpen={pending || partial}>
          {doubts}
          {/* Sin duda de OT, se puede cambiar con el buscador (siempre se muestra el cambio de OT). */}
          {shownDoubts.some((doubt) => doubt.field === 'workOrderId') ? null : (
            <DoubtPicker
              doubt={{ field: 'workOrderId', kind: 'MISSING', options: [] }}
              label="Cambiar de orden de trabajo"
              disabled={locked}
              onResolve={(_field, optionId) => send(workOrderPatch(action, optionId))}
            />
          )}
          <ClockTargetSelect
            idPrefix={action.key}
            workOrderId={workOrderId}
            serviceId={resolvedText(action, 'workOrderServiceId')}
            laborId={resolvedText(action, 'workOrderServiceLaborId')}
            currentUserId={user?.userId ?? null}
            mechanicOnly={user?.role === 'MECHANIC'}
            disabled={locked}
            onPickService={(id) => send(clockServicePatch(action, id))}
            onPickLabor={(id) => send(clockLaborPatch(action, id))}
          />
          <CommitInput
            id={`${action.key}-notes`}
            label="Notas del fichaje (opcional)"
            value={notes}
            maxLength={300}
            disabled={locked}
            validate={(text) => {
              const result = validateClockNotes(text)
              return result.ok ? null : result.error
            }}
            onCommit={(text) => send(clockNotesPatch(action, text))}
          />
        </EditDetails>
      ) : (
        <>
          <dl className="space-y-0.5 text-sm">
            {summary.map((line) => (
              <div key={line.label} className="flex gap-2">
                <dt className="shrink-0 text-muted-foreground">{line.label}:</dt>
                <dd className="min-w-0 break-words">{line.value}</dd>
              </div>
            ))}
          </dl>
          {doubts}
        </>
      )}

      {failed && action.error ? <p className="text-sm text-destructive">{action.error}</p> : null}
    </div>
  )
}
