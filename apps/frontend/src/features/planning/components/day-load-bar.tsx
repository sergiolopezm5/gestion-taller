import type { CapacityDay } from '@/features/planning/model/types'
import { formatDurationShort, formatRelativeDay } from '@/shared/lib/date-time'
import { loadTone } from '@/features/planning/lib/capacity-display'
import { cn } from '@/lib/utils'

/** Barra de ocupación de un día: horas comprometidas frente a disponibles. */
export function DayLoadBar({ day, compact = false }: { day: CapacityDay | undefined; compact?: boolean }) {
  if (!day) return null
  if (day.isClosed) {
    return <p className="text-xs text-muted-foreground">{compact ? 'Cerrado' : `${formatRelativeDay(day.date + 'T12:00:00')}: taller cerrado`}</p>
  }
  const percent = Math.min(100, day.loadPercent)
  return (
    <div className={cn('space-y-1', compact && 'space-y-0.5')}>
      {!compact ? (
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="text-muted-foreground">{formatRelativeDay(day.date + 'T12:00:00')}</span>
          <span className={cn('font-medium', day.loadPercent >= 100 ? 'text-destructive' : day.loadPercent >= 80 ? 'text-warning' : 'text-foreground')}>
            {formatDurationShort(day.bookedMinutes)} de {formatDurationShort(day.availableMinutes)} · {day.loadPercent}%
          </span>
        </div>
      ) : null}
      <div className={cn('overflow-hidden rounded-full bg-muted', compact ? 'h-1' : 'h-1.5')} title={`${day.loadPercent}% ocupado`}>
        <div className={cn('h-full rounded-full', loadTone(day.loadPercent))} style={{ width: `${percent}%` }} />
      </div>
    </div>
  )
}
