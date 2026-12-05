import { AlertTriangle } from 'lucide-react'
import { CommitInput } from '@/features/assistant/components/commit-input'
import { DoubtPicker } from '@/features/assistant/components/doubt-picker'
import { MaterialChooser } from '@/features/assistant/components/material-chooser'
import { MinutesField } from '@/features/assistant/components/minutes-field'
import { sender, type EntityEditorProps } from '@/features/assistant/components/entity-editors/types'
import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/select'
import { appointmentNotesPatch, hasOptions, readNotes, validateAppointmentNotes } from '@/features/assistant/lib/appointment-edits'
import {
  LIMITS,
  clockNotesPatch,
  conversionText,
  doubtOn,
  doubtPatch,
  isAssistantUnit,
  laborMinutesPatch,
  materialQuantityPatch,
  materialUnitPatch,
  notePatch,
  parseQuantity,
  parseRate,
  ratePatch,
  rateSourceLabel,
  resolvedNumber,
  UNITS,
  unitLabel,
  validateClockNotes,
  validateOptionalLine,
} from '@/features/assistant/lib/draft-edits'
import { resolvedText } from '@/features/assistant/lib/draft-rules'
import { inventoryItemPatch, placeholderPatch } from '@/features/assistant/lib/target-edits'
import { canSearchInventory } from '@/features/auth/lib/permissions'
import { useAuth } from '@/features/auth/model/auth-store'
import { calculateLaborNetSubtotal } from '@/features/workOrders/lib/work-order-pricing'
import { formatCurrency } from '@/shared/lib/format'

/** Tiempo de la mano de obra (horas y minutos). */
export function DurationEditor({ action, locked, onPatch }: EntityEditorProps) {
  const send = sender(action, onPatch)
  return (
    <div className="space-y-1">
      <MinutesField
        id={`${action.key}-minutes`}
        label="Tiempo de mano de obra"
        value={resolvedNumber(action, 'minutes')}
        disabled={locked}
        onCommit={(next) => send(laborMinutesPatch(action, next))}
      />
      <p className="text-xs text-muted-foreground">Se apunta como tiempo facturado de la mano de obra.</p>
    </div>
  )
}

/** Tarifa (€/h) de la mano de obra, con su origen, el importe estimado o el aviso de «Sin tarifa». */
export function RateEditor({ action, locked, onPatch }: EntityEditorProps) {
  const send = sender(action, onPatch)
  const minutes = resolvedNumber(action, 'minutes')
  const rate = resolvedText(action, 'rateSnapshot')
  const sourceLabel = rate ? rateSourceLabel(action.resolved?.rateSource) : null
  const amount =
    rate !== null && minutes !== null
      ? formatCurrency(calculateLaborNetSubtotal({ billedMinutes: minutes, hourlyRate: rate, discountPercent: 0 }))
      : null
  return (
    <div className="space-y-1">
      <CommitInput
        id={`${action.key}-rate`}
        label="Tarifa (€/h)"
        value={rate === null ? '' : rate.replace('.', ',')}
        inputMode="decimal"
        placeholder="Sin tarifa"
        disabled={locked}
        validate={(text) => {
          const result = parseRate(text)
          return result.ok ? null : result.error
        }}
        onCommit={(text) => {
          const result = parseRate(text)
          if (result.ok) send(ratePatch(action, result.value))
        }}
      />
      {rate === null ? (
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-warning" aria-hidden="true" />
          Sin tarifa: no tendrá importe.
        </p>
      ) : (
        <p className="text-xs text-muted-foreground">{[sourceLabel, amount ? `Importe estimado: ${amount}` : null].filter(Boolean).join(' · ')}</p>
      )}
    </div>
  )
}

