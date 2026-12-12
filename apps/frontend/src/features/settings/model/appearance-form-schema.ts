import { z } from 'zod'
import { normalizeHexColor } from '@/features/settings/lib/appearance-theme'
import '@/shared/forms/zod-es'

const hexColor = z
  .string()
  .refine((value) => normalizeHexColor(value) !== null, 'Introduce un color HEX válido, por ejemplo #2575FF.')

/** Esquema de «Apariencia»: colores `#RRGGBB`, como `UpdateTenantSettingsDto`. */
export const appearanceFormSchema = z.object({
  brandColor: hexColor,
  ctaColor: hexColor,
})

export type AppearanceFormValues = z.infer<typeof appearanceFormSchema>
