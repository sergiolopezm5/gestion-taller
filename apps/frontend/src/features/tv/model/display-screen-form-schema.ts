import { z } from 'zod'
import { DISPLAY_SCREEN_LIMITS } from '@/features/tv/model/limits'
import '@/shared/forms/zod-es'

/** Alta de una pantalla TV (`CreateDisplayScreenDto`): el nombre es opcional en el servidor, solo tiene tope. */
export const displayScreenFormSchema = z.object({
  name: z.string().trim().max(DISPLAY_SCREEN_LIMITS.name),
})

export type DisplayScreenFormValues = z.infer<typeof displayScreenFormSchema>
