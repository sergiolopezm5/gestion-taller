import { useMemo, useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { Form, TextFormField } from '@/components/ui/form'
import {
  createServiceTemplateLaborRequest,
  createServiceTemplatePartRequest,
  createServiceTemplateRequest,
  deleteServiceTemplateLaborRequest,
  deleteServiceTemplatePartRequest,
  getServiceTemplateByIdRequest,
  updateServiceTemplateLaborRequest,
  updateServiceTemplatePartRequest,
  updateServiceTemplateRequest,
} from '@/features/serviceTemplates/api/service-templates-api'
import { ServiceTemplateLaborsEditor } from '@/features/serviceTemplates/components/service-template-labors-editor'
import { ServiceTemplatePartsEditor } from '@/features/serviceTemplates/components/service-template-parts-editor'
import { ServiceTemplateSummary } from '@/features/serviceTemplates/components/service-template-summary'
import type {
  CreateServiceTemplateLaborDto,
  CreateServiceTemplatePartDto,
  ServiceTemplate,
  UpdateServiceTemplateLaborDto,
  UpdateServiceTemplatePartDto,
} from '@/features/serviceTemplates/model/types'
import {
  serviceTemplateBaseDefaults,
  serviceTemplateBasePayload,
  serviceTemplateBaseSchema,
  type ServiceTemplateBaseValues,
} from '@/features/serviceTemplates/model/service-template-form-schema'
import { SERVICE_TEMPLATE_LIMITS as L } from '@/features/serviceTemplates/model/limits'
import { getErrorMessage } from '@/shared/api/http-client'
import { queryClient } from '@/shared/api/query-client'
import { queryKeys } from '@/shared/api/query-keys'
import { applyServerErrors } from '@/shared/forms/server-errors'
import { formSubmitHandler } from '@/shared/forms/submit'
import { useDirtyRows } from '@/shared/forms/use-dirty-rows'
import { FormModal } from '@/shared/ui/form-modal'
import { LoadingState } from '@/shared/ui/states'

export function ServiceTemplateEditorDialog({
  ...props
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onCreateSuccess?: () => void
  template: ServiceTemplate | null
}) {
  const instanceKey = props.open ? (props.template?.id ?? 'new') : 'closed'

  return <ServiceTemplateEditorDialogContent key={instanceKey} {...props} />
}

function ServiceTemplateEditorDialogContent({
  open,
  onOpenChange,
  onCreateSuccess,
  template,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onCreateSuccess?: () => void
  template: ServiceTemplate | null
}) {
  const [activeTemplateId, setActiveTemplateId] = useState<string | null>(template?.id ?? null)
  const [actionError, setActionError] = useState<string>()
  const { hasDirtyRows, report } = useDirtyRows()
  const form = useForm<ServiceTemplateBaseValues>({
    resolver: zodResolver(serviceTemplateBaseSchema),
    mode: 'onTouched',
    shouldFocusError: false,
    defaultValues: serviceTemplateBaseDefaults(template),
  })

  const isCreateMode = !activeTemplateId

  const detailQuery = useQuery({
    queryKey: activeTemplateId ? queryKeys.serviceTemplateDetail(activeTemplateId) : ['service-template-detail', 'new'],
    queryFn: () => getServiceTemplateByIdRequest(activeTemplateId!),
    enabled: open && Boolean(activeTemplateId),
  })

  const saveBaseMutation = useMutation({
    mutationFn: (values: ServiceTemplateBaseValues) =>
      activeTemplateId
        ? updateServiceTemplateRequest(activeTemplateId, serviceTemplateBasePayload(values))
        : createServiceTemplateRequest(serviceTemplateBasePayload(values)),
    onSuccess: async (saved) => {
      const created = !activeTemplateId
      setActiveTemplateId(saved.id)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.serviceTemplates('false') }),
        queryClient.invalidateQueries({ queryKey: queryKeys.serviceTemplates('true') }),
        queryClient.invalidateQueries({ queryKey: queryKeys.serviceTemplates('all') }),
        queryClient.invalidateQueries({ queryKey: queryKeys.serviceTemplateDetail(saved.id) }),
      ])
      if (created) onCreateSuccess?.()
    },
  })

  const refreshDetail = () => queryClient.invalidateQueries({ queryKey: queryKeys.serviceTemplateDetail(activeTemplateId!) })

  const createLaborMutation = useMutation({
    mutationFn: (payload: CreateServiceTemplateLaborDto) =>
      createServiceTemplateLaborRequest(activeTemplateId!, payload),
    onSuccess: refreshDetail,
  })

  const updateLaborMutation = useMutation({
    mutationFn: ({ laborId, payload }: { laborId: string; payload: UpdateServiceTemplateLaborDto }) =>
      updateServiceTemplateLaborRequest(activeTemplateId!, laborId, payload),
    onSuccess: refreshDetail,
  })

  const deleteLaborMutation = useMutation({
    mutationFn: (laborId: string) => deleteServiceTemplateLaborRequest(activeTemplateId!, laborId),
    onSuccess: refreshDetail,
  })

  const createPartMutation = useMutation({
    mutationFn: (payload: CreateServiceTemplatePartDto) =>
      createServiceTemplatePartRequest(activeTemplateId!, payload),
    onSuccess: refreshDetail,
  })

  const updatePartMutation = useMutation({
    mutationFn: ({ partId, payload }: { partId: string; payload: UpdateServiceTemplatePartDto }) =>
      updateServiceTemplatePartRequest(activeTemplateId!, partId, payload),
    onSuccess: refreshDetail,
  })

  const deletePartMutation = useMutation({
    mutationFn: (partId: string) => deleteServiceTemplatePartRequest(activeTemplateId!, partId),
    onSuccess: refreshDetail,
  })

  const currentTemplate = useMemo(() => {
    if (detailQuery.data) return detailQuery.data
    if (template && activeTemplateId === template.id) return template
    return null
  }, [activeTemplateId, detailQuery.data, template])

  const nestedDisabled = !activeTemplateId

  /** Limpia el aviso y lanza la acción: los errores de campo los gestiona quien llama y el resto va al aviso. */
  function start<T>(action: () => Promise<T>) {
    setActionError(undefined)
    return action()
  }

  function removeWith(action: () => Promise<unknown>) {
    setActionError(undefined)
    action().catch((error) => setActionError(getErrorMessage(error)))
  }

  async function saveBase(values: ServiceTemplateBaseValues) {
    setActionError(undefined)
    try {
      const saved = await saveBaseMutation.mutateAsync(values)
      form.reset({ name: saved.name, description: saved.description ?? '' })
    } catch (error) {
      setActionError(applyServerErrors(form, error))
    }
  }

  return (
    <FormModal
      open={open}
      onOpenChange={onOpenChange}
      title={isCreateMode ? 'Nuevo servicio predeterminado' : 'Editar servicio predeterminado'}
      description="Define datos base, labores y materiales reutilizables para futuras órdenes."
      formId="service-template-editor-form"
      submitLabel={isCreateMode ? 'Crear plantilla' : 'Guardar datos base'}
      isSubmitting={saveBaseMutation.isPending}
      isDirty={form.formState.isDirty || hasDirtyRows}
      errorMessage={actionError}
      maxWidthClassName="max-w-5xl"
    >
      <div className="space-y-5">
        <Form {...form}>
          <form
            id="service-template-editor-form"
            noValidate
            className="grid items-start gap-4 rounded-xl border p-4 md:grid-cols-2"
            onSubmit={formSubmitHandler(form, saveBase)}
          >
            <TextFormField name="name" label="Nombre" max={L.name} required />
            <TextFormField name="description" label="Descripción" max={L.description} multiline rows={2} />
          </form>
        </Form>

        {activeTemplateId && detailQuery.isLoading ? <LoadingState label="Cargando plantilla..." /> : null}

        <ServiceTemplateSummary
          template={{
            labors: currentTemplate?.labors ?? [],
            parts: currentTemplate?.parts ?? [],
          }}
        />

        <ServiceTemplateLaborsEditor
          labors={currentTemplate?.labors ?? []}
          disabled={nestedDisabled}
          onCreate={(payload) => start(() => createLaborMutation.mutateAsync(payload))}
          onUpdate={(laborId, payload) => start(() => updateLaborMutation.mutateAsync({ laborId, payload }))}
          onDelete={(laborId) => removeWith(() => deleteLaborMutation.mutateAsync(laborId))}
          onError={setActionError}
          onDirtyChange={report}
        />

        <ServiceTemplatePartsEditor
          parts={currentTemplate?.parts ?? []}
          disabled={nestedDisabled}
          onCreate={(payload) => start(() => createPartMutation.mutateAsync(payload))}
          onUpdate={(partId, payload) => start(() => updatePartMutation.mutateAsync({ partId, payload }))}
          onDelete={(partId) => removeWith(() => deletePartMutation.mutateAsync(partId))}
          onError={setActionError}
          onDirtyChange={report}
        />
      </div>
    </FormModal>
  )
}
