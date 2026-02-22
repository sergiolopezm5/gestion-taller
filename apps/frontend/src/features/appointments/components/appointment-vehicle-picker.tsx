import type { Vehicle } from '@/features/vehicles/model/types'
import { Input } from '@/components/ui/input'
import { EntityPicker } from '@/shared/ui/entity-picker'

export function AppointmentVehiclePicker({
  vehicles,
  vehicleId,
  temporaryPlate,
  onSelectVehicle,
  onTemporaryPlateChange,
  onCreateNew,
}: {
  vehicles: Vehicle[]
  vehicleId: string
  temporaryPlate: string
  onSelectVehicle: (id: string | null) => void
  onTemporaryPlateChange: (value: string) => void
  onCreateNew: () => void
}) {
  return (
    <EntityPicker<Vehicle>
      label="Vehículo"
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
            {[vehicle.brand, vehicle.model].filter(Boolean).join(' ' ) || 'Sin marca/modelo'}
          </div>
        </div>
      )}
      onSelect={onSelectVehicle}
      searchPlaceholder="Buscar vehículo..."
      clearOptionLabel="Sin vehículo (usar matrícula temporal)"
      createLabel="Nuevo vehículo"
      onCreateNew={onCreateNew}
      renderTemporaryContent={() => (
        <div className="space-y-2">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Vehículo temporal
          </p>
          <Input
            value={temporaryPlate}
            onChange={(event) => onTemporaryPlateChange(event.target.value.toUpperCase())}
            placeholder="Matrícula (ej. 1234ABC)"
            onKeyDown={(event) => event.stopPropagation()}
          />
          <p className="text-xs text-muted-foreground">
            Si no seleccionas vehículo real, se guardará esta matrícula temporal.
          </p>
        </div>
      )}
    />
  )
}
