import type { Customer } from '@/features/customers/model/types'
import { Input } from '@/components/ui/input'
import { EntityPicker } from '@/shared/ui/entity-picker'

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
  onCreateNew: () => void
}) {
  return (
    <EntityPicker<Customer>
      label="Cliente"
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
      clearOptionLabel="Sin cliente"
      createLabel="Nuevo cliente"
      onCreateNew={onCreateNew}
      renderTemporaryContent={() => (
        <div className="space-y-2">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Cliente temporal (recomendado)
          </p>
          <Input
            value={temporaryName}
            onChange={(event) => onTemporaryNameChange(event.target.value)}
            placeholder="Nombre de contacto"
            onKeyDown={(event) => event.stopPropagation()}
          />
          <Input
            value={temporaryPhone}
            onChange={(event) => onTemporaryPhoneChange(event.target.value)}
            placeholder="Teléfono de contacto"
            onKeyDown={(event) => event.stopPropagation()}
          />
        </div>
      )}
    />
  )
}
