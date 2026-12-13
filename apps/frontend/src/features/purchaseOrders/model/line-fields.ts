import { DECIMAL_INPUT_REGEX, decimalString } from '@/shared/forms/decimal-fields'

/** Cantidad de una línea de compra: obligatoria y mayor que 0 (el servidor la exige igual). */
export function requiredQuantity() {
  return decimalString().superRefine((raw, ctx) => {
    const value = raw.trim()
    if (value === '') ctx.addIssue({ code: 'custom', message: 'Obligatorio' })
    else if (DECIMAL_INPUT_REGEX.test(value) && Number(value) <= 0) {
      ctx.addIssue({ code: 'custom', message: 'Debe ser mayor que 0' })
    }
  })
}

/** Importe obligatorio y no negativo (precio unitario del albarán). */
export function requiredAmount() {
  return decimalString({ min: 0 }).superRefine((raw, ctx) => {
    if (raw.trim() === '') ctx.addIssue({ code: 'custom', message: 'Obligatorio' })
  })
}

/** Errores de una fila por campo, en la forma que leen los editores de líneas controlados. */
export type LineFieldErrors<K extends string> = Partial<Record<K, string>>

/** Lee los mensajes de `formState.errors.lines[i]` (de zod o del servidor) para las claves dadas. */
export function readLineErrors<K extends string>(rowError: unknown, keys: readonly K[]): LineFieldErrors<K> {
  const row = (rowError ?? {}) as Record<string, { message?: string } | undefined>
  const result: LineFieldErrors<K> = {}
  for (const key of keys) {
    const message = row[key]?.message
    if (message) result[key] = message
  }
  return result
}

/** Valor de la columna `id` de una fila de la tabla de líneas controlada (`line-<índice>`). */
export function lineRowId(index: number) {
  return `line-${index}`
}

/** Índice de la fila a partir de su id, o -1. */
export function lineIndexFromRowId(id: string) {
  const index = Number(id.replace('line-', ''))
  return Number.isInteger(index) && index >= 0 ? index : -1
}

/** Atributos de accesibilidad del control de una celda: marcado como inválido y enlazado a su mensaje. */
export function lineCellA11y(errorId: string, message?: string) {
  return message ? ({ 'aria-invalid': true, 'aria-describedby': errorId } as const) : {}
}
