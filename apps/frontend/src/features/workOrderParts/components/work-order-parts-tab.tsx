import { useMutation, useQuery } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { AddWorkOrderPartForm } from '@/features/workOrderParts/components/add-work-order-part-form'
import {
  deleteWorkOrderPartRequest,
  getWorkOrderPartsRequest,
} from '@/features/workOrderParts/api/work-order-parts-api'
import { queryClient } from '@/shared/api/query-client'
import { queryKeys } from '@/shared/api/query-keys'
import { EmptyState, ErrorState, LoadingState } from '@/shared/ui/states'

export function WorkOrderPartsTab({ workOrderId }: { workOrderId: string }) {
  const partsQuery = useQuery({
    queryKey: queryKeys.workOrderParts(workOrderId),
    queryFn: () => getWorkOrderPartsRequest(workOrderId),
    enabled: Boolean(workOrderId),
  })
  const deletePartMutation = useMutation({
    mutationFn: (partId: string) => deleteWorkOrderPartRequest(workOrderId, partId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.workOrderParts(workOrderId) })
      await queryClient.invalidateQueries({ queryKey: queryKeys.inventory })
    },
  })

  const combinedError = partsQuery.error ?? deletePartMutation.error

  return (
    <section className="space-y-4">
      <AddWorkOrderPartForm workOrderId={workOrderId} />

      {partsQuery.isLoading ? <LoadingState label="Cargando recambios..." /> : null}
      {combinedError ? <ErrorState message={combinedError.message} /> : null}

      {partsQuery.data && partsQuery.data.length === 0 ? (
        <EmptyState
          title="Sin recambios todavía"
          subtitle="Añade el primer material instalado en esta orden de trabajo."
        />
      ) : null}

      {partsQuery.data && partsQuery.data.length > 0 ? (
        <div className="overflow-x-auto rounded-lg border bg-card">
          <table className="w-full min-w-[760px] text-sm">
            <thead className="bg-muted/50 text-left">
              <tr>
                <th className="px-3 py-2">Material</th>
                <th className="px-3 py-2">Cantidad</th>
                <th className="px-3 py-2 text-right">Quitar</th>
              </tr>
            </thead>
            <tbody>
              {partsQuery.data.map((part) => (
                <tr key={part.id} className="border-t align-top">
                  <td className="px-3 py-2">
                    <p className="font-medium">{part.material.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {part.material.sku} · {part.material.brand} · {part.material.unit}
                    </p>
                  </td>
                  <td className="px-3 py-2">{part.qtyUsed || part.qtyRequested}</td>
                  <td className="px-3 py-2 text-right">
                    <Button
                      type="button"
                      size="sm"
                      variant="destructive"
                      disabled={deletePartMutation.isPending}
                      onClick={() => {
                        const confirmed = window.confirm(
                          `¿Seguro que quieres quitar "${part.material.name}" de la OT? Se devolverá su cantidad al stock.`,
                        )
                        if (!confirmed) return
                        deletePartMutation.mutate(part.id)
                      }}
                    >
                      X
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </section>
  )
}
