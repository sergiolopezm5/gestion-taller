import { useMemo, useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Input } from '@/components/ui/input'
import { applyServiceTemplateRequest } from '@/features/workOrderServices/api/work-order-services-api'
import { getServiceTemplatesRequest } from '@/features/serviceTemplates/api/service-templates-api'
import { ServiceTemplatePickerList } from '@/features/serviceTemplates/components/service-template-picker-list'
import type { ServiceTemplate } from '@/features/serviceTemplates/model/types'
import { queryClient } from '@/shared/api/query-client'
import { queryKeys } from '@/shared/api/query-keys'
import { FormModal } from '@/shared/ui/form-modal'
import { ErrorState, LoadingState } from '@/shared/ui/states'

export function ApplyServiceTemplateDialog({
  open,
  onOpenChange,
  workOrderId,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  workOrderId: string
}) {
  const [search, setSearch] = useState('')

  const templatesQuery = useQuery({
    queryKey: queryKeys.serviceTemplates('false'),
    queryFn: () => getServiceTemplatesRequest({ archived: 'false' }),
    enabled: open,
  })

  const applyMutation = useMutation({
    mutationFn: (templateId: string) => applyServiceTemplateRequest(workOrderId, { templateId }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.workOrderServices(workOrderId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.workOrderParts(workOrderId) }),
      ])
      onOpenChange(false)
    },
  })

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return templatesQuery.data ?? []
    return (templatesQuery.data ?? []).filter((template) =>
      [template.name, template.description ?? ''].join(' ').toLowerCase().includes(q),
    )
  }, [search, templatesQuery.data])

  return (
    <FormModal
      open={open}
      onOpenChange={onOpenChange}
      title="Añadir servicio predeterminado"
      description="Selecciona una plantilla activa. Se aplicará como snapshot sobre esta orden."
      formId="apply-service-template-form"
      submitLabel="Listo"
      onCancel={() => setSearch('')}
      maxWidthClassName="max-w-4xl"
      errorMessage={applyMutation.error?.message}
    >
      <form
        id="apply-service-template-form"
        onSubmit={(event) => {
          event.preventDefault()
          onOpenChange(false)
        }}
        className="space-y-4"
      >
        <Input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Buscar servicios predeterminados..."
        />

        {templatesQuery.isLoading ? <LoadingState label="Cargando servicios predeterminados..." /> : null}
        {templatesQuery.error ? <ErrorState message={templatesQuery.error.message} /> : null}
        {templatesQuery.data ? (
          <ServiceTemplatePickerList
            templates={filtered}
            applyingTemplateId={applyMutation.variables ?? null}
            onApply={(template: ServiceTemplate) => applyMutation.mutate(template.id)}
          />
        ) : null}
      </form>
    </FormModal>
  )
}
