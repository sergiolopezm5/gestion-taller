import { useMemo, useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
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
import type {
  InspectionTemplate,
  InspectionTemplateItem,
  InspectionTemplateSection,
} from '@/features/inspectionTemplates/model/types'
import { queryClient } from '@/shared/api/query-client'
import { queryKeys } from '@/shared/api/query-keys'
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
  const [name, setName] = useState(template?.name ?? '')
  const [description, setDescription] = useState(template?.description ?? '')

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

  const saveBaseMutation = useMutation({
    mutationFn: async () => {
      if (!activeTemplateId) {
        return createInspectionTemplateRequest({
          name: name.trim(),
          description: description.trim() || null,
        })
      }

      return updateInspectionTemplateRequest(activeTemplateId, {
        name: name.trim(),
        description: description.trim() || null,
      })
    },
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
    onSuccess: async () => {
      await refreshTemplates(activeTemplateId!)
    },
  })

  const updateSectionMutation = useMutation({
    mutationFn: ({ sectionId, payload }: { sectionId: string; payload: Partial<InspectionTemplateSection> }) =>
      updateInspectionTemplateSectionRequest(activeTemplateId!, sectionId, payload),
    onSuccess: async () => {
      await refreshTemplates(activeTemplateId!)
    },
  })

  const deleteSectionMutation = useMutation({
    mutationFn: (sectionId: string) => deleteInspectionTemplateSectionRequest(activeTemplateId!, sectionId),
    onSuccess: async () => {
      await refreshTemplates(activeTemplateId!)
    },
  })

  const reorderSectionsMutation = useMutation({
    mutationFn: (sections: InspectionTemplateSection[]) =>
      reorderInspectionTemplateSectionsRequest(
        activeTemplateId!,
        sections.map((section, index) => ({ id: section.id, position: index })),
      ),
    onSuccess: async () => {
      await refreshTemplates(activeTemplateId!)
    },
  })

  const createItemMutation = useMutation({
    mutationFn: ({ sectionId, title }: { sectionId: string; title: string }) =>
      createInspectionTemplateItemRequest(sectionId, { title }),
    onSuccess: async () => {
      await refreshTemplates(activeTemplateId!)
    },
  })

  const updateItemMutation = useMutation({
    mutationFn: ({ itemId, payload }: { itemId: string; payload: Partial<InspectionTemplateItem> }) =>
      updateInspectionTemplateItemRequest(itemId, payload),
    onSuccess: async () => {
      await refreshTemplates(activeTemplateId!)
    },
  })

  const deleteItemMutation = useMutation({
    mutationFn: (itemId: string) => deleteInspectionTemplateItemRequest(itemId),
    onSuccess: async () => {
      await refreshTemplates(activeTemplateId!)
    },
  })

  const reorderItemsMutation = useMutation({
    mutationFn: (section: InspectionTemplateSection) =>
      reorderInspectionTemplateItemsRequest(
        section.id,
        (section.items ?? []).map((item, index) => ({ id: item.id, position: index })),
      ),
    onSuccess: async () => {
      await refreshTemplates(activeTemplateId!)
    },
  })

  const currentTemplate = useMemo(() => {
    if (detailQuery.data) return detailQuery.data
    if (template && activeTemplateId === template.id) return template
    return null
  }, [activeTemplateId, detailQuery.data, template])

  const nestedDisabled = !activeTemplateId
  const errorMessage =
    saveBaseMutation.error?.message ||
    createSectionMutation.error?.message ||
    updateSectionMutation.error?.message ||
    deleteSectionMutation.error?.message ||
    reorderSectionsMutation.error?.message ||
    createItemMutation.error?.message ||
    updateItemMutation.error?.message ||
    deleteItemMutation.error?.message ||
    reorderItemsMutation.error?.message

  return (
    <FormModal
      open={open}
      onOpenChange={onOpenChange}
      title={activeTemplateId ? 'Editar plantilla de inspección' : 'Nueva plantilla de inspección'}
      description="Define secciones e ítems reutilizables para inspecciones por orden de trabajo."
      formId="inspection-template-editor-form"
      submitLabel={activeTemplateId ? 'Guardar base' : 'Crear plantilla'}
      isSubmitting={saveBaseMutation.isPending}
      submitDisabled={!name.trim()}
      errorMessage={errorMessage}
      maxWidthClassName="max-w-5xl"
    >
      <form
        id="inspection-template-editor-form"
        className="space-y-5"
        onSubmit={(event) => {
          event.preventDefault()
          if (!name.trim()) return
          saveBaseMutation.mutate()
        }}
      >
        <div className="grid gap-4 rounded-xl border p-4 md:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="inspection-template-name">Nombre</Label>
            <Input id="inspection-template-name" value={name} onChange={(event) => setName(event.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="inspection-template-description">Descripción</Label>
            <Input
              id="inspection-template-description"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
            />
          </div>
        </div>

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
              onClick={() => createSectionMutation.mutate({ title: `Sección ${(currentTemplate?.sections?.length ?? 0) + 1}` })}
            >
              Añadir sección
            </Button>
          </div>

          {currentTemplate?.sections?.map((section, sectionIndex) => (
            <div key={section.id} className="rounded-xl border p-4">
              <div className="grid gap-3 md:grid-cols-[1fr_1fr_auto]">
                <Input
                  value={section.title}
                  onChange={(event) =>
                    updateSectionMutation.mutate({
                      sectionId: section.id,
                      payload: { title: event.target.value },
                    })
                  }
                  disabled={nestedDisabled}
                />
                <Input
                  value={section.description ?? ''}
                  onChange={(event) =>
                    updateSectionMutation.mutate({
                      sectionId: section.id,
                      payload: { description: event.target.value || null },
                    })
                  }
                  disabled={nestedDisabled}
                  placeholder="Descripción"
                />
                <div className="flex gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={nestedDisabled || sectionIndex === 0 || reorderSectionsMutation.isPending}
                    onClick={() => {
                      const sections = [...(currentTemplate?.sections ?? [])]
                      ;[sections[sectionIndex - 1], sections[sectionIndex]] = [sections[sectionIndex], sections[sectionIndex - 1]]
                      reorderSectionsMutation.mutate(sections)
                    }}
                  >
                    Subir
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={
                      nestedDisabled ||
                      sectionIndex === (currentTemplate.sections?.length ?? 0) - 1 ||
                      reorderSectionsMutation.isPending
                    }
                    onClick={() => {
                      const sections = [...(currentTemplate?.sections ?? [])]
                      ;[sections[sectionIndex + 1], sections[sectionIndex]] = [sections[sectionIndex], sections[sectionIndex + 1]]
                      reorderSectionsMutation.mutate(sections)
                    }}
                  >
                    Bajar
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="destructive"
                    disabled={nestedDisabled}
                    onClick={() => deleteSectionMutation.mutate(section.id)}
                  >
                    Eliminar
                  </Button>
                </div>
              </div>

              <div className="mt-4 space-y-3">
                {(section.items ?? []).map((item, itemIndex) => (
                  <div key={item.id} className="grid gap-3 md:grid-cols-[1fr_1fr_auto]">
                    <Input
                      value={item.title}
                      onChange={(event) =>
                        updateItemMutation.mutate({
                          itemId: item.id,
                          payload: { title: event.target.value },
                        })
                      }
                      disabled={nestedDisabled}
                    />
                    <Input
                      value={item.description ?? ''}
                      onChange={(event) =>
                        updateItemMutation.mutate({
                          itemId: item.id,
                          payload: { description: event.target.value || null },
                        })
                      }
                      disabled={nestedDisabled}
                      placeholder="Descripción"
                    />
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={nestedDisabled || itemIndex === 0 || reorderItemsMutation.isPending}
                        onClick={() => {
                          const items = [...(section.items ?? [])]
                          ;[items[itemIndex - 1], items[itemIndex]] = [items[itemIndex], items[itemIndex - 1]]
                          reorderItemsMutation.mutate({ ...section, items })
                        }}
                      >
                        Subir
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={
                          nestedDisabled ||
                          itemIndex === (section.items?.length ?? 0) - 1 ||
                          reorderItemsMutation.isPending
                        }
                        onClick={() => {
                          const items = [...(section.items ?? [])]
                          ;[items[itemIndex + 1], items[itemIndex]] = [items[itemIndex], items[itemIndex + 1]]
                          reorderItemsMutation.mutate({ ...section, items })
                        }}
                      >
                        Bajar
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="destructive"
                        disabled={nestedDisabled}
                        onClick={() => deleteItemMutation.mutate(item.id)}
                      >
                        Eliminar
                      </Button>
                    </div>
                  </div>
                ))}

                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={nestedDisabled}
                  onClick={() =>
                    createItemMutation.mutate({
                      sectionId: section.id,
                      title: `Ítem ${(section.items?.length ?? 0) + 1}`,
                    })
                  }
                >
                  Añadir ítem
                </Button>
              </div>
            </div>
          ))}
        </div>
      </form>
    </FormModal>
  )
}
