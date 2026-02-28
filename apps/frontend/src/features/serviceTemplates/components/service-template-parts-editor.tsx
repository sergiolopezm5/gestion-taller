import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { getInventorySearchRequest } from '@/features/inventory/api/inventory-api'
import type { InventorySearchItem } from '@/features/inventory/model/types'
import type {
  CreateServiceTemplatePartDto,
  ServiceTemplatePart,
  UpdateServiceTemplatePartDto,
} from '@/features/serviceTemplates/model/types'
import { queryKeys } from '@/shared/api/query-keys'

type Draft = {
  isPlaceholder: boolean
  inventoryQuery: string
  selectedInventory: InventorySearchItem | null
  placeholderLabel: string
  placeholderCategory: string
  placeholderRequired: boolean
  nameSnapshot: string
  referenceSnapshot: string
  quantity: string
  unit: string
  unitPriceSnapshot: string
  discountAmount: string
}

const emptyDraft: Draft = {
  isPlaceholder: false,
  inventoryQuery: '',
  selectedInventory: null,
  placeholderLabel: '',
  placeholderCategory: '',
  placeholderRequired: true,
  nameSnapshot: '',
  referenceSnapshot: '',
  quantity: '1',
  unit: '',
  unitPriceSnapshot: '',
  discountAmount: '0',
}

function toPayload(draft: Draft): CreateServiceTemplatePartDto {
  return {
    isPlaceholder: draft.isPlaceholder,
    inventoryItemId: draft.isPlaceholder ? null : draft.selectedInventory?.inventoryItemId ?? null,
    placeholderLabel: draft.isPlaceholder ? draft.placeholderLabel.trim() : null,
    placeholderCategory: draft.isPlaceholder ? draft.placeholderCategory.trim() || null : null,
    placeholderRequired: draft.isPlaceholder ? draft.placeholderRequired : true,
    nameSnapshot: draft.nameSnapshot.trim(),
    referenceSnapshot: draft.referenceSnapshot.trim() || null,
    quantity: draft.quantity || '1',
    unit: draft.unit.trim() || null,
    unitPriceSnapshot: draft.unitPriceSnapshot || null,
    discountAmount: draft.discountAmount || null,
  }
}

