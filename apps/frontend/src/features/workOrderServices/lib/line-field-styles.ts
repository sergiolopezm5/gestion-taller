import { numberInputNoSpinnerClassName } from '@/shared/lib/input-styles'

/** Estilos de los campos en línea de las tablas de M.O. y material (solo tokens). */
export const textCellClassName =
  'min-h-8 w-full rounded-md border border-transparent bg-transparent px-2 py-1 text-sm leading-tight whitespace-normal break-words hover:border-border focus:border-primary focus:bg-card focus:outline-none'

export const numericInputClassName = `h-8 w-full rounded-md border border-transparent bg-transparent px-1 text-right text-xs hover:border-border focus:border-primary focus:bg-card focus:outline-none ${numberInputNoSpinnerClassName}`

export function parseTags(value: string) {
  return value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
    .filter((tag, index, list) => list.indexOf(tag) === index)
}

export function newDraftId(prefix: string) {
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`
}

/** Pasa un campo vacío a `null` y lo demás tal cual. */
export function emptyToNull(value: string) {
  return value === '' ? null : value
}
