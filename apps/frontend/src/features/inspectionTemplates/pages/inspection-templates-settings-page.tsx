import { useMemo, useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Plus, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  archiveInspectionTemplateRequest,
  deleteInspectionTemplateRequest,
  getInspectionTemplatesRequest,
  unarchiveInspectionTemplateRequest,
} from '@/features/inspectionTemplates/api/inspection-templates-api'
import { InspectionTemplateEditorDialog } from '@/features/inspectionTemplates/components/inspection-template-editor-dialog'
import type { InspectionTemplate } from '@/features/inspectionTemplates/model/types'
import { queryClient } from '@/shared/api/query-client'
import { queryKeys } from '@/shared/api/query-keys'
import { useCreateIntent } from '@/shared/hooks/use-create-intent'
import { EmptyState, ErrorState, LoadingState } from '@/shared/ui/states'
import { useAppAlert } from '@/shared/ui/use-app-alert'
import { getErrorMessage } from '@/shared/api/http-client'

export function InspectionTemplatesSettingsPage() {
  const { confirm } = useAppAlert()
  const { requested, clear } = useCreateIntent('inspection-template')
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<'false' | 'true' | 'all'>('false')
  const [editingTemplate, setEditingTemplate] = useState<InspectionTemplate | null>(null)
  const [editorOpen, setEditorOpen] = useState(false)

  const templatesQuery = useQuery({
    queryKey: queryKeys.inspectionTemplates(filter),
    queryFn: () => getInspectionTemplatesRequest({ archived: filter }),
  })

  const refreshTemplates = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.inspectionTemplates('false') }),
      queryClient.invalidateQueries({ queryKey: queryKeys.inspectionTemplates('true') }),
      queryClient.invalidateQueries({ queryKey: queryKeys.inspectionTemplates('all') }),
    ])
  }

  const archiveMutation = useMutation({
    mutationFn: ({ id, archive }: { id: string; archive: boolean }) =>
      archive ? archiveInspectionTemplateRequest(id) : unarchiveInspectionTemplateRequest(id),
    onSuccess: refreshTemplates,
  })

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteInspectionTemplateRequest(id),
    onSuccess: refreshTemplates,
  })

  const filteredTemplates = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return templatesQuery.data ?? []

    return (templatesQuery.data ?? []).filter((template) =>
      [template.name, template.description ?? ''].join(' ').toLowerCase().includes(q),
    )
  }, [search, templatesQuery.data])

  return (
    <div className="space-y-4">
      <div className="-mx-4 border-y bg-white p-3 md:mx-0 md:rounded-2xl md:border md:p-5 md:shadow-sm">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="hidden md:block">
            <h2 className="text-lg font-semibold">Plantillas de inspección</h2>
            <p className="text-sm text-muted-foreground">
              Configura checklists reutilizables por tenant para aplicarlos como snapshot en las OT.
            </p>
          </div>
          <Button
            onClick={() => {
              setEditingTemplate(null)
              setEditorOpen(true)
            }}
            className="hidden md:inline-flex"
          >
            <Plus className="h-4 w-4" />
            Nueva plantilla
          </Button>
        </div>

        <div className="mt-4 flex flex-col gap-3 lg:flex-row">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Buscar por nombre o descripción..."
              className="pl-9"
            />
          </div>
          <div className="flex gap-2 overflow-x-auto">
            <FilterButton label="Activas" active={filter === 'false'} onClick={() => setFilter('false')} />
            <FilterButton label="Archivadas" active={filter === 'true'} onClick={() => setFilter('true')} />
            <FilterButton label="Todas" active={filter === 'all'} onClick={() => setFilter('all')} />
          </div>
        </div>
      </div>

      {templatesQuery.isLoading ? <LoadingState label="Cargando plantillas de inspección..." /> : null}
      {templatesQuery.error ? <ErrorState message={getErrorMessage(templatesQuery.error)} /> : null}
      {archiveMutation.error ? <ErrorState message={getErrorMessage(archiveMutation.error)} /> : null}
      {deleteMutation.error ? <ErrorState message={getErrorMessage(deleteMutation.error)} /> : null}

      {templatesQuery.data && filteredTemplates.length === 0 ? (
        <EmptyState
          title={search ? 'Sin resultados' : 'Sin plantillas de inspección'}
          subtitle={search ? 'Prueba otra búsqueda.' : 'Crea la primera plantilla para este taller.'}
        />
      ) : null}

      {filteredTemplates.length > 0 ? (
        <div className="space-y-3">
          {filteredTemplates.map((template) => (
            <div key={template.id} className="rounded-2xl border bg-white p-4 shadow-sm">
              <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                <div>
                  <p className="font-medium">{template.name}</p>
                  {template.description ? (
                    <p className="text-sm text-muted-foreground">{template.description}</p>
                  ) : null}
                  <p className="mt-1 text-xs text-muted-foreground">
                    {template._count?.sections ?? 0} secciones
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setEditingTemplate(template)
                      setEditorOpen(true)
                    }}
                  >
                    Editar
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      archiveMutation.mutate({ id: template.id, archive: !template.isArchived })
                    }
                  >
                    {template.isArchived ? 'Desarchivar' : 'Archivar'}
                  </Button>
                  <Button
                    size="sm"
                    variant="destructive"
                    onClick={async () => {
                      const confirmed = await confirm({
                        tone: 'danger',
                        title: 'Eliminar plantilla',
                        description: `¿Eliminar "${template.name}" de forma permanente?`,
                        confirmAction: { label: 'Eliminar', variant: 'destructive' },
                      })

                      if (!confirmed) return
                      deleteMutation.mutate(template.id)
                    }}
                  >
                    Eliminar
                  </Button>
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : null}

      <InspectionTemplateEditorDialog
        open={editorOpen || requested}
        onOpenChange={(open) => {
          setEditorOpen(open)
          if (!open) {
            setEditingTemplate(null)
            if (requested) clear()
          }
        }}
        onCreateSuccess={
          requested
            ? () => {
                setEditorOpen(true)
                clear()
              }
            : undefined
        }
        template={requested ? null : editingTemplate}
      />
    </div>
  )
}

function FilterButton({
  label,
  active,
  onClick,
}: {
  label: string
  active: boolean
  onClick: () => void
}) {
  return (
    <Button variant={active ? 'default' : 'outline'} size="sm" onClick={onClick}>
      {label}
    </Button>
  )
}
