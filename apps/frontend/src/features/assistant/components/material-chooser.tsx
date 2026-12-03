import { CommitInput } from '@/features/assistant/components/commit-input'
import { useInventorySearch } from '@/features/assistant/hooks/use-inventory-search'
import { validateLine } from '@/features/assistant/lib/draft-edits'
import type { InventorySearchItem } from '@/features/inventory/model/types'
import { EntityPicker } from '@/shared/ui/entity-picker'

const getId = (item: InventorySearchItem) => item.inventoryItemId
const getLabel = (item: InventorySearchItem) => [item.name, item.brand].filter(Boolean).join(' · ')

/**
 * Elegir el artículo: buscar en el inventario (solo roles que pueden) o apuntarlo «pendiente de
 * pedir» con su nombre. Cambiar de uno a otro es un PATCH (`inventoryItemId` o `isPlaceholder`).
 */
export function MaterialChooser({
  idPrefix,
  canSearch,
  placeholderLabel,
  disabled,
  onPickItem,
  onCommitPlaceholder,
}: {
  idPrefix: string
  canSearch: boolean
  /** Nombre del material pendiente de pedir actual (`''` si no lo es). */
  placeholderLabel: string
  disabled?: boolean
  onPickItem: (inventoryItemId: string) => void
  onCommitPlaceholder: (label: string) => void
}) {
  const search = useInventorySearch(canSearch)

  return (
    <div className="space-y-3">
      {canSearch ? (
        <EntityPicker<InventorySearchItem>
          label="Artículo del inventario"
          placeholder="Buscar por nombre, marca o referencia"
          searchPlaceholder="Buscar artículo…"
          emptyLabel={search.searching ? 'Sin resultados' : 'Escribe para buscar'}
          value={null}
          items={search.searching ? search.items : []}
          getItemId={getId}
          getItemLabel={getLabel}
          disabled={disabled}
          maxVisibleItems={5}
          onSearchChange={search.setText}
          loading={search.loading}
          onSelect={(id) => {
            if (id) onPickItem(id)
          }}
        />
      ) : null}
      <CommitInput
        id={`${idPrefix}-placeholder`}
        label={canSearch ? 'O material pendiente de pedir' : 'Material pendiente de pedir'}
        value={placeholderLabel}
        maxLength={120}
        placeholder="Ej.: Aceite 5W30"
        hint="No está en el inventario: se apunta con este nombre para pedirlo después."
        disabled={disabled}
        validate={(text) => {
          const result = validateLine(text, 'El nombre del material')
          return result.ok ? null : result.error
        }}
        onCommit={onCommitPlaceholder}
      />
    </div>
  )
}
