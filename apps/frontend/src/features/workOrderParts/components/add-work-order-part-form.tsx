import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { createWorkOrderPartRequest } from '@/features/workOrderParts/api/work-order-parts-api'
import { getMaterialsRequest } from '@/features/materials/api/materials-api'
import { queryClient } from '@/shared/api/query-client'
import { queryKeys } from '@/shared/api/query-keys'

export function AddWorkOrderPartForm({ workOrderId }: { workOrderId: string }) {
  const [materialId, setMaterialId] = useState('')
  const [qty, setQty] = useState('1')

  const materialsQuery = useQuery({
    queryKey: queryKeys.materials('true'),
    queryFn: () => getMaterialsRequest('true'),
  })

  const materialOptions = useMemo(() => {
    return (materialsQuery.data ?? []).map((material) => ({
      id: material.id,
      label: `${material.sku} - ${material.name} (${material.brand})`,
    }))
  }, [materialsQuery.data])

  useEffect(() => {
    if (!materialId && materialOptions.length > 0) {
      setMaterialId(materialOptions[0].id)
    }
  }, [materialId, materialOptions])

  const createMutation = useMutation({
    mutationFn: (payload: { materialId: string; qtyRequested: number }) =>
      createWorkOrderPartRequest(workOrderId, payload),
    onSuccess: async () => {
      setQty('1')
      await queryClient.invalidateQueries({ queryKey: queryKeys.workOrderParts(workOrderId) })
      await queryClient.invalidateQueries({ queryKey: queryKeys.inventory })
    },
  })

  return (
    <form
      className="grid gap-3 rounded-lg border bg-card p-4 md:grid-cols-[1fr_140px_auto] md:items-end"
      onSubmit={(event) => {
        event.preventDefault()
        if (!materialId) return

        createMutation.mutate({
          materialId,
          qtyRequested: Number(qty),
        })
      }}
    >
      <div className="space-y-1">
        <label className="text-sm font-medium">Material</label>
        <select
          value={materialId}
          onChange={(event) => setMaterialId(event.target.value)}
          className="w-full rounded-md border bg-background px-3 py-2 text-sm"
          disabled={materialsQuery.isLoading || createMutation.isPending}
        >
          {materialOptions.map((option) => (
            <option key={option.id} value={option.id}>
              {option.label}
            </option>
          ))}
        </select>
      </div>

      <div className="space-y-1">
        <label className="text-sm font-medium">Cantidad</label>
        <input
          type="number"
          min={1}
          required
          value={qty}
          onChange={(event) => setQty(event.target.value)}
          className="w-full rounded-md border bg-background px-3 py-2 text-sm"
          disabled={createMutation.isPending}
        />
      </div>

      <Button type="submit" disabled={createMutation.isPending || materialOptions.length === 0}>
        {createMutation.isPending ? 'Añadiendo...' : 'Añadir recambio'}
      </Button>

      {materialsQuery.error ? <p className="text-sm text-destructive">{materialsQuery.error.message}</p> : null}
      {createMutation.error ? <p className="text-sm text-destructive">{createMutation.error.message}</p> : null}
    </form>
  )
}
