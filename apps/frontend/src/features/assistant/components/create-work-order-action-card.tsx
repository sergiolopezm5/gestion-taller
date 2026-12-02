import { useState } from 'react'
import { ClipboardPlus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ActionCardShell } from '@/features/assistant/components/action-card-shell'
import { DoubtPicker } from '@/features/assistant/components/doubt-picker'
import { CommitInput } from '@/features/assistant/components/commit-input'
import { VehicleChooser } from '@/features/assistant/components/vehicle-chooser'
import { JobsEditor } from '@/features/assistant/components/jobs-editor'
import {
  contactNamePatch,
  contactPhonePatch,
  doubtOn,
  doubtPatch,
  jobsPatch,
  LIMITS,
  readJobs,
  tempPlatePatch,
  validateContactName,
  validateContactPhone,
  vehiclePatch,
} from '@/features/assistant/lib/draft-edits'
import { isEditableAction, resolvedText } from '@/features/assistant/lib/draft-rules'
import { useAuth } from '@/features/auth/model/auth-store'
import { canCreateWorkOrder } from '@/features/auth/lib/permissions'
import type { DraftAction, ResolvedPatch } from '@/features/assistant/model/types'

/** Tarjeta de `CREATE_WORK_ORDER`: vehículo (o matrícula temporal y contacto), trabajos editables (0 a 10) y avisos. */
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
  const { user } = useAuth()
  const [changingVehicle, setChangingVehicle] = useState(false)
  const locked = disabled || !isEditableAction(action)
  const vehicle = resolvedText(action, 'vehicleLabel')
  const notes = resolvedText(action, 'notes')
  const vehicleDoubt = doubtOn(action, 'vehicleId')
  const pickVehicle = vehicleDoubt && (vehicleDoubt.options?.length ?? 0) > 0 ? vehicleDoubt : null
  const jobs = readJobs(action)
  const tempPlate = resolvedText(action, 'vehiclePlateText') ?? ''
  const hasVehicle = Boolean(vehicle)
  const contactName = resolvedText(action, 'customerContactName') ?? ''
  const contactPhone = resolvedText(action, 'customerContactPhone') ?? ''

  function send(patch: ResolvedPatch | null) {
    if (patch) onPatch(action.key, patch)
  }

  return (
    <ActionCardShell action={action} icon={ClipboardPlus} rejectReason={rejectReason} onNavigate={onNavigate}>
      {vehicle ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <p className="text-sm font-medium">{vehicle}</p>
          {!locked ? (
            <Button
              type="button"
              variant="link"
              className="h-auto p-0 text-sm"
              onClick={() => setChangingVehicle((open) => !open)}
            >
              {changingVehicle ? 'Cancelar' : 'Cambiar vehículo'}
            </Button>
          ) : null}
        </div>
      ) : null}
      {!hasVehicle && tempPlate ? <p className="text-sm font-medium">Temporal · {tempPlate}</p> : null}
      {pickVehicle && action.status === 'NEEDS_INPUT' ? (
        <DoubtPicker
          doubt={pickVehicle}
          disabled={locked}
          onResolve={(field, optionId) => send(doubtPatch(field, optionId))}
        />
      ) : null}
      {(!hasVehicle && !pickVehicle) || (hasVehicle && changingVehicle && !locked) ? (
        <VehicleChooser
          idPrefix={action.key}
          tempPlate={tempPlate}
          canSearch={canCreateWorkOrder(user?.role)}
          disabled={locked}
          onPickVehicle={(vehicleId) => {
            setChangingVehicle(false)
            send(vehiclePatch(vehicleId))
          }}
          onCommitPlate={(plate) => {
            setChangingVehicle(false)
            send(tempPlatePatch(action, plate))
          }}
        />
      ) : null}

      {!hasVehicle && tempPlate ? (
        <div className="grid gap-2 sm:grid-cols-2">
          <CommitInput
            id={`${action.key}-contact-name`}
            label="Nombre de contacto (opcional)"
            value={contactName}
            maxLength={LIMITS.maxContactName}
            disabled={locked}
            validate={(text) => {
              const result = validateContactName(text)
              return result.ok ? null : result.error
            }}
            onCommit={(text) => send(contactNamePatch(action, text))}
          />
          <CommitInput
            id={`${action.key}-contact-phone`}
            label="Teléfono de contacto (opcional)"
            value={contactPhone}
            inputMode="tel"
            maxLength={LIMITS.maxContactPhone}
            disabled={locked}
            validate={(text) => {
              const result = validateContactPhone(text)
              return result.ok ? null : result.error
            }}
            onCommit={(text) => send(contactPhonePatch(action, text))}
          />
        </div>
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
