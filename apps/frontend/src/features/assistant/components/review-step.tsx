import { Link } from 'react-router-dom'
import { Info, Mic, SquarePen } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { DraftReview } from '@/features/assistant/components/draft-review'
import type { AssistantFlow } from '@/features/assistant/hooks/use-assistant-flow'
import { hasAppliedActions, redictateMissingReason } from '@/features/assistant/lib/draft-rules'
import type { AssistantCapabilities, AssistantDraft } from '@/features/assistant/model/types'
import { ErrorState, LoadingState } from '@/shared/ui/states'

/** Segunda fase (y resultado): lo que se ha entendido, las tarjetas de acción y los avisos. */
export function ReviewStep({
  draft,
  flow,
  capabilities,
  onNavigate,
}: {
  draft: AssistantDraft
  flow: AssistantFlow
  capabilities: AssistantCapabilities | undefined
  /** Se llama al seguir un enlace: cierra el panel. */
  onNavigate: () => void
}) {
  // «Volver a hablar» y «Corregir texto» van como iconos junto a «Has dicho»; con acciones ya
  // aplicadas no salen (repetir la orden las duplicaría).
  const canRedo = flow.phase === 'review' && !hasAppliedActions(draft.actions)
  const missingReason = canRedo ? redictateMissingReason(capabilities) : null
  const redo = canRedo ? (
    <>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label="Volver a hablar"
        title={missingReason ?? 'Volver a hablar'}
        disabled={flow.busy || Boolean(missingReason)}
        onClick={flow.startCorrecting}
      >
        <Mic className="h-5 w-5 lg:h-4 lg:w-4" aria-hidden="true" />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label="Corregir texto"
        title="Corregir texto"
        disabled={flow.busy}
        onClick={() => void flow.editAndRetry()}
      >
        <SquarePen className="h-5 w-5 lg:h-4 lg:w-4" aria-hidden="true" />
      </Button>
    </>
  ) : null

  return (
    <div className="space-y-4">
      <DraftReview
        draft={draft}
        heading="Has dicho"
        headingActions={redo}
        // Enviado a aprobación o ya resuelto: solo un administrador corrige, desde la bandeja.
        readOnly={draft.status !== 'OPEN'}
        busy={flow.busy}
        onPatch={flow.patch}
        onNavigate={onNavigate}
        between={
          <>
            {missingReason ? <p className="text-xs text-muted-foreground">{missingReason}</p> : null}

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
          </>
        }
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
