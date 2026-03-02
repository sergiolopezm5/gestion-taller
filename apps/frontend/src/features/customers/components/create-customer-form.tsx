import { useEffect, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { createCustomerRequest } from '@/features/customers/api/customers-api'
import type { Customer } from '@/features/customers/model/types'
import { queryKeys } from '@/shared/api/query-keys'

export function CreateCustomerForm({
  formId = 'create-customer-form',
  hideSubmitButton = false,
  initialName,
  onSuccess,
  onSubmittingChange,
  onErrorMessageChange,
}: {
  formId?: string
  hideSubmitButton?: boolean
  initialName?: string
  onSuccess?: (customer?: Customer) => void
  onSubmittingChange?: (isSubmitting: boolean) => void
  onErrorMessageChange?: (message?: string) => void
}) {
  const queryClient = useQueryClient()
  const [name, setName] = useState(initialName ?? '')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')

  const mutation = useMutation({
    mutationFn: createCustomerRequest,
    onSuccess: async (createdCustomer) => {
      setName('')
      setPhone('')
      setEmail('')
      await queryClient.invalidateQueries({ queryKey: queryKeys.customers })
      onSuccess?.(createdCustomer)
    },
  })

  useEffect(() => {
    setName(initialName ?? '')
  }, [initialName])

  useEffect(() => {
    onSubmittingChange?.(mutation.isPending)
  }, [mutation.isPending, onSubmittingChange])

  useEffect(() => {
    onErrorMessageChange?.(mutation.error?.message)
  }, [mutation.error, onErrorMessageChange])

  return (
    <form
      id={formId}
      className="grid gap-3 md:grid-cols-2"
      onSubmit={(event) => {
        event.preventDefault()
        mutation.mutate({ name, phone: phone || undefined, email: email || undefined })
      }}
    >
      <div className="space-y-1">
        <label className="text-sm font-medium">Nombre</label>
        <input
          required
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="Nombre del cliente"
          className="w-full rounded-md border px-3 py-2 text-sm"
        />
      </div>

      <div className="space-y-1">
        <label className="text-sm font-medium">Teléfono</label>
        <input
          value={phone}
          onChange={(event) => setPhone(event.target.value)}
          placeholder="Teléfono"
          className="w-full rounded-md border px-3 py-2 text-sm"
        />
      </div>

      <div className="space-y-1 md:col-span-2">
        <label className="text-sm font-medium">Email</label>
        <input
          type="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder="cliente@taller.com"
          className="w-full rounded-md border px-3 py-2 text-sm"
        />
      </div>

      {!hideSubmitButton ? (
        <Button type="submit" disabled={mutation.isPending} className="md:col-span-2">
          {mutation.isPending ? 'Guardando...' : 'Crear cliente'}
        </Button>
      ) : null}

      {!hideSubmitButton && mutation.error ? (
        <p className="text-sm text-destructive md:col-span-2">{mutation.error.message}</p>
      ) : null}
    </form>
  )
}
