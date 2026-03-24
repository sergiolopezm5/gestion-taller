import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Search } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { getInspectionTemplatesRequest } from '@/features/inspectionTemplates/api/inspection-templates-api'
import { getWorkOrderInspectionsRequest } from '@/features/workOrderInspections/api/work-order-inspections-api'
import type { WorkOrderInspection } from '@/features/workOrderInspections/model/types'
import { queryKeys } from '@/shared/api/query-keys'
import { FormModal } from '@/shared/ui/form-modal'
import { ErrorState, LoadingState } from '@/shared/ui/states'
import { cn } from '@/lib/utils'

export function ApplyInspectionTemplateDialog({
  open,
  onOpenChange,
  workOrderId,
  serviceId,
  onApply,
  isSubmitting,
  errorMessage,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  workOrderId: string
  serviceId?: string | null
  onApply: (templateId: string) => void
  isSubmitting?: boolean
  errorMessage?: string
}) {
  const [search, setSearch] = useState('')

  const templatesQuery = useQuery({
    queryKey: queryKeys.inspectionTemplates('false'),
    queryFn: () => getInspectionTemplatesRequest({ archived: 'false' }),
    enabled: open,
  })

  const inspectionsQuery = useQuery({
    queryKey: queryKeys.workOrderInspections(workOrderId),
    queryFn: () => getWorkOrderInspectionsRequest(workOrderId),
    enabled: open && Boolean(workOrderId),
  })

  const inspectionsByTemplateId = useMemo(() => {
    const map = new Map<string, WorkOrderInspection>()
    for (const inspection of inspectionsQuery.data ?? []) {
      if (!inspection.templateId) continue
      map.set(inspection.templateId, inspection)
    }
    return map
  }, [inspectionsQuery.data])

  const filteredTemplates = useMemo(() => {
    const q = search.trim().toLowerCase()
    const list = templatesQuery.data ?? []
    if (!q) return list
    return list.filter((template) =>
      [template.name, template.description ?? ''].join(' ').toLowerCase().includes(q),
    )
  }, [search, templatesQuery.data])

  const combinedError = errorMessage || templatesQuery.error?.message || inspectionsQuery.error?.message

  return (
    <FormModal
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) setSearch('')
        onOpenChange(nextOpen)
      }}
      title={serviceId ? 'Añadir inspección al servicio' : 'Añadir inspección'}
      description={
        serviceId
          ? 'Busca una plantilla activa. Si ya existe en la OT, se vinculará a este servicio sin duplicarla.'
          : 'Busca una plantilla activa. Si ya existe en la OT, se reutilizará la inspección existente.'
      }
      formId="apply-inspection-template-form"
      submitLabel="Listo"
      submitDisabled
      errorMessage={combinedError}
      maxWidthClassName="max-w-2xl"
    >
      <form id="apply-inspection-template-form" className="space-y-4" onSubmit={(event) => event.preventDefault()}>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Buscar inspección..."
            className="pl-9"
          />
        </div>

        {templatesQuery.isLoading || inspectionsQuery.isLoading ? (
          <LoadingState label="Cargando plantillas de inspección..." />
        ) : null}

        {!templatesQuery.isLoading && !inspectionsQuery.isLoading && combinedError ? (
          <ErrorState message={combinedError} />
        ) : null}

        {!templatesQuery.isLoading && !inspectionsQuery.isLoading && !combinedError ? (
          <div className="max-h-[420px] overflow-y-auto rounded-xl border">
            {filteredTemplates.length === 0 ? (
              <div className="px-4 py-6 text-sm text-muted-foreground">
                {search ? 'Sin resultados para esa búsqueda.' : 'No hay plantillas activas disponibles.'}
              </div>
            ) : (
              filteredTemplates.map((template, index) => {
                const inspection = inspectionsByTemplateId.get(template.id)
                const isAddedToWorkOrder = Boolean(inspection)
                const isLinkedToService = Boolean(
                  serviceId && inspection?.linkedServices.some((linkedService) => linkedService.id === serviceId),
                )
                const isDisabled = Boolean(isSubmitting) || (!serviceId && isAddedToWorkOrder) || isLinkedToService
                const badgeLabel = isLinkedToService
                  ? 'Añadida'
                  : isAddedToWorkOrder
                    ? serviceId
                      ? 'Vincular'
                      : 'Añadida'
                    : `${template._count?.sections ?? 0} secciones`

                return (
                  <button
                    key={template.id}
                    type="button"
                    onClick={() => onApply(template.id)}
                    disabled={isDisabled}
                    className={cn(
                      'flex w-full items-start justify-between gap-4 px-4 py-3 text-left transition-colors',
                      index > 0 && 'border-t',
                      !isDisabled && 'hover:bg-muted/20',
                    )}
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-slate-900">{template.name}</p>
                      <p className="mt-1 text-sm text-muted-foreground">
                        {template.description?.trim() || 'Plantilla activa de inspección'}
                      </p>
                    </div>
                    <span
                      className={cn(
                        'shrink-0 rounded-full px-2.5 py-1 text-xs font-medium',
                        isLinkedToService || (!serviceId && isAddedToWorkOrder)
                          ? 'bg-emerald-100 text-emerald-700'
                          : isAddedToWorkOrder
                            ? 'bg-blue-100 text-blue-700'
                            : 'bg-slate-100 text-slate-700',
                      )}
                    >
                      {isSubmitting ? 'Guardando...' : badgeLabel}
                    </span>
                  </button>
                )
              })
            )}
          </div>
        ) : null}
      </form>
    </FormModal>
  )
}
