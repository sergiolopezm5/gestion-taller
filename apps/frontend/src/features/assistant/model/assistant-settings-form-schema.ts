import { z } from 'zod'
import { ASSISTANT_LIMITS } from '@/features/assistant/model/limits'
import type { AssistantSettings } from '@/features/assistant/model/types'
import '@/shared/forms/zod-es'

/**
 * Ajustes del asistente de voz. Mismas reglas que `UpdateAssistantSettingsDto`.
 * `provider` vacío = automático. `apiKey` es un secreto: nunca se precarga (vacío = no cambiar).
 */
export const assistantSettingsFormSchema = z.object({
  enabled: z.boolean(),
  provider: z.string(),
  model: z.string().trim().max(ASSISTANT_LIMITS.MAX_MODEL_LENGTH),
  apiKey: z.string().trim().max(ASSISTANT_LIMITS.MAX_API_KEY_LENGTH),
  removeKey: z.boolean(),
})

export type AssistantSettingsFormValues = z.infer<typeof assistantSettingsFormSchema>

/** Valores iniciales desde lo guardado; la clave siempre vacía. */
export function assistantSettingsDefaults(settings: AssistantSettings): AssistantSettingsFormValues {
  return {
    enabled: settings.enabled,
    provider: settings.sttProvider ?? '',
    model: settings.sttModel ?? '',
    apiKey: '',
    removeKey: false,
  }
}

/** Rutas del DTO → campos del formulario; lo desconocido (`undefined`) conserva su ruta. */
export const ASSISTANT_SERVER_FIELDS: Record<string, string | null> = {
  sttProvider: 'provider',
  sttModel: 'model',
  apiKey: 'apiKey',
  enabled: 'enabled',
}
