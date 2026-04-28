import { useEffect, useState } from 'react'
import type { InspectionRating } from '@/features/inspectionTemplates/model/types'
import type { WorkOrderInspectionItem } from '@/features/workOrderInspections/model/types'
import { InspectionItemActionsMenu } from '@/features/workOrderInspections/components/inspection-item-actions-menu'
import { InspectionItemStatusPicker } from '@/features/workOrderInspections/components/inspection-item-status-picker'
import { cn } from '@/lib/utils'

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
  const [noteDraft, setNoteDraft] = useState(item.note ?? '')

  useEffect(() => {
    setNoteDraft(item.note ?? '')
  }, [item.note])

  async function commitNote() {
    const normalized = noteDraft.trim()
    const nextValue = normalized || null

    if (nextValue === (item.note ?? null)) return
    onUpdate({ note: nextValue })
  }

  return (
    <div className="rounded-2xl border bg-white p-3 shadow-sm md:p-4">
      <div className="flex items-start gap-2 md:gap-3">
        <div className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-muted text-[11px] font-semibold text-muted-foreground">
          {itemNumber}
        </div>

        <div className="min-w-0 flex-1">
          <div className="space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="line-clamp-2 font-medium text-foreground md:truncate">{item.titleSnapshot}</p>
                {item.descriptionSnapshot ? (
                  <p className="mt-0.5 text-sm text-muted-foreground">{item.descriptionSnapshot}</p>
                ) : null}
              </div>
              <InspectionItemActionsMenu onReset={onReset} disabled={disabled} />
            </div>

            <div className="flex items-center gap-1.5 md:gap-2">
              <InspectionItemStatusPicker
                value={item.rating}
                onChange={(rating) => onUpdate({ rating })}
                disabled={disabled}
              />
            </div>
          </div>

          <div className="mt-3 rounded-2xl border border-border bg-muted/40 p-3">
            <textarea
              value={noteDraft}
              onChange={(event) => setNoteDraft(event.target.value)}
              onBlur={() => {
                void commitNote()
              }}
              placeholder="Añade observaciones de inspección..."
              disabled={disabled}
              className={cn(
                'min-h-16 w-full resize-y border-0 bg-transparent text-sm outline-none placeholder:text-muted-foreground',
                disabled && 'cursor-not-allowed opacity-70',
              )}
            />
          </div>
        </div>
      </div>
    </div>
  )
}
