import { z } from 'zod'
import { DANGER_CONFIRMATION_WORD } from '@/features/maintenance/model/types'
import { SETTINGS_LIMITS as L } from '@/features/settings/model/limits'
import '@/shared/forms/zod-es'

/** Esquema de «Limpieza de datos»: mismas reglas que `PurgeDataDto` más la palabra de confirmación. */
export const cleanupFormSchema = z.object({
  appointments: z.boolean(),
  workOrders: z.boolean(),
  documents: z.boolean(),
  revertStock: z.boolean(),
  resetNumbering: z.boolean(),
  confirmation: z
    .string()
    .max(L.purgeConfirmation)
    .refine(
      (value) => value.trim().toUpperCase() === DANGER_CONFIRMATION_WORD,
      `Escribe ${DANGER_CONFIRMATION_WORD} para confirmar`,
    ),
})

export type CleanupFormValues = z.infer<typeof cleanupFormSchema>

export const cleanupFormDefaults: CleanupFormValues = {
  appointments: false,
  workOrders: false,
  documents: false,
  revertStock: true,
  resetNumbering: false,
  confirmation: '',
}
