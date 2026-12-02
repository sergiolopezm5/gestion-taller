import { BlockedNotice } from '@/features/assistant/components/blocked-notice'
import { ClockActionCard } from '@/features/assistant/components/clock-action-card'
import { ReadOnlyActionCard } from '@/features/assistant/components/read-only-action-card'
import { isClockAction } from '@/features/assistant/lib/draft-rules'
import type { DraftAction } from '@/features/assistant/model/types'

/** Una tarjeta por acción: fichajes interactivos, bloqueadas con motivo y el resto de solo lectura. */
export function ActionList({
  actions,
  disabled,
  onResolve,
}: {
  actions: DraftAction[]
  disabled?: boolean
  onResolve: (actionKey: string, field: string, optionId: string) => void
}) {
  return (
    <div className="space-y-3">
      {actions.map((action) => {
        if (action.status === 'BLOCKED') return <BlockedNotice key={action.key} action={action} />
        if (isClockAction(action))
          return <ClockActionCard key={action.key} action={action} disabled={disabled} onResolve={onResolve} />
        return <ReadOnlyActionCard key={action.key} action={action} />
      })}
    </div>
  )
}
