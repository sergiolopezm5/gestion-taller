import { useMemo, useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Form, TextFormField } from '@/components/ui/form'
import {
  createInspectionTemplateItemRequest,
  createInspectionTemplateRequest,
  createInspectionTemplateSectionRequest,
  deleteInspectionTemplateItemRequest,
  deleteInspectionTemplateSectionRequest,
  getInspectionTemplateByIdRequest,
  reorderInspectionTemplateItemsRequest,
  reorderInspectionTemplateSectionsRequest,
  updateInspectionTemplateItemRequest,
  updateInspectionTemplateRequest,
  updateInspectionTemplateSectionRequest,
} from '@/features/inspectionTemplates/api/inspection-templates-api'
import { InspectionTemplateSectionRow } from '@/features/inspectionTemplates/components/inspection-template-section-row'
import { INSPECTION_TEMPLATE_LIMITS as L } from '@/features/inspectionTemplates/model/limits'
import {
  inspectionTemplateBaseDefaults,
  inspectionTemplateBasePayload,
  inspectionTemplateBaseSchema,
  type InspectionTemplateBaseValues,
} from '@/features/inspectionTemplates/model/inspection-template-form-schema'
import type {
  InspectionTemplate,
  InspectionTemplateSection,
  UpdateInspectionTemplateItemDto,
  UpdateInspectionTemplateSectionDto,
} from '@/features/inspectionTemplates/model/types'
import { getErrorMessage } from '@/shared/api/http-client'
import { queryClient } from '@/shared/api/query-client'
import { queryKeys } from '@/shared/api/query-keys'
import { applyServerErrors } from '@/shared/forms/server-errors'
import { formSubmitHandler } from '@/shared/forms/submit'
import { useDirtyRows } from '@/shared/forms/use-dirty-rows'
import { FormModal } from '@/shared/ui/form-modal'
import { LoadingState } from '@/shared/ui/states'

export function InspectionTemplateEditorDialog({
  ...props
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onCreateSuccess?: () => void
  template: InspectionTemplate | null
}) {
  const instanceKey = props.open ? (props.template?.id ?? 'new') : 'closed'

  return <InspectionTemplateEditorDialogContent key={instanceKey} {...props} />
}

