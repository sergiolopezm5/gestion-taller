import { useEffect, useRef, useState } from 'react'
import { CreateMaterialForm } from '@/features/materials/components/create-material-form'
import type { InventoryItem } from '@/features/inventory/model/types'
import { EntityPicker } from '@/shared/ui/entity-picker'
import { FormModal } from '@/shared/ui/form-modal'

const CREATE_MATERIAL_FORM_ID = 'work-order-create-material-form'

/**
 * Searchable inventory-material selector for the work-order drawer. Mirrors the agenda pickers
 * (built on EntityPicker): search inventory, keep a temporary non-inventoried material, or create
 * a new material in inventory. After creating, the new item is auto-selected once the inventory
 * list refetches (matched by material id).
 */
export function WorkOrderMaterialPicker({
  items,
  value,
  onSelect,
  disabled,
  allowCreate = true,
  temporaryName,
  onTemporaryName,
}: {
  items: InventoryItem[]
  value: string
  onSelect: (inventoryItemId: string | null) => void
  disabled?: boolean
  allowCreate?: boolean
  /** Nombre del material sin inventariar (se muestra en el selector si no hay material elegido). */
  temporaryName?: string
  /**
   * Al cerrar o pulsar Enter con un texto que no coincide con ningún material del inventario, ese
   * texto pasa a ser el nombre de un material temporal (sin inventariar), como la matrícula
   * temporal del selector de vehículos.
   */
  onTemporaryName?: (name: string) => void
}) {
  const [createOpen, setCreateOpen] = useState(false)
  const [createName, setCreateName] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string>()
  // Holds the material id created from the drawer; once its inventory item shows up in the
  // refetched list we auto-select it. A ref avoids a render cycle / setState-in-effect.
  const pendingMaterialIdRef = useRef<string | null>(null)

  useEffect(() => {
    const pendingId = pendingMaterialIdRef.current
    if (!pendingId) return
    const match = items.find((item) => item.materialId === pendingId)
    if (match) {
      pendingMaterialIdRef.current = null
      onSelect(match.id)
    }
  }, [items, onSelect])

  const handleCloseWithSearch = (text: string) => {
    const normalized = text.trim().toLowerCase()
    const exactMatch = items.find(
      (item) =>
        item.material.name.toLowerCase() === normalized ||
        (item.material.sku ?? '').toLowerCase() === normalized,
    )
    if (exactMatch) {
      onSelect(exactMatch.id)
      return
    }
    onSelect(null)
    onTemporaryName?.(text.trim())
  }

  return (
    <>
      <EntityPicker<InventoryItem>
        placeholder="Buscar o seleccionar material"
        searchPlaceholder="Buscar por nombre o referencia..."
        emptyLabel="Sin coincidencias en inventario"
        value={value || null}
        items={items}
        disabled={disabled}
        getItemId={(item) => item.id}
        getItemLabel={(item) =>
          `${item.material.sku ? `${item.material.sku} · ` : ''}${item.material.name}`
        }
        getItemSearchText={(item) =>
          [item.material.sku, item.material.name, item.material.brand, item.material.ean ?? '']
            .filter(Boolean)
            .join(' ')
        }
        renderItem={(item) => (
          <span className="flex min-w-0 flex-col">
            <span className="truncate font-medium">{item.material.name}</span>
            <span className="truncate text-xs text-muted-foreground">
              {item.material.sku || 'Sin referencia'}
              {item.material.brand ? ` · ${item.material.brand}` : ''}
              {item.onHand != null ? ` · Stock: ${item.onHand}` : ''}
            </span>
          </span>
        )}
        onSelect={(id) => onSelect(id)}
        displayValue={!value && temporaryName ? temporaryName : undefined}
        onCloseWithSearch={onTemporaryName ? handleCloseWithSearch : undefined}
        clearOptionLabel={allowCreate ? 'Material sin inventariar' : undefined}
        inlineCreate={allowCreate}
        createLabel={allowCreate ? (search) => (search ? `Crear "${search}"` : 'Crear material nuevo') : undefined}
        onCreateNew={
          allowCreate
            ? (search) => {
                setCreateName(search ?? '')
                setErrorMessage(undefined)
                setCreateOpen(true)
              }
            : undefined
        }
      />

      <FormModal
        open={createOpen}
        onOpenChange={(open) => {
          setCreateOpen(open)
          if (!open) {
            setIsSubmitting(false)
            setErrorMessage(undefined)
          }
        }}
        title="Nuevo material"
        description="Alta de material en inventario para añadirlo a la orden."
        formId={CREATE_MATERIAL_FORM_ID}
        submitLabel="Crear material"
        isSubmitting={isSubmitting}
        errorMessage={errorMessage}
      >
        <CreateMaterialForm
          formId={CREATE_MATERIAL_FORM_ID}
          hideSubmitButton
          mode="STANDARD"
          initialName={createName}
          onSubmittingChange={setIsSubmitting}
          onErrorMessageChange={setErrorMessage}
          onSuccess={(material) => {
            pendingMaterialIdRef.current = material.id
            setCreateOpen(false)
          }}
        />
      </FormModal>
    </>
  )
}
