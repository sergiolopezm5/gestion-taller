import { CORRECT_BY_TEXT_HINT } from '@/features/assistant/components/doubt-picker'
import { ChoiceList } from '@/features/assistant/components/choice-list'
import { appointmentPatch, hasOptions, readAppointment, selectedOptionId } from '@/features/assistant/lib/appointment-edits'
import type { DraftAction, PatchHandler } from '@/features/assistant/model/types'

/**
 * Qué cita se va a tocar. Con la cita identificada, su descripción; con la duda `appointmentId`
 * (`MULTIPLE`, `CHOICE` o `MISSING`), la lista de citas candidatas y el motivo del backend.
 * Al elegir otra se pierden hueco, mecánico y minutos: lo recalcula el backend.
 */
export function AppointmentCandidates({
  action,
  disabled,
  onPatch,
}: {
  action: DraftAction
  disabled?: boolean
  onPatch: PatchHandler
}) {
  const doubt = action.doubts.find((item) => item.field === 'appointmentId') ?? null
  const appointment = readAppointment(action)
  const options = doubt?.options ?? []
  const selected = appointment && options.some((option) => option.id === appointment.id) ? appointment.id : selectedOptionId(doubt)

  return (
    <div className="space-y-2">
      <p className="text-xs font-medium text-muted-foreground">Cita</p>
      {appointment ? <p className="text-sm font-medium">{appointment.label}</p> : null}
      {doubt?.message ? <p className="text-sm text-muted-foreground">{doubt.message}</p> : null}
      {hasOptions(doubt) ? (
        <ChoiceList
          legend="Citas encontradas"
          options={options}
          selectedId={selected}
          disabled={disabled}
          onSelect={(id) => {
            const patch = appointmentPatch(action, id)
            if (patch) onPatch(action.key, patch)
          }}
        />
      ) : doubt ? (
        <p className="text-sm text-muted-foreground">{CORRECT_BY_TEXT_HINT}</p>
      ) : null}
    </div>
  )
}
