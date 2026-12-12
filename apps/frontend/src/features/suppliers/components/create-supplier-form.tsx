import { useEffect, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { Button } from '@/components/ui/button'
import { Form, TextFormField } from '@/components/ui/form'
import { createSupplierRequest } from '@/features/suppliers/api/suppliers-api'
import { SUPPLIER_LIMITS as L } from '@/features/suppliers/model/limits'
import {
  supplierFormDefaults,
  supplierFormPayload,
  supplierFormSchema,
  type SupplierFormValues,
} from '@/features/suppliers/model/supplier-form-schema'
import { queryKeys } from '@/shared/api/query-keys'
import { focusFirstError } from '@/shared/forms/focus-first-error'
import { applyServerErrors } from '@/shared/forms/server-errors'
import { formSubmitHandler } from '@/shared/forms/submit'

export function CreateSupplierForm({
  formId = 'create-supplier-form',
  hideSubmitButton = false,
  onSuccess,
  onSubmittingChange,
  onErrorMessageChange,
  onDirtyChange,
}: {
  formId?: string
  hideSubmitButton?: boolean
  onSuccess?: () => void
  onSubmittingChange?: (isSubmitting: boolean) => void
  /** Error del servidor que no cae en ningún campo (banner del modal); `undefined` lo limpia. */
  onErrorMessageChange?: (message?: string) => void
  /** Si hay cambios sin guardar, para el «¿Descartar cambios?» del modal. */
  onDirtyChange?: (isDirty: boolean) => void
}) {
  const queryClient = useQueryClient()
  const [serverMessage, setServerMessage] = useState<string>()
  const form = useForm<SupplierFormValues>({
    resolver: zodResolver(supplierFormSchema),
    defaultValues: supplierFormDefaults,
    mode: 'onTouched',
    shouldFocusError: false,
  })

  const mutation = useMutation({
    mutationFn: createSupplierRequest,
    onSuccess: async () => {
      form.reset(supplierFormDefaults)
      await queryClient.invalidateQueries({ queryKey: queryKeys.suppliers() })
      await queryClient.invalidateQueries({ queryKey: queryKeys.suppliers('all') })
      onSuccess?.()
    },
  })

  const { isDirty } = form.formState
  useEffect(() => {
    onSubmittingChange?.(mutation.isPending)
  }, [mutation.isPending, onSubmittingChange])
  useEffect(() => {
    onDirtyChange?.(isDirty)
  }, [isDirty, onDirtyChange])

  const showServerMessage = (message?: string) => {
    setServerMessage(message)
    onErrorMessageChange?.(message)
  }

  const submit = formSubmitHandler(form, async (values) => {
    if (mutation.isPending) return
    showServerMessage(undefined)
    try {
      await mutation.mutateAsync(supplierFormPayload(values))
    } catch (error) {
      showServerMessage(applyServerErrors(form, error))
      void focusFirstError(document.getElementById(formId))
    }
  })

  return (
    <Form {...form}>
      <form id={formId} noValidate className="space-y-3" onSubmit={submit}>
        <div className="grid gap-3 md:grid-cols-2">
          <TextFormField name="name" label="Nombre" required max={L.name} autoComplete="organization" />
          <TextFormField name="taxId" label="NIF" required max={L.taxId} />
          <TextFormField name="contactName" label="Contacto" max={L.contactName} />
          <TextFormField name="phone" label="Teléfono" type="tel" inputMode="tel" max={L.phone} />
          <TextFormField name="email" label="Email" type="email" inputMode="email" max={L.email} />
          <TextFormField name="website" label="Web" type="url" inputMode="url" max={L.website} placeholder="https://" />
          <TextFormField name="address" label="Dirección" max={L.address} />
          <TextFormField name="city" label="Ciudad" max={L.city} />
          <TextFormField name="postalCode" label="Código postal" max={L.postalCode} />
          <TextFormField name="country" label="País" max={L.country} />
        </div>

        <TextFormField name="notes" label="Notas" multiline rows={4} max={L.notes} />

        {!hideSubmitButton ? (
          <div className="flex items-center justify-end gap-3">
            {serverMessage ? (
              <p role="alert" className="text-sm text-destructive">
                {serverMessage}
              </p>
            ) : null}
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending ? 'Guardando...' : 'Crear proveedor'}
            </Button>
          </div>
        ) : null}
      </form>
    </Form>
  )
}
