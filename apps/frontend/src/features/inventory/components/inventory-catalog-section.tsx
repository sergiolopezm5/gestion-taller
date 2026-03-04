import { useEffect, useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import { adjustInventoryRequest, getInventoryRequest } from '@/features/inventory/api/inventory-api'
import { InventoryDashboardHeader } from '@/features/inventory/components/inventory-dashboard-header'
import { InventoryList } from '@/features/inventory/components/inventory-list'
import { InventoryTabShell } from '@/features/inventory/components/inventory-tab-shell'
import { SupplierProductPanel } from '@/features/inventory/components/supplier-product-panel'
import { getInventoryRowSearchText } from '@/features/inventory/lib/ui'
import type { InventoryItem } from '@/features/inventory/model/types'
import { CreateMaterialForm } from '@/features/materials/components/create-material-form'
import { EditMaterialForm } from '@/features/materials/components/edit-material-form'
import type { Material } from '@/features/materials/model/types'
import { queryKeys } from '@/shared/api/query-keys'
import { FormModal } from '@/shared/ui/form-modal'
import { ErrorState, LoadingState } from '@/shared/ui/states'

type MaterialStatusFilter = 'all' | 'active' | 'inactive'

export function InventoryCatalogSection({
  mode,
  canWrite,
}: {
  mode: 'materials' | 'tires'
  canWrite: boolean
}) {
  const queryClient = useQueryClient()
  const [searchParams] = useSearchParams()
  const materialIdParam = searchParams.get('materialId')
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<MaterialStatusFilter>('all')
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
  const [supplierPanelItem, setSupplierPanelItem] = useState<InventoryItem | null>(null)

  const inventoryQuery = useQuery({
    queryKey: queryKeys.inventory,
    queryFn: getInventoryRequest,
  })

  const filteredItems = useMemo(() => {
    const term = search.trim().toLowerCase()

    return (inventoryQuery.data ?? []).filter((item) => {
      const typeMatches = mode === 'materials' ? item.material.type !== 'TIRE' : item.material.type === 'TIRE'
      const statusMatches =
        statusFilter === 'all' ||
        (statusFilter === 'active' && item.material.isActive) ||
        (statusFilter === 'inactive' && !item.material.isActive)

      if (!typeMatches || !statusMatches) return false
      if (!term) return true

      return getInventoryRowSearchText(item).includes(term)
    })
  }, [inventoryQuery.data, mode, search, statusFilter])

  useEffect(() => {
    if (!materialIdParam) return

    const matched = filteredItems.find((item) => item.materialId === materialIdParam)
    if (matched) {
      setSupplierPanelItem(matched)
    }
  }, [filteredItems, materialIdParam])

  const selectedItem =
    supplierPanelItem && filteredItems.some((item) => item.id === supplierPanelItem.id)
      ? supplierPanelItem
      : filteredItems[0] ?? null

  const headerTitle = mode === 'materials' ? 'Materiales' : 'Neumaticos'
  const headerDescription =
    mode === 'materials'
      ? 'Catalogo profesional, stock real y proveedores por material.'
      : 'Catalogo de neumaticos con stock real y proveedores por referencia.'

  return (
    <div className="space-y-4">
      <InventoryDashboardHeader
        title={headerTitle}
        description={headerDescription}
        canWrite={canWrite}
        createLabel={mode === 'materials' ? 'Nuevo material' : 'Nuevo neumatico'}
        onOpenCreateMaterial={() => setIsCreateOpen(true)}
      />

      <FormModal
        open={isCreateOpen}
        onOpenChange={(open) => {
          setIsCreateOpen(open)
          if (!open) {
            setCreateIsSubmitting(false)
            setCreateError(undefined)
          }
        }}
        title={mode === 'materials' ? 'Nuevo material' : 'Nuevo neumatico'}
        description={
          mode === 'materials'
            ? 'Alta de material con identidad, clasificacion, pricing y stock inicial.'
            : 'Alta de neumatico con medidas, clasificacion, pricing y stock inicial.'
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
            setCreateError(undefined)
          }}
          onSubmittingChange={setCreateIsSubmitting}
          onErrorMessageChange={setCreateError}
        />
      </FormModal>

      <FormModal
        open={Boolean(editingMaterial)}
        onOpenChange={(open) => {
          if (!open) {
            setEditingMaterial(null)
            setEditIsSubmitting(false)
            setEditError(undefined)
          }
        }}
        title={editingMaterial?.type === 'TIRE' ? 'Editar neumatico' : 'Editar material'}
        description="Actualiza identidad, clasificacion y pricing del producto."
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
        description="Indica la nueva cantidad total y el sistema calculara el delta."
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

                await adjustInventoryRequest(adjustingItem.materialId, {
                  delta,
                  note: adjustNote || undefined,
                })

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
              <p className="text-muted-foreground">Stock actual: {adjustingItem.onHand ?? adjustingItem.quantity}</p>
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
              <label className="text-sm font-medium">Nota</label>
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
        <InventoryTabShell title={headerTitle} description={headerDescription}>
          <div className="space-y-4">
            <div className="flex flex-col gap-2 md:flex-row md:items-center">
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Buscar por SKU, EAN, referencia, nombre o marca"
                className="rounded-md border bg-background px-3 py-2 text-sm md:w-80"
              />
              <select
                value={statusFilter}
                onChange={(event) => setStatusFilter(event.target.value as MaterialStatusFilter)}
                className="rounded-md border bg-background px-3 py-2 text-sm"
              >
                <option value="all">Todos</option>
                <option value="active">Activos</option>
                <option value="inactive">Inactivos</option>
              </select>
            </div>

            <div className="grid gap-4 xl:grid-cols-[1.45fr_0.85fr]">
              <InventoryList
                items={filteredItems}
                canWrite={canWrite}
                onAdjust={(item) => {
                  setAdjustingItem(item)
                  setAdjustTarget(String(item.onHand ?? item.quantity ?? 0))
                }}
                onEditMaterial={(item) => {
                  setEditingMaterial(item.material)
                  setSupplierPanelItem(item)
                }}
              />

              <SupplierProductPanel item={selectedItem} canWrite={canWrite} />
            </div>
          </div>
        </InventoryTabShell>
      ) : null}
    </div>
  )
}
