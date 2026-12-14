import { Input } from '@/components/ui/input'
import type { Customer } from '@/features/customers/model/types'
import { WORK_ORDER_LIMITS as L } from '@/features/workOrders/model/limits'
import { EntityPicker } from '@/shared/ui/entity-picker'

export function WorkOrderCustomerPicker({
  customers,
  customerId,
  temporaryName,
  temporaryPhone,
  disabled,
  invalid,
  ariaDescribedBy,
  onSelectCustomer,
  onTemporaryNameChange,
  onTemporaryPhoneChange,
  onTemporaryCommit,
  onCreateNew,
  onOpenChange,
}: {
  customers: Customer[]
  customerId: string | null
  temporaryName: string
  temporaryPhone: string
  disabled?: boolean
  invalid?: boolean
  ariaDescribedBy?: string
  onSelectCustomer: (id: string | null) => void
  onTemporaryNameChange: (value: string) => void
  onTemporaryPhoneChange: (value: string) => void
  onTemporaryCommit?: (name: string, phone: string) => void
  onCreateNew: (search: string) => void
  onOpenChange?: (open: boolean) => void
}) {
  const handleCloseWithSearch = (text: string) => {
    const exactMatch = customers.find(
      (customer) => customer.name.toLowerCase() === text.toLowerCase(),
    )
    if (exactMatch) {
      onSelectCustomer(exactMatch.id)
      return
    }
    onSelectCustomer(null)
    onTemporaryNameChange(text)
    onTemporaryCommit?.(text, temporaryPhone)
  }

  return (
    <EntityPicker<Customer>
      placeholder="Sin asignar por ahora"
      value={customerId}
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
      searchMaxLength={L.customerContactName}
      invalid={invalid}
      ariaDescribedBy={ariaDescribedBy}
      clearOptionLabel="Sin asignar"
      disabled={disabled}
      createLabel={(search) => (search ? `Nuevo cliente "${search}"` : 'Nuevo cliente')}
      onCreateNew={(search) => onCreateNew(search ?? '')}
      autoFocusSearch
      inlineCreate
      displayValue={
        !customerId && (temporaryName || temporaryPhone)
          ? `Temporal · ${temporaryName || temporaryPhone}`
          : undefined
      }
      initialSearch={!customerId ? temporaryName : ''}
      onCloseWithSearch={handleCloseWithSearch}
      onClear={() => {
        onTemporaryNameChange('')
        onTemporaryPhoneChange('')
        onTemporaryCommit?.('', '')
      }}
      renderSearchAddon={(search) => {
        if (!search.trim()) return null
        const hasExactMatch = customers.some(
          (customer) => customer.name.toLowerCase() === search.trim().toLowerCase(),
        )
        if (hasExactMatch) return null
        return (
          <div className="mt-1.5">
            <Input
              value={temporaryPhone}
              maxLength={L.customerContactPhone}
              aria-label="Teléfono temporal (opcional)"
              onChange={(event) => onTemporaryPhoneChange(event.target.value)}
              placeholder="Teléfono temporal (opcional)"
              onKeyDown={(event) => event.stopPropagation()}
            />
          </div>
        )
      }}
      onOpenChange={onOpenChange}
      maxVisibleItems={4}
    />
  )
}
