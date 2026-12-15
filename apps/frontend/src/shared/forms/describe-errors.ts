import type { FieldErrors, FieldValues } from 'react-hook-form'

/** Evento DOM con el que un formulario avisa al modal que lo contiene de errores que no se pueden enfocar. */
export const FORM_CLIENT_ERROR_EVENT = 'form-client-error'

export type FormClientErrorDetail = { message?: string }

/** Lanza el aviso (o lo limpia con `undefined`) desde el `<form>`: lo recoge el `ResponsiveModal` que lo envuelve. */
export function emitFormClientError(root: EventTarget, message?: string) {
  root.dispatchEvent(
    new CustomEvent<FormClientErrorDetail>(FORM_CLIENT_ERROR_EVENT, { bubbles: true, detail: { message } }),
  )
}

/** Aplana los errores de react-hook-form a `[ruta, mensaje]`, en el orden en que aparecen. */
export function flattenFieldErrors(errors: FieldErrors<FieldValues>, prefix = ''): Array<[string, string]> {
  const result: Array<[string, string]> = []
  for (const [key, value] of Object.entries(errors)) {
    if (!value || key === 'ref') continue
    const path = prefix ? `${prefix}.${key}` : key
    if (typeof value === 'object' && 'message' in value && typeof value.message === 'string' && value.message) {
      result.push([path, value.message])
      continue
    }
    if (typeof value === 'object') result.push(...flattenFieldErrors(value as FieldErrors<FieldValues>, path))
  }
  return result
}

/**
 * Texto del banner cuando la validación falla en campos que no se pueden enfocar (D-439).
 * `fieldLabels` traduce la ruta del campo a lo que ve el usuario; sin etiqueta va solo el mensaje.
 */
export function describeFormErrors(
  errors: FieldErrors<FieldValues>,
  fieldLabels: Record<string, string> = {},
): string | undefined {
  const entries = flattenFieldErrors(errors)
  if (entries.length === 0) return undefined
  const parts = entries.slice(0, 3).map(([path, message]) => {
    const label = fieldLabels[path]
    return label ? `${label}: ${message.charAt(0).toLowerCase()}${message.slice(1)}` : message
  })
  const more = entries.length > 3 ? ` (y ${entries.length - 3} más)` : ''
  return `No se puede guardar. Revisa: ${parts.join('; ')}${more}.`
}
