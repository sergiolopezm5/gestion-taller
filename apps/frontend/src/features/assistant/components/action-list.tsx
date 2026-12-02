import { BlockedNotice } from '@/features/assistant/components/blocked-notice'
import { ClockActionCard } from '@/features/assistant/components/clock-action-card'
import { CreateWorkOrderActionCard } from '@/features/assistant/components/create-work-order-action-card'
import { GenericActionCard } from '@/features/assistant/components/generic-action-card'
import { LaborActionCard } from '@/features/assistant/components/labor-action-card'
import { MaterialActionCard } from '@/features/assistant/components/material-action-card'
import { doubtPatch } from '@/features/assistant/lib/draft-edits'
import { ACTION_TYPES, isClockAction } from '@/features/assistant/lib/draft-rules'
import type { DraftAction, ResolvedPatch } from '@/features/assistant/model/types'

/** Una tarjeta por acción: fichajes, mano de obra, material y crear OT editables; el resto, genérica. */
export function ActionList({
  actions,
  disabled,
  rejectReason,
  onPatch,
  onNavigate,
}: {
  actions: DraftAction[]
  disabled?: boolean
  /** Motivo de rechazo del borrador, para las acciones rechazadas. */
  rejectReason?: string | null
  onPatch: (actionKey: string, resolved: ResolvedPatch) => void
  /** Se llama al seguir un enlace de una tarjeta (para cerrar el panel). */
  onNavigate?: () => void
}) {
  return (
    <div className="space-y-3">
      {actions.map((action) => {
        if (action.status === 'BLOCKED') return <BlockedNotice key={action.key} action={action} />
        if (isClockAction(action))
          return (
            <ClockActionCard
              key={action.key}
              action={action}
              disabled={disabled}
              onPatch={onPatch}
              onResolve={(actionKey, field, optionId) => {
                const resolved = doubtPatch(field, optionId)
                if (resolved) onPatch(actionKey, resolved)
              }}
            />
          )
        const common = { action, disabled, rejectReason, onPatch, onNavigate }
        switch (action.type) {
          case ACTION_TYPES.addLabor:
            return <LaborActionCard key={action.key} {...common} />
          case ACTION_TYPES.addMaterial:
            return <MaterialActionCard key={action.key} {...common} />
          case ACTION_TYPES.createWorkOrder:
            return <CreateWorkOrderActionCard key={action.key} {...common} />
          default:
            return <GenericActionCard key={action.key} action={action} rejectReason={rejectReason} onNavigate={onNavigate} />
        }
      })}
    </div>
  )
}