function InspectionTemplateEditorDialogContent({
  open,
  onOpenChange,
  onCreateSuccess,
  template,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onCreateSuccess?: () => void
  template: InspectionTemplate | null
}) {
  const [activeTemplateId, setActiveTemplateId] = useState<string | null>(template?.id ?? null)
  const [actionError, setActionError] = useState<string>()
  const { hasDirtyRows, report } = useDirtyRows()
  const form = useForm<InspectionTemplateBaseValues>({
    resolver: zodResolver(inspectionTemplateBaseSchema),
    mode: 'onTouched',
    shouldFocusError: false,
    defaultValues: inspectionTemplateBaseDefaults(template),
  })

  const detailQuery = useQuery({
    queryKey: activeTemplateId
      ? queryKeys.inspectionTemplateDetail(activeTemplateId)
      : ['inspection-template-detail', 'new'],
    queryFn: () => getInspectionTemplateByIdRequest(activeTemplateId!),
    enabled: open && Boolean(activeTemplateId),
  })

  const refreshTemplates = async (id?: string) => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.inspectionTemplates('false') }),
      queryClient.invalidateQueries({ queryKey: queryKeys.inspectionTemplates('true') }),
      queryClient.invalidateQueries({ queryKey: queryKeys.inspectionTemplates('all') }),
      ...(id ? [queryClient.invalidateQueries({ queryKey: queryKeys.inspectionTemplateDetail(id) })] : []),
    ])
  }
  const refreshCurrent = () => refreshTemplates(activeTemplateId!)

  const saveBaseMutation = useMutation({
    mutationFn: (values: InspectionTemplateBaseValues) =>
      activeTemplateId
        ? updateInspectionTemplateRequest(activeTemplateId, inspectionTemplateBasePayload(values))
        : createInspectionTemplateRequest(inspectionTemplateBasePayload(values)),
    onSuccess: async (saved) => {
      const created = !activeTemplateId
      setActiveTemplateId(saved.id)
      await refreshTemplates(saved.id)
      if (created) onCreateSuccess?.()
    },
  })

  const createSectionMutation = useMutation({
    mutationFn: (payload: { title: string; description?: string | null }) =>
      createInspectionTemplateSectionRequest(activeTemplateId!, payload),
    onSuccess: refreshCurrent,
  })

  const updateSectionMutation = useMutation({
    mutationFn: ({ sectionId, payload }: { sectionId: string; payload: UpdateInspectionTemplateSectionDto }) =>
      updateInspectionTemplateSectionRequest(activeTemplateId!, sectionId, payload),
    onSuccess: refreshCurrent,
  })

  const deleteSectionMutation = useMutation({
    mutationFn: (sectionId: string) => deleteInspectionTemplateSectionRequest(activeTemplateId!, sectionId),
    onSuccess: refreshCurrent,
  })

  const reorderSectionsMutation = useMutation({
    mutationFn: (sections: InspectionTemplateSection[]) =>
      reorderInspectionTemplateSectionsRequest(
        activeTemplateId!,
        sections.map((section, index) => ({ id: section.id, position: index })),
      ),
    onSuccess: refreshCurrent,
  })

  const createItemMutation = useMutation({
    mutationFn: ({ sectionId, title }: { sectionId: string; title: string }) =>
      createInspectionTemplateItemRequest(sectionId, { title }),
    onSuccess: refreshCurrent,
  })

  const updateItemMutation = useMutation({
    mutationFn: ({ itemId, payload }: { itemId: string; payload: UpdateInspectionTemplateItemDto }) =>
      updateInspectionTemplateItemRequest(itemId, payload),
    onSuccess: refreshCurrent,
  })

  const deleteItemMutation = useMutation({
    mutationFn: (itemId: string) => deleteInspectionTemplateItemRequest(itemId),
    onSuccess: refreshCurrent,
  })

  const reorderItemsMutation = useMutation({
    mutationFn: (section: InspectionTemplateSection) =>
      reorderInspectionTemplateItemsRequest(
        section.id,
        (section.items ?? []).map((item, index) => ({ id: item.id, position: index })),
      ),
    onSuccess: refreshCurrent,
  })

  const currentTemplate = useMemo(() => {
    if (detailQuery.data) return detailQuery.data
    if (template && activeTemplateId === template.id) return template
    return null
  }, [activeTemplateId, detailQuery.data, template])

  const nestedDisabled = !activeTemplateId
  const sections = currentTemplate?.sections ?? []
  const reordering = reorderSectionsMutation.isPending || reorderItemsMutation.isPending

  /** Lanza una acción de la estructura (alta, baja, orden): sus errores van al aviso del modal, en español. */
  function run(action: () => Promise<unknown>) {
    setActionError(undefined)
    action().catch((error) => setActionError(getErrorMessage(error)))
  }

  /** Edición de una fila: el error lo recoge la fila (su campo o el aviso). */
  function startUpdate<T>(action: () => Promise<T>) {
    setActionError(undefined)
    return action()
  }

  function swap<T>(list: T[], index: number, direction: -1 | 1) {
    const next = [...list]
    ;[next[index + direction], next[index]] = [next[index], next[index + direction]]
    return next
  }

  async function saveBase(values: InspectionTemplateBaseValues) {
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
      title={activeTemplateId ? 'Editar plantilla de inspección' : 'Nueva plantilla de inspección'}
      description="Define secciones e ítems reutilizables para inspecciones por orden de trabajo."
      formId="inspection-template-editor-form"
      submitLabel={activeTemplateId ? 'Guardar base' : 'Crear plantilla'}
      isSubmitting={saveBaseMutation.isPending}
      isDirty={form.formState.isDirty || hasDirtyRows}
      errorMessage={actionError}
      maxWidthClassName="max-w-5xl"
    >
      <div className="space-y-5">
        <Form {...form}>
          <form
            id="inspection-template-editor-form"
            noValidate
            className="grid items-start gap-4 rounded-xl border p-4 md:grid-cols-2"
            onSubmit={formSubmitHandler(form, saveBase)}
          >
            <TextFormField name="name" label="Nombre" max={L.name} required />
            <TextFormField name="description" label="Descripción" max={L.description} multiline rows={2} />
          </form>
        </Form>

        {activeTemplateId && detailQuery.isLoading ? <LoadingState label="Cargando plantilla..." /> : null}

        <div className="space-y-4 rounded-xl border p-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="font-medium">Secciones</h3>
              <p className="text-sm text-muted-foreground">Guarda la plantilla primero para poder añadir estructura.</p>
            </div>
            <Button
              type="button"
              variant="outline"
              disabled={nestedDisabled}
              onClick={() =>
                run(() => createSectionMutation.mutateAsync({ title: `Sección ${sections.length + 1}` }))
              }
            >
              Añadir sección
            </Button>
          </div>

          {sections.map((section, sectionIndex) => (
            <InspectionTemplateSectionRow
              key={section.id}
              section={section}
              index={sectionIndex}
              count={sections.length}
              busy={reordering}
              onUpdateSection={(sectionId, payload) =>
                startUpdate(() => updateSectionMutation.mutateAsync({ sectionId, payload }))
              }
              onMoveSection={(index, direction) => run(() => reorderSectionsMutation.mutateAsync(swap(sections, index, direction)))}
              onDeleteSection={(sectionId) => run(() => deleteSectionMutation.mutateAsync(sectionId))}
              onUpdateItem={(itemId, payload) => startUpdate(() => updateItemMutation.mutateAsync({ itemId, payload }))}
              onMoveItem={(parent, index, direction) =>
                run(() =>
                  reorderItemsMutation.mutateAsync({ ...parent, items: swap(parent.items ?? [], index, direction) }),
                )
              }
              onDeleteItem={(itemId) => run(() => deleteItemMutation.mutateAsync(itemId))}
              onCreateItem={(parent) =>
                run(() =>
                  createItemMutation.mutateAsync({
                    sectionId: parent.id,
                    title: `Ítem ${(parent.items?.length ?? 0) + 1}`,
                  }),
                )
              }
              onError={setActionError}
              onDirtyChange={report}
            />
          ))}
        </div>
      </div>
    </FormModal>
  )
}
