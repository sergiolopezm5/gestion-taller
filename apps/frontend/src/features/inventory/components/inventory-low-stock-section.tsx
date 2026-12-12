import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { getInventoryLowStockRequest, getInventoryRequest } from '@/features/inventory/api/inventory-api'
import { InventoryDashboardHeader } from '@/features/inventory/components/inventory-dashboard-header'
import { InventoryTabShell } from '@/features/inventory/components/inventory-tab-shell'
import { LowStockList } from '@/features/inventory/components/low-stock-list'
import { LowStockSummary } from '@/features/inventory/components/low-stock-summary'
import { isLowStockItem } from '@/features/inventory/lib/ui'
import type { InventoryItem } from '@/features/inventory/model/types'
import { EditMaterialForm } from '@/features/materials/components/edit-material-form'
import type { Material } from '@/features/materials/model/types'
import { queryKeys } from '@/shared/api/query-keys'
import { FormModal } from '@/shared/ui/form-modal'
import { ErrorState, LoadingState } from '@/shared/ui/states'
import { getErrorMessage } from '@/shared/api/http-client'

export function InventoryLowStockSection({ canWrite }: { canWrite: boolean }) {
  const navigate = useNavigate()
  const [editingMaterial, setEditingMaterial] = useState<Material | null>(null)
  const [editIsSubmitting, setEditIsSubmitting] = useState(false)
  const [editError, setEditError] = useState<string>()

  const inventoryQuery = useQuery({
    queryKey: queryKeys.inventory,
    queryFn: getInventoryRequest,
  })
  const lowStockQuery = useQuery({
    queryKey: queryKeys.inventoryLowStock,
    queryFn: getInventoryLowStockRequest,
  })

  const items = useMemo(
    () => (lowStockQuery.data ?? inventoryQuery.data?.filter(isLowStockItem) ?? []),
    [inventoryQuery.data, lowStockQuery.data],
  )

  // Sort by deficit descending (biggest gap first)
  const sortedItems = useMemo(
    () =>
      [...items].sort((a, b) => {
        const dA = Math.max(0, (a.effectiveMinStock ?? 0) - (a.onHand ?? a.quantity))
        const dB = Math.max(0, (b.effectiveMinStock ?? 0) - (b.onHand ?? b.quantity))
        return dB - dA
      }),
    [items],
  )

  const totalUnitsBelow = useMemo(
    () =>
      items.reduce((total, item) => {
        const current = item.onHand ?? item.quantity
        const minimum = item.effectiveMinStock ?? 0
        return total + Math.max(0, Math.ceil(minimum - current))
      }, 0),
    [items],
  )

  const isLoading = inventoryQuery.isLoading || lowStockQuery.isLoading
  const error = inventoryQuery.error ?? lowStockQuery.error

  return (
    <div className="space-y-4">
      <InventoryDashboardHeader
        title="Stock bajo"
        description="Alertas operativas para stock mínimo y acceso a reaprovisionamiento."
        canWrite={canWrite}
        showCreateAction={false}
        onOpenCreateMaterial={() => undefined}
      />

      <FormModal
        open={Boolean(editingMaterial)}
        onOpenChange={(open) => {
          if (!open) {
            setEditingMaterial(null)
            setEditIsSubmitting(false)
            setEditError(undefined)
          }
        }}
        title={editingMaterial?.type === 'TIRE' ? 'Editar neumático' : 'Editar material'}
        description="Actualiza identidad, clasificación y pricing del producto."
        formId="low-stock-edit-material-modal-form"
        submitLabel="Guardar cambios"
        isSubmitting={editIsSubmitting}
        errorMessage={editError}
        maxWidthClassName="sm:max-w-5xl"
      >
        {editingMaterial ? (
          <EditMaterialForm
            material={editingMaterial}
            formId="low-stock-edit-material-modal-form"
            hideSubmitButton
            onSuccess={() => {
              setEditingMaterial(null)
              setEditError(undefined)
            }}
            onSubmittingChange={setEditIsSubmitting}
            onErrorMessageChange={setEditError}
          />
        ) : null}
      </FormModal>

      {isLoading ? <LoadingState label="Cargando alertas de stock..." /> : null}
      {error ? <ErrorState message={getErrorMessage(error)} /> : null}

      {!isLoading && !error ? (
        <InventoryTabShell
          title="Alertas de stock"
          description="Productos por debajo del mínimo efectivo, ordenados por urgencia."
          mobileCompact
        >
          <div className="space-y-4">
            <LowStockSummary count={items.length} totalUnitsBelow={totalUnitsBelow} />
            <LowStockList
              items={sortedItems}
              canWrite={canWrite}
              onEditMaterial={(item) => setEditingMaterial(item.material)}
              onManageSuppliers={(item) => handleManageSuppliers(navigate, item)}
              onStartPurchase={(item) => navigate(`/suppliers/purchase-orders?materialId=${item.materialId}`)}
            />
          </div>
        </InventoryTabShell>
      ) : null}
    </div>
  )
}

function handleManageSuppliers(
  navigate: ReturnType<typeof useNavigate>,
  item: InventoryItem,
) {
  const basePath = item.material.type === 'TIRE' ? '/inventory/tires' : '/inventory/materials'
  navigate(`${basePath}/${item.materialId}`)
}
