import { Input } from '@/components/ui/input'
import type { Customer } from '@/features/customers/model/types'
import type { Vehicle } from '@/features/vehicles/model/types'
import { EntityPicker } from '@/shared/ui/entity-picker'

export function WorkOrderCustomerPicker({
  customers,
  customerId,
  temporaryName,
  temporaryPhone,
  disabled,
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

export function WorkOrderVehiclePicker({
  vehicles,
  vehicleId,
  temporaryPlate,
  disabled,
  createDisabled,
  onSelectVehicle,
  onTemporaryPlateChange,
  onTemporaryCommit,
  onCreateNew,
  onOpenChange,
}: {
  vehicles: Vehicle[]
  vehicleId: string | null
  temporaryPlate: string
  disabled?: boolean
  createDisabled?: boolean
  onSelectVehicle: (id: string | null) => void
  onTemporaryPlateChange: (value: string) => void
  onTemporaryCommit?: (plate: string) => void
  onCreateNew: (search: string) => void
  onOpenChange?: (open: boolean) => void
}) {
  const handleCloseWithSearch = (text: string) => {
    const exactMatch = vehicles.find(
      (vehicle) => vehicle.plate.toLowerCase() === text.toLowerCase(),
    )
    if (exactMatch) {
      onSelectVehicle(exactMatch.id)
      return
    }
    const plate = text.toUpperCase()
    onSelectVehicle(null)
    onTemporaryPlateChange(plate)
    onTemporaryCommit?.(plate)
  }

  return (
    <EntityPicker<Vehicle>
      placeholder="Sin asignar por ahora"
      value={vehicleId}
      items={vehicles}
      getItemId={(vehicle) => vehicle.id}
      getItemLabel={(vehicle) => vehicle.plate}
      getItemSearchText={(vehicle) =>
        [vehicle.plate, vehicle.brand ?? '', vehicle.model ?? '', vehicle.vin ?? ''].join(' ')
      }
      renderItem={(vehicle) => (
        <div className="min-w-0">
          <div className="truncate font-medium">{vehicle.plate}</div>
          <div className="truncate text-xs text-muted-foreground">
            {[vehicle.brand, vehicle.model].filter(Boolean).join(' ') || 'Sin marca/modelo'}
          </div>
        </div>
      )}
      onSelect={onSelectVehicle}
      searchPlaceholder="Buscar vehículo..."
      clearOptionLabel="Sin asignar"
      disabled={disabled}
      createDisabled={createDisabled}
      createLabel={(search) => (search ? `Nuevo vehículo "${search}"` : 'Nuevo vehículo')}
      onCreateNew={(search) => onCreateNew(search ?? '')}
      autoFocusSearch
      inlineCreate
      displayValue={!vehicleId && temporaryPlate ? `Temporal · ${temporaryPlate}` : undefined}
      initialSearch={!vehicleId ? temporaryPlate : ''}
      onCloseWithSearch={handleCloseWithSearch}
      onClear={() => {
        onTemporaryPlateChange('')
        onTemporaryCommit?.('')
      }}
      onOpenChange={onOpenChange}
      maxVisibleItems={4}
    />
  )
}
