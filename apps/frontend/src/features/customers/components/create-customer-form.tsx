import { useEffect, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm, useWatch } from 'react-hook-form'
import { Button } from '@/components/ui/button'
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage, TextFormField } from '@/components/ui/form'
import { Select } from '@/components/ui/select'
import { createCustomerRequest, updateCustomerRequest } from '@/features/customers/api/customers-api'
import { CUSTOMER_LIMITS as L } from '@/features/customers/model/limits'
import {
  customerFormDefaults,
  customerFormPayload,
  customerFormSchema,
  type CustomerFormValues,
} from '@/features/customers/model/customer-schema'
import type { Customer } from '@/features/customers/model/types'
import { queryKeys } from '@/shared/api/query-keys'
import { applyServerErrors } from '@/shared/forms/server-errors'
import { focusFirstError } from '@/shared/forms/focus-first-error'
import { formSubmitHandler } from '@/shared/forms/submit'

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <p className="col-span-full text-xs font-semibold uppercase tracking-wider text-muted-foreground">
      {children}
    </p>
  )
}

export function CreateCustomerForm({
  formId = 'create-customer-form',
  hideSubmitButton = false,
  initialData,
  initialName,
  initialPhone,
  onSuccess,
  onSubmittingChange,
  onErrorMessageChange,
}: {
  formId?: string
  hideSubmitButton?: boolean
  initialData?: Customer
  initialName?: string
  /** Teléfono sugerido en un alta rápida (p. ej. el de contacto de la cita). */
  initialPhone?: string
  onSuccess?: (customer?: Customer) => void
  onSubmittingChange?: (isSubmitting: boolean) => void
  /** Error del servidor que no cae en ningún campo (banner del modal); `undefined` lo limpia. */
  onErrorMessageChange?: (message?: string) => void
}) {
  const queryClient = useQueryClient()
  const isEditMode = !!initialData
  const [serverMessage, setServerMessage] = useState<string>()

  const form = useForm<CustomerFormValues>({
    resolver: zodResolver(customerFormSchema),
    defaultValues: customerFormDefaults(initialData, initialName, initialPhone),
    mode: 'onTouched',
    shouldFocusError: false,
  })
  const customerType = useWatch({ control: form.control, name: 'customerType' })

  useEffect(() => {
    // Quick-create can receive a new suggested name while the modal stays mounted.
    if (!isEditMode) form.setValue('name', initialName ?? '')
  }, [form, initialName, isEditMode])

  useEffect(() => {
    if (!isEditMode && initialPhone !== undefined) form.setValue('phone', initialPhone)
  }, [form, initialPhone, isEditMode])

  const createMutation = useMutation({
    mutationFn: createCustomerRequest,
    onSuccess: async (result) => {
      await queryClient.invalidateQueries({ queryKey: ['customers'] })
      onSuccess?.(result)
    },
  })

  const updateMutation = useMutation({
    mutationFn: (payload: Parameters<typeof updateCustomerRequest>[1]) =>
      updateCustomerRequest(initialData!.id, payload),
    onSuccess: async (result) => {
      await queryClient.invalidateQueries({ queryKey: ['customers'] })
      if (initialData) {
        await queryClient.invalidateQueries({
          queryKey: queryKeys.customerDetail(initialData.id),
        })
      }
      onSuccess?.(result)
    },
  })

  const mutation = isEditMode ? updateMutation : createMutation

  useEffect(() => {
    onSubmittingChange?.(mutation.isPending)
  }, [mutation.isPending, onSubmittingChange])

  const showServerMessage = (message?: string) => {
    setServerMessage(message)
    onErrorMessageChange?.(message)
  }

  const submit = formSubmitHandler(form, async (values) => {
    showServerMessage(undefined)
    const payload = customerFormPayload(values)
    try {
      if (isEditMode) await updateMutation.mutateAsync(payload)
      else await createMutation.mutateAsync(payload)
    } catch (error) {
      showServerMessage(applyServerErrors(form, error))
      void focusFirstError(document.getElementById(formId))
    }
  })

  return (
    <Form {...form}>
      <form id={formId} noValidate className="grid gap-3 md:grid-cols-2" onSubmit={submit}>
        <SectionTitle>Identificación</SectionTitle>

        <FormField
          name="customerType"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Tipo de cliente</FormLabel>
              <FormControl>
                <Select {...field}>
                  <option value="INDIVIDUAL">Particular</option>
                  <option value="COMPANY">Empresa</option>
                </Select>
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <TextFormField
          name="name"
          label="Nombre / Razón social"
          required
          max={L.name}
          placeholder={customerType === 'COMPANY' ? 'Razón social' : 'Nombre completo'}
        />

        {customerType === 'COMPANY' ? (
          <TextFormField
            name="companyName"
            label="Nombre de contacto"
            max={L.companyName}
            placeholder="Persona de contacto en la empresa"
            className="md:col-span-2"
          />
        ) : null}

        <TextFormField name="nif" label="NIF / CIF / NIE" max={L.nif} placeholder="12345678A" />

        <SectionTitle>Contacto</SectionTitle>

        <TextFormField name="phone" label="Teléfono" max={L.phone} placeholder="600 000 000" inputMode="tel" />
        <TextFormField
          name="phone2"
          label="Teléfono 2"
          max={L.phone2}
          placeholder="Teléfono alternativo"
          inputMode="tel"
        />
        <TextFormField
          name="email"
          label="Email"
          type="email"
          max={L.email}
          placeholder="cliente@ejemplo.com"
          className="md:col-span-2"
        />

        <SectionTitle>Dirección</SectionTitle>

        <TextFormField
          name="address"
          label="Dirección"
          max={L.address}
          placeholder="Calle, número, piso..."
          className="md:col-span-2"
        />
        <TextFormField name="city" label="Ciudad" max={L.city} placeholder="Ciudad" />
        <TextFormField name="province" label="Provincia" max={L.province} placeholder="Provincia" />
        <TextFormField name="postalCode" label="Código postal" max={L.postalCode} placeholder="28001" />
        <TextFormField name="country" label="País" max={L.country} placeholder="España" />

        <SectionTitle>Notas internas</SectionTitle>

        <TextFormField
          name="notes"
          label="Observaciones"
          multiline
          rows={3}
          max={L.notes}
          placeholder="Notas internas sobre el cliente..."
          inputClassName="resize-none"
          className="md:col-span-2"
        />

        {!hideSubmitButton ? (
          <Button type="submit" disabled={mutation.isPending} className="md:col-span-2">
            {mutation.isPending ? 'Guardando...' : isEditMode ? 'Guardar cambios' : 'Crear cliente'}
          </Button>
        ) : null}

        {!hideSubmitButton && serverMessage ? (
          <p role="alert" className="text-sm text-destructive md:col-span-2">
            {serverMessage}
          </p>
        ) : null}
      </form>
    </Form>
  )
}
