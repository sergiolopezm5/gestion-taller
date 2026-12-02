import { ClipboardPlus } from 'lucide-react'
import { ActionCardShell } from '@/features/assistant/components/action-card-shell'
import { DoubtPicker } from '@/features/assistant/components/doubt-picker'
import { JobsEditor } from '@/features/assistant/components/jobs-editor'
import { doubtOn, doubtPatch, jobsPatch, readJobs } from '@/features/assistant/lib/draft-edits'
import { isEditableAction, resolvedText } from '@/features/assistant/lib/draft-rules'
import type { DraftAction, ResolvedPatch } from '@/features/assistant/model/types'

/** Tarjeta de `CREATE_WORK_ORDER`: vehículo, trabajos editables (1 a 10) y avisos. */
export function CreateWorkOrderActionCard({
  action,
  disabled,
  rejectReason,
  onPatch,
  onNavigate,
}: {
  action: DraftAction
  disabled?: boolean
  rejectReason?: string | null
  onPatch: (actionKey: string, resolved: ResolvedPatch) => void
  onNavigate?: () => void
}) {
  const locked = disabled || !isEditableAction(action)
  const vehicle = resolvedText(action, 'vehicleLabel')
  const notes = resolvedText(action, 'notes')
  const vehicleDoubt = doubtOn(action, 'vehicleId')
  const pickVehicle = vehicleDoubt && (vehicleDoubt.options?.length ?? 0) > 0 ? vehicleDoubt : null
  const jobs = readJobs(action)

  function send(patch: ResolvedPatch | null) {
    if (patch) onPatch(action.key, patch)
  }

  return (
    <ActionCardShell action={action} icon={ClipboardPlus} rejectReason={rejectReason} onNavigate={onNavigate}>
      {vehicle ? <p className="text-sm font-medium">{vehicle}</p> : null}
      {!vehicle && vehicleDoubt && !pickVehicle ? (
        <p className="text-sm text-muted-foreground">
          Falta el vehículo. Usa «Volver a hablar» y di la matrícula.
        </p>
      ) : null}
      {pickVehicle ? (
        <DoubtPicker
          doubt={pickVehicle}
          disabled={locked}
          onResolve={(field, optionId) => send(doubtPatch(field, optionId))}
        />
      ) : null}

      <JobsEditor
        // Se remonta cuando el borrador cambia desde fuera (una corrección o una recarga).
        key={JSON.stringify(jobs)}
        idPrefix={action.key}
        jobs={jobs}
        disabled={locked}
        onCommit={(next) => send(jobsPatch(action, next))}
      />

      {notes ? <p className="text-sm text-muted-foreground">Notas: {notes}</p> : null}
    </ActionCardShell>
  )
}
