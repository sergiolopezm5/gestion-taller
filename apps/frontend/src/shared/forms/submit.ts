import type { FieldValues, SubmitHandler, UseFormReturn } from 'react-hook-form'
import type { FormEvent } from 'react'
import { focusFirstError } from '@/shared/forms/focus-first-error'

/**
 * `onSubmit` del `<form>`: valida con RHF y, si falla, lleva el foco al primer error del propio
 * formulario. Captura el `<form>` antes de esperar (React borra `currentTarget` al terminar el evento).
 */
export function formSubmitHandler<TFieldValues extends FieldValues, TContext, TTransformed>(
  form: UseFormReturn<TFieldValues, TContext, TTransformed>,
  onValid: SubmitHandler<TTransformed>,
) {
  return (event: FormEvent<HTMLFormElement>) => {
    const root = event.currentTarget
    return form.handleSubmit(onValid, () => {
      void focusFirstError(root)
    })(event)
  }
}
