import { useEffect, useMemo, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { ChevronDown, ChevronRight, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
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
import type { WorkOrderInspection } from '@/features/workOrderInspections/model/types'
import { InspectionStatusSummary } from '@/features/workOrderInspections/components/inspection-status-summary'
import type { InspectionItemFilter } from '@/features/workOrderInspections/model/ui'
import { useAppAlert } from '@/shared/ui/use-app-alert'
import { cn } from '@/lib/utils'

export function InspectionCard({
  workOrderId,
  inspection,
}: {
  workOrderId: string
  inspection: WorkOrderInspection
}) {
  const { confirm } = useAppAlert()
  const [expanded, setExpanded] = useState(true)
  const [activeFilter, setActiveFilter] = useState<InspectionItemFilter>('ALL')
  const [noteDraft, setNoteDraft] = useState(inspection.note ?? '')
  const [internalNoteDraft, setInternalNoteDraft] = useState(inspection.internalNote ?? '')
  const [collapsedSectionIds, setCollapsedSectionIds] = useState<string[]>([])

  useEffect(() => {
    setNoteDraft(inspection.note ?? '')
  }, [inspection.note])

  useEffect(() => {
    setInternalNoteDraft(inspection.internalNote ?? '')
  }, [inspection.internalNote])

  useEffect(() => {
    setCollapsedSectionIds((current) =>
      current.filter((sectionId) =>
        inspection.sections.some((section) => section.id === sectionId),
      ),
    )
  }, [inspection.sections])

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
    updateInspectionMutation.error?.message ||
    updateItemMutation.error?.message ||
    resetItemMutation.error?.message ||
    statusMutation.error?.message ||
    deleteMutation.error?.message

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

  return (
    <div className="rounded-2xl border bg-white shadow-sm">
      <div className="flex items-start gap-2 border-b px-3 py-2 md:gap-3 md:px-4 md:py-3">
        <button
          type="button"
          onClick={() => setExpanded((current) => !current)}
          className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg border bg-muted/20"
          aria-label={expanded ? 'Contraer inspección' : 'Expandir inspección'}
        >
          {expanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
        </button>

        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="line-clamp-2 py-0.5 text-base font-semibold text-foreground md:truncate md:text-lg">{inspection.nameSnapshot}</p>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground md:mt-1 md:gap-2">
                <span
                  className={cn(
                    'rounded-md px-2 py-1 font-medium',
                    inspection.status === 'COMPLETED'
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'bg-amber-50 text-amber-700',
                  )}
                >
                  {inspection.status === 'COMPLETED' ? 'Completada' : 'En progreso'}
                </span>
                <span>{inspection.totalItems} ítems</span>
                {inspection.completedBy?.name ? (
                  <span>por {inspection.completedBy.name}</span>
                ) : null}
                {inspection.completedAt ? (
                  <span>{new Date(inspection.completedAt).toLocaleDateString('es-ES')}</span>
                ) : null}
              </div>
              {inspection.linkedServices.length > 0 ? (
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {inspection.linkedServices.map((service) => (
                    <span
                      key={service.id}
                      className="inline-flex rounded-full bg-muted px-2 py-1 text-[11px] font-medium text-muted-foreground"
                    >
                      {service.name}
                    </span>
                  ))}
                </div>
              ) : null}
            </div>

            <div className="flex shrink-0 items-center gap-1">
              <Button
                size="sm"
                variant="outline"
                onClick={() => statusMutation.mutate()}
                disabled={statusMutation.isPending}
              >
                {inspection.status === 'COMPLETED' ? 'Reabrir' : 'Completar'}
              </Button>
              <Button
                size="icon"
                variant="ghost"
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
                disabled={deleteMutation.isPending}
              >
                <Trash2 className="h-4 w-4 text-destructive" />
              </Button>
            </div>
          </div>
        </div>
      </div>

      {expanded ? (
        <div className="space-y-4 p-4">
          {inspection.descriptionSnapshot ? (
            <p className="rounded-xl border border-dashed bg-muted/20 px-3 py-2 text-sm text-muted-foreground">
              {inspection.descriptionSnapshot}
            </p>
          ) : null}

          <div className="grid gap-3 lg:grid-cols-[minmax(0,1.6fr)_minmax(260px,1fr)]">
            <div className="rounded-2xl border border-border bg-muted/20 p-3">
              <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Nota de inspección
              </p>
              <textarea
                value={noteDraft}
                onChange={(event) => setNoteDraft(event.target.value)}
                onBlur={() => {
                  void commitInspectionField('note', noteDraft, inspection.note)
                }}
                placeholder="Añade un resumen visible para esta inspección..."
                className="min-h-16 w-full resize-y border-0 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
              />
            </div>

            <div className="rounded-2xl border border-border bg-white p-3">
              <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Nota interna
              </p>
              <textarea
                value={internalNoteDraft}
                onChange={(event) => setInternalNoteDraft(event.target.value)}
                onBlur={() => {
                  void commitInspectionField(
                    'internalNote',
                    internalNoteDraft,
                    inspection.internalNote,
                  )
                }}
                placeholder="Solo visible internamente..."
                className="min-h-16 w-full resize-y border-0 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
              />
            </div>
          </div>

          <InspectionStatusSummary
            totalItems={inspection.totalItems}
            counts={statusCounts}
            activeFilter={activeFilter}
            onFilterChange={setActiveFilter}
          />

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
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                        <span>{section.items.length} ítems visibles</span>
                        {section.descriptionSnapshot ? (
                          <span className="truncate">{section.descriptionSnapshot}</span>
                        ) : null}
                      </div>
                    </div>
                  </div>
                </button>
                {!collapsedSectionIds.includes(section.id) ? (
                  <div className="space-y-3 border-t px-4 py-4">
                    {section.items.map((item) => (
                      <InspectionItemRow
                        key={item.id}
                        item={item}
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
