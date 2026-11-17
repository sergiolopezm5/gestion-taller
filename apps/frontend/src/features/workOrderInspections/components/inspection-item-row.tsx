import { useState } from 'react'
import { File, FileLock, ImagePlus } from 'lucide-react'
import type { InspectionRating } from '@/features/inspectionTemplates/model/types'
import type { WorkOrderInspectionItem } from '@/features/workOrderInspections/model/types'
import { InspectionItemActionsMenu } from '@/features/workOrderInspections/components/inspection-item-actions-menu'
import { InspectionItemStatusPicker } from '@/features/workOrderInspections/components/inspection-item-status-picker'
import {
  InspectionNoteActionButton,
  InspectionNoteField,
} from '@/features/workOrderInspections/components/inspection-note-field'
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
  const [openNote, setOpenNote] = useState<'note' | 'internalNote' | null>(null)

  function commitField(key: 'note' | 'internalNote', nextDraft: string, currentValue: string | null) {
    const normalized = nextDraft.trim()
    const nextValue = normalized || null

    if (nextValue === (currentValue ?? null)) return
    onUpdate({ [key]: nextValue })
  }

  return (
    <div className="bg-white px-3 py-3 md:px-4 md:py-4">
      <div className="space-y-3">
        <div className="flex min-w-0 items-start gap-2 md:gap-3">
          <div className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-muted text-[11px] font-semibold text-muted-foreground">
            {itemNumber}
          </div>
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
          <div className="shrink-0">
            <InspectionItemActionsMenu
              onReset={onReset}
              completedAt={item.completedAt}
              completedBy={item.completedBy}
              disabled={disabled}
            />
          </div>
        </div>

        <div className="ml-8 flex flex-col gap-2 md:ml-9 md:flex-row md:items-center md:justify-between">
          <InspectionItemStatusPicker
            value={item.rating}
            onChange={(rating) => onUpdate({ rating })}
            disabled={disabled}
          />
          <div className="flex items-center gap-2 md:ml-auto">
            <InspectionNoteActionButton
              label="Nota de inspección"
              icon={File}
              active={openNote === 'note' || Boolean(item.note)}
              disabled={disabled}
              onClick={() => setOpenNote((current) => (current === 'note' ? null : 'note'))}
            />
            <InspectionNoteActionButton
              label="Nota interna"
              icon={FileLock}
              active={openNote === 'internalNote' || Boolean(item.internalNote)}
              disabled={disabled}
              onClick={() =>
                setOpenNote((current) => (current === 'internalNote' ? null : 'internalNote'))
              }
            />
            <button
              type="button"
              disabled
              title="Adjuntar imagen no disponible todavía"
              aria-label="Adjuntar imagen no disponible todavía"
              className={cn(
                'grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-dashed text-muted-foreground opacity-60 lg:h-[30px] lg:w-[30px]',
                'disabled:cursor-not-allowed',
              )}
            >
              <ImagePlus className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="ml-8 space-y-2 md:ml-9">
          {openNote === 'note' || item.note ? (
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
              forceOpen
            />
          ) : null}
          {openNote === 'internalNote' || item.internalNote ? (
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
              forceOpen
            />
          ) : null}
        </div>
      </div>
    </div>
  )
}
