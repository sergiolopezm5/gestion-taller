import { AlertTriangle, Wrench } from 'lucide-react'
import { ActionCardShell } from '@/features/assistant/components/action-card-shell'
import { CommitInput } from '@/features/assistant/components/commit-input'
import { DoubtPicker } from '@/features/assistant/components/doubt-picker'
import { EditDetails } from '@/features/assistant/components/edit-details'
import { JobSelect } from '@/features/assistant/components/job-select'
import { MinutesField } from '@/features/assistant/components/minutes-field'
import {
  doubtOn,
  doubtPatch,
  laborMinutesPatch,
  notePatch,
  parseRate,
  LIMITS,
  ratePatch,
  rateSourceLabel,
  resolvedNumber,
  validateOptionalLine,
} from '@/features/assistant/lib/draft-edits'
import { isEditableAction, resolvedText } from '@/features/assistant/lib/draft-rules'
import { jobPatch, newJobNamePatch, workOrderPatch } from '@/features/assistant/lib/target-edits'
import type { DraftAction, PatchHandler, ResolvedPatch } from '@/features/assistant/model/types'
import { calculateLaborNetSubtotal } from '@/features/workOrders/lib/work-order-pricing'
import { formatCurrency, formatMinutes } from '@/shared/lib/format'

/**
 * Tarjeta de `ADD_LABOR`: resumen y, en «Editar datos», OT, trabajo (de la OT o nuevo), tiempo,
 * tarifa (€/h) y nota. Se abre sola si falta el trabajo o el tiempo, o si no hay tarifa.
 */
export function LaborActionCard({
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
  const locked = disabled || !isEditableAction(action)
  const order = resolvedText(action, 'workOrderLabel')
  const service = resolvedText(action, 'serviceName')
  const newService = resolvedText(action, 'newServiceName')
  const serviceDoubt = doubtOn(action, 'serviceId')
  const orderDoubt = doubtOn(action, 'workOrderId')
  const workOrderId = resolvedText(action, 'workOrderId')
  const serviceId = resolvedText(action, 'serviceId')
  const pending = action.status === 'NEEDS_INPUT'

  const minutes = resolvedNumber(action, 'minutes')
  const rateRaw = action.resolved?.rateSnapshot
  const rate = typeof rateRaw === 'string' && rateRaw.trim() ? rateRaw : null
  const sourceLabel = rate ? rateSourceLabel(action.resolved?.rateSource) : null
  const note = resolvedText(action, 'note') ?? ''
  const amount =
    rate !== null && minutes !== null
      ? formatCurrency(calculateLaborNetSubtotal({ billedMinutes: minutes, hourlyRate: rate, discountPercent: 0 }))
      : null

  function send(patch: ResolvedPatch | null) {
    if (patch) onPatch(action.key, patch)
  }

  const jobText = service ?? (newService ? `${newService} (nuevo)` : 'Sin elegir')
  const summary = [
    { label: 'Orden', value: order ?? 'Sin elegir' },
    { label: 'Trabajo', value: jobText },
    { label: 'Tiempo', value: minutes === null ? 'Sin indicar' : formatMinutes(minutes) },
    { label: 'Tarifa', value: rate === null ? 'Sin tarifa' : `${rate.replace('.', ',')} €/h` },
    ...(note ? [{ label: 'Nota', value: note }] : []),
  ]
  const needsJob = Boolean(serviceDoubt) || (Boolean(workOrderId) && !serviceId && !newService)

  return (
    <ActionCardShell action={action} icon={Wrench} rejectReason={rejectReason} onNavigate={onNavigate}>
      <EditDetails summary={summary} forceOpen={pending || needsJob || rate === null}>
        {orderDoubt && pending ? (
          <DoubtPicker
            doubt={orderDoubt}
            disabled={locked}
            onResolve={(field, optionId) => send(doubtPatch(field, optionId))}
          />
        ) : (
          <DoubtPicker
            doubt={{ field: 'workOrderId', kind: 'MISSING', options: [] }}
            label="Cambiar de orden de trabajo"
            disabled={locked}
            onResolve={(_field, optionId) => send(workOrderPatch(action, optionId))}
          />
        )}

        <JobSelect
          idPrefix={action.key}
          workOrderId={workOrderId}
          serviceId={serviceId}
          newName={newService}
          allowNew
          disabled={locked}
          onPickService={(id) => send(jobPatch(action, id))}
          onCommitNewName={(name) => send(newJobNamePatch(action, name))}
        />

        <div className="space-y-1">
          <MinutesField
            id={`${action.key}-minutes`}
            label="Tiempo de mano de obra"
            value={minutes}
            disabled={locked}
            onCommit={(next) => send(laborMinutesPatch(action, next))}
          />
          <p className="text-xs text-muted-foreground">Se apunta como tiempo facturado de la mano de obra.</p>
        </div>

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
            <p className="text-xs text-muted-foreground">
              {[sourceLabel, amount ? `Importe estimado: ${amount}` : null].filter(Boolean).join(' · ')}
            </p>
          )}
        </div>

        <CommitInput
          id={`${action.key}-note`}
          label="Nota (opcional)"
          value={note}
          maxLength={LIMITS.maxLaborNote}
          disabled={locked}
          validate={(text) => {
            const result = validateOptionalLine(text, LIMITS.maxLaborNote, 'La nota')
            return result.ok ? null : result.error
          }}
          onCommit={(text) => send(notePatch(action, text))}
        />
      </EditDetails>
    </ActionCardShell>
  )
}
