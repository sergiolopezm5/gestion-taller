import { createContext, useContext } from 'react'
import { useFormContext, useFormState } from 'react-hook-form'

export const FormFieldContext = createContext<{ name: string } | null>(null)
/** Partes opcionales del campo que existen de verdad: solo esas entran en `aria-describedby`. */
export type FormItemPart = 'description' | 'count'
export const FormItemContext = createContext<{
  id: string
  parts: ReadonlySet<FormItemPart>
  registerPart: (part: FormItemPart) => () => void
} | null>(null)

/**
 * Estado del campo actual (dentro de `FormField` + `FormItem`): ids enlazados para la etiqueta,
 * la descripción, el mensaje y el contador, y su error. Vive aparte de `form.tsx` para que ese
 * fichero solo exporte componentes.
 */
export function useFormField() {
  const field = useContext(FormFieldContext)
  const item = useContext(FormItemContext)
  const { getFieldState } = useFormContext()
  const formState = useFormState({ name: field?.name })
  if (!field || !item) throw new Error('useFormField debe usarse dentro de <FormField> y <FormItem>.')

  const state = getFieldState(field.name, formState)
  return {
    name: field.name,
    id: item.id,
    formItemId: `${item.id}-field`,
    formDescriptionId: `${item.id}-description`,
    formMessageId: `${item.id}-message`,
    formCountId: `${item.id}-count`,
    hasDescription: item.parts.has('description'),
    hasCount: item.parts.has('count'),
    registerPart: item.registerPart,
    ...state,
  }
}
