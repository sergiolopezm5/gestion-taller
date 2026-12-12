import { z } from 'zod'
import { INVENTORY_LIMITS } from '@/features/inventory/model/limits'
import type { InventoryItem } from '@/features/inventory/model/types'
import { DECIMAL_INPUT_REGEX, decimalString } from '@/shared/forms/decimal-fields'
import '@/shared/forms/zod-es'

/** Stock actual del artículo: `onHand` (real) o, en su defecto, `quantity`. */
export function currentStockOf(item: Pick<InventoryItem, 'onHand' | 'quantity'>) {
  return Number(item.onHand ?? item.quantity ?? 0)
}

/** Diferencia entre el total nuevo y el actual, sin ruido de coma flotante (3 decimales como el stock). */
export function stockDelta(total: number, current: number) {
  return Math.round((total - current) * 1000) / 1000
}

/**
 * Esquema del ajuste de stock: el usuario escribe el total nuevo (≥ 0) y el delta sale de restarle
 * el actual. Mismas reglas que `AdjustInventoryDto` más «sin cambios» si el total no varía.
 */
export function adjustStockFormSchema(current: number) {
  return z.object({
    total: decimalString({ min: 0 }).superRefine((raw, ctx) => {
      const value = raw.trim()
      if (value === '') {
        ctx.addIssue({ code: 'custom', message: 'Indica el total nuevo' })
        return
      }
      if (!DECIMAL_INPUT_REGEX.test(value) || Number(value) < 0) return
      if (stockDelta(Number(value), current) === 0) {
        ctx.addIssue({ code: 'custom', message: 'Sin cambios: indica un total distinto del actual' })
      }
    }),
    note: z.string().max(INVENTORY_LIMITS.adjustNote),
  })
}

export type AdjustStockFormValues = z.infer<ReturnType<typeof adjustStockFormSchema>>

export function adjustStockPayload(values: AdjustStockFormValues, current: number) {
  return {
    delta: stockDelta(Number(values.total), current),
    note: values.note.trim() || undefined,
  }
}