/** Nota de una línea: notas del fichaje, nota de la mano de obra o notas de la cita. */
export function NoteEditor({ action, locked, onPatch }: EntityEditorProps) {
  const send = sender(action, onPatch)
  if (action.type === 'CLOCK_START') {
    return (
      <CommitInput
        id={`${action.key}-notes`}
        label="Notas del fichaje (opcional)"
        value={resolvedText(action, 'notes') ?? ''}
        maxLength={300}
        disabled={locked}
        validate={(text) => {
          const result = validateClockNotes(text)
          return result.ok ? null : result.error
        }}
        onCommit={(text) => send(clockNotesPatch(action, text))}
      />
    )
  }
  if (action.type === 'CREATE_APPOINTMENT') {
    return (
      <CommitInput
        id={`${action.key}-notes`}
        label="Notas (opcional)"
        value={readNotes(action)}
        maxLength={300}
        disabled={locked}
        validate={(text) => {
          const result = validateAppointmentNotes(text)
          return result.ok ? null : result.error
        }}
        onCommit={(text) => send(appointmentNotesPatch(action, text))}
      />
    )
  }
  return (
    <CommitInput
      id={`${action.key}-note`}
      label="Nota (opcional)"
      value={resolvedText(action, 'note') ?? ''}
      maxLength={LIMITS.maxLaborNote}
      disabled={locked}
      validate={(text) => {
        const result = validateOptionalLine(text, LIMITS.maxLaborNote, 'La nota')
        return result.ok ? null : result.error
      }}
      onCommit={(text) => send(notePatch(action, text))}
    />
  )
}

/** Material: elegir entre las coincidencias, buscar en inventario o dejarlo pendiente de pedir. */
export function MaterialEditor({ action, locked, onPatch }: EntityEditorProps) {
  const { user } = useAuth()
  const send = sender(action, onPatch)
  const doubt = doubtOn(action, 'inventoryItemId')
  const placeholder = action.resolved?.isPlaceholder === true
  return (
    <div className="space-y-3">
      {hasOptions(doubt) && doubt && action.status === 'NEEDS_INPUT' ? (
        <DoubtPicker doubt={doubt} disabled={locked} onResolve={(field, optionId) => send(doubtPatch(field, optionId))} />
      ) : null}
      <MaterialChooser
        idPrefix={action.key}
        canSearch={canSearchInventory(user?.role)}
        placeholderLabel={placeholder ? (resolvedText(action, 'placeholderLabel') ?? '') : ''}
        disabled={locked}
        onPickItem={(id) => send(inventoryItemPatch(action, id))}
        onCommitPlaceholder={(label) => send(placeholderPatch(action, label))}
      />
    </div>
  )
}

/** Cantidad del material y, si es un material pendiente de pedir, su unidad (en inventario es la del catálogo). */
export function QuantityEditor({ action, locked, onPatch }: EntityEditorProps) {
  const send = sender(action, onPatch)
  const quantity = resolvedNumber(action, 'quantity')
  const unit = typeof action.resolved?.unit === 'string' ? action.resolved.unit : ''
  const placeholder = action.resolved?.isPlaceholder === true
  const conversion = conversionText(action.resolved)
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-[1fr_auto] items-start gap-2">
        <CommitInput
          id={`${action.key}-quantity`}
          label="Cantidad"
          value={quantity === null ? '' : String(quantity).replace('.', ',')}
          inputMode="decimal"
          disabled={locked}
          validate={(text) => {
            const result = parseQuantity(text)
            return result.ok ? null : result.error
          }}
          onCommit={(text) => {
            const result = parseQuantity(text)
            if (result.ok) send(materialQuantityPatch(action, result.value))
          }}
        />
        {placeholder ? (
          <div className="w-32 space-y-1">
            <Label htmlFor={`${action.key}-unit`} className="text-xs text-muted-foreground">
              Unidad
            </Label>
            <Select
              id={`${action.key}-unit`}
              value={unit}
              disabled={locked}
              onChange={(event) => send(materialUnitPatch(action, event.target.value))}
            >
              {isAssistantUnit(unit) ? null : <option value={unit}>{unit || 'Elige…'}</option>}
              {UNITS.map((option) => (
                <option key={option} value={option}>
                  {unitLabel(option)}
                </option>
              ))}
            </Select>
          </div>
        ) : unit ? (
          <div className="space-y-1">
            <p className="text-xs text-muted-foreground">Unidad</p>
            <p className="flex h-11 items-center text-sm font-medium lg:h-[30px]">{unit}</p>
          </div>
        ) : null}
      </div>
      {conversion ? <p className="text-xs text-muted-foreground">{conversion}</p> : null}
    </div>
  )
}
