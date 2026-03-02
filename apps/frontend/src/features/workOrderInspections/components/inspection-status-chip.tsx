import type { InspectionRating } from '@/features/inspectionTemplates/model/types'
import { cn } from '@/lib/utils'
import type { InspectionItemFilter } from '@/features/workOrderInspections/model/ui'
import { inspectionStatusMeta } from '@/features/workOrderInspections/model/ui'

export function InspectionStatusChip({
  filter,
  count,
  active,
  onClick,
}: {
  filter: InspectionItemFilter
  count: number
  active: boolean
  onClick: (filter: InspectionItemFilter) => void
}) {
  if (filter === 'ALL') {
    return (
      <button
        type="button"
        onClick={() => onClick(filter)}
        className={cn(
          'inline-flex min-w-[104px] items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs font-medium transition-colors',
          active
            ? 'border-primary/30 bg-primary/10 text-primary ring-1 ring-primary/20'
            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50',
        )}
      >
        <span>Todos</span>
        <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-600">
          {count}
        </span>
      </button>
    )
  }

  const meta = inspectionStatusMeta[filter as InspectionRating]
  const Icon = meta.icon

  return (
    <button
      type="button"
      onClick={() => onClick(filter)}
      className={cn(
        'inline-flex min-w-[132px] items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs font-medium transition-colors',
        active ? meta.activeChipClassName : meta.chipClassName,
      )}
    >
      <span className="flex items-center gap-2">
        <Icon className={cn('h-4 w-4', meta.iconClassName)} />
        <span>{meta.label}</span>
      </span>
      <span className="rounded-md bg-white/80 px-1.5 py-0.5 text-[11px] font-semibold">
        {count}
      </span>
    </button>
  )
}

