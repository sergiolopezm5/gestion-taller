import { useMemo, useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import {
  deleteWorkOrderPartRequest,
  getWorkOrderPartsRequest,
} from '@/features/workOrderParts/api/work-order-parts-api'
import { WorkOrderPartsTable } from '@/features/workOrderParts/components/work-order-parts-table'
import type { WorkOrderPart } from '@/features/workOrderParts/model/types'
import { queryClient } from '@/shared/api/query-client'
import { queryKeys } from '@/shared/api/query-keys'
import { EmptyState, ErrorState, LoadingState } from '@/shared/ui/states'
import { useAppAlert } from '@/shared/ui/use-app-alert'
import { WorkOrderTabToolbar } from '@/features/workOrders/components/work-order-tab-toolbar'
import { calculatePricingTotals, toFiniteNumber } from '@/features/workOrders/lib/work-order-pricing'

export function MaterialsTab({
  workOrderId,
  taxPercent = 0,
  onCreatePart,
  onEditPart,
}: {
  workOrderId: string
  taxPercent?: string | number | null
  onCreatePart: () => void
  onEditPart: (part: WorkOrderPart) => void
}) {
  const { confirm } = useAppAlert()
  const [search, setSearch] = useState('')

  const partsQuery = useQuery({
    queryKey: queryKeys.workOrderParts(workOrderId),
    queryFn: () => getWorkOrderPartsRequest(workOrderId),
    enabled: Boolean(workOrderId),
  })

  const deletePartMutation = useMutation({
    mutationFn: (partId: string) => deleteWorkOrderPartRequest(workOrderId, partId),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.workOrderParts(workOrderId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.workOrderServices(workOrderId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.inventory }),
      ])
    },
  })

  const filteredParts = useMemo(() => {
    const q = search.trim().toLowerCase()
    const list = partsQuery.data ?? []
    if (!q) return list
    return list.filter((part) =>
      [part.nameSnapshot, part.referenceSnapshot ?? '', part.service?.name ?? '', part.labor?.name ?? '']
        .join(' ')
        .toLowerCase()
        .includes(q),
    )
  }, [partsQuery.data, search])

  const totals = useMemo(
    () =>
      calculatePricingTotals(
        (partsQuery.data ?? []).map((part) => {
          const base =
            toFiniteNumber(part.quantity) *
            toFiniteNumber(part.saleUnitPriceSnapshot ?? part.unitPriceSnapshot)
          return {
            subtotal: part.subtotalSnapshot,
            discount:
              part.saleDiscountAmount ??
              part.discountAmount ??
              Math.max(0, base - toFiniteNumber(part.subtotalSnapshot)),
          }
        }),
        taxPercent,
      ),
    [partsQuery.data, taxPercent],
  )

  const error = partsQuery.error ?? deletePartMutation.error

  return (
    <section className="space-y-4">
      <WorkOrderTabToolbar
        search={search}
        onSearchChange={setSearch}
        placeholder="Buscar materiales de la OT..."
        onAction={onCreatePart}
        actionLabel="Nuevo material"
      />

      {partsQuery.isLoading ? <LoadingState label="Cargando materiales..." /> : null}
      {error ? <ErrorState message={error.message} /> : null}

      {partsQuery.data && filteredParts.length === 0 ? (
        <EmptyState
          title={search ? 'Sin resultados' : 'Sin materiales todavía'}
          subtitle={search ? 'Prueba otra búsqueda.' : 'Añade el primer material de la orden.'}
        />
      ) : null}

      {filteredParts.length > 0 ? (
        <WorkOrderPartsTable
          parts={filteredParts}
          totals={totals}
          deletingPartId={deletePartMutation.variables}
          taxPercent={taxPercent}
          onSelect={onEditPart}
          onDelete={async (part) => {
            const message = `¿Eliminar "${part.nameSnapshot}" de la OT? Se revertirá stock si aplica.`
            const shouldDelete = await confirm({
              tone: 'danger',
              title: 'Eliminar material',
              description: message,
              confirmAction: { label: 'Eliminar', variant: 'destructive' },
            })
            if (!shouldDelete) return
            deletePartMutation.mutate(part.id)
          }}
        />
      ) : null}
    </section>
  )
}
