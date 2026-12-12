import { useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { applyInspectionTemplateToWorkOrderRequest, getWorkOrderInspectionsRequest } from '@/features/workOrderInspections/api/work-order-inspections-api'
import { ApplyInspectionTemplateDialog } from '@/features/workOrderInspections/components/apply-inspection-template-dialog'
import { InspectionCard } from '@/features/workOrderInspections/components/inspection-card'
import { getErrorMessage } from '@/shared/api/http-client'
import { queryClient } from '@/shared/api/query-client'
import { queryKeys } from '@/shared/api/query-keys'
import { EmptyState, ErrorState, LoadingState } from '@/shared/ui/states'
import { WorkOrderTabToolbar } from '@/features/workOrders/components/work-order-tab-toolbar'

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
      <WorkOrderTabToolbar
        search={search}
        onSearchChange={setSearch}
        placeholder="Buscar inspecciones..."
        onAction={() => setDialogOpen(true)}
        actionLabel="Nueva inspección"
      />

      {inspectionsQuery.isLoading ? <LoadingState label="Cargando inspecciones..." /> : null}
      {inspectionsQuery.error ? <ErrorState message={getErrorMessage(inspectionsQuery.error)} /> : null}
      {applyMutation.error ? <ErrorState message={getErrorMessage(applyMutation.error)} /> : null}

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
        errorMessage={applyMutation.error ? getErrorMessage(applyMutation.error) : undefined}
      />
    </section>
  )
}
