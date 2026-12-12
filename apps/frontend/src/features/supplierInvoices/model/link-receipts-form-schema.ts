import { z } from 'zod'
import '@/shared/forms/zod-es'

/** Vincular albaranes a una factura: `LinkSupplierInvoiceReceiptsDto` pide al menos uno. */
export const linkReceiptsFormSchema = z.object({
  goodsReceiptIds: z.array(z.string()).min(1, 'Selecciona al menos un albarán'),
})

export type LinkReceiptsFormValues = z.infer<typeof linkReceiptsFormSchema>
