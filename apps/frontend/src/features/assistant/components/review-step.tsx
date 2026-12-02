import { Info } from 'lucide-react'
import { ActionList } from '@/features/assistant/components/action-list'
import type { AssistantFlow } from '@/features/assistant/hooks/use-assistant-flow'
import type { AssistantDraft } from '@/features/assistant/model/types'
import { ErrorState, LoadingState } from '@/shared/ui/states'

/** Segunda fase (y resultado): lo que se ha entendido, las tarjetas de acción y los avisos. */
export function ReviewStep({ draft, flow }: { draft: AssistantDraft; flow: AssistantFlow }) {
  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <p className="text-sm font-medium">Has dicho</p>
        <p className="rounded-control border bg-muted/40 p-3 text-sm">{draft.transcript}</p>
      </div>

      {draft.notice ? (
        <p className="flex gap-2 rounded-surface border bg-info/10 p-3 text-sm" role="status">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-info" aria-hidden="true" />
          {draft.notice}
        </p>
      ) : null}

      {draft.status === 'PENDING_APPROVAL' ? (
        <p className="rounded-surface border bg-muted/40 p-3 text-sm" role="status">
          Pendiente de aprobación de un administrador.
        </p>
      ) : null}

      <ActionList actions={draft.actions} disabled={flow.busy} onResolve={flow.resolveDoubt} />

      {draft.notUnderstood.length > 0 ? (
        <div className="space-y-1 text-sm">
          <p className="font-medium">No he entendido</p>
          <ul className="space-y-1 text-muted-foreground">
            {draft.notUnderstood.map((fragment) => (
              <li key={fragment}>«{fragment}»</li>
            ))}
          </ul>
        </div>
      ) : null}

      {flow.updating || flow.confirming ? <LoadingState label="Aplicando…" /> : null}
      {flow.error ? <ErrorState message={flow.error} /> : null}
    </div>
  )
}
