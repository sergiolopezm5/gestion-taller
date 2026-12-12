import { z } from 'zod'
import '@/shared/forms/zod-es'

/** Mismo patrón que `DECIMAL_INPUT_REGEX` de los DTO del backend (importes y porcentajes). */
export const DECIMAL_INPUT_REGEX = /^-?\d+(\.\d+)?$/

type DecimalOptions = { min?: number; max?: number }

/**
 * Importe o porcentaje escrito en un `<input type="number">`: el formulario guarda el texto y el
 * esquema lo valida (vacío vale). Quien envía manda el texto tal cual, como espera el DTO.
 */
export function decimalString({ min, max }: DecimalOptions = {}) {
  return z.string().superRefine((raw, ctx) => {
    const value = raw.trim()
    if (value === '') return
    if (!DECIMAL_INPUT_REGEX.test(value)) {
      ctx.addIssue({ code: 'custom', message: 'Introduce un número válido' })
      return
    }
    const number = Number(value)
    if (min !== undefined && number < min) ctx.addIssue({ code: 'custom', message: `Mínimo ${min}` })
    else if (max !== undefined && number > max) ctx.addIssue({ code: 'custom', message: `Máximo ${max}` })
  })
}
