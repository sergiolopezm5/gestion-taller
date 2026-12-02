import { AlertTriangle, Wrench } from 'lucide-react'
import { ActionCardShell } from '@/features/assistant/components/action-card-shell'
import { CommitInput } from '@/features/assistant/components/commit-input'
import { DoubtPicker } from '@/features/assistant/components/doubt-picker'
import { MinutesField } from '@/features/assistant/components/minutes-field'
import {
  doubtOn,
  doubtPatch,
  laborMinutesPatch,
  laborNewServicePatch,
  notePatch,
  parseRate,
  LIMITS,
  ratePatch,
  rateSourceLabel,
  resolvedNumber,
  validateLine,
  validateOptionalLine,
} from '@/features/assistant/lib/draft-edits'
import { isEditableAction, resolvedText } from '@/features/assistant/lib/draft-rules'
import type { DraftAction, ResolvedPatch } from '@/features/assistant/model/types'
import { calculateLaborNetSubtotal } from '@/features/workOrders/lib/work-order-pricing'
import { formatCurrency } from '@/shared/lib/format'

/** Tarjeta de `ADD_LABOR`: OT, trabajo (existente o nuevo), tiempo, tarifa (€/h) y nota, editables. */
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
  onPatch: (actionKey: string, resolved: ResolvedPatch) => void
  onNavigate?: () => void
}) {
  const locked = disabled || !isEditableAction(action)
  const order = resolvedText(action, 'workOrderLabel')
  const service = resolvedText(action, 'serviceName')
  const newService = resolvedText(action, 'newServiceName')
  const serviceDoubt = doubtOn(action, 'serviceId')
  const orderDoubt = doubtOn(action, 'workOrderId')
  const pickService = serviceDoubt && (serviceDoubt.options?.length ?? 0) > 0 ? serviceDoubt : null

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

  return (
    <ActionCardShell action={action} icon={Wrench} rejectReason={rejectReason} onNavigate={onNavigate}>
      {order ? <p className="truncate text-sm">{order}</p> : null}

      {orderDoubt && action.status === 'NEEDS_INPUT' ? (
        <DoubtPicker
          doubt={orderDoubt}
          disabled={locked}
          onResolve={(field, optionId) => send(doubtPatch(field, optionId))}
        />
      ) : null}

      {service ? <p className="text-sm text-muted-foreground">Trabajo: {service}</p> : null}

      {pickService && action.status === 'NEEDS_INPUT' ? (
        <DoubtPicker
          doubt={pickService}
          disabled={locked}
          onResolve={(field, optionId) => send(doubtPatch(field, optionId))}
        />
      ) : null}

      {newService ? (
        <CommitInput
          id={`${action.key}-new-service`}
          label="Se creará el trabajo"
          value={newService}
          maxLength={120}
          disabled={locked}
          validate={(text) => {
            const result = validateLine(text, 'El nombre del trabajo')
            return result.ok ? null : result.error
          }}
          onCommit={(text) => send(laborNewServicePatch(action, text))}
        />
      ) : null}

      <div className="space-y-1">
        <MinutesField
          id={`${action.key}-minutes`}
          label="Tiempo de mano de obra"
          value={resolvedNumber(action, 'minutes')}
          disabled={locked}
          onCommit={(minutes) => send(laborMinutesPatch(action, minutes))}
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
    </ActionCardShell>
  )
}
