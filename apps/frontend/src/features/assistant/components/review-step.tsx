import { Link } from 'react-router-dom'
import { Info } from 'lucide-react'
import { ActionList } from '@/features/assistant/components/action-list'
import type { AssistantFlow } from '@/features/assistant/hooks/use-assistant-flow'
import type { AssistantDraft } from '@/features/assistant/model/types'
import { ErrorState, LoadingState } from '@/shared/ui/states'

/** Segunda fase (y resultado): lo que se ha entendido, las tarjetas de acción y los avisos. */
export function ReviewStep({
  draft,
  flow,
  onNavigate,
}: {
  draft: AssistantDraft
  flow: AssistantFlow
  /** Se llama al seguir un enlace: cierra el panel. */
  onNavigate: () => void
}) {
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
        <div className="space-y-1 rounded-surface border bg-muted/40 p-3 text-sm" role="status">
          <p>Queda pendiente de un administrador. Cuando la apruebe, se aplicará.</p>
          <Link
            to="/asistente"
            onClick={onNavigate}
            className="inline-flex min-h-11 items-center font-medium text-primary underline-offset-4 hover:underline lg:min-h-0"
          >
            Seguirla en Mis borradores
          </Link>
        </div>
      ) : null}

      <ActionList
        actions={draft.actions}
        // Enviado a aprobación o ya resuelto: solo un administrador corrige, desde la bandeja.
        disabled={flow.busy || draft.status !== 'OPEN'}
        rejectReason={draft.rejectReason}
        onPatch={flow.patch}
        onNavigate={onNavigate}
      />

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
