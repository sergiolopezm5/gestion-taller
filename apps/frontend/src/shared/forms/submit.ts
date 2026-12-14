import type { FieldValues, SubmitHandler, UseFormReturn } from 'react-hook-form'
import type { FormEvent } from 'react'
import { describeFormErrors, emitFormClientError } from '@/shared/forms/describe-errors'
import { focusFirstError } from '@/shared/forms/focus-first-error'

/**
 * `onSubmit` del `<form>`: valida con RHF y, si falla, lleva el foco al primer error del propio
 * formulario. Captura el `<form>` antes de esperar (React borra `currentTarget` al terminar el evento).
 *
 * Si ningún campo con error se puede enfocar (un valor puesto con `setValue` sin control visible),
 * avisa al modal que lo contiene para que lo diga en su banner; `fieldLabels` nombra esos campos.
 */
export function formSubmitHandler<TFieldValues extends FieldValues, TContext, TTransformed>(
  form: UseFormReturn<TFieldValues, TContext, TTransformed>,
  onValid: SubmitHandler<TTransformed>,
  options: { fieldLabels?: Record<string, string> } = {},
) {
  return (event: FormEvent<HTMLFormElement>) => {
    const root = event.currentTarget
    emitFormClientError(root, undefined)
    // Sin esperar: RHF publica los errores (y React pinta `aria-invalid`) cuando vuelve `onInvalid`.
    return form.handleSubmit(onValid, (errors) => {
      void focusFirstError(root).then((target) => {
        if (!target) emitFormClientError(root, describeFormErrors(errors, options.fieldLabels))
      })
    })(event)
  }
}
