import { Loader2, Mic, Square, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { formatCountdown } from '@/features/assistant/lib/audio-format'
import type { InputMode } from '@/features/assistant/lib/environment'
import type { AssistantFlow } from '@/features/assistant/hooks/use-assistant-flow'

/** Botones de voz del panel: grabar para la nube o dictar con el navegador. Grandes, para manos sucias. */
export function MicControls({ mode, flow }: { mode: Exclude<InputMode, 'text-only'>; flow: AssistantFlow }) {
  const { recorder, dictation, submitting } = flow

  if (mode === 'cloud-audio') {
    if (recorder.status === 'recording') {
      return (
        <div className="space-y-3 rounded-surface border bg-muted/40 p-4 text-center" aria-live="polite">
          <p className="flex items-center justify-center gap-2 text-sm font-medium">
            <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-destructive" aria-hidden="true" />
            Grabando
          </p>
          <p className="text-4xl font-semibold tabular-nums">{formatCountdown(recorder.secondsLeft)}</p>
          <div className="grid grid-cols-[1fr_auto] gap-2">
            <Button type="button" size="lg" className="h-14 gap-2 text-base lg:h-14" onClick={recorder.stop}>
              <Square className="h-5 w-5" aria-hidden="true" />
              Parar y enviar
            </Button>
            <Button type="button" size="lg" variant="outline" className="h-14 lg:h-14" onClick={recorder.cancel}>
              <X className="h-5 w-5" aria-hidden="true" />
              Cancelar
            </Button>
          </div>
        </div>
      )
    }
    return (
      <Button
        type="button"
        size="lg"
        className="h-14 w-full gap-2 text-base lg:h-14"
        disabled={recorder.status === 'requesting' || submitting}
        onClick={flow.startRecording}
      >
        {recorder.status === 'requesting' ? (
          <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
        ) : (
          <Mic className="h-5 w-5" aria-hidden="true" />
        )}
        {recorder.status === 'requesting' ? 'Esperando permiso…' : 'Hablar'}
      </Button>
    )
  }

  return dictation.listening || dictation.stopping ? (
    <Button
      type="button"
      size="lg"
      className="h-14 w-full gap-2 text-base lg:h-14"
      disabled={dictation.stopping}
      onClick={() => void flow.stopDictation()}
    >
      {dictation.stopping ? (
        <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
      ) : (
        <Square className="h-5 w-5" aria-hidden="true" />
      )}
      {dictation.stopping ? 'Terminando de escuchar…' : 'Parar dictado'}
    </Button>
  ) : (
    <Button
      type="button"
      size="lg"
      className="h-14 w-full gap-2 text-base lg:h-14"
      disabled={submitting}
      onClick={flow.startDictation}
    >
      <Mic className="h-5 w-5" aria-hidden="true" />
      Dictar
    </Button>
  )
}
