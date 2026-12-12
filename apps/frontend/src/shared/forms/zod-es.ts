import { z } from 'zod'

/**
 * Mensajes de zod en español, con el mismo tono que el backend (D-372): sin el nombre del campo
 * («Obligatorio», «Máximo 200 caracteres», «Email no válido»). Se aplica una sola vez, al importar
 * este módulo (lo hace `components/ui/form.tsx`); `z.locales.es()` queda de respaldo para el resto.
 */
z.config(z.locales.es())

function plural(count: number, one: string, many: string) {
  return `${count} ${count === 1 ? one : many}`
}

z.config({
  customError: (issue) => {
    switch (issue.code) {
      case 'invalid_type':
        return issue.input === undefined || issue.input === null ? 'Obligatorio' : 'Valor no válido'
      case 'too_small': {
        const min = Number(issue.minimum)
        if (issue.origin === 'string') return min <= 1 ? 'Obligatorio' : `Mínimo ${plural(min, 'carácter', 'caracteres')}`
        if (issue.origin === 'array') return min <= 1 ? 'Añade al menos uno' : `Añade al menos ${min}`
        return `Mínimo ${min}`
      }
      case 'too_big': {
        const max = Number(issue.maximum)
        if (issue.origin === 'string') return `Máximo ${plural(max, 'carácter', 'caracteres')}`
        if (issue.origin === 'array') return `Máximo ${max} elementos`
        return `Máximo ${max}`
      }
      case 'invalid_format':
        if (issue.format === 'email') return 'Email no válido'
        if (issue.format === 'uuid') return 'Identificador no válido'
        return 'Formato no válido'
      case 'invalid_value':
        return 'Valor no válido'
      default:
        return undefined
    }
  },
})
