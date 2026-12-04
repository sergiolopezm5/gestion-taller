import { CommitInput } from '@/features/assistant/components/commit-input'
import { useLookup } from '@/features/assistant/hooks/use-lookup'
import { LIMITS, validateTempBrand, validateTempModel, validateTempPlate } from '@/features/assistant/lib/draft-edits'
import type { DoubtOption } from '@/features/assistant/model/types'
import { EntityPicker } from '@/shared/ui/entity-picker'

const getId = (option: DoubtOption) => option.id
const getLabel = (option: DoubtOption) => option.label

/**
 * Elegir el vehículo de una OT nueva cuando no se entendió: buscar uno del taller (solo si el rol
 * puede) o escribir la matrícula para crear la OT con matrícula temporal.
 */
export function VehicleChooser({
  idPrefix,
  tempPlate,
  tempBrand = '',
  tempModel = '',
  showBrandModel = true,
  canSearch,
  disabled,
  plateHint = 'Si el vehículo no está dado de alta, la OT se crea con esta matrícula.',
  onPickVehicle,
  onCommitPlate,
  onCommitBrand,
  onCommitModel,
}: {
  idPrefix: string
  /** Matrícula temporal actual (`''` si no hay). */
  tempPlate: string
  /** Marca y modelo temporales actuales (`''` si no hay). */
  tempBrand?: string
  tempModel?: string
  /** Pedir marca y modelo (solo tiene sentido con matrícula temporal). */
  showBrandModel?: boolean
  canSearch: boolean
  disabled?: boolean
  /** Ayuda bajo la matrícula temporal. */
  plateHint?: string
  onPickVehicle: (vehicleId: string) => void
  onCommitPlate: (plate: string) => void
  onCommitBrand?: (brand: string) => void
  onCommitModel?: (model: string) => void
}) {
  const lookup = useLookup('vehicles', canSearch)

  return (
    <div className="space-y-3">
      {canSearch ? (
        <EntityPicker<DoubtOption>
          label="Vehículo del taller"
          placeholder="Buscar por matrícula, marca o modelo"
          searchPlaceholder="Buscar vehículo…"
          emptyLabel={lookup.searching ? 'Sin resultados' : 'Escribe para buscar'}
          value={null}
          items={lookup.searching ? lookup.items : []}
          getItemId={getId}
          getItemLabel={getLabel}
          disabled={disabled}
          maxVisibleItems={5}
          onSearchChange={lookup.setText}
          loading={lookup.loading}
          listFooter={lookup.searching && lookup.hasMore ? 'Hay más resultados: afina la búsqueda.' : undefined}
          onSelect={(id) => {
            if (id) onPickVehicle(id)
          }}
        />
      ) : (
        <p className="text-xs text-muted-foreground">Con tu rol no puedes buscar vehículos del taller: escribe la matrícula.</p>
      )}
      <CommitInput
        id={`${idPrefix}-plate`}
        label={canSearch ? 'O matrícula temporal' : 'Matrícula temporal'}
        value={tempPlate}
        maxLength={LIMITS.maxPlate}
        autoCapitalize="characters"
        placeholder="Ej.: 1234 ABC"
        hint={plateHint}
        disabled={disabled}
        validate={(text) => {
          const result = validateTempPlate(text)
          return result.ok ? null : result.error
        }}
        onCommit={(text) => {
          const result = validateTempPlate(text)
          if (result.ok) onCommitPlate(result.value)
        }}
      />
      {showBrandModel && onCommitBrand && onCommitModel ? (
        <div className="grid gap-2 sm:grid-cols-2">
          <CommitInput
            id={`${idPrefix}-brand`}
            label="Marca (opcional)"
            value={tempBrand}
            maxLength={LIMITS.maxVehicleText}
            placeholder="Ej.: Seat"
            disabled={disabled}
            validate={(text) => {
              const result = validateTempBrand(text)
              return result.ok ? null : result.error
            }}
            onCommit={(text) => {
              const result = validateTempBrand(text)
              if (result.ok) onCommitBrand(result.value)
            }}
          />
          <CommitInput
            id={`${idPrefix}-model`}
            label="Modelo (opcional)"
            value={tempModel}
            maxLength={LIMITS.maxVehicleText}
            placeholder="Ej.: Ibiza"
            disabled={disabled}
            validate={(text) => {
              const result = validateTempModel(text)
              return result.ok ? null : result.error
            }}
            onCommit={(text) => {
              const result = validateTempModel(text)
              if (result.ok) onCommitModel(result.value)
            }}
          />
        </div>
      ) : null}
    </div>
  )
}
