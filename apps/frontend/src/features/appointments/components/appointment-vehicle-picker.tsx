import type { Vehicle } from '@/features/vehicles/model/types'
import { EntityPicker } from '@/shared/ui/entity-picker'

export function AppointmentVehiclePicker({
  vehicles,
  vehicleId,
  temporaryPlate,
  onSelectVehicle,
  onTemporaryPlateChange,
  onCreateNew,
  invalid,
  ariaDescribedBy,
}: {
  vehicles: Vehicle[]
  vehicleId: string
  temporaryPlate: string
  onSelectVehicle: (id: string | null) => void
  onTemporaryPlateChange: (value: string) => void
  onCreateNew: () => void
  invalid?: boolean
  ariaDescribedBy?: string
}) {
  const handleCloseWithSearch = (text: string) => {
    const exactMatch = vehicles.find((v) => v.plate.toLowerCase() === text.toLowerCase())
    if (exactMatch) {
      onSelectVehicle(exactMatch.id)
    } else {
      onSelectVehicle(null)
      onTemporaryPlateChange(text.toUpperCase())
    }
  }

  return (
    <EntityPicker<Vehicle>
      placeholder="Seleccionar vehículo"
      value={vehicleId || null}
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
      clearOptionLabel="Vehículo temporal"
      createLabel="Nuevo vehículo"
      onCreateNew={onCreateNew}
      autoFocusSearch
      inlineCreate
      displayValue={!vehicleId && temporaryPlate ? temporaryPlate : undefined}
      initialSearch={!vehicleId && temporaryPlate ? temporaryPlate : ''}
      onCloseWithSearch={handleCloseWithSearch}
      onClear={() => onTemporaryPlateChange('')}
      maxVisibleItems={4}
      invalid={invalid}
      ariaDescribedBy={ariaDescribedBy}
    />
  )
}
