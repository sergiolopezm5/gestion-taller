import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { adjustInventoryRequest, getInventoryRequest } from '@/features/inventory/api/inventory-api'
import { InventoryDashboardHeader } from '@/features/inventory/components/inventory-dashboard-header'
import { InventoryList } from '@/features/inventory/components/inventory-list'
import { InventoryTabShell } from '@/features/inventory/components/inventory-tab-shell'
import { useInventoryLookup } from '@/features/inventory/lib/use-inventory-lookup'
import type { InventoryItem } from '@/features/inventory/model/types'
import { CreateMaterialForm } from '@/features/materials/components/create-material-form'
import { EditMaterialForm } from '@/features/materials/components/edit-material-form'
import { deleteMaterialRequest } from '@/features/materials/api/materials-api'
import type { Material } from '@/features/materials/model/types'
import { queryKeys } from '@/shared/api/query-keys'
import { useCreateIntent } from '@/shared/hooks/use-create-intent'
import { FormModal } from '@/shared/ui/form-modal'
import { ErrorState, LoadingState } from '@/shared/ui/states'

export function InventoryCatalogSection({
  mode,
  canWrite,
}: {
  mode: 'materials' | 'tires'
  canWrite: boolean
}) {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const [isCreateOpen, setIsCreateOpen] = useState(false)
  const [createIsSubmitting, setCreateIsSubmitting] = useState(false)
  const [createError, setCreateError] = useState<string>()
  const [adjustingItem, setAdjustingItem] = useState<InventoryItem | null>(null)
  const [adjustTarget, setAdjustTarget] = useState('')
  const [adjustNote, setAdjustNote] = useState('')
  const [adjustError, setAdjustError] = useState<string>()
  const [editingMaterial, setEditingMaterial] = useState<Material | null>(null)
  const [editIsSubmitting, setEditIsSubmitting] = useState(false)
  const [editError, setEditError] = useState<string>()
  const createIntent = mode === 'materials' ? 'material' : 'tire'
  const { requested: createRequested, clear: clearCreateIntent } = useCreateIntent(createIntent)

  const { categories, getCategoryName, getSubcategoryName } = useInventoryLookup()

  const inventoryQuery = useQuery({
    queryKey: queryKeys.inventory,
    queryFn: getInventoryRequest,
  })

  const deleteMutation = useMutation({
    mutationFn: (item: InventoryItem) => deleteMaterialRequest(item.materialId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.inventory }),
  })

  const typeFilteredItems = useMemo(
    () =>
      (inventoryQuery.data ?? []).filter((item) =>
        mode === 'materials' ? item.material.type !== 'TIRE' : item.material.type === 'TIRE',
      ),
    [inventoryQuery.data, mode],
  )

  const headerTitle = mode === 'materials' ? 'Materiales' : 'Neumáticos'
  const headerDescription =
    mode === 'materials'
      ? 'Catálogo profesional, stock real y proveedores por material.'
      : 'Catálogo de neumáticos con stock real y proveedores por referencia.'

  return (
    <div className="space-y-4">
      <InventoryDashboardHeader
        title={headerTitle}
        description={headerDescription}
        canWrite={canWrite}
        createLabel={mode === 'materials' ? 'Nuevo material' : 'Nuevo neumático'}
        onOpenCreateMaterial={() => setIsCreateOpen(true)}
      />

      {/* Create modal */}
      <FormModal
        open={isCreateOpen || createRequested}
        onOpenChange={(open) => {
          setIsCreateOpen(open)
          if (!open) {
            clearCreateIntent()
            setCreateIsSubmitting(false)
            setCreateError(undefined)
          }
        }}
        title={mode === 'materials' ? 'Nuevo material' : 'Nuevo neumático'}
        description={
          mode === 'materials'
            ? 'Alta de material con identidad, clasificación, pricing y stock inicial.'
            : 'Alta de neumático con medidas, clasificación, pricing y stock inicial.'
        }
        formId={`${mode}-create-material-modal-form`}
        submitLabel="Guardar producto"
        isSubmitting={createIsSubmitting}
        errorMessage={createError}
        maxWidthClassName="sm:max-w-5xl"
      >
        <CreateMaterialForm
          formId={`${mode}-create-material-modal-form`}
          hideSubmitButton
          mode={mode === 'materials' ? 'STANDARD' : 'TIRE'}
          onSuccess={() => {
            setIsCreateOpen(false)
            clearCreateIntent()
            setCreateError(undefined)
          }}
          onSubmittingChange={setCreateIsSubmitting}
          onErrorMessageChange={setCreateError}
        />
      </FormModal>

      {/* Edit modal */}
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
        formId={`${mode}-edit-material-modal-form`}
        submitLabel="Guardar cambios"
        isSubmitting={editIsSubmitting}
        errorMessage={editError}
        maxWidthClassName="sm:max-w-5xl"
      >
        {editingMaterial ? (
          <EditMaterialForm
            material={editingMaterial}
            formId={`${mode}-edit-material-modal-form`}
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

      {/* Adjust stock modal */}
      <FormModal
        open={Boolean(adjustingItem)}
        onOpenChange={(open) => {
          if (!open) {
            setAdjustingItem(null)
            setAdjustTarget('')
            setAdjustNote('')
            setAdjustError(undefined)
          }
        }}
        title="Ajustar stock"
        description="Indica la nueva cantidad total y el sistema calculará el delta."
        formId={`${mode}-adjust-stock-modal-form`}
        submitLabel="Aplicar ajuste"
        errorMessage={adjustError}
      >
        {adjustingItem ? (
          <form
            id={`${mode}-adjust-stock-modal-form`}
            className="space-y-4"
            onSubmit={async (event) => {
              event.preventDefault()
              setAdjustError(undefined)
              try {
                const current = Number(adjustingItem.onHand ?? adjustingItem.quantity ?? 0)
                const target = Number(adjustTarget)
                const delta = target - current
                await adjustInventoryRequest(adjustingItem.materialId, { delta, note: adjustNote || undefined })
                await Promise.all([
                  queryClient.invalidateQueries({ queryKey: queryKeys.inventory }),
                  queryClient.invalidateQueries({ queryKey: queryKeys.inventoryLowStock }),
                ])
                setAdjustingItem(null)
                setAdjustTarget('')
                setAdjustNote('')
              } catch (error) {
                setAdjustError(error instanceof Error ? error.message : 'No se pudo ajustar el stock')
              }
            }}
          >
            <div className="rounded-xl border bg-muted/20 p-4 text-sm">
              <p className="font-medium">{adjustingItem.material.name}</p>
              <p className="text-muted-foreground">
                Stock actual: {adjustingItem.onHand ?? adjustingItem.quantity}
              </p>
            </div>
            <div className="space-y-1">
              <label className="text-sm font-medium">Nueva cantidad total</label>
              <input
                inputMode="decimal"
                value={adjustTarget}
                onChange={(event) => setAdjustTarget(event.target.value)}
                className="w-full rounded-md border px-3 py-2 text-sm"
              />
            </div>
            <div className="space-y-1">
              <label className="text-sm font-medium">Nota (opcional)</label>
              <textarea
                rows={3}
                value={adjustNote}
                onChange={(event) => setAdjustNote(event.target.value)}
                className="w-full rounded-md border px-3 py-2 text-sm"
              />
            </div>
          </form>
        ) : null}
      </FormModal>

      {inventoryQuery.isLoading ? <LoadingState label="Cargando inventario..." /> : null}
      {inventoryQuery.error ? <ErrorState message={inventoryQuery.error.message} /> : null}

      {!inventoryQuery.isLoading && !inventoryQuery.error ? (
        <InventoryTabShell title={headerTitle} description={headerDescription} mobileCompact>
          <InventoryList
            items={typeFilteredItems}
            canWrite={canWrite}
            mode={mode}
            categories={mode === 'materials' ? categories : []}
            onRowClick={(item) =>
              navigate(`/inventory/${mode === 'tires' ? 'tires' : 'materials'}/${item.materialId}`)
            }
            onAdjust={(item) => {
              setAdjustingItem(item)
              setAdjustTarget(String(item.onHand ?? item.quantity ?? 0))
            }}
            onEditMaterial={(item) => setEditingMaterial(item.material)}
            onDelete={(item) => deleteMutation.mutate(item)}
            getCategoryName={getCategoryName}
            getSubcategoryName={getSubcategoryName}
          />
        </InventoryTabShell>
      ) : null}
    </div>
  )
}
