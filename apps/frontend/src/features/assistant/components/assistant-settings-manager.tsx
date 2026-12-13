import { useId, useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm, useWatch } from 'react-hook-form'
import { CheckCircle2, ShieldCheck, XCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Form,
  FormCharCount,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
  TextFormField,
} from '@/components/ui/form'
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
import { ASSISTANT_LIMITS } from '@/features/assistant/model/limits'
import {
  ASSISTANT_SERVER_FIELDS,
  assistantSettingsDefaults,
  assistantSettingsFormSchema,
  type AssistantSettingsFormValues,
} from '@/features/assistant/model/assistant-settings-form-schema'
import type { AssistantSettings, SttProvider } from '@/features/assistant/model/types'
import { getErrorMessage } from '@/shared/api/http-client'
import { cn } from '@/lib/utils'
import { focusFirstError } from '@/shared/forms/focus-first-error'
import { applyServerErrors } from '@/shared/forms/server-errors'
import { formSubmitHandler } from '@/shared/forms/submit'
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
  const enabledId = useId()
  const formId = useId()
  const [saved, setSaved] = useState(false)
  const [serverMessage, setServerMessage] = useState<string>()
  const save = useUpdateAssistantSettings()
  const test = useTestAssistantSettings()
  const form = useForm<AssistantSettingsFormValues>({
    resolver: zodResolver(assistantSettingsFormSchema),
    defaultValues: assistantSettingsDefaults(settings),
    mode: 'onTouched',
    shouldFocusError: false,
  })
  const [enabled, providerValue, model, apiKey, removeKey] = useWatch({
    control: form.control,
    name: ['enabled', 'provider', 'model', 'apiKey', 'removeKey'],
  })

  const provider = (providerValue || null) as SttProvider | null
  const shown = provider ?? effective
  const usesCloud = settings.voiceAiAllowed && shown !== null && shown !== 'BROWSER'
  const dirty =
    enabled !== settings.enabled ||
    provider !== settings.sttProvider ||
    model !== (settings.sttModel ?? '') ||
    apiKey.trim() !== '' ||
    removeKey

  const onSubmit = formSubmitHandler(form, async (values) => {
    setSaved(false)
    setServerMessage(undefined)
    test.reset()
    const key = values.apiKey.trim()
    try {
      const next = await save.mutateAsync({
        enabled: values.enabled,
        sttProvider: (values.provider || null) as SttProvider | null,
        sttModel: values.model.trim() || null,
        ...(key ? { apiKey: key } : values.removeKey ? { apiKey: null } : {}),
      })
      // La clave nunca vuelve al formulario: se deja vacía.
      form.reset(assistantSettingsDefaults(next))
      setSaved(true)
    } catch (error) {
      // Si falla, la clave tampoco se queda escrita (antes de pintar los errores).
      form.resetField('apiKey', { defaultValue: '' })
      setServerMessage(applyServerErrors(form, error, ASSISTANT_SERVER_FIELDS))
      void focusFirstError(document.getElementById(formId))
    }
  })

  const keyDisplayed = settings.hasApiKey && !removeKey

  return (
    <Form {...form}>
      <form id={formId} noValidate onSubmit={onSubmit} className="max-w-2xl space-y-5">
        <div className="flex items-start justify-between gap-4 rounded-surface border bg-card p-4">
          <div className="space-y-1">
            <Label htmlFor={enabledId} className="text-sm">
              Asistente activado
            </Label>
            <p className="text-sm text-muted-foreground">Si lo desactivas, el botón del micrófono desaparece para todos.</p>
          </div>
          <FormField
            control={form.control}
            name="enabled"
            render={({ field }) => <Switch id={enabledId} checked={field.value} onCheckedChange={field.onChange} />}
          />
        </div>

        <FormField
          control={form.control}
          name="provider"
          render={({ field }) => (
            <FormItem className="space-y-1.5">
              <FormLabel>Voz a texto</FormLabel>
              <FormControl>
                <Select name={field.name} ref={field.ref} value={field.value} onChange={field.onChange} onBlur={field.onBlur}>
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
              </FormControl>
              {!settings.voiceAiAllowed ? (
                <FormDescription>
                  Tu plan usa el dictado del navegador. La voz a texto en la nube y las acciones con IA no están incluidas.
                </FormDescription>
              ) : null}
            </FormItem>
          )}
        />

        {usesCloud ? (
          <div className="space-y-4">
            <TextFormField
              name="model"
              label="Modelo"
              max={ASSISTANT_LIMITS.MAX_MODEL_LENGTH}
              placeholder={(shown && DEFAULT_MODELS[shown]) || ''}
              description={`Vacío = ${shown ? DEFAULT_MODELS[shown] : ''}. Los nombres de modelo cambian a menudo: si deja de funcionar, consulta el actual en la web del proveedor.`}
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
                      autoComplete="new-password"
                      maxLength={ASSISTANT_LIMITS.MAX_API_KEY_LENGTH}
                      value={field.value}
                      onChange={(event) => {
                        field.onChange(event.target.value)
                        form.setValue('removeKey', false)
                      }}
                      onBlur={field.onBlur}
                      placeholder={keyDisplayed ? `Guardada: …${settings.apiKeyPreview ?? ''}` : 'Pega aquí la clave'}
                    />
                  </FormControl>
                  <FormDescription>
                    Si la dejas vacía y la estimación con IA usa el mismo servicio, se aprovecha esa clave.
                  </FormDescription>
                  <div className="flex items-start gap-2 empty:hidden">
                    <FormMessage className="min-w-0 flex-1" />
                    <FormCharCount max={ASSISTANT_LIMITS.MAX_API_KEY_LENGTH} className="ml-auto" />
                  </div>
                </FormItem>
              )}
            />
            {settings.hasApiKey ? (
              <Button
                type="button"
                variant={removeKey ? 'secondary' : 'outline'}
                size="sm"
                onClick={() => {
                  form.setValue('removeKey', !removeKey)
                  form.setValue('apiKey', '')
                }}
              >
                {removeKey ? 'Conservar la clave guardada' : 'Borrar la clave guardada'}
              </Button>
            ) : null}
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
        {serverMessage ? (
          <p role="alert" className="text-sm text-destructive">
            {serverMessage}
          </p>
        ) : null}
        {test.error ? <p className="text-sm text-destructive">{getErrorMessage(test.error)}</p> : null}
        {test.data ? (
          <p className={cn('flex items-start gap-1.5 text-sm', test.data.ok ? 'text-success' : 'text-destructive')}>
            {test.data.ok ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> : <XCircle className="mt-0.5 h-4 w-4 shrink-0" />}
            {test.data.message}
          </p>
        ) : null}
      </form>
    </Form>
  )
}
