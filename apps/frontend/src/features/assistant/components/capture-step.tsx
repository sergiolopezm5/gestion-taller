import { Link } from 'react-router-dom'
import { MicOff } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { MicControls } from '@/features/assistant/components/mic-controls'
import { PrivacyLink } from '@/features/assistant/components/privacy-link'
import type { AssistantFlow } from '@/features/assistant/hooks/use-assistant-flow'
import type { InputEnvironment } from '@/features/assistant/lib/environment'
import { ErrorState, LoadingState } from '@/shared/ui/states'

const MAX_TEXT = 1000

/** Primera fase: hablar (nube o navegador) o escribir la orden. El texto siempre está disponible. */
export function CaptureStep({
  flow,
  environment,
  hasContextOrder,
  onNavigate,
}: {
  flow: AssistantFlow
  environment: InputEnvironment
  hasContextOrder: boolean
  onNavigate: () => void
}) {
  const recording = flow.recorder.status !== 'idle'
  const correcting = flow.phase === 'redictate'

  return (
    <div className="space-y-4">
      {correcting && flow.draft ? (
        <div className="space-y-2 text-sm">
          <p className="font-medium">Has dicho</p>
          <p className="rounded-control border bg-muted/40 p-3">{flow.draft.transcript}</p>
          <p className="text-muted-foreground">
            Di solo lo que quieres cambiar, por ejemplo «son tres horas». Lo que ya has elegido se mantiene.
          </p>
        </div>
      ) : null}

      {hasContextOrder && !correcting ? (
        <p className="rounded-control border bg-muted/40 p-2 text-sm text-muted-foreground">
          Se usará la orden de trabajo que tienes abierta.
        </p>
      ) : null}

      {environment.mode === 'text-only' ? (
        <div className="flex gap-3 rounded-surface border bg-muted/40 p-3 text-sm" role="status">
          <MicOff className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <div className="space-y-1">
            <p>{environment.reason}</p>
            {environment.settingsLink ? <SettingsLinkButton link={environment.settingsLink} onNavigate={onNavigate} /> : null}
          </div>
        </div>
      ) : (
        <MicControls mode={environment.mode} flow={flow} />
      )}

      <div className="space-y-1.5">
        <Label htmlFor="assistant-text">
          {correcting
            ? environment.mode === 'text-only'
              ? 'Escribe la corrección'
              : 'O escríbela'
            : environment.mode === 'text-only'
              ? 'Escribe la orden'
              : 'O escríbela'}
        </Label>
        <Textarea
          id="assistant-text"
          value={flow.text}
          maxLength={MAX_TEXT}
          rows={3}
          readOnly={flow.dictation.listening}
          disabled={recording || flow.submitting}
          placeholder={correcting ? 'Ejemplo: son tres horas' : 'Ejemplo: empieza fichaje en la 1234 BCD'}
          onChange={(event) => flow.setText(event.target.value)}
        />
        {flow.dictation.listening ? <p className="text-xs text-muted-foreground">Escuchando… habla con normalidad.</p> : null}
      </div>

      {environment.info ? (
        <div className="space-y-1 text-sm text-muted-foreground">
          <p>{environment.info}</p>
          {environment.mode !== 'text-only' && environment.settingsLink ? (
            <SettingsLinkButton link={environment.settingsLink} onNavigate={onNavigate} />
          ) : null}
        </div>
      ) : null}

      {flow.submitting ? <LoadingState label={correcting ? 'Corrigiendo la orden…' : 'Interpretando la orden…'} /> : null}
      {flow.error ? <ErrorState message={flow.error} /> : null}

      <div className="flex flex-wrap items-center justify-between gap-x-4">
        <PrivacyLink />
        {correcting ? null : <SettingsLinkButton link={{ to: '/asistente', label: 'Mis borradores' }} onNavigate={onNavigate} />}
      </div>
    </div>
  )
}

function SettingsLinkButton({ link, onNavigate }: { link: { to: string; label: string }; onNavigate: () => void }) {
  return (
    <Button asChild variant="link" className="h-auto p-0 text-sm">
      <Link to={link.to} onClick={onNavigate}>
        {link.label}
      </Link>
    </Button>
  )
}
