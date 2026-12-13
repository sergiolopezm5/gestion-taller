import { useMemo, useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useQuery } from '@tanstack/react-query'
import { Search } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { Form } from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { getInspectionTemplatesRequest } from '@/features/inspectionTemplates/api/inspection-templates-api'
import { getWorkOrderInspectionsRequest } from '@/features/workOrderInspections/api/work-order-inspections-api'
import type { WorkOrderInspection } from '@/features/workOrderInspections/model/types'
import { getErrorMessage } from '@/shared/api/http-client'
import { queryKeys } from '@/shared/api/query-keys'
import { FormModal } from '@/shared/ui/form-modal'
import { LoadingState } from '@/shared/ui/states'
import { cn } from '@/lib/utils'

/** La acción va en el botón de cada plantilla; el formulario solo recuerda cuál se eligió. */
const applyInspectionTemplateSchema = z.object({ templateId: z.string() })
type ApplyInspectionTemplateValues = z.infer<typeof applyInspectionTemplateSchema>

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
  // La búsqueda filtra la lista y no es un dato del formulario.
  const [search, setSearch] = useState('')
  const form = useForm<ApplyInspectionTemplateValues>({
    resolver: zodResolver(applyInspectionTemplateSchema),
    defaultValues: { templateId: '' },
    shouldFocusError: false,
  })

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

  const loadError = templatesQuery.error || inspectionsQuery.error
  const loading = templatesQuery.isLoading || inspectionsQuery.isLoading
  const banner = errorMessage || (loadError ? getErrorMessage(loadError) : undefined)

  return (
    <FormModal
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          setSearch('')
          form.reset()
        }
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
      errorMessage={banner}
      maxWidthClassName="max-w-2xl"
    >
      <Form {...form}>
        <form
          id="apply-inspection-template-form"
          noValidate
          className="space-y-4"
          onSubmit={(event) => {
            // No envía nada: elegir una plantilla aplica al momento y «Listo» cierra.
            event.preventDefault()
            onOpenChange(false)
          }}
        >
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Buscar inspección..."
              aria-label="Buscar inspección"
              maxLength={200}
              className="pl-9"
            />
          </div>

          {loading ? <LoadingState label="Cargando plantillas de inspección..." /> : null}

          {!loading && !loadError ? (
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
                      onClick={() => {
                        form.setValue('templateId', template.id)
                        onApply(template.id)
                      }}
                      disabled={isDisabled}
                      className={cn(
                        'flex w-full items-start justify-between gap-4 px-4 py-3 text-left transition-colors',
                        index > 0 && 'border-t',
                        !isDisabled && 'hover:bg-muted/20',
                      )}
                    >
                      <div className="min-w-0">
                        <p className="font-medium text-foreground">{template.name}</p>
                        <p className="mt-1 text-sm text-muted-foreground">
                          {template.description?.trim() || 'Plantilla activa de inspección'}
                        </p>
                      </div>
                      <span
                        className={cn(
                          'shrink-0 rounded-full px-2.5 py-1 text-xs font-medium',
                          isLinkedToService || (!serviceId && isAddedToWorkOrder)
                            ? 'bg-success/10 text-success'
                            : isAddedToWorkOrder
                              ? 'bg-info/10 text-info'
                              : 'bg-muted text-muted-foreground',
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
      </Form>
    </FormModal>
  )
}
