import { z } from 'zod'
import '@/shared/forms/zod-es'

/** Conversión de una solicitud en pedidos: proveedor por línea pendiente; vacío = «Sin proveedor» (el backend crea el pedido sin proveedor). */
export const convertRequestFormSchema = z.object({
  lines: z.array(
    z.object({
      purchaseRequestLineId: z.string(),
      supplierId: z.string(),
    }),
  ),
})

export type ConvertRequestFormValues = z.infer<typeof convertRequestFormSchema>
