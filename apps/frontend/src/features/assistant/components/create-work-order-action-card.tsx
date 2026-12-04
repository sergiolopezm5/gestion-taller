import { useState } from 'react'
import { ClipboardPlus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ActionCardShell } from '@/features/assistant/components/action-card-shell'
import { DoubtPicker } from '@/features/assistant/components/doubt-picker'
import { ContactFields } from '@/features/assistant/components/contact-fields'
import { VehicleChooser } from '@/features/assistant/components/vehicle-chooser'
import { EditDetails } from '@/features/assistant/components/edit-details'
import { JobsEditor } from '@/features/assistant/components/jobs-editor'
import {
  contactNamePatch,
  contactPhonePatch,
  doubtOn,
  doubtPatch,
  jobsPatch,
  readJobs,
  tempBrandPatch,
  tempModelPatch,
  tempPlatePatch,
  vehiclePatch,
} from '@/features/assistant/lib/draft-edits'
import { jobsSummary } from '@/features/assistant/lib/appointment-edits'
import { isEditableAction, resolvedText } from '@/features/assistant/lib/draft-rules'
import { useAuth } from '@/features/auth/model/auth-store'
import { canCreateWorkOrder } from '@/features/auth/lib/permissions'
import { formatMinutes } from '@/shared/lib/format'
import type { DraftAction, PatchHandler, ResolvedPatch } from '@/features/assistant/model/types'

/** Tarjeta de `CREATE_WORK_ORDER`: resumen y, en «Editar datos», vehículo (o matrícula temporal), contacto, trabajos (0 a 10). */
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
  onPatch: PatchHandler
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
  const tempBrand = resolvedText(action, 'vehicleBrandText') ?? ''
  const tempModel = resolvedText(action, 'vehicleModelText') ?? ''
  const tempBrandModel = [tempBrand, tempModel].filter(Boolean).join(' ')
  const hasVehicle = Boolean(vehicle)
  const contactName = resolvedText(action, 'customerContactName') ?? ''
  const contactPhone = resolvedText(action, 'customerContactPhone') ?? ''

  function send(patch: ResolvedPatch | null) {
    if (patch) onPatch(action.key, patch)
  }

  const pending = action.status === 'NEEDS_INPUT'
  const needsVehicle = !hasVehicle && !pickVehicle
  const summary = [
    { label: 'Vehículo', value: vehicle ?? (tempPlate ? `${[tempPlate, tempBrandModel].filter(Boolean).join(' · ')} (sin dar de alta)` : 'Sin indicar') },
    ...(hasVehicle ? [] : [{ label: 'Contacto', value: [contactName, contactPhone].filter(Boolean).join(' · ') || 'Sin contacto' }]),
    { label: 'Trabajos', value: jobsSummary(jobs.map((job) => ({ name: job.name, estimatedMinutes: job.estimatedMinutes })), formatMinutes) },
    ...(notes ? [{ label: 'Notas', value: notes }] : []),
  ]

  return (
    <ActionCardShell action={action} icon={ClipboardPlus} rejectReason={rejectReason} onNavigate={onNavigate}>
      <EditDetails summary={summary} forceOpen={pending || needsVehicle}>
        {vehicle ? (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <p className="text-sm font-medium">{vehicle}</p>
            {!locked ? (
              <Button
                type="button"
                variant="link"
                className="h-auto min-h-11 p-0 text-sm lg:min-h-0"
                onClick={() => setChangingVehicle((open) => !open)}
              >
                {changingVehicle ? 'Cancelar' : 'Cambiar vehículo'}
              </Button>
            ) : null}
          </div>
        ) : null}
        {pickVehicle && pending ? (
          <DoubtPicker
            doubt={pickVehicle}
            disabled={locked}
            onResolve={(field, optionId) => send(doubtPatch(field, optionId))}
          />
        ) : null}
        {needsVehicle || (hasVehicle && changingVehicle && !locked) ? (
          <VehicleChooser
            idPrefix={action.key}
            tempPlate={tempPlate}
            tempBrand={tempBrand}
            tempModel={tempModel}
            showBrandModel={!hasVehicle}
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
            onCommitBrand={(brand) => send(tempBrandPatch(action, brand))}
            onCommitModel={(model) => send(tempModelPatch(action, model))}
          />
        ) : null}

        {!hasVehicle ? (
          <ContactFields
            idPrefix={action.key}
            name={contactName}
            phone={contactPhone}
            disabled={locked}
            onCommitName={(text) => send(contactNamePatch(action, text))}
            onCommitPhone={(text) => send(contactPhonePatch(action, text))}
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
      </EditDetails>
    </ActionCardShell>
  )
}
