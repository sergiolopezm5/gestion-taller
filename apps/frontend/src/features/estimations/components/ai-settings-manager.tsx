import { useId, useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm, useWatch } from 'react-hook-form'
import { useMutation, useQuery } from '@tanstack/react-query'
import { CheckCircle2, ShieldCheck, Sparkles, XCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Form,
  FormCharCount,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
  TextFormField,
} from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import {
  getAiSettingsRequest,
  testAiSettingsRequest,
  updateAiSettingsRequest,
} from '@/features/estimations/api/estimations-api'
import {
  aiSettingsDefaults,
  aiSettingsFormSchema,
  type AiSettingsFormValues,
} from '@/features/estimations/model/ai-settings-form-schema'
import { AI_SETTINGS_LIMITS } from '@/features/estimations/model/limits'
import type { AiProvider, AiSettings } from '@/features/estimations/model/types'
import { getErrorMessage } from '@/shared/api/http-client'
import { queryClient } from '@/shared/api/query-client'
import { focusFirstError } from '@/shared/forms/focus-first-error'
import { applyServerErrors } from '@/shared/forms/server-errors'
import { formSubmitHandler } from '@/shared/forms/submit'
import { ErrorState, LoadingState } from '@/shared/ui/states'
import { cn } from '@/lib/utils'
import { queryKeys } from '@/shared/api/query-keys'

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
  const settingsQuery = useQuery({ queryKey: queryKeys.aiSettings, queryFn: getAiSettingsRequest })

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
      {settingsQuery.error ? <ErrorState message={getErrorMessage(settingsQuery.error)} /> : null}
      {settingsQuery.data ? <AiSettingsForm settings={settingsQuery.data} /> : null}
    </div>
  )
}

function AiSettingsForm({ settings }: { settings: AiSettings }) {
  const formId = useId()
  const [saved, setSaved] = useState(false)
  const [serverMessage, setServerMessage] = useState<string>()
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null)
  const form = useForm<AiSettingsFormValues>({
    resolver: zodResolver(aiSettingsFormSchema),
    defaultValues: aiSettingsDefaults(settings),
    mode: 'onTouched',
    shouldFocusError: false,
  })
  const [provider, model, baseUrl, apiKey, removeKey] = useWatch({
    control: form.control,
    name: ['provider', 'model', 'baseUrl', 'apiKey', 'removeKey'],
  })

  // La respuesta del servidor no lleva la clave (solo si hay y sus últimos caracteres).
  const save = useMutation({
    mutationFn: updateAiSettingsRequest,
    onSuccess: (next) => queryClient.setQueryData(queryKeys.aiSettings, next),
  })
  const test = useMutation({ mutationFn: testAiSettingsRequest, onSuccess: setTestResult })

  const defaults = provider === 'NONE' ? null : settings.defaults[provider]
  const dirty =
    provider !== settings.provider ||
    model !== (settings.model ?? '') ||
    baseUrl !== (settings.baseUrl ?? '') ||
    apiKey.trim() !== '' ||
    removeKey

  const onSubmit = formSubmitHandler(form, async (values) => {
    setTestResult(null)
    setSaved(false)
    setServerMessage(undefined)
    const key = values.apiKey.trim()
    try {
      const next = await save.mutateAsync({
        provider: values.provider,
        model: values.model.trim() || null,
        baseUrl: values.provider === 'OPENAI_COMPATIBLE' ? values.baseUrl.trim() || null : null,
        ...(key ? { apiKey: key } : values.removeKey ? { apiKey: null } : {}),
      })
      // La clave nunca vuelve al formulario: se deja vacía.
      form.reset(aiSettingsDefaults(next))
      setSaved(true)
    } catch (error) {
      // Si falla, la clave tampoco se queda escrita (antes de pintar los errores).
      form.resetField('apiKey', { defaultValue: '' })
      setServerMessage(applyServerErrors(form, error))
      void focusFirstError(document.getElementById(formId))
    }
  })

  return (
    <Form {...form}>
      <form id={formId} noValidate onSubmit={onSubmit} className="space-y-5">
        <div className="grid gap-2 md:grid-cols-3" role="radiogroup" aria-label="Proveedor de IA">
          {PROVIDERS.map((option) => (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={provider === option.value}
              onClick={() => {
                form.setValue('provider', option.value)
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
              <TextFormField
                name="baseUrl"
                label="URL de la API"
                max={AI_SETTINGS_LIMITS.baseUrl}
                placeholder={settings.defaults.OPENAI_COMPATIBLE.baseUrl}
                inputMode="url"
                description="Vacío = Groq. OpenRouter: https://openrouter.ai/api/v1"
                className="space-y-1.5"
              />
            ) : null}
            <TextFormField
              name="model"
              label="Modelo"
              max={AI_SETTINGS_LIMITS.model}
              placeholder={defaults?.model ?? ''}
              description={`Vacío = ${defaults?.model}. Los modelos gratuitos cambian de nombre a menudo: si deja de funcionar, consulta el nombre actual en la web del proveedor.`}
              className="space-y-1.5"
            />
            <FormField
              control={form.control}
              name="apiKey"
              render={({ field }) => (
                <FormItem className="space-y-1.5">
                  <FormLabel>Clave de API</FormLabel>
                  <FormControl>
                    <Input
                      name={field.name}
                      ref={field.ref}
                      type="password"
                      autoComplete="off"
                      maxLength={AI_SETTINGS_LIMITS.apiKey}
                      value={field.value}
                      onChange={(event) => {
                        field.onChange(event.target.value)
                        form.setValue('removeKey', false)
                      }}
                      onBlur={field.onBlur}
                      placeholder={settings.hasApiKey && !removeKey ? `Guardada (termina en ${settings.apiKeyPreview ?? '····'})` : 'Pega aquí la clave'}
                    />
                  </FormControl>
                  <div className="flex items-start gap-2 empty:hidden">
                    <FormMessage className="min-w-0 flex-1" />
                    <FormCharCount max={AI_SETTINGS_LIMITS.apiKey} className="ml-auto" />
                  </div>
                </FormItem>
              )}
            />
            {settings.hasApiKey ? (
              <label className="flex items-center gap-2 text-xs text-muted-foreground">
                <input
                  type="checkbox"
                  className="h-4 w-4"
                  checked={removeKey}
                  onChange={(event) => {
                    form.setValue('removeKey', event.target.checked)
                    if (event.target.checked) form.setValue('apiKey', '')
                  }}
                />
                Borrar la clave guardada
              </label>
            ) : null}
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
        {serverMessage ? (
          <p role="alert" className="text-sm text-destructive">
            {serverMessage}
          </p>
        ) : null}
        {test.error ? <p className="text-sm text-destructive">{getErrorMessage(test.error)}</p> : null}
        {testResult ? (
          <p className={cn('flex items-start gap-1.5 text-sm', testResult.ok ? 'text-success' : 'text-destructive')}>
            {testResult.ok ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> : <XCircle className="mt-0.5 h-4 w-4 shrink-0" />}
            {testResult.message}
          </p>
        ) : null}
      </form>
    </Form>
  )
}
