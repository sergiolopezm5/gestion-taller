import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import type { Customer } from '@/features/customers/model/types'
import { updateCustomerRequest } from '@/features/customers/api/customers-api'
import { Input } from '@/components/ui/input'
import { EntityPicker } from '@/shared/ui/entity-picker'
import { queryKeys } from '@/shared/api/query-keys'

export function AppointmentCustomerPicker({
  customers,
  customerId,
  temporaryName,
  temporaryPhone,
  onSelectCustomer,
  onTemporaryNameChange,
  onTemporaryPhoneChange,
  onCreateNew,
}: {
  customers: Customer[]
  customerId: string
  temporaryName: string
  temporaryPhone: string
  onSelectCustomer: (id: string | null) => void
  onTemporaryNameChange: (value: string) => void
  onTemporaryPhoneChange: (value: string) => void
  onCreateNew: (search: string) => void
}) {
  const [pendingPhone, setPendingPhone] = useState('')
  const [isPendingPhone, setIsPendingPhone] = useState(false)
  const queryClient = useQueryClient()

  const handleCloseWithSearch = (text: string) => {
    const exactMatch = customers.find((c) => c.name.toLowerCase() === text.toLowerCase())
    if (exactMatch) {
      onSelectCustomer(exactMatch.id)
    } else {
      onSelectCustomer(null)
      onTemporaryNameChange(text)
    }
  }

  const handleSelectMaybePending = (id: string) => {
    const customer = customers.find((c) => c.id === id)
    if (!customer?.phone) {
      setPendingPhone('')
      setIsPendingPhone(true)
      return true
    }
    return false
  }

  const handlePendingClose = async (id: string) => {
    setIsPendingPhone(false)
    const phone = pendingPhone.trim()
    setPendingPhone('')
    if (!phone) return
    try {
      await updateCustomerRequest(id, { phone })
      await queryClient.invalidateQueries({ queryKey: queryKeys.customers() })
    } catch {
      // fallo silencioso si no hay permisos
    }
  }

  const renderPhoneAddon = (search: string) => {
    if (isPendingPhone) {
      return (
        <div className="mt-1.5">
          <Input
            value={pendingPhone}
            maxLength={50}
            onChange={(e) => setPendingPhone(e.target.value)}
            placeholder="Teléfono (opcional)"
            onKeyDown={(e) => e.stopPropagation()}
          />
        </div>
      )
    }
    if (!search.trim()) return null
    const hasExactMatch = customers.some((c) => c.name.toLowerCase() === search.toLowerCase())
    if (hasExactMatch) return null
    return (
      <div className="mt-1.5">
        <Input
          value={temporaryPhone}
          maxLength={50}
          onChange={(e) => onTemporaryPhoneChange(e.target.value)}
          placeholder="Teléfono (opcional)"
          onKeyDown={(e) => e.stopPropagation()}
        />
      </div>
    )
  }

  return (
    <EntityPicker<Customer>
      placeholder="Seleccionar cliente"
      value={customerId || null}
      items={customers}
      getItemId={(customer) => customer.id}
      getItemLabel={(customer) => customer.name}
      getItemSearchText={(customer) =>
        [customer.name, customer.phone ?? '', customer.email ?? ''].join(' ')
      }
      renderItem={(customer) => (
        <div className="min-w-0">
          <div className="truncate font-medium">{customer.name}</div>
          <div className="truncate text-xs text-muted-foreground">
            {customer.phone || customer.email || 'Sin teléfono/email'}
          </div>
        </div>
      )}
      onSelect={onSelectCustomer}
      searchPlaceholder="Buscar cliente..."
      // La búsqueda hace de nombre del contacto temporal (`customerContactName @MaxLength(200)`).
      searchMaxLength={200}
      clearOptionLabel="Cliente temporal"
      createLabel="Nuevo cliente"
      onCreateNew={(search) => onCreateNew(search ?? '')}
      autoFocusSearch
      inlineCreate
      displayValue={!customerId && temporaryName ? temporaryName : undefined}
      initialSearch={!customerId && temporaryName ? temporaryName : ''}
      onCloseWithSearch={handleCloseWithSearch}
      onClear={() => {
        setIsPendingPhone(false)
        setPendingPhone('')
        onTemporaryNameChange('')
        onTemporaryPhoneChange('')
      }}
      renderSearchAddon={renderPhoneAddon}
      onSelectMaybePending={handleSelectMaybePending}
      onPendingClose={handlePendingClose}
      maxVisibleItems={4}
    />
  )
}
