import { useId, useState, type FormEvent } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { CheckCircle2, ShieldCheck, Sparkles, XCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  getAiSettingsRequest,
  testAiSettingsRequest,
  updateAiSettingsRequest,
} from '@/features/estimations/api/estimations-api'
import type { AiProvider, AiSettings } from '@/features/estimations/model/types'
import { getErrorMessage } from '@/shared/api/http-client'
import { queryClient } from '@/shared/api/query-client'
import { ErrorState, LoadingState } from '@/shared/ui/states'
import { cn } from '@/lib/utils'

const AI_SETTINGS_KEY = ['ai-settings'] as const

const PROVIDERS: Array<{ value: AiProvider; title: string; text: string }> = [
  { value: 'NONE', title: 'Sin IA', text: 'Solo con los tiempos reales de tu taller y las plantillas.' },
  { value: 'GEMINI', title: 'Google Gemini', text: 'Plan gratuito. Clave en aistudio.google.com → Get API key.' },
  {
    value: 'OPENAI_COMPATIBLE',
    title: 'Compatible con OpenAI',
    text: 'Groq, OpenRouter… muchos con plan gratuito (p. ej. console.groq.com → API Keys).',
  },
]

/** Ajustes → IA: proveedor gratuito para estimar tiempos de trabajos sin histórico. */
export function AiSettingsManager() {
  const settingsQuery = useQuery({ queryKey: AI_SETTINGS_KEY, queryFn: getAiSettingsRequest })

  return (
    <div className="space-y-5">
      <header className="space-y-1">
        <h2 className="text-lg font-semibold">Estimación de tiempos</h2>
        <p className="text-sm text-muted-foreground">
          Al crear una cita u orden, “Estimar tiempos” propone cuánto dura cada trabajo y si necesita elevador. Primero usa los
          tiempos reales de tu taller (cronómetros de trabajos terminados, por modelo y motor); la IA solo se consulta para lo que
          aún no tiene histórico.
        </p>
      </header>
      {settingsQuery.isLoading ? <LoadingState label="Cargando…" /> : null}
      {settingsQuery.error ? <ErrorState message={settingsQuery.error.message} /> : null}
      {settingsQuery.data ? <AiSettingsForm settings={settingsQuery.data} /> : null}
    </div>
  )
}

