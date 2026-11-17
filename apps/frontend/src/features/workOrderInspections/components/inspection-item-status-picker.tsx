import type { InspectionRating } from '@/features/inspectionTemplates/model/types'
import { cn } from '@/lib/utils'
import {
  enabledInspectionRatings,
  inspectionStatusMeta,
} from '@/features/workOrderInspections/model/ui'

export function InspectionItemStatusPicker({
  value,
  onChange,
  disabled,
}: {
  value: InspectionRating | null
  onChange: (value: InspectionRating) => void
  disabled?: boolean
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {enabledInspectionRatings.map((rating) => {
        const meta = inspectionStatusMeta[rating]
        const Icon = meta.icon

        return (
          <button
            key={rating}
            type="button"
            aria-label={meta.label}
            disabled={disabled}
            onClick={() => onChange(rating)}
            className={cn(
              'inline-flex h-11 min-w-11 items-center justify-center rounded-xl border bg-white transition-colors disabled:pointer-events-none disabled:opacity-50 lg:h-[30px] lg:min-w-[30px]',
              value === rating ? meta.activeButtonClassName : meta.buttonClassName,
            )}
          >
            <Icon className={cn('h-4 w-4', meta.iconClassName)} />
          </button>
        )
      })}
    </div>
  )
}
