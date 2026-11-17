import { useEffect, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { createSupplierRequest } from '@/features/suppliers/api/suppliers-api'
import type { CreateSupplierDto } from '@/features/suppliers/model/types'
import { queryKeys } from '@/shared/api/query-keys'

type SupplierFormState = {
  name: string
  taxId: string
  phone: string
  email: string
  address: string
  city: string
  postalCode: string
  country: string
  contactName: string
  website: string
  notes: string
}

const emptyForm: SupplierFormState = {
  name: '',
  taxId: '',
  phone: '',
  email: '',
  address: '',
  city: '',
  postalCode: '',
  country: '',
  contactName: '',
  website: '',
  notes: '',
}

export function CreateSupplierForm({
  formId = 'create-supplier-form',
  hideSubmitButton = false,
  onSuccess,
  onSubmittingChange,
  onErrorMessageChange,
  onSubmitDisabledChange,
}: {
  formId?: string
  hideSubmitButton?: boolean
  onSuccess?: () => void
  onSubmittingChange?: (isSubmitting: boolean) => void
  onErrorMessageChange?: (message?: string) => void
  onSubmitDisabledChange?: (disabled: boolean) => void
}) {
  const queryClient = useQueryClient()
  const [form, setForm] = useState<SupplierFormState>(emptyForm)
  const isSubmitDisabled = mutationDisabled(form)

  const mutation = useMutation({
    mutationFn: (payload: CreateSupplierDto) => createSupplierRequest(payload),
    onSuccess: async () => {
      setForm(emptyForm)
      await queryClient.invalidateQueries({ queryKey: queryKeys.suppliers() })
      await queryClient.invalidateQueries({ queryKey: queryKeys.suppliers('all') })
      onSuccess?.()
    },
  })

  useEffect(() => {
    onSubmittingChange?.(mutation.isPending)
  }, [mutation.isPending, onSubmittingChange])

  useEffect(() => {
    onErrorMessageChange?.(mutation.error?.message)
  }, [mutation.error, onErrorMessageChange])

  useEffect(() => {
    onSubmitDisabledChange?.(isSubmitDisabled)
  }, [isSubmitDisabled, onSubmitDisabledChange])

  return (
    <form
      id={formId}
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault()
        mutation.mutate(toPayload(form))
      }}
    >
      <div className="grid gap-3 md:grid-cols-2">
        <Field
          label="Nombre"
          required
          value={form.name}
          onChange={(value) => setForm((prev) => ({ ...prev, name: value }))}
        />
        <Field
          label="NIF"
          required
          value={form.taxId}
          onChange={(value) => setForm((prev) => ({ ...prev, taxId: value }))}
        />
        <Field
          label="Contacto"
          value={form.contactName}
          onChange={(value) => setForm((prev) => ({ ...prev, contactName: value }))}
        />
        <Field
          label="Telefono"
          value={form.phone}
          onChange={(value) => setForm((prev) => ({ ...prev, phone: value }))}
        />
        <Field
          label="Email"
          type="email"
          value={form.email}
          onChange={(value) => setForm((prev) => ({ ...prev, email: value }))}
        />
        <Field
          label="Web"
          type="url"
          value={form.website}
          onChange={(value) => setForm((prev) => ({ ...prev, website: value }))}
        />
        <Field
          label="Direccion"
          value={form.address}
          onChange={(value) => setForm((prev) => ({ ...prev, address: value }))}
        />
        <Field
          label="Ciudad"
          value={form.city}
          onChange={(value) => setForm((prev) => ({ ...prev, city: value }))}
        />
        <Field
          label="Codigo postal"
          value={form.postalCode}
          onChange={(value) => setForm((prev) => ({ ...prev, postalCode: value }))}
        />
        <Field
          label="Pais"
          value={form.country}
          onChange={(value) => setForm((prev) => ({ ...prev, country: value }))}
        />
      </div>

      <div className="space-y-1">
        <label className="text-[13px] font-medium">Notas</label>
        <textarea
          rows={4}
          value={form.notes}
          onChange={(event) => setForm((prev) => ({ ...prev, notes: event.target.value }))}
          className="min-h-20 w-full rounded-control border bg-background px-3 py-2 text-base focus-visible:outline-none focus-visible:shadow-focus lg:text-sm"
        />
      </div>

      {!hideSubmitButton ? (
        <div className="flex items-center justify-end gap-3">
          {mutation.error ? <p className="text-sm text-destructive">{mutation.error.message}</p> : null}
          <Button type="submit" disabled={mutation.isPending || isSubmitDisabled}>
            {mutation.isPending ? 'Guardando...' : 'Crear proveedor'}
          </Button>
        </div>
      ) : null}
    </form>
  )
}

function Field({
  label,
  value,
  onChange,
  type = 'text',
  required = false,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  type?: string
  required?: boolean
}) {
  return (
    <div className="space-y-1">
      <label className="text-[13px] font-medium">
        {label}
        {required ? ' *' : ''}
      </label>
      <input
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        required={required}
        className="min-h-11 w-full rounded-control border bg-background px-3 py-2 text-base focus-visible:outline-none focus-visible:shadow-focus lg:min-h-[30px] lg:text-sm"
      />
    </div>
  )
}

function mutationDisabled(form: SupplierFormState) {
  return !form.name.trim() || !form.taxId.trim()
}

function toPayload(form: SupplierFormState): CreateSupplierDto {
  return {
    name: form.name.trim(),
    taxId: form.taxId.trim(),
    phone: emptyToUndefined(form.phone),
    email: emptyToUndefined(form.email),
    address: emptyToUndefined(form.address),
    city: emptyToUndefined(form.city),
    postalCode: emptyToUndefined(form.postalCode),
    country: emptyToUndefined(form.country),
    contactName: emptyToUndefined(form.contactName),
    website: emptyToUndefined(form.website),
    notes: emptyToUndefined(form.notes),
  }
}

function emptyToUndefined(value: string) {
  const trimmed = value.trim()
  return trimmed || undefined
}
