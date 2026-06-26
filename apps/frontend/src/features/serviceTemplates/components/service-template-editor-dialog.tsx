import { useMemo, useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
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
import { queryClient } from '@/shared/api/query-client'
import { queryKeys } from '@/shared/api/query-keys'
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
  const [name, setName] = useState(template?.name ?? '')
  const [description, setDescription] = useState(template?.description ?? '')

  const isCreateMode = !activeTemplateId

  const detailQuery = useQuery({
    queryKey: activeTemplateId ? queryKeys.serviceTemplateDetail(activeTemplateId) : ['service-template-detail', 'new'],
    queryFn: () => getServiceTemplateByIdRequest(activeTemplateId!),
    enabled: open && Boolean(activeTemplateId),
  })

  const saveBaseMutation = useMutation({
    mutationFn: async () => {
      if (!activeTemplateId) {
        const created = await createServiceTemplateRequest({
          name: name.trim(),
          description: description.trim() || null,
        })
        return created
      }

      const updated = await updateServiceTemplateRequest(activeTemplateId, {
        name: name.trim(),
        description: description.trim() || null,
      })
      return updated
    },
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

  const createLaborMutation = useMutation({
    mutationFn: (payload: CreateServiceTemplateLaborDto) =>
      createServiceTemplateLaborRequest(activeTemplateId!, payload),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.serviceTemplateDetail(activeTemplateId!) })
    },
  })

  const updateLaborMutation = useMutation({
    mutationFn: ({ laborId, payload }: { laborId: string; payload: UpdateServiceTemplateLaborDto }) =>
      updateServiceTemplateLaborRequest(activeTemplateId!, laborId, payload),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.serviceTemplateDetail(activeTemplateId!) })
    },
  })

  const deleteLaborMutation = useMutation({
    mutationFn: (laborId: string) => deleteServiceTemplateLaborRequest(activeTemplateId!, laborId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.serviceTemplateDetail(activeTemplateId!) })
    },
  })

  const createPartMutation = useMutation({
    mutationFn: (payload: CreateServiceTemplatePartDto) =>
      createServiceTemplatePartRequest(activeTemplateId!, payload),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.serviceTemplateDetail(activeTemplateId!) })
    },
  })

  const updatePartMutation = useMutation({
    mutationFn: ({ partId, payload }: { partId: string; payload: UpdateServiceTemplatePartDto }) =>
      updateServiceTemplatePartRequest(activeTemplateId!, partId, payload),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.serviceTemplateDetail(activeTemplateId!) })
    },
  })

  const deletePartMutation = useMutation({
    mutationFn: (partId: string) => deleteServiceTemplatePartRequest(activeTemplateId!, partId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.serviceTemplateDetail(activeTemplateId!) })
    },
  })

  const currentTemplate = useMemo(() => {
    if (detailQuery.data) return detailQuery.data
    if (template && activeTemplateId === template.id) return template
    return null
  }, [activeTemplateId, detailQuery.data, template])

  const nestedDisabled = !activeTemplateId

  return (
    <FormModal
      open={open}
      onOpenChange={onOpenChange}
      title={isCreateMode ? 'Nuevo servicio predeterminado' : 'Editar servicio predeterminado'}
      description="Define datos base, labores y materiales reutilizables para futuras órdenes."
      formId="service-template-editor-form"
      submitLabel={isCreateMode ? 'Crear plantilla' : 'Guardar datos base'}
      isSubmitting={saveBaseMutation.isPending}
      submitDisabled={!name.trim()}
      errorMessage={
        saveBaseMutation.error?.message ||
        createLaborMutation.error?.message ||
        updateLaborMutation.error?.message ||
        deleteLaborMutation.error?.message ||
        createPartMutation.error?.message ||
        updatePartMutation.error?.message ||
        deletePartMutation.error?.message
      }
      maxWidthClassName="max-w-5xl"
    >
      <form
        id="service-template-editor-form"
        className="space-y-5"
        onSubmit={(event) => {
          event.preventDefault()
          if (!name.trim()) return
          saveBaseMutation.mutate()
        }}
      >
        <div className="grid gap-4 rounded-xl border p-4 md:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="service-template-name">Nombre</Label>
            <Input
              id="service-template-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="service-template-description">Descripción</Label>
            <Input
              id="service-template-description"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
            />
          </div>
        </div>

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
          onCreate={(payload) => createLaborMutation.mutate(payload)}
          onUpdate={(laborId, payload) => updateLaborMutation.mutate({ laborId, payload })}
          onDelete={(laborId) => deleteLaborMutation.mutate(laborId)}
        />

        <ServiceTemplatePartsEditor
          parts={currentTemplate?.parts ?? []}
          disabled={nestedDisabled}
          onCreate={(payload) => createPartMutation.mutate(payload)}
          onUpdate={(partId, payload) => updatePartMutation.mutate({ partId, payload })}
          onDelete={(partId) => deletePartMutation.mutate(partId)}
        />
      </form>
    </FormModal>
  )
}
