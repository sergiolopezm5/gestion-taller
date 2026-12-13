import { z } from 'zod'
import { AI_SETTINGS_LIMITS } from '@/features/estimations/model/limits'
import type { AiSettings } from '@/features/estimations/model/types'
import '@/shared/forms/zod-es'

function isHttpUrl(value: string) {
  try {
    const url = new URL(value)
    return url.protocol === 'http:' || url.protocol === 'https:'
  } catch {
    return false
  }
}

/**
 * Ajustes de IA (`UpdateAiSettingsDto`). La URL solo cuenta con un proveedor compatible con OpenAI
 * y, si se rellena, debe ser válida. `apiKey` es un secreto: nunca se precarga (vacío = no cambiar).
 */
export const aiSettingsFormSchema = z
  .object({
    provider: z.enum(['NONE', 'GEMINI', 'OPENAI_COMPATIBLE']),
    model: z.string().trim().max(AI_SETTINGS_LIMITS.model),
    baseUrl: z.string().trim().max(AI_SETTINGS_LIMITS.baseUrl),
    apiKey: z.string().trim().max(AI_SETTINGS_LIMITS.apiKey),
    removeKey: z.boolean(),
  })
  .superRefine((values, ctx) => {
    if (values.provider === 'OPENAI_COMPATIBLE' && values.baseUrl && !isHttpUrl(values.baseUrl)) {
      ctx.addIssue({ code: 'custom', path: ['baseUrl'], message: 'URL no válida. Empieza por https://' })
    }
  })

export type AiSettingsFormValues = z.infer<typeof aiSettingsFormSchema>

/** Valores iniciales desde lo guardado; la clave siempre vacía. */
export function aiSettingsDefaults(settings: AiSettings): AiSettingsFormValues {
  return {
    provider: settings.provider,
    model: settings.model ?? '',
    baseUrl: settings.baseUrl ?? '',
    apiKey: '',
    removeKey: false,
  }
}
