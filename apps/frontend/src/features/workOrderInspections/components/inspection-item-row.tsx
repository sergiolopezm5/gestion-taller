import type { InspectionRating } from '@/features/inspectionTemplates/model/types'
import type { WorkOrderInspectionItem } from '@/features/workOrderInspections/model/types'
import { InspectionItemActionsMenu } from '@/features/workOrderInspections/components/inspection-item-actions-menu'
import { InspectionItemStatusPicker } from '@/features/workOrderInspections/components/inspection-item-status-picker'
import { InspectionNoteField } from '@/features/workOrderInspections/components/inspection-note-field'

export function InspectionItemRow({
  item,
  itemNumber,
  onUpdate,
  onReset,
  disabled,
}: {
  item: WorkOrderInspectionItem
  itemNumber: number
  onUpdate: (payload: {
    rating?: InspectionRating | null
    note?: string | null
    internalNote?: string | null
  }) => void
  onReset: () => void
  disabled?: boolean
}) {
  function commitField(key: 'note' | 'internalNote', nextDraft: string, currentValue: string | null) {
    const normalized = nextDraft.trim()
    const nextValue = normalized || null

    if (nextValue === (currentValue ?? null)) return
    onUpdate({ [key]: nextValue })
  }

  return (
    <div className="rounded-2xl border bg-white p-3 shadow-sm md:p-4">
      <div className="flex items-start gap-2 md:gap-3">
        <div className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-muted text-[11px] font-semibold text-muted-foreground">
          {itemNumber}
        </div>

        <div className="min-w-0 flex-1">
          <div className="space-y-3">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
              <div className="min-w-0 flex-1">
                <p className="line-clamp-2 font-medium text-foreground md:truncate">
                  {item.titleSnapshot}
                </p>
                {item.descriptionSnapshot ? (
                  <p className="mt-0.5 text-sm text-muted-foreground">
                    {item.descriptionSnapshot}
                  </p>
                ) : null}
              </div>
              <div className="flex shrink-0 items-center justify-end gap-1.5 md:gap-2">
                <InspectionItemStatusPicker
                  value={item.rating}
                  onChange={(rating) => onUpdate({ rating })}
                  disabled={disabled}
                />
                <InspectionItemActionsMenu onReset={onReset} disabled={disabled} />
              </div>
            </div>

            <div className="space-y-0.25">
              <InspectionNoteField
                key={`item-note-${item.id}-${item.note ?? ''}`}
                title="Nota de inspección"
                addLabel="Añadir nota de inspección"
                placeholder="Añade observaciones de inspección..."
                value={item.note ?? ''}
                onCommit={(value) => {
                  commitField('note', value, item.note)
                }}
                disabled={disabled}
              />
              <InspectionNoteField
                key={`item-internal-note-${item.id}-${item.internalNote ?? ''}`}
                title="Nota interna"
                addLabel="Añadir nota interna"
                placeholder="Solo visible internamente..."
                value={item.internalNote ?? ''}
                onCommit={(value) => {
                  commitField('internalNote', value, item.internalNote)
                }}
                disabled={disabled}
                surface="white"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
