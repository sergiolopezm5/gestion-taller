import { z } from 'zod'
import '@/shared/forms/zod-es'

type IntOptions = { min?: number; max?: number; required?: boolean }

/**
 * Número entero escrito en un `<input>`: el formulario guarda el texto y el esquema lo valida
 * (vacío vale salvo `required`). Quien envía convierte con `Number(valor)`.
 */
export function intString({ min, max, required }: IntOptions = {}) {
  return z.string().superRefine((raw, ctx) => {
    const value = raw.trim()
    if (value === '') {
      if (required) ctx.addIssue({ code: 'custom', message: 'Obligatorio' })
      return
    }
    if (!/^-?\d+$/.test(value)) {
      ctx.addIssue({ code: 'custom', message: 'Introduce un número entero' })
      return
    }
    const number = Number(value)
    if (min !== undefined && number < min) ctx.addIssue({ code: 'custom', message: `Mínimo ${min}` })
    else if (max !== undefined && number > max) ctx.addIssue({ code: 'custom', message: `Máximo ${max}` })
  })
}
