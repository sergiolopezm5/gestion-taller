import { Plus, Search } from 'lucide-react'
import { useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { applyInspectionTemplateToWorkOrderRequest, getWorkOrderInspectionsRequest } from '@/features/workOrderInspections/api/work-order-inspections-api'
import { ApplyInspectionTemplateDialog } from '@/features/workOrderInspections/components/apply-inspection-template-dialog'
import { InspectionCard } from '@/features/workOrderInspections/components/inspection-card'
import { queryClient } from '@/shared/api/query-client'
import { queryKeys } from '@/shared/api/query-keys'
import { EmptyState, ErrorState, LoadingState } from '@/shared/ui/states'

export function InspectionsTab({ workOrderId }: { workOrderId: string }) {
  const [search, setSearch] = useState('')
  const [dialogOpen, setDialogOpen] = useState(false)

  const inspectionsQuery = useQuery({
    queryKey: queryKeys.workOrderInspections(workOrderId),
    queryFn: () => getWorkOrderInspectionsRequest(workOrderId),
  })

  const applyMutation = useMutation({
    mutationFn: (templateId: string) =>
      applyInspectionTemplateToWorkOrderRequest(workOrderId, templateId),
    onSuccess: async () => {
      setDialogOpen(false)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.workOrderInspections(workOrderId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.workOrderDetail(workOrderId) }),
      ])
    },
  })

  const inspections = (inspectionsQuery.data ?? []).filter((inspection) => {
    const q = search.trim().toLowerCase()
    if (!q) return true
    return [inspection.nameSnapshot, inspection.descriptionSnapshot ?? '']
      .join(' ')
      .toLowerCase()
      .includes(q)
  })

  return (
    <section className="space-y-4">
      <div className="rounded-2xl border bg-white p-3 shadow-sm">
        <div className="flex flex-col gap-3 md:flex-row md:items-center">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Buscar inspecciones..."
              className="pl-9"
            />
          </div>
          <Button onClick={() => setDialogOpen(true)}>
            <Plus className="h-4 w-4" />
            Nueva inspección
          </Button>
        </div>
      </div>

      {inspectionsQuery.isLoading ? <LoadingState label="Cargando inspecciones..." /> : null}
      {inspectionsQuery.error ? <ErrorState message={inspectionsQuery.error.message} /> : null}
      {applyMutation.error ? <ErrorState message={applyMutation.error.message} /> : null}

      {inspectionsQuery.data && inspections.length === 0 ? (
        <EmptyState
          title={search ? 'Sin resultados' : 'Sin inspecciones'}
          subtitle={
            search
              ? 'Prueba otra búsqueda.'
              : 'Aplica una plantilla desde settings para empezar a inspeccionar.'
          }
        />
      ) : null}

      {inspections.map((inspection) => (
        <InspectionCard key={inspection.id} workOrderId={workOrderId} inspection={inspection} />
      ))}

      <ApplyInspectionTemplateDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        workOrderId={workOrderId}
        onApply={(templateId) => applyMutation.mutate(templateId)}
        isSubmitting={applyMutation.isPending}
        errorMessage={applyMutation.error?.message}
      />
    </section>
  )
}
