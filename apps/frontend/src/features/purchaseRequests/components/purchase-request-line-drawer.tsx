import { useQuery } from '@tanstack/react-query'
import { useFormContext, useWatch } from 'react-hook-form'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { TextFormField } from '@/components/ui/form'
import { getInventoryRequest } from '@/features/inventory/api/inventory-api'
import { PURCHASING_LIMITS as L } from '@/features/purchaseOrders/model/limits'
import type { PurchaseRequestFormValues } from '@/features/purchaseRequests/model/purchase-request-form-schema'
import { WorkOrderMaterialPicker } from '@/features/workOrders/components/work-order-material-picker'
import { queryKeys } from '@/shared/api/query-keys'
import { AdaptiveDrawer } from '@/shared/ui/adaptive-drawer'
import { NumberFormField } from '@/shared/ui/number-form-field'

/** Campos de la línea que se validan al pulsar «Guardar» (rutas por campo, nunca `lines.N`). */
export const LINE_DRAWER_FIELDS = ['description', 'estimatedReference', 'quantity', 'notes'] as const

/**
 * Panel de edición de una línea (móvil). Edita la línea `index` del formulario de la solicitud:
 * «Guardar» valida sus campos y cierra; cerrarlo de otro modo lo decide quien lo usa (restaura o
 * quita la línea).
 */
export function PurchaseRequestLineDrawer({
  index,
  isNew,
  canWrite,
  onSave,
  onDelete,
  onOpenChange,
}: {
  /** Índice de la línea abierta, o `null` si el panel está cerrado. */
  index: number | null
  isNew: boolean
  canWrite: boolean
  onSave: () => void
  onDelete: () => void
  onOpenChange: (open: boolean) => void
}) {
  const form = useFormContext<PurchaseRequestFormValues>()
  const open = index !== null
  const inventoryQuery = useQuery({
    queryKey: queryKeys.inventory,
    queryFn: getInventoryRequest,
    enabled: open,
  })
  const inventoryItems = inventoryQuery.data ?? []
  const line = index !== null ? `lines.${index}` : 'lines.0'
  const lines = useWatch({ control: form.control, name: 'lines' })
  const materialId = index !== null ? (lines[index]?.materialId ?? '') : ''
  const selectedInventoryItemId = inventoryItems.find((item) => item.materialId === materialId)?.id ?? ''

  const setLine = (patch: Partial<Record<(typeof LINE_DRAWER_FIELDS)[number] | 'materialId', string>>) => {
    if (index === null) return
    for (const [key, value] of Object.entries(patch)) {
      form.setValue(`lines.${index}.${key}` as `lines.${number}.description`, value, {
        shouldDirty: true,
        shouldValidate: key !== 'materialId',
      })
    }
  }

  return (
    <AdaptiveDrawer
      open={open}
      onOpenChange={onOpenChange}
      title={isNew ? 'Añadir material' : 'Editar material'}
      description="Material solicitado para esta orden."
      initialSnap="expanded"
      contentClassName="space-y-4"
      footer={
        isNew ? (
          <Button type="button" className="w-full" disabled={!canWrite} onClick={onSave}>
            Añadir
          </Button>
        ) : (
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              className="shrink-0 text-destructive"
              disabled={!canWrite}
              onClick={onDelete}
            >
              Eliminar
            </Button>
            <Button type="button" className="flex-1" disabled={!canWrite} onClick={onSave}>
              Guardar
            </Button>
          </div>
        )
      }
    >
      {open ? (
        <>
          <div className="space-y-1">
            <Label>Material de inventario</Label>
            <WorkOrderMaterialPicker
              items={inventoryItems}
              value={selectedInventoryItemId}
              allowCreate={false}
              disabled={inventoryQuery.isLoading || !canWrite}
              onSelect={(inventoryItemId) => {
                const item = inventoryItems.find((current) => current.id === inventoryItemId)
                if (!item) {
                  setLine({ materialId: '', estimatedReference: '' })
                  return
                }
                setLine({
                  materialId: item.materialId,
                  estimatedReference: item.material.sku ?? '',
                  description: item.material.name,
                })
              }}
            />
          </div>
          <TextFormField
            name={`${line}.description`}
            label="Material / descripción"
            multiline
            rows={3}
            max={L.lineName}
            required
          />
          <TextFormField name={`${line}.estimatedReference`} label="Referencia" max={L.reference} />
          <NumberFormField name={`${line}.quantity`} label="Cantidad" required />
          <TextFormField name={`${line}.notes`} label="Notas" multiline rows={3} max={L.notes} />
        </>
      ) : null}
    </AdaptiveDrawer>
  )
}