function AiSettingsForm({ settings }: { settings: AiSettings }) {
  const ids = { model: useId(), baseUrl: useId(), apiKey: useId() }
  const [provider, setProvider] = useState<AiProvider>(settings.provider)
  const [model, setModel] = useState(settings.model ?? '')
  const [baseUrl, setBaseUrl] = useState(settings.baseUrl ?? '')
  const [apiKey, setApiKey] = useState('')
  const [removeKey, setRemoveKey] = useState(false)
  const [saved, setSaved] = useState(false)
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null)

  const save = useMutation({
    mutationFn: updateAiSettingsRequest,
    onSuccess: (next) => {
      queryClient.setQueryData(AI_SETTINGS_KEY, next)
      setApiKey('')
      setRemoveKey(false)
      setModel(next.model ?? '')
      setBaseUrl(next.baseUrl ?? '')
      setSaved(true)
    },
  })
  const test = useMutation({ mutationFn: testAiSettingsRequest, onSuccess: setTestResult })

  const defaults = provider === 'NONE' ? null : settings.defaults[provider]
  const dirty =
    provider !== settings.provider ||
    model !== (settings.model ?? '') ||
    baseUrl !== (settings.baseUrl ?? '') ||
    apiKey.trim() !== '' ||
    removeKey

  function onSubmit(event: FormEvent) {
    event.preventDefault()
    setTestResult(null)
    setSaved(false)
    save.mutate({
      provider,
      model: model.trim() || null,
      baseUrl: provider === 'OPENAI_COMPATIBLE' ? baseUrl.trim() || null : null,
      ...(apiKey.trim() ? { apiKey: apiKey.trim() } : removeKey ? { apiKey: null } : {}),
    })
  }

  return (
    <form onSubmit={onSubmit} className="space-y-5">
      <div className="grid gap-2 md:grid-cols-3" role="radiogroup" aria-label="Proveedor de IA">
        {PROVIDERS.map((option) => (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={provider === option.value}
            onClick={() => {
              setProvider(option.value)
              setSaved(false)
            }}
            className={cn(
              'rounded-control border bg-background p-3 text-left transition-colors',
              provider === option.value ? 'border-primary ring-1 ring-primary' : 'hover:bg-muted',
            )}
          >
            <span className="flex items-center gap-1.5 font-medium">
              {option.value !== 'NONE' ? <Sparkles className="h-4 w-4 text-primary" /> : null}
              {option.title}
            </span>
            <span className="mt-0.5 block text-sm text-muted-foreground">{option.text}</span>
          </button>
        ))}
      </div>

      {provider !== 'NONE' ? (
        <div className="grid max-w-2xl gap-4">
          {provider === 'OPENAI_COMPATIBLE' ? (
            <div className="space-y-1.5">
              <Label htmlFor={ids.baseUrl}>URL de la API</Label>
              <Input
                id={ids.baseUrl}
                value={baseUrl}
                onChange={(event) => setBaseUrl(event.target.value)}
                placeholder={settings.defaults.OPENAI_COMPATIBLE.baseUrl}
                inputMode="url"
              />
              <p className="text-xs text-muted-foreground">Vacío = Groq. OpenRouter: https://openrouter.ai/api/v1</p>
            </div>
          ) : null}
          <div className="space-y-1.5">
            <Label htmlFor={ids.model}>Modelo</Label>
            <Input id={ids.model} value={model} onChange={(event) => setModel(event.target.value)} placeholder={defaults?.model ?? ''} />
            <p className="text-xs text-muted-foreground">
              Vacío = {defaults?.model}. Los modelos gratuitos cambian de nombre a menudo: si deja de funcionar, consulta el nombre
              actual en la web del proveedor.
            </p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={ids.apiKey}>Clave de API</Label>
            <Input
              id={ids.apiKey}
              type="password"
              autoComplete="off"
              value={apiKey}
              onChange={(event) => {
                setApiKey(event.target.value)
                setRemoveKey(false)
              }}
              placeholder={settings.hasApiKey && !removeKey ? `Guardada (termina en ${settings.apiKeyPreview ?? '····'})` : 'Pega aquí la clave'}
            />
            {settings.hasApiKey ? (
              <label className="flex items-center gap-2 text-xs text-muted-foreground">
                <input
                  type="checkbox"
                  className="h-4 w-4"
                  checked={removeKey}
                  onChange={(event) => {
                    setRemoveKey(event.target.checked)
                    if (event.target.checked) setApiKey('')
                  }}
                />
                Borrar la clave guardada
              </label>
            ) : null}
          </div>
        </div>
      ) : null}

      <div className="flex max-w-2xl gap-3 rounded-surface border bg-muted/30 p-4 text-sm">
        <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-success" aria-hidden="true" />
        <p className="text-muted-foreground">
          A la IA solo se envía el nombre del trabajo y los datos técnicos del vehículo (marca, modelo, año, motor, km). Nunca la
          matrícula, el cliente ni teléfonos: se borran del texto antes de enviarlo. En los planes gratuitos el proveedor puede usar
          esos datos para mejorar sus modelos. La clave se guarda cifrada. Si la IA falla o se agota la cuota gratuita, se sigue
          estimando con el histórico.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" disabled={!dirty || save.isPending}>
          {save.isPending ? 'Guardando…' : 'Guardar'}
        </Button>
        {settings.provider !== 'NONE' && settings.hasApiKey ? (
          <Button type="button" variant="outline" disabled={dirty || test.isPending} onClick={() => test.mutate()}>
            {test.isPending ? 'Probando…' : 'Probar conexión'}
          </Button>
        ) : null}
        {saved && !dirty ? <span className="text-sm text-success">Guardado</span> : null}
      </div>
      {save.error ? <p className="text-sm text-destructive">{getErrorMessage(save.error)}</p> : null}
      {test.error ? <p className="text-sm text-destructive">{getErrorMessage(test.error)}</p> : null}
      {testResult ? (
        <p className={cn('flex items-start gap-1.5 text-sm', testResult.ok ? 'text-success' : 'text-destructive')}>
          {testResult.ok ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> : <XCircle className="mt-0.5 h-4 w-4 shrink-0" />}
          {testResult.message}
        </p>
      ) : null}
    </form>
  )
}
