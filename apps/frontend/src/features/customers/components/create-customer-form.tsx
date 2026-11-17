import { useEffect, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { createCustomerRequest, updateCustomerRequest } from '@/features/customers/api/customers-api'
import type { Customer, CustomerType } from '@/features/customers/model/types'
import { queryKeys } from '@/shared/api/query-keys'

function FormField({
  label,
  children,
  className,
}: {
  label: string
  children: React.ReactNode
  className?: string
}) {
  return (
    <div className={`space-y-1 ${className ?? ''}`}>
      <label className="text-[13px] font-medium">{label}</label>
      {children}
    </div>
  )
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <p className="col-span-full text-xs font-semibold uppercase tracking-wider text-muted-foreground">
      {children}
    </p>
  )
}

const INPUT_CLS = 'min-h-11 w-full rounded-control border bg-background px-3 py-2 text-base focus-visible:outline-none focus-visible:shadow-focus lg:min-h-[30px] lg:text-sm'

export function CreateCustomerForm({
  formId = 'create-customer-form',
  hideSubmitButton = false,
  initialData,
  initialName,
  onSuccess,
  onSubmittingChange,
  onErrorMessageChange,
}: {
  formId?: string
  hideSubmitButton?: boolean
  initialData?: Customer
  initialName?: string
  onSuccess?: (customer?: Customer) => void
  onSubmittingChange?: (isSubmitting: boolean) => void
  onErrorMessageChange?: (message?: string) => void
}) {
  const queryClient = useQueryClient()
  const isEditMode = !!initialData

  const [customerType, setCustomerType] = useState<CustomerType>(
    initialData?.customerType ?? 'INDIVIDUAL',
  )
  const [name, setName] = useState(initialData?.name ?? initialName ?? '')
  const [companyName, setCompanyName] = useState(initialData?.companyName ?? '')
  const [nif, setNif] = useState(initialData?.nif ?? '')
  const [phone, setPhone] = useState(initialData?.phone ?? '')
  const [phone2, setPhone2] = useState(initialData?.phone2 ?? '')
  const [email, setEmail] = useState(initialData?.email ?? '')
  const [address, setAddress] = useState(initialData?.address ?? '')
  const [city, setCity] = useState(initialData?.city ?? '')
  const [province, setProvince] = useState(initialData?.province ?? '')
  const [postalCode, setPostalCode] = useState(initialData?.postalCode ?? '')
  const [country, setCountry] = useState(initialData?.country ?? 'España')
  const [notes, setNotes] = useState(initialData?.notes ?? '')

  useEffect(() => {
    // Quick-create can receive a new suggested name while the modal stays mounted.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (!isEditMode) setName(initialName ?? '')
  }, [initialName, isEditMode])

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

  useEffect(() => {
    onErrorMessageChange?.(mutation.error?.message)
  }, [mutation.error, onErrorMessageChange])

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault()
    const payload = {
      name,
      customerType,
      companyName: companyName || undefined,
      nif: nif || undefined,
      phone: phone || undefined,
      phone2: phone2 || undefined,
      email: email || undefined,
      address: address || undefined,
      city: city || undefined,
      province: province || undefined,
      postalCode: postalCode || undefined,
      country: country || undefined,
      notes: notes || undefined,
    }
    if (isEditMode) {
      updateMutation.mutate(payload)
    } else {
      createMutation.mutate(payload)
    }
  }

  return (
    <form id={formId} className="grid gap-3 md:grid-cols-2" onSubmit={handleSubmit}>
      <SectionTitle>Identificación</SectionTitle>

      <FormField label="Tipo de cliente">
        <select
          value={customerType}
          onChange={(e) => setCustomerType(e.target.value as CustomerType)}
          className={INPUT_CLS}
        >
          <option value="INDIVIDUAL">Particular</option>
          <option value="COMPANY">Empresa</option>
        </select>
      </FormField>

      <FormField label="Nombre / Razón social">
        <input
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={customerType === 'COMPANY' ? 'Razón social' : 'Nombre completo'}
          className={INPUT_CLS}
        />
      </FormField>

      {customerType === 'COMPANY' ? (
        <FormField label="Nombre de contacto" className="md:col-span-2">
          <input
            value={companyName}
            onChange={(e) => setCompanyName(e.target.value)}
            placeholder="Persona de contacto en la empresa"
            className={INPUT_CLS}
          />
        </FormField>
      ) : null}

      <FormField label="NIF / CIF / NIE">
        <input
          value={nif}
          onChange={(e) => setNif(e.target.value)}
          placeholder="12345678A"
          className={INPUT_CLS}
        />
      </FormField>

      <SectionTitle>Contacto</SectionTitle>

      <FormField label="Teléfono">
        <input
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder="600 000 000"
          className={INPUT_CLS}
        />
      </FormField>

      <FormField label="Teléfono 2">
        <input
          value={phone2}
          onChange={(e) => setPhone2(e.target.value)}
          placeholder="Teléfono alternativo"
          className={INPUT_CLS}
        />
      </FormField>

      <FormField label="Email" className="md:col-span-2">
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="cliente@ejemplo.com"
          className={INPUT_CLS}
        />
      </FormField>

      <SectionTitle>Dirección</SectionTitle>

      <FormField label="Dirección" className="md:col-span-2">
        <input
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          placeholder="Calle, número, piso..."
          className={INPUT_CLS}
        />
      </FormField>

      <FormField label="Ciudad">
        <input
          value={city}
          onChange={(e) => setCity(e.target.value)}
          placeholder="Ciudad"
          className={INPUT_CLS}
        />
      </FormField>

      <FormField label="Provincia">
        <input
          value={province}
          onChange={(e) => setProvince(e.target.value)}
          placeholder="Provincia"
          className={INPUT_CLS}
        />
      </FormField>

      <FormField label="Código postal">
        <input
          value={postalCode}
          onChange={(e) => setPostalCode(e.target.value)}
          placeholder="28001"
          className={INPUT_CLS}
        />
      </FormField>

      <FormField label="País">
        <input
          value={country}
          onChange={(e) => setCountry(e.target.value)}
          placeholder="España"
          className={INPUT_CLS}
        />
      </FormField>

      <SectionTitle>Notas internas</SectionTitle>

      <FormField label="Observaciones" className="md:col-span-2">
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Notas internas sobre el cliente..."
          rows={3}
          className={`${INPUT_CLS} resize-none`}
        />
      </FormField>

      {!hideSubmitButton ? (
        <Button type="submit" disabled={mutation.isPending} className="md:col-span-2">
          {mutation.isPending
            ? 'Guardando...'
            : isEditMode
              ? 'Guardar cambios'
              : 'Crear cliente'}
        </Button>
      ) : null}

      {!hideSubmitButton && mutation.error ? (
        <p className="text-sm text-destructive md:col-span-2">{mutation.error.message}</p>
      ) : null}
    </form>
  )
}
