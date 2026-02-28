import { useMemo, useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Plus, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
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

export function MaterialsTab({
  workOrderId,
  onCreatePart,
  onEditPart,
}: {
  workOrderId: string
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

  const error = partsQuery.error ?? deletePartMutation.error

  return (
    <section className="space-y-4">
      <div className="rounded-2xl border bg-white p-3 shadow-sm">
        <div className="flex flex-col gap-3 md:flex-row md:items-center">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Buscar materiales de la OT..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="pl-9"
            />
          </div>
          <Button onClick={onCreatePart}>
            <Plus className="h-4 w-4" />
            Nuevo material
          </Button>
        </div>
      </div>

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
          deletingPartId={deletePartMutation.variables}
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