export function ServiceTemplatePartsEditor({
  parts,
  disabled,
  onCreate,
  onUpdate,
  onDelete,
}: {
  parts: ServiceTemplatePart[]
  disabled?: boolean
  onCreate: (payload: CreateServiceTemplatePartDto) => void
  onUpdate: (partId: string, payload: UpdateServiceTemplatePartDto) => void
  onDelete: (partId: string) => void
}) {
  const [draft, setDraft] = useState<Draft>(emptyDraft)

  const inventoryQuery = useQuery({
    queryKey: queryKeys.inventorySearch(draft.inventoryQuery, 8),
    queryFn: () => getInventorySearchRequest({ q: draft.inventoryQuery, limit: 8 }),
    enabled: !draft.isPlaceholder && draft.inventoryQuery.trim().length >= 2,
  })

  return (
    <section className="space-y-3 rounded-xl border p-4">
      <div>
        <h3 className="text-sm font-semibold text-slate-900">Materiales</h3>
        <p className="text-xs text-muted-foreground">Define materiales de inventario o placeholders.</p>
      </div>

      <div className="space-y-3">
        {parts.map((part) => (
          <div key={part.id} className="grid gap-3 rounded-lg border bg-slate-50 p-3 md:grid-cols-7">
            <InlineField
              label="Nombre"
              defaultValue={part.nameSnapshot}
              onCommit={(value) => value.trim() && onUpdate(part.id, { nameSnapshot: value.trim() })}
            />
            <InlineField
              label="Referencia"
              defaultValue={part.referenceSnapshot ?? ''}
              onCommit={(value) => onUpdate(part.id, { referenceSnapshot: value || null })}
            />
            <InlineField
              label="Cantidad"
              type="number"
              defaultValue={String(part.quantity)}
              onCommit={(value) => onUpdate(part.id, { quantity: value || '1' })}
            />
            <InlineField
              label="Unidad"
              defaultValue={part.unit ?? ''}
              onCommit={(value) => onUpdate(part.id, { unit: value || null })}
            />
            <InlineField
              label="Precio"
              defaultValue={part.unitPriceSnapshot != null ? String(part.unitPriceSnapshot) : ''}
              onCommit={(value) => onUpdate(part.id, { unitPriceSnapshot: value || null })}
            />
            <InlineField
              label="Descuento"
              defaultValue={part.discountAmount != null ? String(part.discountAmount) : ''}
              onCommit={(value) => onUpdate(part.id, { discountAmount: value || null })}
            />
            <div className="space-y-1">
              <Label className="text-xs">Tipo</Label>
              <div className="flex gap-2">
                <span className="inline-flex items-center rounded-md bg-white px-3 text-xs font-medium text-slate-700">
                  {part.isPlaceholder ? 'Placeholder' : 'Inventario'}
                </span>
                <Button variant="outline" size="sm" type="button" onClick={() => onDelete(part.id)}>
                  Eliminar
                </Button>
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="space-y-3 rounded-lg border border-dashed p-3">
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            variant={draft.isPlaceholder ? 'outline' : 'default'}
            onClick={() => setDraft((prev) => ({ ...prev, isPlaceholder: false }))}
          >
            Inventario
          </Button>
          <Button
            type="button"
            size="sm"
            variant={draft.isPlaceholder ? 'default' : 'outline'}
            onClick={() => setDraft((prev) => ({ ...prev, isPlaceholder: true, selectedInventory: null, inventoryQuery: '' }))}
          >
            Placeholder
          </Button>
        </div>

        {!draft.isPlaceholder ? (
          <div className="space-y-2">
            <Label className="text-xs">Buscar inventario</Label>
            <Input
              value={draft.inventoryQuery}
              onChange={(event) =>
                setDraft((prev) => ({ ...prev, inventoryQuery: event.target.value, selectedInventory: null }))
              }
              placeholder="Buscar por SKU o nombre..."
            />
            {inventoryQuery.data?.length ? (
              <div className="max-h-40 space-y-1 overflow-y-auto rounded-md border p-2">
                {inventoryQuery.data.map((item) => (
                  <button
                    key={item.inventoryItemId}
                    type="button"
                    className="block w-full rounded-md px-2 py-2 text-left text-sm hover:bg-slate-50"
                    onClick={() =>
                      setDraft((prev) => ({
                        ...prev,
                        selectedInventory: item,
                        inventoryQuery: item.name,
                        nameSnapshot: item.name,
                        referenceSnapshot: item.sku,
                        unit: item.unit,
                      }))
                    }
                  >
                    <span className="font-medium text-slate-900">{item.name}</span>
                    <span className="ml-2 text-xs text-muted-foreground">{item.sku}</span>
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        ) : (
          <div className="grid gap-3 md:grid-cols-3">
            <Field
              label="Etiqueta placeholder"
              value={draft.placeholderLabel}
              onChange={(value) =>
                setDraft((prev) => ({ ...prev, placeholderLabel: value, nameSnapshot: prev.nameSnapshot || value }))
              }
            />
            <Field
              label="Categoría"
              value={draft.placeholderCategory}
              onChange={(value) => setDraft((prev) => ({ ...prev, placeholderCategory: value }))}
            />
            <div className="space-y-1">
              <Label className="text-xs">Requerido</Label>
              <Button
                type="button"
                variant={draft.placeholderRequired ? 'default' : 'outline'}
                size="sm"
                className="w-full"
                onClick={() => setDraft((prev) => ({ ...prev, placeholderRequired: !prev.placeholderRequired }))}
              >
                {draft.placeholderRequired ? 'Sí' : 'No'}
              </Button>
            </div>
          </div>
        )}

        <div className="grid gap-3 md:grid-cols-6">
          <Field label="Nombre" value={draft.nameSnapshot} onChange={(value) => setDraft((prev) => ({ ...prev, nameSnapshot: value }))} />
          <Field label="Referencia" value={draft.referenceSnapshot} onChange={(value) => setDraft((prev) => ({ ...prev, referenceSnapshot: value }))} />
          <Field label="Cantidad" type="number" value={draft.quantity} onChange={(value) => setDraft((prev) => ({ ...prev, quantity: value }))} />
          <Field label="Unidad" value={draft.unit} onChange={(value) => setDraft((prev) => ({ ...prev, unit: value }))} />
          <Field label="Precio" type="number" value={draft.unitPriceSnapshot} onChange={(value) => setDraft((prev) => ({ ...prev, unitPriceSnapshot: value }))} />
          <Field label="Descuento" type="number" value={draft.discountAmount} onChange={(value) => setDraft((prev) => ({ ...prev, discountAmount: value }))} />
        </div>

        <div className="flex justify-end">
          <Button
            type="button"
            size="sm"
            disabled={disabled || !draft.nameSnapshot.trim() || (!draft.isPlaceholder && !draft.selectedInventory)}
            onClick={() => {
              const canSubmit =
                draft.nameSnapshot.trim() && (draft.isPlaceholder || draft.selectedInventory)
              if (!canSubmit) return
              onCreate(toPayload(draft))
              setDraft(emptyDraft)
            }}
          >
            Añadir material
          </Button>
        </div>
      </div>
    </section>
  )
}

function InlineField({
  label,
  defaultValue,
  onCommit,
  type = 'text',
}: {
  label: string
  defaultValue: string
  onCommit: (value: string) => void
  type?: string
}) {
  return (
    <div className="space-y-1">
      <Label className="text-xs">{label}</Label>
      <Input type={type} defaultValue={defaultValue} onBlur={(event) => onCommit(event.target.value)} />
    </div>
  )
}

function Field({
  label,
  value,
  onChange,
  type = 'text',
}: {
  label: string
  value: string
  onChange: (value: string) => void
  type?: string
}) {
  return (
    <div className="space-y-1">
      <Label className="text-xs">{label}</Label>
      <Input type={type} value={value} onChange={(event) => onChange(event.target.value)} />
    </div>
  )
}
