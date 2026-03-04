import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import {
  createSupplierProductRequest,
  deleteSupplierProductRequest,
  getSupplierProductsRequest,
  updateSupplierProductRequest,
} from '@/features/inventory/api/inventory-api'
import { createEmptySupplierProductForm, supplierProductToFormState } from '@/features/inventory/lib/ui'
import type { InventoryItem } from '@/features/inventory/model/types'
import { getSuppliersRequest } from '@/features/suppliers/api/suppliers-api'
import { queryKeys } from '@/shared/api/query-keys'
import { formatCurrency, formatDecimal } from '@/shared/lib/format'
import { EmptyState } from '@/shared/ui/states'

export function SupplierProductPanel({
  item,
  canWrite,
}: {
  item: InventoryItem | null
  canWrite: boolean
}) {
  const queryClient = useQueryClient()
  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState(() => createEmptySupplierProductForm(''))

  useEffect(() => {
    if (!item) return
    setForm(createEmptySupplierProductForm(item.materialId))
    setEditingId(null)
  }, [item])

  const supplierLinksQuery = useQuery({
    queryKey: item ? queryKeys.inventoryItemSupplierLinks(item.materialId) : ['inventory-item-suppliers-disabled'],
    queryFn: () => getSupplierProductsRequest(item!.materialId),
    enabled: Boolean(item),
  })

  const suppliersQuery = useQuery({
    queryKey: queryKeys.suppliers('true'),
    queryFn: () => getSuppliersRequest('true'),
    enabled: canWrite,
  })

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!item) throw new Error('No material selected')
      const payload = {
        supplierId: form.supplierId,
        supplierReference: form.supplierReference || undefined,
        lastCost: form.lastCost || undefined,
        lastDiscountPercent: form.lastDiscountPercent || undefined,
        preferred: form.preferred,
      }
      if (editingId) {
        return updateSupplierProductRequest(item.materialId, editingId, payload)
      }
      return createSupplierProductRequest(item.materialId, payload)
    },
    onSuccess: async () => {
      if (!item) return
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.inventoryItemSupplierLinks(item.materialId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.inventory }),
      ])
      setEditingId(null)
      setForm(createEmptySupplierProductForm(item.materialId))
    },
  })

  const deleteMutation = useMutation({
    mutationFn: async (supplierProductId: string) => {
      if (!item) throw new Error('No material selected')
      return deleteSupplierProductRequest(item.materialId, supplierProductId)
    },
    onSuccess: async () => {
      if (!item) return
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.inventoryItemSupplierLinks(item.materialId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.inventory }),
      ])
    },
  })

  if (!item) {
    return (
      <EmptyState
        title="Selecciona un producto"
        subtitle="Desde catalogo o stock bajo para gestionar sus proveedores."
      />
    )
  }

  const links = supplierLinksQuery.data ?? []

  return (
    <div className="space-y-4">
      <div className="rounded-xl border bg-muted/20 p-4">
        <h3 className="text-sm font-semibold">{item.material.name}</h3>
        <p className="text-xs text-muted-foreground">
          {item.material.sku || 'Sin SKU'} · {item.material.brand}
        </p>
      </div>

      <div className="overflow-x-auto rounded-xl border">
        <table className="w-full min-w-[640px] text-sm">
          <thead className="bg-muted/40 text-left">
            <tr>
              <th className="px-3 py-2">Proveedor</th>
              <th className="px-3 py-2">Referencia</th>
              <th className="px-3 py-2">Ultimo coste</th>
              <th className="px-3 py-2">Descuento %</th>
              <th className="px-3 py-2">Preferido</th>
              <th className="px-3 py-2 text-right">Acciones</th>
            </tr>
          </thead>
          <tbody>
            {links.length > 0 ? (
              links.map((link) => (
                <tr key={link.id} className="border-t">
                  <td className="px-3 py-2 font-medium">{link.supplier?.name ?? link.supplierId}</td>
                  <td className="px-3 py-2">{link.supplierReference ?? '-'}</td>
                  <td className="px-3 py-2">{formatCurrency(link.lastCost)}</td>
                  <td className="px-3 py-2">{formatDecimal(link.lastDiscountPercent)}</td>
                  <td className="px-3 py-2">{link.preferred ? 'Si' : 'No'}</td>
                  <td className="px-3 py-2">
                    {canWrite ? (
                      <div className="flex justify-end gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setEditingId(link.id)
                            setForm(supplierProductToFormState(link))
                          }}
                        >
                          Editar
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => deleteMutation.mutate(link.id)}
                          disabled={deleteMutation.isPending}
                        >
                          Eliminar
                        </Button>
                      </div>
                    ) : null}
                  </td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={6} className="px-3 py-6 text-center text-muted-foreground">
                  Sin proveedores vinculados.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {canWrite ? (
        <form
          className="space-y-3 rounded-xl border bg-card p-4"
          onSubmit={(event) => {
            event.preventDefault()
            saveMutation.mutate()
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">
              {editingId ? 'Editar proveedor del producto' : 'Nuevo proveedor del producto'}
            </h3>
            {editingId ? (
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  setEditingId(null)
                  setForm(createEmptySupplierProductForm(item.materialId))
                }}
              >
                Cancelar
              </Button>
            ) : null}
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <div className="space-y-1">
              <label className="text-sm font-medium">Proveedor</label>
              <Select
                value={form.supplierId}
                onChange={(event) => setForm((prev) => ({ ...prev, supplierId: event.target.value }))}
                disabled={Boolean(editingId)}
              >
                <option value="">Seleccionar</option>
                {(suppliersQuery.data ?? []).map((supplier) => (
                  <option key={supplier.id} value={supplier.id}>
                    {supplier.name}
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-1">
              <label className="text-sm font-medium">Referencia proveedor</label>
              <Input
                value={form.supplierReference}
                onChange={(event) => setForm((prev) => ({ ...prev, supplierReference: event.target.value }))}
              />
            </div>
            <div className="space-y-1">
              <label className="text-sm font-medium">Ultimo coste</label>
              <Input
                inputMode="decimal"
                value={form.lastCost}
                onChange={(event) => setForm((prev) => ({ ...prev, lastCost: event.target.value }))}
              />
            </div>
            <div className="space-y-1">
              <label className="text-sm font-medium">Descuento %</label>
              <Input
                inputMode="decimal"
                value={form.lastDiscountPercent}
                onChange={(event) => setForm((prev) => ({ ...prev, lastDiscountPercent: event.target.value }))}
              />
            </div>
          </div>

          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={form.preferred}
              onChange={(event) => setForm((prev) => ({ ...prev, preferred: event.target.checked }))}
            />
            Marcar como proveedor preferido
          </label>

          <Button type="submit" disabled={saveMutation.isPending || !form.supplierId}>
            {saveMutation.isPending ? 'Guardando...' : editingId ? 'Guardar cambios' : 'Agregar proveedor'}
          </Button>
          {saveMutation.error ? <p className="text-sm text-destructive">{saveMutation.error.message}</p> : null}
        </form>
      ) : null}
    </div>
  )
}
