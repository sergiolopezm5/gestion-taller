import { useMemo, useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import {
  deleteWorkOrderLaborRequest,
  getWorkOrderLaborsRequest,
} from '@/features/workOrderServices/api/work-order-services-api'
import { WorkOrderLaborsTable } from '@/features/workOrderServices/components/work-order-labors-table'
import type { WorkOrderServiceLabor } from '@/features/workOrderServices/model/types'
import { queryClient } from '@/shared/api/query-client'
import { queryKeys } from '@/shared/api/query-keys'
import { EmptyState, ErrorState, LoadingState } from '@/shared/ui/states'
import { useAppAlert } from '@/shared/ui/use-app-alert'
import { WorkOrderTabToolbar } from '@/features/workOrders/components/work-order-tab-toolbar'
import {
  calculateDiscountAmountFromPercent,
  calculatePricingTotals,
  toFiniteNumber,
} from '@/features/workOrders/lib/work-order-pricing'

function laborMatchesSearch(labor: WorkOrderServiceLabor, query: string) {
  return [
    labor.name,
    labor.description ?? '',
    labor.service?.name ?? '',
    labor.status,
    labor.tags.join(' '),
    labor.mechanicId ?? '',
  ]
    .join(' ')
    .toLowerCase()
    .includes(query)
}

function compareLabors(a: WorkOrderServiceLabor, b: WorkOrderServiceLabor) {
  const aServicePosition = a.service?.position ?? Number.MAX_SAFE_INTEGER
  const bServicePosition = b.service?.position ?? Number.MAX_SAFE_INTEGER

  return (
    aServicePosition - bServicePosition ||
    (a.service?.name ?? '').localeCompare(b.service?.name ?? '', 'es') ||
    a.position - b.position ||
    a.createdAt.localeCompare(b.createdAt)
  )
}

export function LaborsTab({
  workOrderId,
  taxPercent = 0,
  onCreateLabor,
  onEditLabor,
}: {
  workOrderId: string
  taxPercent?: string | number | null
  onCreateLabor: () => void
  onEditLabor: (labor: WorkOrderServiceLabor) => void
}) {
  const { confirm } = useAppAlert()
  const [search, setSearch] = useState('')

  const laborsQuery = useQuery({
    queryKey: queryKeys.workOrderLabors(workOrderId),
    queryFn: () => getWorkOrderLaborsRequest(workOrderId),
    enabled: Boolean(workOrderId),
  })

  const deleteLaborMutation = useMutation({
    mutationFn: (laborId: string) => deleteWorkOrderLaborRequest(workOrderId, laborId),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.workOrderLabors(workOrderId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.workOrderServices(workOrderId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.workOrderParts(workOrderId) }),
      ])
    },
  })

  const sortedLabors = useMemo(
    () => (laborsQuery.data ?? []).slice().sort(compareLabors),
    [laborsQuery.data],
  )

  const filteredLabors = useMemo(() => {
    const query = search.trim().toLowerCase()
    if (!query) return sortedLabors
    return sortedLabors.filter((labor) => laborMatchesSearch(labor, query))
  }, [search, sortedLabors])

  const totals = useMemo(
    () =>
      calculatePricingTotals(
        (laborsQuery.data ?? []).map((labor) => {
          const base =
            (toFiniteNumber(labor.billedMinutes) / 60) *
            toFiniteNumber(labor.rateSnapshot)
          return {
            subtotal: labor.subtotalSnapshot,
            discount:
              labor.discountAmount ??
              calculateDiscountAmountFromPercent(base, labor.discountPercent),
          }
        }),
        taxPercent,
      ),
    [laborsQuery.data, taxPercent],
  )

  const error = laborsQuery.error ?? deleteLaborMutation.error

  return (
    <section className="space-y-4">
      <WorkOrderTabToolbar
        search={search}
        onSearchChange={setSearch}
        placeholder="Buscar mano de obra de la OT..."
        onAction={onCreateLabor}
        actionLabel="Nueva M.O."
      />

      {laborsQuery.isLoading ? <LoadingState label="Cargando mano de obra..." /> : null}
      {error ? <ErrorState message={error.message} /> : null}

      {laborsQuery.data && filteredLabors.length === 0 ? (
        <EmptyState
          title={search ? 'Sin resultados' : 'Sin mano de obra todavía'}
          subtitle={search ? 'Prueba otra búsqueda.' : 'Añade M.O. dentro de un servicio o como extra de la OT.'}
        />
      ) : null}

      {filteredLabors.length > 0 ? (
        <WorkOrderLaborsTable
          labors={filteredLabors}
          deletingLaborId={deleteLaborMutation.variables}
          taxPercent={taxPercent}
          totals={totals}
          onSelect={onEditLabor}
          onDelete={async (labor) => {
            const approved = await confirm({
              tone: 'danger',
              title: 'Eliminar mano de obra',
              description: `¿Eliminar "${labor.name}" de la OT?`,
              confirmAction: { label: 'Eliminar', variant: 'destructive' },
            })
            if (!approved) return
            deleteLaborMutation.mutate(labor.id)
          }}
        />
      ) : null}
    </section>
  )
}
