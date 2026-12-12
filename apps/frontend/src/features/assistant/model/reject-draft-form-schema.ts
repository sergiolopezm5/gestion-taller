import { z } from 'zod'
import { ASSISTANT_LIMITS } from '@/features/assistant/model/limits'
import '@/shared/forms/zod-es'

/** Motivo (opcional) con el que se rechaza un borrador del asistente: `RejectDraftDto`. */
export const rejectDraftFormSchema = z.object({
  reason: z.string().max(ASSISTANT_LIMITS.MAX_REASON_LENGTH),
})

export type RejectDraftFormValues = z.infer<typeof rejectDraftFormSchema>
