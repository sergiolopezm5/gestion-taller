import { Input } from '@/components/ui/input'
import {
  TEMPORARY_VEHICLE_TEXT_MAX_LENGTH,
  temporaryVehicleDisplay,
  type TemporaryVehicleValue,
} from '@/features/vehicles/lib/temporary-vehicle'
import type { Vehicle } from '@/features/vehicles/model/types'
import { EntityPicker } from '@/shared/ui/entity-picker'

/**
 * Selector de vehículo único para órdenes y citas: vehículo registrado o
 * temporal (matrícula obligatoria + marca y modelo opcionales).
 */
export function VehiclePicker({
  vehicles,
  vehicleId,
  temporaryPlate,
  temporaryBrand,
  temporaryModel,
  disabled,
  createDisabled,
  invalid,
  ariaDescribedBy,
  searchMaxLength,
  placeholder = 'Sin asignar por ahora',
  clearOptionLabel = 'Sin asignar',
  onSelectVehicle,
  onTemporaryPlateChange,
  onTemporaryBrandChange,
  onTemporaryModelChange,
  onTemporaryCommit,
  onCreateNew,
  onOpenChange,
}: {
  vehicles: Vehicle[]
  vehicleId: string | null
  temporaryPlate: string
  temporaryBrand: string
  temporaryModel: string
  disabled?: boolean
  createDisabled?: boolean
  invalid?: boolean
  ariaDescribedBy?: string
  /** Tope de la búsqueda, que al cerrar se convierte en la matrícula temporal (su límite). */
  searchMaxLength?: number
  placeholder?: string
  clearOptionLabel?: string
  onSelectVehicle: (id: string | null) => void
  onTemporaryPlateChange: (value: string) => void
  onTemporaryBrandChange: (value: string) => void
  onTemporaryModelChange: (value: string) => void
  onTemporaryCommit?: (value: TemporaryVehicleValue) => void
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
    onTemporaryCommit?.({ plate, brand: temporaryBrand, model: temporaryModel })
  }

  const hasTemporary = Boolean(temporaryPlate || temporaryBrand || temporaryModel)

  return (
    <EntityPicker<Vehicle>
      placeholder={placeholder}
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
      searchMaxLength={searchMaxLength}
      clearOptionLabel={clearOptionLabel}
      disabled={disabled}
      createDisabled={createDisabled}
      invalid={invalid}
      ariaDescribedBy={ariaDescribedBy}
      createLabel={(search) => (search ? `Nuevo vehículo "${search}"` : 'Nuevo vehículo')}
      onCreateNew={(search) => onCreateNew(search ?? '')}
      autoFocusSearch
      inlineCreate
      displayValue={
        !vehicleId && hasTemporary
          ? temporaryVehicleDisplay({
              plate: temporaryPlate,
              brand: temporaryBrand,
              model: temporaryModel,
            })
          : undefined
      }
      initialSearch={!vehicleId ? temporaryPlate : ''}
      onCloseWithSearch={handleCloseWithSearch}
      onClear={() => {
        onTemporaryPlateChange('')
        onTemporaryBrandChange('')
        onTemporaryModelChange('')
        onTemporaryCommit?.({ plate: '', brand: '', model: '' })
      }}
      renderSearchAddon={(search) => {
        if (!search.trim()) return null
        const hasExactMatch = vehicles.some(
          (vehicle) => vehicle.plate.toLowerCase() === search.trim().toLowerCase(),
        )
        if (hasExactMatch) return null
        return (
          <div className="mt-1.5 grid grid-cols-2 gap-1.5">
            <Input
              value={temporaryBrand}
              maxLength={TEMPORARY_VEHICLE_TEXT_MAX_LENGTH}
              onChange={(event) => onTemporaryBrandChange(event.target.value)}
              placeholder="Marca (opcional)"
              aria-label="Marca temporal (opcional)"
              onKeyDown={(event) => event.stopPropagation()}
            />
            <Input
              value={temporaryModel}
              maxLength={TEMPORARY_VEHICLE_TEXT_MAX_LENGTH}
              onChange={(event) => onTemporaryModelChange(event.target.value)}
              placeholder="Modelo (opcional)"
              aria-label="Modelo temporal (opcional)"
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
