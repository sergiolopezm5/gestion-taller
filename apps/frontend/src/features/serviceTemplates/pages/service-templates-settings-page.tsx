import { useMemo, useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Plus, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useAppAlert } from '@/shared/ui/use-app-alert'
import {
  archiveServiceTemplateRequest,
  deleteServiceTemplateRequest,
  duplicateServiceTemplateRequest,
  getServiceTemplatesRequest,
  unarchiveServiceTemplateRequest,
} from '@/features/serviceTemplates/api/service-templates-api'
import { ServiceTemplateEditorDialog } from '@/features/serviceTemplates/components/service-template-editor-dialog'
import { ServiceTemplatesTable } from '@/features/serviceTemplates/components/service-templates-table'
import type { ServiceTemplate } from '@/features/serviceTemplates/model/types'
import { queryClient } from '@/shared/api/query-client'
import { queryKeys } from '@/shared/api/query-keys'
import { useCreateIntent } from '@/shared/hooks/use-create-intent'
import { EmptyState, ErrorState, LoadingState } from '@/shared/ui/states'
import { getErrorMessage } from '@/shared/api/http-client'

export function ServiceTemplatesSettingsPage() {
  const { confirm } = useAppAlert()
  const { requested, clear } = useCreateIntent('service-template')
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<'false' | 'true' | 'all'>('false')
  const [editingTemplate, setEditingTemplate] = useState<ServiceTemplate | null>(null)
  const [editorOpen, setEditorOpen] = useState(false)

  const templatesQuery = useQuery({
    queryKey: queryKeys.serviceTemplates(filter),
    queryFn: () => getServiceTemplatesRequest({ archived: filter }),
  })

  const refreshTemplates = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.serviceTemplates('false') }),
      queryClient.invalidateQueries({ queryKey: queryKeys.serviceTemplates('true') }),
      queryClient.invalidateQueries({ queryKey: queryKeys.serviceTemplates('all') }),
    ])
  }

  const duplicateMutation = useMutation({
    mutationFn: (templateId: string) => duplicateServiceTemplateRequest(templateId),
    onSuccess: refreshTemplates,
  })

  const archiveMutation = useMutation({
    mutationFn: ({ id, archive }: { id: string; archive: boolean }) =>
      archive ? archiveServiceTemplateRequest(id) : unarchiveServiceTemplateRequest(id),
    onSuccess: refreshTemplates,
  })

  const deleteMutation = useMutation({
    mutationFn: (templateId: string) => deleteServiceTemplateRequest(templateId),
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
            <h2 className="text-lg font-semibold">Servicios predeterminados</h2>
            <p className="text-sm text-muted-foreground">
              Crea y mantiene plantillas reutilizables para aplicarlas en órdenes de trabajo.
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
            Nuevo servicio predeterminado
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
            <FilterButton label="Activos" active={filter === 'false'} onClick={() => setFilter('false')} />
            <FilterButton label="Archivados" active={filter === 'true'} onClick={() => setFilter('true')} />
            <FilterButton label="Todos" active={filter === 'all'} onClick={() => setFilter('all')} />
          </div>
        </div>
      </div>

      {templatesQuery.isLoading ? <LoadingState label="Cargando servicios predeterminados..." /> : null}
      {templatesQuery.error ? <ErrorState message={getErrorMessage(templatesQuery.error)} /> : null}
      {duplicateMutation.error ? <ErrorState message={getErrorMessage(duplicateMutation.error)} /> : null}
      {archiveMutation.error ? <ErrorState message={getErrorMessage(archiveMutation.error)} /> : null}
      {deleteMutation.error ? <ErrorState message={getErrorMessage(deleteMutation.error)} /> : null}

      {templatesQuery.data && filteredTemplates.length === 0 ? (
        <EmptyState
          title={search ? 'Sin resultados' : 'Sin servicios predeterminados'}
          subtitle={search ? 'Prueba otra búsqueda.' : 'Crea la primera plantilla para este taller.'}
        />
      ) : null}

      {filteredTemplates.length > 0 ? (
        <ServiceTemplatesTable
          templates={filteredTemplates}
          onEdit={(template) => {
            setEditingTemplate(template)
            setEditorOpen(true)
          }}
          onDuplicate={(template) => duplicateMutation.mutate(template.id)}
          onArchiveToggle={(template) =>
            archiveMutation.mutate({ id: template.id, archive: !template.isArchived })
          }
          onDelete={async (template) => {
            const shouldDelete = await confirm({
              tone: 'danger',
              title: 'Eliminar servicio predeterminado',
              description: `¿Eliminar "${template.name}" de forma permanente?`,
              confirmAction: { label: 'Eliminar', variant: 'destructive' },
            })
            if (!shouldDelete) return
            deleteMutation.mutate(template.id)
          }}
        />
      ) : null}

      <ServiceTemplateEditorDialog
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
