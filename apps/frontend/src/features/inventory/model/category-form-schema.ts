import { z } from 'zod'
import { INVENTORY_LIMITS } from '@/features/inventory/model/limits'
import '@/shared/forms/zod-es'

/** Nombre de categoría o subcategoría (mismas reglas que `CreateInventoryCategoryDto`). */
export const categoryNameSchema = z.object({
  name: z.string().trim().min(1, 'Obligatorio').max(INVENTORY_LIMITS.categoryName),
})

export type CategoryNameValues = z.infer<typeof categoryNameSchema>
