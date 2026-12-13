import { z } from 'zod'
import { SETTINGS_LIMITS as L } from '@/features/settings/model/limits'
import '@/shared/forms/zod-es'

/** Nombre corto de la app (`UpdateBrandingDto`): hasta 12 caracteres; vacío lo quita. */
export const shortNameFormSchema = z.object({
  shortName: z.string().refine((value) => Array.from(value.trim()).length <= L.shortName, `Máximo ${L.shortName} caracteres`),
})

export type ShortNameFormValues = z.infer<typeof shortNameFormSchema>
