import { useState } from 'react'
import { AlertTriangle, CalendarPlus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ActionCardShell } from '@/features/assistant/components/action-card-shell'
import { CommitInput } from '@/features/assistant/components/commit-input'
import { ContactFields } from '@/features/assistant/components/contact-fields'
import { DoubtPicker } from '@/features/assistant/components/doubt-picker'
import { EditDetails } from '@/features/assistant/components/edit-details'
import { JobsEditor } from '@/features/assistant/components/jobs-editor'
import { MechanicSelect } from '@/features/assistant/components/mechanic-select'
import { RefreshButton } from '@/features/assistant/components/refresh-button'
import { SlotPicker } from '@/features/assistant/components/slot-picker'
import { VehicleChooser } from '@/features/assistant/components/vehicle-chooser'
import {
  appointmentJobsPatch,
  appointmentNotesPatch,
  hasDoubt,
  hasOptions,
  jobsSummary,
  mechanicPatch,
  mechanicUnset,
  readAppointmentJobs,
  readMechanicId,
  readMechanicLabel,
  readNotes,
  validateAppointmentNotes,
} from '@/features/assistant/lib/appointment-edits'
import {
  contactNamePatch,
  contactPhonePatch,
  doubtOn,
  doubtPatch,
  tempBrandPatch,
  tempModelPatch,
  tempPlatePatch,
  vehiclePatch,
} from '@/features/assistant/lib/draft-edits'
import { isEditableAction, resolvedText } from '@/features/assistant/lib/draft-rules'
import { useAuth } from '@/features/auth/model/auth-store'
import { canCreateWorkOrder } from '@/features/auth/lib/permissions'
import type { DraftAction, PatchHandler, ResolvedPatch } from '@/features/assistant/model/types'
import { formatMinutes } from '@/shared/lib/format'

/**
 * Tarjeta de `CREATE_APPOINTMENT`: hueco (siempre a la vista) y, en «Editar datos», vehículo,
 * contacto, trabajos (1 a 10), mecánico y notas. Se abre sola si falta o avisa algo.
 */
export function CreateAppointmentActionCard({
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
  const tempPlate = resolvedText(action, 'vehiclePlateText') ?? ''
  const tempBrand = resolvedText(action, 'vehicleBrandText') ?? ''
  const tempModel = resolvedText(action, 'vehicleModelText') ?? ''
  const tempBrandModel = [tempBrand, tempModel].filter(Boolean).join(' ')
  const hasVehicle = Boolean(vehicle)
  const contactName = resolvedText(action, 'customerContactName') ?? ''
  const contactPhone = resolvedText(action, 'customerContactPhone') ?? ''
  const jobs = readAppointmentJobs(action)
  const notes = readNotes(action)
  const mechanicId = readMechanicId(action)
  const vehicleDoubt = doubtOn(action, 'vehicleId')
  const pickVehicle = hasOptions(vehicleDoubt) ? vehicleDoubt : null
  const mechanicDoubt = doubtOn(action, 'mechanicId')
  const missingContact = !hasVehicle && !contactName && !contactPhone
  const pending = action.status === 'NEEDS_INPUT'
  const needsVehicle = !hasVehicle && !tempPlate && !pickVehicle
  const openControls =
    pending && (needsVehicle || Boolean(vehicleDoubt) || Boolean(mechanicDoubt) || hasDoubt(action, (field) => field.startsWith('jobs')))

  function send(patch: ResolvedPatch | null) {
    if (patch) onPatch(action.key, patch)
  }

  const summary = [
    { label: 'Vehículo', value: vehicle ?? (tempPlate ? `${[tempPlate, tempBrandModel].filter(Boolean).join(' · ')} (sin dar de alta)` : 'Sin indicar') },
    ...(hasVehicle ? [] : [{ label: 'Contacto', value: [contactName, contactPhone].filter(Boolean).join(' · ') || 'Sin contacto' }]),
    { label: 'Trabajos', value: jobsSummary(jobs, formatMinutes) },
    { label: 'Mecánico', value: readMechanicLabel(action) ?? (mechanicId ? 'Asignado por la agenda' : 'Sin asignar') },
    ...(notes ? [{ label: 'Notas', value: notes }] : []),
  ]

  return (
    <ActionCardShell action={action} icon={CalendarPlus} rejectReason={rejectReason} onNavigate={onNavigate}>
      <SlotPicker action={action} disabled={locked} onPatch={onPatch} />

      {action.status === 'FAILED' ? <RefreshButton actionKey={action.key} disabled={disabled} onPatch={onPatch} /> : null}

      <EditDetails summary={summary} forceOpen={openControls}>
        {hasVehicle ? (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <p className="text-sm font-medium">{vehicle}</p>
            {!locked ? (
              <Button type="button" variant="link" className="h-auto min-h-11 p-0 text-sm lg:min-h-0" onClick={() => setChangingVehicle((open) => !open)}>
                {changingVehicle ? 'Cancelar' : 'Cambiar vehículo'}
              </Button>
            ) : null}
          </div>
        ) : null}
        {pickVehicle && pending ? (
          <DoubtPicker doubt={pickVehicle} disabled={locked} onResolve={(field, optionId) => send(doubtPatch(field, optionId))} />
        ) : null}
        {(!hasVehicle && !pickVehicle) || (hasVehicle && changingVehicle && !locked) ? (
          <VehicleChooser
            idPrefix={action.key}
            tempPlate={tempPlate}
            tempBrand={tempBrand}
            tempModel={tempModel}
            showBrandModel={!hasVehicle}
            canSearch={canCreateWorkOrder(user?.role)}
            disabled={locked}
            plateHint="Si el vehículo no está dado de alta, la cita se guarda con esta matrícula."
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
        {missingContact ? (
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-warning" aria-hidden="true" />
            Sin contacto no podrás avisar al cliente. Puedes confirmar igualmente.
          </p>
        ) : null}

        <JobsEditor
          // Se remonta cuando el borrador cambia desde fuera (una corrección o una recarga).
          key={JSON.stringify(jobs)}
          idPrefix={action.key}
          jobs={jobs}
          minJobs={1}
          disabled={locked}
          onCommit={(next) => send(appointmentJobsPatch(action, next))}
        />

        <MechanicSelect
          id={`${action.key}-mechanic`}
          value={mechanicId}
          allowNone
          onlyIds={mechanicDoubt?.options?.map((option) => option.id)}
          fallbackLabel={readMechanicLabel(action)}
          unset={mechanicUnset(action)}
          disabled={locked}
          // Con la duda abierta se manda siempre, aunque coincida con lo mostrado.
          onChange={(next) => send(mechanicDoubt ? { mechanicId: next } : mechanicPatch(action, next, true))}
        />

        <CommitInput
          id={`${action.key}-notes`}
          label="Notas (opcional)"
          value={notes}
          maxLength={300}
          disabled={locked}
          validate={(text) => {
            const result = validateAppointmentNotes(text)
            return result.ok ? null : result.error
          }}
          onCommit={(text) => send(appointmentNotesPatch(action, text))}
        />
      </EditDetails>
    </ActionCardShell>
  )
}
