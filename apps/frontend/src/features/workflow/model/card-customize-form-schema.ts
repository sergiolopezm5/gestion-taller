import { z } from 'zod'
import '@/shared/forms/zod-es'

/**
 * «Modificar tarjetas»: no hay campos de texto, así que el esquema es mínimo (D-386, como D-379).
 * Mantiene el patrón: valores en el formulario, envío con `handleSubmit` y error del servidor al banner.
 */
export const cardCustomizeFormSchema = z.object({
  mode: z.enum(['STANDARD', 'CONDENSED']),
  visibleFields: z.array(z.string()).min(1, 'Elige al menos un campo'),
  fieldOrder: z.array(z.string()),
})

export type CardCustomizeFormValues = z.infer<typeof cardCustomizeFormSchema>
