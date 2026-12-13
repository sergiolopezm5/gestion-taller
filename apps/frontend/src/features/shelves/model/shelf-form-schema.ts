import { z } from 'zod'
import { SHELF_LIMITS } from '@/features/shelves/model/limits'
import '@/shared/forms/zod-es'

/** Código de una estantería (mismas reglas que `CreateShelfDto`). */
export const shelfFormSchema = z.object({
  code: z.string().trim().min(1, 'Obligatorio').max(SHELF_LIMITS.code),
})

export type ShelfFormValues = z.infer<typeof shelfFormSchema>
