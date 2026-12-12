import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import {
  deleteSupplierProductRequest,
  getSupplierProductsRequest,
} from '@/features/inventory/api/inventory-api'
import { SupplierProductForm } from '@/features/inventory/components/supplier-product-form'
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
  const editingLink = links.find((link) => link.id === editingId) ?? null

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
                          onClick={() => setEditingId(link.id)}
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
        <SupplierProductForm
          key={`${item.materialId}:${editingLink?.id ?? 'new'}`}
          materialId={item.materialId}
          editing={editingLink}
          suppliers={suppliersQuery.data ?? []}
          onDone={() => setEditingId(null)}
        />
      ) : null}
    </div>
  )
}
