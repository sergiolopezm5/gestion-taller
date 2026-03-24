import { useMemo, useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Plus, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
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

export function LaborsTab({
  workOrderId,
  onCreateLabor,
  onEditLabor,
}: {
  workOrderId: string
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

  const filteredLabors = useMemo(() => {
    const q = search.trim().toLowerCase()
    const list = laborsQuery.data ?? []
    if (!q) return list

    return list.filter((labor) =>
      [
        labor.name,
        labor.description ?? '',
        labor.service?.name ?? '',
        labor.status,
        labor.tags.join(' '),
        labor.mechanicId ?? '',
      ]
        .join(' ')
        .toLowerCase()
        .includes(q),
    )
  }, [laborsQuery.data, search])

  const error = laborsQuery.error ?? deleteLaborMutation.error

  return (
    <section className="space-y-4">
      <div className="rounded-2xl border bg-white p-3 shadow-sm">
        <div className="flex flex-col gap-3 md:flex-row md:items-center">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Buscar mano de obra de la OT..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="pl-9"
            />
          </div>
          <Button onClick={onCreateLabor}>
            <Plus className="h-4 w-4" />
            Nueva M.O.
          </Button>
        </div>
      </div>

      {laborsQuery.isLoading ? <LoadingState label="Cargando mano de obra..." /> : null}
      {error ? <ErrorState message={error.message} /> : null}

      {laborsQuery.data && filteredLabors.length === 0 ? (
        <EmptyState
          title={search ? 'Sin resultados' : 'Sin mano de obra todavía'}
          subtitle={search ? 'Prueba otra búsqueda.' : 'Añade la primera línea de M.O. de la orden.'}
        />
      ) : null}

      {filteredLabors.length > 0 ? (
        <WorkOrderLaborsTable
          labors={filteredLabors}
          deletingLaborId={deleteLaborMutation.variables}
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
