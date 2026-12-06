import { useEffect, useRef, useMemo } from 'react'
import type { UnifiedAgendaItem } from '@/features/agenda/model/types'
import { dayOnlyDate, isDayOnlyItem } from '@/features/schedule/lib/agenda-items'
import { parseLocalDate } from '@/shared/lib/date-time'
import { cn } from '@/lib/utils'

function getWeekDays(date: Date): Date[] {
  const d = new Date(date)
  // Get Monday of the week (firstDay = 1)
  const day = d.getDay()
  const diff = day === 0 ? -6 : 1 - day
  const monday = new Date(d.getFullYear(), d.getMonth(), d.getDate() + diff)

  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(monday)
    d.setDate(monday.getDate() + i)
    return d
  })
}

function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  )
}

const SWIPE_THRESHOLD_PX = 50

export function MobileDateStrip({
  selectedDate,
  onSelectDate,
  onPrevWeek,
  onNextWeek,
  appointments,
}: {
  selectedDate: Date
  onSelectDate: (date: Date) => void
  /** Deslizar hacia la derecha: semana anterior. */
  onPrevWeek?: () => void
  /** Deslizar hacia la izquierda: semana siguiente. */
  onNextWeek?: () => void
  appointments: UnifiedAgendaItem[]
}) {
  const containerRef = useRef<HTMLDivElement>(null)
  const touchStart = useRef<{ x: number; y: number } | null>(null)
  const selectedRef = useRef<HTMLButtonElement>(null)
  const today = useMemo(() => new Date(), [])
  const weekDays = useMemo(() => getWeekDays(selectedDate), [selectedDate])

  // Dates that have at least one appointment
  const datesWithAppointments = useMemo(() => {
    const set = new Set<string>()
    for (const item of appointments) {
      const d = isDayOnlyItem(item) ? parseLocalDate(dayOnlyDate(item)) : new Date(item.startAt)
      set.add(`${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`)
    }
    return set
  }, [appointments])

  useEffect(() => {
    selectedRef.current?.scrollIntoView({
      behavior: 'smooth',
      block: 'nearest',
      inline: 'center',
    })
  }, [selectedDate])

  return (
    <div
      ref={containerRef}
      className="flex touch-pan-y gap-1 overflow-x-auto px-1 py-1 scrollbar-hide"
      onTouchStart={(event) => {
        const touch = event.touches[0]
        touchStart.current = touch ? { x: touch.clientX, y: touch.clientY } : null
      }}
      onTouchEnd={(event) => {
        const start = touchStart.current
        const touch = event.changedTouches[0]
        touchStart.current = null
        if (!start || !touch) return
        const dx = touch.clientX - start.x
        const dy = touch.clientY - start.y
        if (Math.abs(dx) < SWIPE_THRESHOLD_PX || Math.abs(dx) < Math.abs(dy) * 1.5) return
        if (dx < 0) onNextWeek?.()
        else onPrevWeek?.()
      }}
    >
      {weekDays.map((day) => {
        const isSelected = isSameDay(day, selectedDate)
        const isToday = isSameDay(day, today)
        const dayKey = `${day.getFullYear()}-${day.getMonth()}-${day.getDate()}`
        const hasAppointments = datesWithAppointments.has(dayKey)

        const dayName = day
          .toLocaleDateString('es-ES', { weekday: 'short' })
          .slice(0, 3)

        return (
          <button
            key={dayKey}
            ref={isSelected ? selectedRef : undefined}
            type="button"
            onClick={() => onSelectDate(day)}
            className={cn(
              'flex flex-1 flex-col items-center justify-center rounded-xl py-2 transition-colors',
              'min-w-[44px]',
              isSelected
                ? 'bg-cta text-cta-foreground shadow-sm'
                : isToday
                  ? 'ring-1 ring-info'
                  : 'text-foreground',
            )}
          >
            <span
              className={cn(
                'text-[10px] font-medium uppercase',
                isSelected ? 'text-cta-foreground' : 'text-muted-foreground',
              )}
            >
              {dayName}
            </span>
            <span className="text-base font-semibold">{day.getDate()}</span>
            {hasAppointments ? (
              <span
                className={cn(
                  'mt-0.5 h-1 w-1 rounded-full',
                  isSelected ? 'bg-cta-foreground' : 'bg-info',
                )}
              />
            ) : (
              <span className="mt-0.5 h-1 w-1" />
            )}
          </button>
        )
      })}
    </div>
  )
}
