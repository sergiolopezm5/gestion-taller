import { Button } from '@/components/ui/button'
import type { AssistantFlow } from '@/features/assistant/hooks/use-assistant-flow'
import {
  allBlocked,
  canConfirm,
  hasAppliedActions,
  hasPendingDoubts,
  isDestructiveOnly,
  primaryActionBusyLabel,
  primaryActionLabel,
  redictateMissingReason,
} from '@/features/assistant/lib/draft-rules'
import type { AssistantCapabilities } from '@/features/assistant/model/types'

/** Pie del panel según la fase. Mismo contenido en el drawer móvil y en el panel lateral. */
export function PanelFooter({
  flow,
  capabilities,
  onClose,
}: {
  flow: AssistantFlow
  capabilities: AssistantCapabilities | undefined
  onClose: () => void
}) {
  const { phase, draft } = flow

  if (phase === 'loading') return null

  if (phase === 'capture' || phase === 'redictate') {
    const recording = flow.recorder.status !== 'idle'
    const correcting = phase === 'redictate'
    return (
      <div className="space-y-2">
        <Button
          type="button"
          size="lg"
          className="h-12 w-full lg:h-11"
          disabled={!flow.text.trim() || recording || flow.submitting || flow.dictation.listening}
          onClick={flow.sendText}
        >
          {flow.submitting ? (correcting ? 'Corrigiendo…' : 'Interpretando…') : correcting ? 'Corregir la orden' : 'Interpretar orden'}
        </Button>
        {correcting ? (
          <Button
            type="button"
            variant="outline"
            size="lg"
            className="h-12 w-full lg:h-11"
            disabled={flow.submitting}
            onClick={flow.cancelCorrecting}
          >
            Cancelar
          </Button>
        ) : null}
      </div>
    )
  }

  if (phase === 'done') {
    return (
      <div className="grid grid-cols-2 gap-2">
        <Button type="button" variant="outline" size="lg" className="h-12 lg:h-11" onClick={flow.startOver}>
          Nueva orden
        </Button>
        <Button type="button" size="lg" className="h-12 lg:h-11" onClick={onClose}>
          Cerrar
        </Button>
      </div>
    )
  }

  const actions = draft?.actions ?? []
  const confirmable = canConfirm(actions)
  const hasApplied = hasAppliedActions(actions)
  const label = primaryActionLabel(actions, capabilities)
  const missingReason = hasApplied ? null : redictateMissingReason(capabilities)

  return (
    <div className="space-y-2">
      {hasPendingDoubts(actions) ? (
        <p className="text-center text-sm text-muted-foreground">Resuelve las dudas para poder continuar.</p>
      ) : allBlocked(actions) || (!confirmable && actions.length > 0) ? (
        <p className="text-center text-sm text-muted-foreground">No hay nada que se pueda aplicar.</p>
      ) : null}
      {confirmable ? (
        <Button
          type="button"
          size="lg"
          variant={isDestructiveOnly(actions) ? 'destructive' : 'default'}
          className="h-12 w-full lg:h-11"
          disabled={flow.busy}
          onClick={flow.confirm}
        >
          {flow.confirming ? primaryActionBusyLabel(label) : label}
        </Button>
      ) : null}
      {hasApplied ? null : (
        <div className="grid grid-cols-2 gap-2">
          <Button
            type="button"
            variant="outline"
            size="lg"
            className="h-12 lg:h-11"
            disabled={flow.busy || Boolean(missingReason)}
            onClick={flow.startCorrecting}
          >
            Volver a hablar
          </Button>
          <Button type="button" variant="outline" size="lg" className="h-12 lg:h-11" disabled={flow.busy} onClick={flow.editAndRetry}>
            Corregir texto
          </Button>
        </div>
      )}
      {missingReason ? <p className="text-center text-xs text-muted-foreground">{missingReason}</p> : null}
      <Button type="button" variant="outline" size="lg" className="h-12 w-full lg:h-11" disabled={flow.busy} onClick={() => void flow.discard()}>
        Descartar
      </Button>
    </div>
  )
}
