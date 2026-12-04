import { Package } from 'lucide-react'
import { ActionCardShell } from '@/features/assistant/components/action-card-shell'
import { CommitInput } from '@/features/assistant/components/commit-input'
import { EditDetails } from '@/features/assistant/components/edit-details'
import { JobSelect } from '@/features/assistant/components/job-select'
import { MaterialChooser } from '@/features/assistant/components/material-chooser'
import { DoubtPicker } from '@/features/assistant/components/doubt-picker'
import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/select'
import {
  doubtOn,
  conversionText,
  doubtPatch,
  isAssistantUnit,
  materialQuantityPatch,
  materialUnitPatch,
  parseQuantity,
  resolvedNumber,
  UNITS,
  unitLabel,
} from '@/features/assistant/lib/draft-edits'
import { isEditableAction, resolvedText } from '@/features/assistant/lib/draft-rules'
import { inventoryItemPatch, jobPatch, placeholderPatch, quantityText, workOrderPatch } from '@/features/assistant/lib/target-edits'
import { useAuth } from '@/features/auth/model/auth-store'
import { canSearchInventory } from '@/features/auth/lib/permissions'
import type { DraftAction, PatchHandler, ResolvedPatch } from '@/features/assistant/model/types'

/**
 * Tarjeta de `ADD_MATERIAL`: resumen y, en «Editar datos», OT, trabajo (o «Sin trabajo concreto»),
 * artículo (buscador de inventario si el rol puede, o «pendiente de pedir»), cantidad y unidad.
 * Se abre sola si falta el artículo, la cantidad o el trabajo.
 */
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
  onPatch: PatchHandler
  onNavigate?: () => void
}) {
  const { user } = useAuth()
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
  const workOrderId = resolvedText(action, 'workOrderId')
  const serviceId = resolvedText(action, 'serviceId')
  const pending = action.status === 'NEEDS_INPUT'
  const noService = action.resolved?.noService === true
  const conversion = conversionText(action.resolved)

  function send(patch: ResolvedPatch | null) {
    if (patch) onPatch(action.key, patch)
  }

  const materialText = placeholder
    ? `${placeholderLabel ?? 'Sin nombre'} (pendiente de pedir)`
    : (material ?? 'Sin elegir')
  const summary = [
    { label: 'Orden', value: order ?? 'Sin elegir' },
    { label: 'Trabajo', value: job ?? (noService ? 'Sin trabajo concreto' : 'Sin elegir') },
    { label: 'Material', value: materialText },
    { label: 'Cantidad', value: quantityText(action) ?? 'Sin indicar' },
  ]

  return (
    <ActionCardShell action={action} icon={Package} rejectReason={rejectReason} onNavigate={onNavigate}>
      <EditDetails summary={summary} forceOpen={pending}>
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
          noService={noService}
          newName={null}
          allowNone
          disabled={locked}
          onPickService={(id) => send(jobPatch(action, id))}
          onCommitNewName={() => undefined}
        />

        {itemOptions && pending ? (
          <DoubtPicker
            doubt={itemOptions}
            disabled={locked}
            onResolve={(field, optionId) => send(doubtPatch(field, optionId))}
          />
        ) : null}

        <MaterialChooser
          idPrefix={action.key}
          canSearch={canSearchInventory(user?.role)}
          placeholderLabel={placeholder ? (placeholderLabel ?? '') : ''}
          disabled={locked}
          onPickItem={(id) => send(inventoryItemPatch(action, id))}
          onCommitPlaceholder={(label) => send(placeholderPatch(action, label))}
        />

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
      </EditDetails>
    </ActionCardShell>
  )
}
