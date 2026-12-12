import { z } from 'zod'
import '@/shared/forms/zod-es'

/** Destino de las líneas de un servicio que se elimina (`moveLinesTo` del endpoint). */
export const deleteServiceFormSchema = z.object({
  destination: z.enum(['default', 'general'], 'Elige adónde van las líneas'),
})

export type DeleteServiceFormValues = z.infer<typeof deleteServiceFormSchema>

/**
 * Orden de los servicios al reordenar: sin ids repetidos y exactamente los que había al abrir
 * (no se pierde ni se duplica ninguno). `expectedIds` son los servicios no principales.
 */
export function reorderServicesFormSchema(expectedIds: string[]) {
  return z.object({
    order: z.array(z.string()).superRefine((order, ctx) => {
      const unique = new Set(order)
      if (unique.size !== order.length) {
        ctx.addIssue({ code: 'custom', message: 'Hay servicios repetidos en la lista. Cierra el diálogo y vuelve a abrirlo.' })
        return
      }
      const expected = new Set(expectedIds)
      if (order.length !== expected.size || order.some((id) => !expected.has(id))) {
        ctx.addIssue({ code: 'custom', message: 'La lista de servicios ha cambiado. Cierra el diálogo y vuelve a abrirlo.' })
      }
    }),
  })
}

export type ReorderServicesFormValues = { order: string[] }
