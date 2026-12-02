import { Button } from '@/components/ui/button'
import type { AssistantFlow } from '@/features/assistant/hooks/use-assistant-flow'
import { allBlocked, canConfirm, hasPendingDoubts } from '@/features/assistant/lib/draft-rules'

/** Pie del panel según la fase. Mismo contenido en el drawer móvil y en el panel lateral. */
export function PanelFooter({ flow, onClose }: { flow: AssistantFlow; onClose: () => void }) {
  const { phase, draft } = flow

  if (phase === 'capture') {
    const recording = flow.recorder.status !== 'idle'
    return (
      <Button
        type="button"
        size="lg"
        className="h-12 w-full lg:h-11"
        disabled={!flow.text.trim() || recording || flow.submitting || flow.dictation.listening}
        onClick={flow.sendText}
      >
        {flow.submitting ? 'Interpretando…' : 'Interpretar orden'}
      </Button>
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
  const retry = actions.some((action) => action.status === 'FAILED')
  const confirmable = canConfirm(actions)
  const hasApplied = actions.some((action) => action.status === 'APPLIED')

  return (
    <div className="space-y-2">
      {hasPendingDoubts(actions) ? (
        <p className="text-center text-sm text-muted-foreground">Resuelve las dudas para poder confirmar.</p>
      ) : allBlocked(actions) || (!confirmable && actions.length > 0) ? (
        <p className="text-center text-sm text-muted-foreground">No hay nada que se pueda aplicar.</p>
      ) : null}
      {confirmable ? (
        <Button type="button" size="lg" className="h-12 w-full lg:h-11" disabled={flow.busy} onClick={flow.confirm}>
          {flow.confirming ? 'Aplicando…' : retry ? 'Reintentar' : 'Confirmar'}
        </Button>
      ) : null}
      <div className={hasApplied ? 'grid gap-2' : 'grid grid-cols-2 gap-2'}>
        {hasApplied ? null : (
          <Button type="button" variant="outline" size="lg" className="h-12 lg:h-11" disabled={flow.busy} onClick={flow.editAndRetry}>
            Corregir texto
          </Button>
        )}
        <Button type="button" variant="outline" size="lg" className="h-12 lg:h-11" disabled={flow.busy} onClick={() => void flow.discard()}>
          Descartar
        </Button>
      </div>
    </div>
  )
}
