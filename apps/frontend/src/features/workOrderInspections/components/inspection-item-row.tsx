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
    <div className="rounded-2xl border bg-white p-4 shadow-sm">
      <div className="flex items-start gap-3">
        <div className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-slate-100 text-[11px] font-semibold text-slate-600">
          {itemNumber}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate font-medium text-slate-900">{item.titleSnapshot}</p>
              {item.descriptionSnapshot ? (
                <p className="mt-1 text-sm text-muted-foreground">{item.descriptionSnapshot}</p>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2">
              <InspectionItemStatusPicker
                value={item.rating}
                onChange={(rating) => onUpdate({ rating })}
                disabled={disabled}
              />
              <InspectionItemActionsMenu onReset={onReset} disabled={disabled} />
            </div>
          </div>

          <div className="mt-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-3">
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
