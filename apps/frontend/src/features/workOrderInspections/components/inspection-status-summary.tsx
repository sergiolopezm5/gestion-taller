import type { InspectionRating } from '@/features/inspectionTemplates/model/types'
import { InspectionStatusChip } from '@/features/workOrderInspections/components/inspection-status-chip'
import {
  enabledInspectionRatings,
  type InspectionItemFilter,
} from '@/features/workOrderInspections/model/ui'

export function InspectionStatusSummary({
  totalItems,
  counts,
  activeFilter,
  onFilterChange,
}: {
  totalItems: number
  counts: Record<InspectionRating, number>
  activeFilter: InspectionItemFilter
  onFilterChange: (filter: InspectionItemFilter) => void
}) {
  return (
    <div className="flex flex-wrap gap-2 rounded-2xl border bg-slate-50/60 p-3">
      <InspectionStatusChip
        filter="ALL"
        count={totalItems}
        active={activeFilter === 'ALL'}
        onClick={onFilterChange}
      />
      {enabledInspectionRatings.map((filter) => (
        <InspectionStatusChip
          key={filter}
          filter={filter}
          count={counts[filter]}
          active={activeFilter === filter}
          onClick={onFilterChange}
        />
      ))}
    </div>
  )
}
