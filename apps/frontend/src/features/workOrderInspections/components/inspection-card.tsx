import { useMemo, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { ChevronDown, ChevronRight, EllipsisVertical, File, FileLock, ListFilter } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { queryClient } from '@/shared/api/query-client'
import { queryKeys } from '@/shared/api/query-keys'
import {
  completeWorkOrderInspectionRequest,
  deleteWorkOrderInspectionRequest,
  resetWorkOrderInspectionItemRequest,
  uncompleteWorkOrderInspectionRequest,
  updateWorkOrderInspectionItemRequest,
  updateWorkOrderInspectionRequest,
} from '@/features/workOrderInspections/api/work-order-inspections-api'
import { InspectionItemRow } from '@/features/workOrderInspections/components/inspection-item-row'
import {
  InspectionNoteActionButton,
  InspectionNoteField,
} from '@/features/workOrderInspections/components/inspection-note-field'
import type { WorkOrderInspection } from '@/features/workOrderInspections/model/types'
import { InspectionStatusSummary } from '@/features/workOrderInspections/components/inspection-status-summary'
import {
  enabledInspectionRatings,
  inspectionStatusMeta,
  type InspectionItemFilter,
} from '@/features/workOrderInspections/model/ui'
import { useAppAlert } from '@/shared/ui/use-app-alert'
import { useWorkOrderReadOnly } from '@/features/workOrders/model/work-order-read-only-context'
import { cn } from '@/lib/utils'
import { getErrorMessage } from '@/shared/api/http-client'

export function InspectionCard({
  workOrderId,
  inspection,
}: {
  workOrderId: string
  inspection: WorkOrderInspection
}) {
  const { confirm } = useAppAlert()
  const readOnly = useWorkOrderReadOnly()
  const [expanded, setExpanded] = useState(true)
  const [activeFilter, setActiveFilter] = useState<InspectionItemFilter>('ALL')
  const [collapsedSectionIds, setCollapsedSectionIds] = useState<string[]>([])
  const [openInspectionNote, setOpenInspectionNote] = useState<'note' | 'internalNote' | null>(
    null,
  )

  const refreshInspections = async () => {
    await queryClient.invalidateQueries({
      queryKey: queryKeys.workOrderInspections(workOrderId),
    })
  }

  const updateInspectionMutation = useMutation({
    mutationFn: (payload: { note?: string | null; internalNote?: string | null }) =>
      updateWorkOrderInspectionRequest(workOrderId, inspection.id, payload),
    onSuccess: refreshInspections,
  })

  const updateItemMutation = useMutation({
    mutationFn: ({
      itemId,
      payload,
    }: {
      itemId: string
      payload: { rating?: WorkOrderInspection['sections'][number]['items'][number]['rating']; note?: string | null; internalNote?: string | null }
    }) => updateWorkOrderInspectionItemRequest(workOrderId, inspection.id, itemId, payload),
    onSuccess: refreshInspections,
  })

  const resetItemMutation = useMutation({
    mutationFn: (itemId: string) =>
      resetWorkOrderInspectionItemRequest(workOrderId, inspection.id, itemId),
    onSuccess: refreshInspections,
  })

  const statusMutation = useMutation({
    mutationFn: () =>
      inspection.status === 'COMPLETED'
        ? uncompleteWorkOrderInspectionRequest(workOrderId, inspection.id)
        : completeWorkOrderInspectionRequest(workOrderId, inspection.id),
    onSuccess: refreshInspections,
  })

  const deleteMutation = useMutation({
    mutationFn: () => deleteWorkOrderInspectionRequest(workOrderId, inspection.id),
    onSuccess: refreshInspections,
  })

  const statusCounts = useMemo(
    () => ({
      ...inspection.counts,
      NOT_INSPECTED: inspection.counts.NOT_INSPECTED + inspection.missingCount,
    }),
    [inspection.counts, inspection.missingCount],
  )

  const visibleSections = useMemo(() => {
    return inspection.sections
      .map((section) => ({
        ...section,
        items: section.items.filter((item) => {
          if (activeFilter === 'ALL') return true
          if (activeFilter === 'NOT_INSPECTED') {
            return item.rating === null || item.rating === 'NOT_INSPECTED'
          }
          return item.rating === activeFilter
        }),
      }))
      .filter((section) => section.items.length > 0)
  }, [activeFilter, inspection.sections])

  const errorMessage =
    (updateInspectionMutation.error ? getErrorMessage(updateInspectionMutation.error) : undefined) ||
    (updateItemMutation.error ? getErrorMessage(updateItemMutation.error) : undefined) ||
    (resetItemMutation.error ? getErrorMessage(resetItemMutation.error) : undefined) ||
    (statusMutation.error ? getErrorMessage(statusMutation.error) : undefined) ||
    (deleteMutation.error ? getErrorMessage(deleteMutation.error) : undefined)

  async function commitInspectionField(
    key: 'note' | 'internalNote',
    nextDraft: string,
    currentValue: string | null,
  ) {
    const normalized = nextDraft.trim() || null
    if (normalized === currentValue) return
    await updateInspectionMutation.mutateAsync({ [key]: normalized })
  }

  function toggleSection(sectionId: string) {
    setCollapsedSectionIds((current) =>
      current.includes(sectionId)
        ? current.filter((id) => id !== sectionId)
        : [...current, sectionId],
    )
  }

  const activeFilterLabel =
    activeFilter === 'ALL' ? 'Todos' : inspectionStatusMeta[activeFilter].label
  const activeFilterCount =
    activeFilter === 'ALL' ? inspection.totalItems : statusCounts[activeFilter]

  return (
    <div className="rounded-2xl border bg-white shadow-sm">
      <div className="flex items-start gap-2 border-b px-3 py-2 md:gap-3 md:px-4 md:py-3">
        <button
          type="button"
          onClick={() => setExpanded((current) => !current)}
          className="mt-0.5 grid h-11 w-11 shrink-0 touch-manipulation place-items-center rounded-lg border bg-muted/20 active:bg-muted/60 lg:h-[30px] lg:w-[30px]"
          aria-label={expanded ? 'Contraer inspección' : 'Expandir inspección'}
        >
          {expanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
        </button>

        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="line-clamp-2 py-0.5 text-base font-semibold text-foreground md:truncate md:text-lg">
                {inspection.nameSnapshot}
              </p>
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5 md:mt-1">
                <span
                  className={cn(
                    'inline-flex h-7 items-center rounded-full px-2 text-[11px] font-medium',
                    inspection.status === 'COMPLETED'
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'bg-amber-50 text-amber-700',
                  )}
                >
                  {inspection.status === 'COMPLETED' ? 'Completada' : 'En progreso'}
                </span>
                {inspection.linkedServices.map((service) => (
                  <span
                    key={service.id}
                    className="inline-flex h-7 items-center rounded-full bg-muted px-2 text-[11px] font-medium text-muted-foreground"
                  >
                    {service.name}
                  </span>
                ))}
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground md:mt-1 md:gap-2">
                {inspection.completedBy?.name ? (
                  <span>por {inspection.completedBy.name}</span>
                ) : null}
                {inspection.completedAt ? (
                  <span>{new Date(inspection.completedAt).toLocaleDateString('es-ES')}</span>
                ) : null}
              </div>
            </div>

            {readOnly ? null : (
            <div className="flex shrink-0 items-center gap-1">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-11 w-11 lg:h-[30px] lg:w-[30px]"
                    aria-label="Acciones de inspección"
                  >
                    <EllipsisVertical className="h-4 w-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem
                    onClick={() => statusMutation.mutate()}
                    disabled={statusMutation.isPending}
                  >
                    {inspection.status === 'COMPLETED' ? 'Reabrir' : 'Completar'}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    className="text-destructive"
                    disabled={deleteMutation.isPending}
                    onClick={async () => {
                      const approved = await confirm({
                        tone: 'danger',
                        title: 'Eliminar inspección',
                        description: `¿Eliminar "${inspection.nameSnapshot}" de la orden?`,
                        confirmAction: { label: 'Eliminar', variant: 'destructive' },
                      })

                      if (!approved) return
                      deleteMutation.mutate()
                    }}
                  >
                    Borrar inspección
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
            )}
          </div>
        </div>
      </div>

      {expanded ? (
        <div className="space-y-4 p-3 md:p-4">
          {inspection.descriptionSnapshot ? (
            <p className="rounded-xl border border-dashed bg-muted/20 px-3 py-2 text-sm text-muted-foreground">
              {inspection.descriptionSnapshot}
            </p>
          ) : null}

          <div className="hidden space-y-1 md:block">
            <InspectionNoteField
              key={`inspection-note-${inspection.id}-${inspection.note ?? ''}`}
              title="Nota de inspección"
              addLabel="Añadir nota de inspección"
              placeholder="Añade un resumen visible para esta inspección..."
              value={inspection.note ?? ''}
              readOnly={readOnly}
              onCommit={(value) => {
                void commitInspectionField('note', value, inspection.note)
              }}
            />
            <InspectionNoteField
              key={`inspection-internal-note-${inspection.id}-${inspection.internalNote ?? ''}`}
              title="Nota interna"
              addLabel="Añadir nota interna"
              placeholder="Solo visible internamente..."
              value={inspection.internalNote ?? ''}
              readOnly={readOnly}
              onCommit={(value) => {
                void commitInspectionField(
                  'internalNote',
                  value,
                  inspection.internalNote,
                )
              }}
              surface="white"
            />
          </div>

          <div className="md:hidden">
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-2">
                {readOnly ? null : (<>
                <InspectionNoteActionButton
                  label="Nota de inspección"
                  icon={File}
                  active={openInspectionNote === 'note' || Boolean(inspection.note)}
                  onClick={() =>
                    setOpenInspectionNote((current) => (current === 'note' ? null : 'note'))
                  }
                />
                <InspectionNoteActionButton
                  label="Nota interna"
                  icon={FileLock}
                  active={openInspectionNote === 'internalNote' || Boolean(inspection.internalNote)}
                  onClick={() =>
                    setOpenInspectionNote((current) =>
                      current === 'internalNote' ? null : 'internalNote',
                    )
                  }
                />
                </>)}
              </div>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    size="icon"
                    variant="outline"
                    className="ml-auto h-11 w-11"
                    aria-label={`Filtrar ítems: ${activeFilterLabel} (${activeFilterCount})`}
                  >
                    <ListFilter className="h-5 w-5" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  <DropdownMenuItem onClick={() => setActiveFilter('ALL')}>
                    <span className="flex flex-1 items-center justify-between gap-3">
                      <span>Todos</span>
                      <span className="rounded-md bg-muted px-1.5 py-0.5 text-[11px] font-semibold text-muted-foreground">
                        {inspection.totalItems}
                      </span>
                    </span>
                  </DropdownMenuItem>
                  {enabledInspectionRatings.map((filter) => {
                    const meta = inspectionStatusMeta[filter]
                    const Icon = meta.icon

                    return (
                      <DropdownMenuItem key={filter} onClick={() => setActiveFilter(filter)}>
                        <span className="flex flex-1 items-center justify-between gap-3">
                          <span className="flex items-center gap-2">
                            <Icon className={cn('h-4 w-4', meta.iconClassName)} />
                            {meta.label}
                          </span>
                          <span className="rounded-md bg-muted px-1.5 py-0.5 text-[11px] font-semibold text-muted-foreground">
                            {statusCounts[filter]}
                          </span>
                        </span>
                      </DropdownMenuItem>
                    )
                  })}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>

            {openInspectionNote === 'note' || inspection.note ? (
              <div className="mt-3">
                <InspectionNoteField
                  key={`inspection-note-mobile-${inspection.id}-${inspection.note ?? ''}`}
                  title="Nota de inspección"
                  addLabel="Añadir nota de inspección"
                  placeholder="Añade un resumen visible para esta inspección..."
                  value={inspection.note ?? ''}
                  readOnly={readOnly}
                  onCommit={(value) => {
                    void commitInspectionField('note', value, inspection.note)
                  }}
                  forceOpen
                />
              </div>
            ) : null}
            {openInspectionNote === 'internalNote' || inspection.internalNote ? (
              <div className="mt-3">
                <InspectionNoteField
                  key={`inspection-internal-note-mobile-${inspection.id}-${inspection.internalNote ?? ''}`}
                  title="Nota interna"
                  addLabel="Añadir nota interna"
                  placeholder="Solo visible internamente..."
                  value={inspection.internalNote ?? ''}
                  readOnly={readOnly}
                  onCommit={(value) => {
                    void commitInspectionField(
                      'internalNote',
                      value,
                      inspection.internalNote,
                    )
                  }}
                  surface="white"
                  forceOpen
                />
              </div>
            ) : null}
          </div>

          <div className="hidden md:block">
            <InspectionStatusSummary
              totalItems={inspection.totalItems}
              counts={statusCounts}
              activeFilter={activeFilter}
              onFilterChange={setActiveFilter}
            />
          </div>

          <div className="space-y-4">
            {visibleSections.map((section) => (
              <div key={section.id} className="rounded-xl border">
                <button
                  type="button"
                  onClick={() => toggleSection(section.id)}
                  className="flex w-full items-start justify-between gap-3 px-4 py-3 text-left"
                >
                  <div className="flex min-w-0 items-start gap-2">
                    {collapsedSectionIds.includes(section.id) ? (
                      <ChevronRight className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                    ) : (
                      <ChevronDown className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                    )}
                    <div className="min-w-0">
                      <p className="font-medium">{section.titleSnapshot}</p>
                      {section.descriptionSnapshot ? (
                        <p className="mt-1 truncate text-xs text-muted-foreground">
                          {section.descriptionSnapshot}
                        </p>
                      ) : null}
                    </div>
                  </div>
                </button>
                {!collapsedSectionIds.includes(section.id) ? (
                  <div className="divide-y border-t">
                    {section.items.map((item) => (
                      <InspectionItemRow
                        key={item.id}
                        item={item}
                        disabled={readOnly}
                        itemNumber={item.position + 1}
                        onUpdate={(payload) =>
                          updateItemMutation.mutate({
                            itemId: item.id,
                            payload,
                          })
                        }
                        onReset={() => resetItemMutation.mutate(item.id)}
                      />
                    ))}
                  </div>
                ) : null}
              </div>
            ))}
          </div>

          {visibleSections.length === 0 ? (
            <div className="rounded-2xl border border-dashed bg-muted/20 px-4 py-6 text-center text-sm text-muted-foreground">
              No hay ítems para el filtro seleccionado.
            </div>
          ) : null}

          {errorMessage ? <p className="text-sm text-destructive">{errorMessage}</p> : null}
        </div>
      ) : null}
    </div>
  )
}
