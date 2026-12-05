import { useState } from 'react'
import { AlertTriangle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ContactFields } from '@/features/assistant/components/contact-fields'
import { DoubtPicker } from '@/features/assistant/components/doubt-picker'
import { VehicleChooser } from '@/features/assistant/components/vehicle-chooser'
import { sender, type EntityEditorProps } from '@/features/assistant/components/entity-editors/types'
import { hasOptions } from '@/features/assistant/lib/appointment-edits'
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
import { resolvedText } from '@/features/assistant/lib/draft-rules'
import { canCreateWorkOrder } from '@/features/auth/lib/permissions'
import { useAuth } from '@/features/auth/model/auth-store'

/** Nombre y teléfono de contacto de una OT o cita sin cliente. */
export function ContactEditor({ action, locked, onPatch }: EntityEditorProps) {
  const send = sender(action, onPatch)
  return (
    <ContactFields
      idPrefix={action.key}
      name={resolvedText(action, 'customerContactName') ?? ''}
      phone={resolvedText(action, 'customerContactPhone') ?? ''}
      disabled={locked}
      onCommitName={(text) => send(contactNamePatch(action, text))}
      onCommitPhone={(text) => send(contactPhonePatch(action, text))}
    />
  )
}

/**
 * Vehículo de una OT o cita nueva: elegir entre las candidatas, cambiarlo, o escribir una matrícula
 * temporal con marca y modelo. Sin vehículo de taller, también el contacto (si no tiene su propio dato).
 */
export function VehicleEditor(props: EntityEditorProps) {
  const { action, entities, locked, onPatch } = props
  const { user } = useAuth()
  const send = sender(action, onPatch)
  const [changing, setChanging] = useState(false)
  const vehicle = resolvedText(action, 'vehicleLabel')
  const hasVehicle = Boolean(vehicle)
  const doubt = doubtOn(action, 'vehicleId')
  const pick = hasOptions(doubt) ? doubt : null
  const tempPlate = resolvedText(action, 'vehiclePlateText') ?? ''
  const pending = action.status === 'NEEDS_INPUT'
  const appointment = action.type === 'CREATE_APPOINTMENT'
  const contactName = resolvedText(action, 'customerContactName') ?? ''
  const contactPhone = resolvedText(action, 'customerContactPhone') ?? ''
  // El contacto vive aquí solo si al abrir no tenía badge propio; se fija al abrir para que no se desmonte al guardar el nombre.
  const [contactHere] = useState(() => !entities.some((entity) => entity.kind === 'PERSON' || entity.kind === 'PHONE'))
  const needsChooser = (!hasVehicle && !pick) || (hasVehicle && changing && !locked)

  return (
    <div className="space-y-3">
      {hasVehicle && !locked ? (
        <Button type="button" variant="link" className="h-auto min-h-11 p-0 text-sm lg:min-h-0" onClick={() => setChanging((open) => !open)}>
          {changing ? 'Cancelar' : 'Cambiar vehículo'}
        </Button>
      ) : null}
      {pick && pending ? (
        <DoubtPicker doubt={pick} disabled={locked} onResolve={(field, optionId) => send(doubtPatch(field, optionId))} />
      ) : null}
      {needsChooser ? (
        <VehicleChooser
          idPrefix={action.key}
          tempPlate={tempPlate}
          tempBrand={resolvedText(action, 'vehicleBrandText') ?? ''}
          tempModel={resolvedText(action, 'vehicleModelText') ?? ''}
          showBrandModel={!hasVehicle}
          canSearch={canCreateWorkOrder(user?.role)}
          disabled={locked}
          plateHint={appointment ? 'Si el vehículo no está dado de alta, la cita se guarda con esta matrícula.' : undefined}
          onPickVehicle={(vehicleId) => {
            setChanging(false)
            send(vehiclePatch(vehicleId))
          }}
          onCommitPlate={(plate) => {
            setChanging(false)
            send(tempPlatePatch(action, plate))
          }}
          onCommitBrand={(brand) => send(tempBrandPatch(action, brand))}
          onCommitModel={(model) => send(tempModelPatch(action, model))}
        />
      ) : null}
      {!hasVehicle && contactHere ? <ContactEditor {...props} /> : null}
      {appointment && !hasVehicle && !contactName && !contactPhone ? (
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-warning" aria-hidden="true" />
          Sin contacto no podrás avisar al cliente. Puedes confirmar igualmente.
        </p>
      ) : null}
    </div>
  )
}
