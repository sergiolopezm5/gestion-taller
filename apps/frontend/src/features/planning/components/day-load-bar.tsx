import type { CapacityDay } from '@/features/planning/model/types'
import { formatDurationShort, formatRelativeDay, parseLocalDate } from '@/shared/lib/date-time'
import { loadTone } from '@/features/planning/lib/capacity-display'
import { cn } from '@/lib/utils'

/** Barra de ocupación de un día: horas comprometidas frente a disponibles. */
export function DayLoadBar({ day, compact = false }: { day: CapacityDay | undefined; compact?: boolean }) {
  if (!day) return null
  if (day.isClosed) {
    return <p className="text-xs text-muted-foreground">{compact ? 'Cerrado' : `${formatRelativeDay(parseLocalDate(day.date))}: taller cerrado`}</p>
  }
  const percent = Math.min(100, day.loadPercent)
  const dayOnlyMinutes = day.dayOnlyMinutes ?? 0
  const totalMinutes = day.totalMinutes ?? day.bookedMinutes + dayOnlyMinutes
  return (
    <div className={cn('space-y-1', compact && 'space-y-0.5')}>
      {!compact ? (
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="text-muted-foreground">{formatRelativeDay(parseLocalDate(day.date))}</span>
          <span className={cn('font-medium', day.loadPercent >= 100 ? 'text-destructive' : day.loadPercent >= 80 ? 'text-warning' : 'text-foreground')}>
            {formatDurationShort(totalMinutes)} de {formatDurationShort(day.availableMinutes)} · {day.loadPercent}%
            {dayOnlyMinutes > 0 ? ` · ${formatDurationShort(dayOnlyMinutes)} sin hora` : ''}
          </span>
        </div>
      ) : null}
      <div className={cn('overflow-hidden rounded-full bg-muted', compact ? 'h-1' : 'h-1.5')} title={`${day.loadPercent}% ocupado${dayOnlyMinutes > 0 ? `, con ${formatDurationShort(dayOnlyMinutes)} sin hora` : ''}`}>
        <div className={cn('h-full rounded-full', loadTone(day.loadPercent))} style={{ width: `${percent}%` }} />
      </div>
    </div>
  )
}
