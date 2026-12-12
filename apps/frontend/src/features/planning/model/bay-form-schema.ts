import { z } from 'zod'
import { BAY_LIMITS } from '@/features/planning/model/limits'
import '@/shared/forms/zod-es'

/** Alta de un elevador o puesto (`CreateBayDto`). */
export const bayFormSchema = z.object({
  name: z.string().trim().min(1, 'Obligatorio').max(BAY_LIMITS.name),
  type: z.enum(['LIFT', 'PIT', 'BOX', 'OTHER']),
})

export type BayFormValues = z.infer<typeof bayFormSchema>
