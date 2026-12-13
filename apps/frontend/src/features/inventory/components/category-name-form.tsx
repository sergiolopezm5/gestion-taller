import { useId, useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { Button } from '@/components/ui/button'
import { Form, TextFormField } from '@/components/ui/form'
import { categoryNameSchema, type CategoryNameValues } from '@/features/inventory/model/category-form-schema'
import { INVENTORY_LIMITS } from '@/features/inventory/model/limits'
import { focusFirstError } from '@/shared/forms/focus-first-error'
import { applyServerErrors } from '@/shared/forms/server-errors'
import { formSubmitHandler } from '@/shared/forms/submit'

/**
 * Alta rápida de una categoría o subcategoría: un campo de nombre y «Agregar». `onCreate` devuelve
 * la promesa del alta; si falla, el error sale en el campo (o en un aviso si no tiene campo).
 */
export function CategoryNameForm({
  label,
  placeholder,
  disabled,
  onCreate,
}: {
  label: string
  placeholder: string
  disabled?: boolean
  onCreate: (name: string) => Promise<unknown>
}) {
  const formId = useId()
  const [pending, setPending] = useState(false)
  const [banner, setBanner] = useState<string>()
  const form = useForm<CategoryNameValues>({
    resolver: zodResolver(categoryNameSchema),
    defaultValues: { name: '' },
    mode: 'onTouched',
    shouldFocusError: false,
  })

  const submit = formSubmitHandler(form, async (values) => {
    if (pending) return
    setPending(true)
    setBanner(undefined)
    try {
      await onCreate(values.name)
      form.reset({ name: '' })
    } catch (error) {
      setBanner(applyServerErrors(form, error))
      void focusFirstError(document.getElementById(formId))
    } finally {
      setPending(false)
    }
  })

  return (
    <Form {...form}>
      <form id={formId} noValidate className="space-y-2" onSubmit={submit}>
        <div className="flex items-start gap-2">
          <TextFormField
            name="name"
            label={<span className="sr-only">{label}</span>}
            max={INVENTORY_LIMITS.categoryName}
            placeholder={placeholder}
            disabled={disabled}
            className="min-w-0 flex-1"
          />
          <Button type="submit" disabled={disabled || pending}>
            {pending ? 'Guardando...' : 'Agregar'}
          </Button>
        </div>
        {banner ? (
          <p role="alert" className="text-sm text-destructive">
            {banner}
          </p>
        ) : null}
      </form>
    </Form>
  )
}
