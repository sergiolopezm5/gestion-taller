import { useMemo, useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { Form } from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { applyServiceTemplateRequest } from '@/features/workOrderServices/api/work-order-services-api'
import { getServiceTemplatesRequest } from '@/features/serviceTemplates/api/service-templates-api'
import { ServiceTemplatePickerList } from '@/features/serviceTemplates/components/service-template-picker-list'
import {
  applyServiceTemplateSchema,
  type ApplyServiceTemplateValues,
} from '@/features/serviceTemplates/model/service-template-form-schema'
import type { ServiceTemplate } from '@/features/serviceTemplates/model/types'
import { queryClient } from '@/shared/api/query-client'
import { queryKeys } from '@/shared/api/query-keys'
import { getErrorMessage } from '@/shared/api/http-client'
import { applyServerErrors } from '@/shared/forms/server-errors'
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
  // La búsqueda filtra la lista y no es un dato del formulario.
  const [search, setSearch] = useState('')
  const [serverError, setServerError] = useState<string>()
  const form = useForm<ApplyServiceTemplateValues>({
    resolver: zodResolver(applyServiceTemplateSchema),
    defaultValues: { templateId: '' },
    shouldFocusError: false,
  })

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

  async function apply(template: ServiceTemplate) {
    form.setValue('templateId', template.id)
    setServerError(undefined)
    try {
      await applyMutation.mutateAsync(template.id)
    } catch (error) {
      setServerError(applyServerErrors(form, error))
    }
  }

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
      onCancel={() => {
        setSearch('')
        setServerError(undefined)
      }}
      maxWidthClassName="max-w-4xl"
      errorMessage={serverError}
    >
      <Form {...form}>
        <form
          id="apply-service-template-form"
          noValidate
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
            aria-label="Buscar servicios predeterminados"
            maxLength={200}
          />

          {templatesQuery.isLoading ? <LoadingState label="Cargando servicios predeterminados..." /> : null}
          {templatesQuery.error ? <ErrorState message={getErrorMessage(templatesQuery.error)} /> : null}
          {templatesQuery.data ? (
            <ServiceTemplatePickerList
              templates={filtered}
              applyingTemplateId={applyMutation.isPending ? (applyMutation.variables ?? null) : null}
              onApply={(template: ServiceTemplate) => void apply(template)}
            />
          ) : null}
        </form>
      </Form>
    </FormModal>
  )
}
