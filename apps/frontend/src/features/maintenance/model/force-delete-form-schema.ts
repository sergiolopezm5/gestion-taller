import { z } from 'zod'
import { DANGER_CONFIRMATION_WORD } from '@/features/maintenance/model/types'
import '@/shared/forms/zod-es'

/**
 * Borrado forzado de una OT. La palabra de confirmación solo se valida en el cliente (no viaja al
 * servidor): sin distinguir mayúsculas ni espacios de los extremos.
 */
export const forceDeleteFormSchema = z.object({
  confirmation: z
    .string()
    .refine((value) => value.trim().toUpperCase() === DANGER_CONFIRMATION_WORD, {
      message: `Escribe ${DANGER_CONFIRMATION_WORD} para confirmar`,
    }),
  documentsChoice: z.enum(['delete', 'keep']),
})

export type ForceDeleteFormValues = z.infer<typeof forceDeleteFormSchema>
