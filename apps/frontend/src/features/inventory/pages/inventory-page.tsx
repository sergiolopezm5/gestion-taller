import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/features/auth/model/auth-store'
import { AdjustStockForm } from '@/features/inventory/components/adjust-stock-form'
import { InventoryList } from '@/features/inventory/components/inventory-list'
import { getInventoryRequest } from '@/features/inventory/api/inventory-api'
import type { InventoryItem } from '@/features/inventory/model/types'
import { CreateMaterialForm } from '@/features/materials/components/create-material-form'
import { EditMaterialForm } from '@/features/materials/components/edit-material-form'
import type { Material } from '@/features/materials/model/types'
import { queryKeys } from '@/shared/api/query-keys'
import { FormModal } from '@/shared/ui/form-modal'
import { PageContainer } from '@/shared/ui/page-container'
import { ErrorState, LoadingState } from '@/shared/ui/states'

type MaterialStatusFilter = 'all' | 'active' | 'inactive'

export function InventoryPage() {
  const { user } = useAuth()
  const canWrite = user?.role === 'ADMIN'

  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<MaterialStatusFilter>('all')

  const [isCreateOpen, setIsCreateOpen] = useState(false)
  const [createIsSubmitting, setCreateIsSubmitting] = useState(false)
  const [createError, setCreateError] = useState<string>()

  const [adjustingItem, setAdjustingItem] = useState<InventoryItem | null>(null)
  const [adjustIsSubmitting, setAdjustIsSubmitting] = useState(false)
  const [adjustError, setAdjustError] = useState<string>()

  const [editingMaterial, setEditingMaterial] = useState<Material | null>(null)
  const [editIsSubmitting, setEditIsSubmitting] = useState(false)
  const [editError, setEditError] = useState<string>()

  const inventoryQuery = useQuery({
    queryKey: queryKeys.inventory,
    queryFn: getInventoryRequest,
  })

  const filteredItems = useMemo(() => {
    const items = inventoryQuery.data ?? []
    const term = search.trim().toLowerCase()

    return items.filter((item) => {
      const statusMatches =
        statusFilter === 'all' ||
        (statusFilter === 'active' && item.material.isActive) ||
        (statusFilter === 'inactive' && !item.material.isActive)

      if (!statusMatches) return false

      if (!term) return true

      return [item.material.sku, item.material.name, item.material.brand]
        .join(' ')
        .toLowerCase()
        .includes(term)
    })
  }, [inventoryQuery.data, search, statusFilter])

  return (
    <PageContainer className="space-y-4">
      <header className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Inventario</h1>
          <p className="text-sm text-muted-foreground">
            Control de stock real por material con ajustes auditables.
          </p>
        </div>

        <div className="flex flex-col gap-2 md:flex-row md:items-center">
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Buscar por SKU, nombre o marca"
            className="rounded-md border bg-background px-3 py-2 text-sm md:w-72"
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

          {canWrite ? <Button onClick={() => setIsCreateOpen(true)}>Nuevo material</Button> : null}
        </div>
      </header>

      <FormModal
        open={isCreateOpen}
        onOpenChange={(open) => {
          setIsCreateOpen(open)
          if (!open) {
            setCreateError(undefined)
            setCreateIsSubmitting(false)
          }
        }}
        title="Nuevo material"
        description="Registra el material y su unidad base para inventario."
        formId="create-material-modal-form"
        submitLabel="Guardar material"
        isSubmitting={createIsSubmitting}
        errorMessage={createError}
      >
        <CreateMaterialForm
          formId="create-material-modal-form"
          hideSubmitButton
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
            setEditError(undefined)
            setEditIsSubmitting(false)
          }
        }}
        title="Editar material"
        description="Actualiza datos maestros del material."
        formId="edit-material-modal-form"
        submitLabel="Guardar cambios"
        isSubmitting={editIsSubmitting}
        errorMessage={editError}
      >
        {editingMaterial ? (
          <EditMaterialForm
            material={editingMaterial}
            formId="edit-material-modal-form"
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
            setAdjustError(undefined)
            setAdjustIsSubmitting(false)
          }
        }}
        title="Ajustar stock"
        description="Define la nueva cantidad total. El sistema calcula el ajuste automáticamente."
        formId="adjust-stock-modal-form"
        submitLabel="Aplicar ajuste"
        isSubmitting={adjustIsSubmitting}
        errorMessage={adjustError}
      >
        {adjustingItem ? (
          <AdjustStockForm
            item={adjustingItem}
            formId="adjust-stock-modal-form"
            hideSubmitButton
            onSuccess={() => {
              setAdjustingItem(null)
              setAdjustError(undefined)
            }}
            onSubmittingChange={setAdjustIsSubmitting}
            onErrorMessageChange={setAdjustError}
          />
        ) : null}
      </FormModal>

      {inventoryQuery.isLoading ? <LoadingState label="Cargando inventario..." /> : null}
      {inventoryQuery.error ? <ErrorState message={inventoryQuery.error.message} /> : null}

      {inventoryQuery.data ? (
        <InventoryList
          items={filteredItems}
          canWrite={canWrite}
          onAdjust={(item) => setAdjustingItem(item)}
          onEditMaterial={(item) => setEditingMaterial(item.material)}
        />
      ) : null}
    </PageContainer>
  )
}
