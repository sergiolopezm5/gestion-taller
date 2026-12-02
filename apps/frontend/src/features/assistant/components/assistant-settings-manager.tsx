import { useId, useState, type FormEvent } from 'react'
import { CheckCircle2, ShieldCheck, XCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import {
  useAssistantCapabilities,
  useAssistantSettings,
  useTestAssistantSettings,
  useUpdateAssistantSettings,
} from '@/features/assistant/hooks/use-assistant'
import { STT_LABELS } from '@/features/assistant/lib/environment'
import { VOICE_PRIVACY_TEXT } from '@/features/assistant/lib/privacy'
import type { AssistantSettings, SttProvider } from '@/features/assistant/model/types'
import { getErrorMessage } from '@/shared/api/http-client'
import { cn } from '@/lib/utils'
import { ErrorState, LoadingState } from '@/shared/ui/states'

/** Modelos sugeridos (cambian a menudo): solo se muestran como ayuda en el campo. */
const DEFAULT_MODELS: Partial<Record<SttProvider, string>> = {
  GROQ_WHISPER: 'whisper-large-v3-turbo',
  OPENAI: 'gpt-4o-mini-transcribe',
  GEMINI: 'gemini-flash-latest',
}

const PROVIDERS: SttProvider[] = ['BROWSER', 'GROQ_WHISPER', 'GEMINI', 'OPENAI']

/** Ajustes → Asistente de voz (solo ADMIN): interruptor, voz a texto, clave y aviso de privacidad. */
export function AssistantSettingsManager() {
  const settingsQuery = useAssistantSettings()
  const capabilities = useAssistantCapabilities()

  return (
    <div className="space-y-5">
      <header className="space-y-1">
        <h2 className="text-lg font-semibold">Asistente de voz</h2>
        <p className="text-sm text-muted-foreground">
          Permite fichar y parar hablando o escribiendo, desde cualquier pantalla. El micrófono necesita que la app se abra con
          HTTPS.
        </p>
      </header>
      {settingsQuery.isLoading ? <LoadingState label="Cargando…" /> : null}
      {settingsQuery.error ? <ErrorState message={getErrorMessage(settingsQuery.error)} /> : null}
      {settingsQuery.data ? (
        <AssistantSettingsForm settings={settingsQuery.data} effective={capabilities.data?.stt.effective ?? null} />
      ) : null}
      <div className="flex max-w-2xl gap-3 rounded-surface border bg-muted/30 p-4 text-sm">
        <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-success" aria-hidden="true" />
        <p className="text-muted-foreground">{VOICE_PRIVACY_TEXT}</p>
      </div>
    </div>
  )
}

function AssistantSettingsForm({ settings, effective }: { settings: AssistantSettings; effective: SttProvider | null }) {
  const ids = { enabled: useId(), provider: useId(), model: useId(), apiKey: useId() }
  const [enabled, setEnabled] = useState(settings.enabled)
  const [provider, setProvider] = useState<SttProvider | null>(settings.sttProvider)
  const [model, setModel] = useState(settings.sttModel ?? '')
  const [apiKey, setApiKey] = useState('')
  const [removeKey, setRemoveKey] = useState(false)
  const [saved, setSaved] = useState(false)
  const save = useUpdateAssistantSettings()
  const test = useTestAssistantSettings()

  const shown = provider ?? effective
  const usesCloud = settings.voiceAiAllowed && shown !== null && shown !== 'BROWSER'
  const dirty =
    enabled !== settings.enabled ||
    provider !== settings.sttProvider ||
    model !== (settings.sttModel ?? '') ||
    apiKey.trim() !== '' ||
    removeKey

  function onSubmit(event: FormEvent) {
    event.preventDefault()
    setSaved(false)
    test.reset()
    save.mutate(
      {
        enabled,
        sttProvider: provider,
        sttModel: model.trim() || null,
        ...(apiKey.trim() ? { apiKey: apiKey.trim() } : removeKey ? { apiKey: null } : {}),
      },
      {
        onSuccess: (next) => {
          setApiKey('')
          setRemoveKey(false)
          setModel(next.sttModel ?? '')
          setSaved(true)
        },
      },
    )
  }

  const keyDisplayed = settings.hasApiKey && !removeKey

  return (
    <form onSubmit={onSubmit} className="max-w-2xl space-y-5">
      <div className="flex items-start justify-between gap-4 rounded-surface border bg-card p-4">
        <div className="space-y-1">
          <Label htmlFor={ids.enabled} className="text-sm">
            Asistente activado
          </Label>
          <p className="text-sm text-muted-foreground">Si lo desactivas, el botón del micrófono desaparece para todos.</p>
        </div>
        <Switch id={ids.enabled} checked={enabled} onCheckedChange={setEnabled} />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor={ids.provider}>Voz a texto</Label>
        <Select
          id={ids.provider}
          value={provider ?? ''}
          onChange={(event) => setProvider(event.target.value ? (event.target.value as SttProvider) : null)}
        >
          <option value="">{effective ? `Automático (ahora: ${STT_LABELS[effective]})` : 'Automático'}</option>
          {PROVIDERS.map((value) => {
            const locked = value !== 'BROWSER' && !settings.voiceAiAllowed
            return (
              <option key={value} value={value} disabled={locked}>
                {STT_LABELS[value]}
                {value === effective ? ' (en uso)' : ''}
                {locked ? ' · No incluido en tu plan' : ''}
              </option>
            )
          })}
        </Select>
        {!settings.voiceAiAllowed ? (
          <p className="text-xs text-muted-foreground">
            Tu plan usa el dictado del navegador. La voz a texto en la nube y las acciones con IA no están incluidas.
          </p>
        ) : null}
      </div>

      {usesCloud ? (
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor={ids.model}>Modelo</Label>
            <Input
              id={ids.model}
              value={model}
              onChange={(event) => setModel(event.target.value)}
              placeholder={(shown && DEFAULT_MODELS[shown]) || ''}
            />
            <p className="text-xs text-muted-foreground">
              Vacío = {shown ? DEFAULT_MODELS[shown] : ''}. Los nombres de modelo cambian a menudo: si deja de funcionar, consulta el actual en
              la web del proveedor.
            </p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={ids.apiKey}>Clave de API</Label>
            <Input
              id={ids.apiKey}
              type="password"
              autoComplete="new-password"
              value={apiKey}
              onChange={(event) => {
                setApiKey(event.target.value)
                setRemoveKey(false)
              }}
              placeholder={keyDisplayed ? `Guardada: …${settings.apiKeyPreview ?? ''}` : 'Pega aquí la clave'}
            />
            <p className="text-xs text-muted-foreground">
              Si la dejas vacía y la estimación con IA usa el mismo servicio, se aprovecha esa clave.
            </p>
            {settings.hasApiKey ? (
              <Button
                type="button"
                variant={removeKey ? 'secondary' : 'outline'}
                size="sm"
                onClick={() => {
                  setRemoveKey((prev) => !prev)
                  setApiKey('')
                }}
              >
                {removeKey ? 'Conservar la clave guardada' : 'Borrar la clave guardada'}
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" disabled={!dirty || save.isPending}>
          {save.isPending ? 'Guardando…' : 'Guardar'}
        </Button>
        {settings.voiceAiAllowed ? (
          <Button type="button" variant="outline" disabled={dirty || test.isPending} onClick={() => test.mutate()}>
            {test.isPending ? 'Probando…' : 'Probar'}
          </Button>
        ) : null}
        {saved && !dirty ? <span className="text-sm text-success">Guardado</span> : null}
      </div>
      {save.error ? <p className="text-sm text-destructive">{getErrorMessage(save.error)}</p> : null}
      {test.error ? <p className="text-sm text-destructive">{getErrorMessage(test.error)}</p> : null}
      {test.data ? (
        <p className={cn('flex items-start gap-1.5 text-sm', test.data.ok ? 'text-success' : 'text-destructive')}>
          {test.data.ok ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> : <XCircle className="mt-0.5 h-4 w-4 shrink-0" />}
          {test.data.message}
        </p>
      ) : null}
    </form>
  )
}
