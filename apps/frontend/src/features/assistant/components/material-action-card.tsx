import { Package } from 'lucide-react'
import { ActionCardShell } from '@/features/assistant/components/action-card-shell'
import { CommitInput } from '@/features/assistant/components/commit-input'
import { DoubtPicker } from '@/features/assistant/components/doubt-picker'
import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/select'
import { Badge } from '@/components/ui/badge'
import {
  doubtOn,
  conversionText,
  doubtPatch,
  isAssistantUnit,
  materialQuantityPatch,
  materialUnitPatch,
  parseQuantity,
  placeholderLabelPatch,
  resolvedNumber,
  UNITS,
  unitLabel,
  validateLine,
} from '@/features/assistant/lib/draft-edits'
import { isEditableAction, resolvedText } from '@/features/assistant/lib/draft-rules'
import type { DraftAction, ResolvedPatch } from '@/features/assistant/model/types'

/** Tarjeta de `ADD_MATERIAL`: artículo (o «pendiente de pedir»), cantidad y unidad, editables. */
export function MaterialActionCard({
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
  const job = resolvedText(action, 'serviceName')
  const material = resolvedText(action, 'materialLabel')
  const placeholder = action.resolved?.isPlaceholder === true
  const placeholderLabel = resolvedText(action, 'placeholderLabel')
  const unit = typeof action.resolved?.unit === 'string' ? action.resolved.unit : ''
  const quantity = resolvedNumber(action, 'quantity')

  const orderDoubt = doubtOn(action, 'workOrderId')
  const itemDoubt = doubtOn(action, 'inventoryItemId')
  const itemOptions = (itemDoubt?.options?.length ?? 0) > 0 ? itemDoubt : null
  const serviceDoubt = doubtOn(action, 'serviceId')
  const noService = action.resolved?.noService === true
  const conversion = conversionText(action.resolved)
  // Sin artículo ni opciones (no se entendió qué material es): se escribe qué material es.
  const needsLabel = !material && !placeholder && !itemOptions

  function send(patch: ResolvedPatch | null) {
    if (patch) onPatch(action.key, patch)
  }

  const validateLabel = (text: string) => {
    const result = validateLine(text, 'El nombre del material')
    return result.ok ? null : result.error
  }

  return (
    <ActionCardShell action={action} icon={Package} rejectReason={rejectReason} onNavigate={onNavigate}>
      {order ? <p className="truncate text-sm">{order}</p> : null}

      {orderDoubt && action.status === 'NEEDS_INPUT' ? (
        <DoubtPicker
          doubt={orderDoubt}
          disabled={locked}
          onResolve={(field, optionId) => send(doubtPatch(field, optionId))}
        />
      ) : null}
      {serviceDoubt && action.status === 'NEEDS_INPUT' ? (
        <DoubtPicker
          doubt={serviceDoubt}
          disabled={locked}
          onResolve={(field, optionId) => send(doubtPatch(field, optionId))}
        />
      ) : job ? (
        <p className="text-sm text-muted-foreground">Trabajo: {job}</p>
      ) : noService ? (
        <p className="text-sm text-muted-foreground">Sin trabajo concreto</p>
      ) : null}

      {material ? <p className="text-sm font-medium">{material}</p> : null}

      {placeholder ? (
        <div className="space-y-2">
          <Badge variant="outline" className="border-warning/40 bg-warning/10 text-sm">
            Pendiente de pedir
          </Badge>
          <p className="text-xs text-muted-foreground">
            No está en el inventario: se apunta con este nombre para pedirlo después.
          </p>
          <CommitInput
            id={`${action.key}-placeholder`}
            label="Nombre del material"
            value={placeholderLabel ?? ''}
            maxLength={120}
            disabled={locked}
            validate={validateLabel}
            onCommit={(text) => send(placeholderLabelPatch(action, text))}
          />
        </div>
      ) : null}

      {itemOptions && action.status === 'NEEDS_INPUT' ? (
        <DoubtPicker
          doubt={itemOptions}
          disabled={locked}
          onResolve={(field, optionId) => send(doubtPatch(field, optionId))}
        />
      ) : null}

      {needsLabel ? (
        <CommitInput
          id={`${action.key}-label`}
          label="¿Qué material es?"
          value=""
          maxLength={120}
          disabled={locked}
          validate={validateLabel}
          onCommit={(text) => send(placeholderLabelPatch(action, text))}
        />
      ) : null}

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
          // En inventario la unidad es la del catálogo y no se cambia: la cantidad se edita en ella.
          <div className="space-y-1">
            <p className="text-xs text-muted-foreground">Unidad</p>
            <p className="flex h-11 items-center text-sm font-medium lg:h-[30px]">{unit}</p>
          </div>
        ) : null}
      </div>

      {conversion ? <p className="text-xs text-muted-foreground">{conversion}</p> : null}

    </ActionCardShell>
  )
}
