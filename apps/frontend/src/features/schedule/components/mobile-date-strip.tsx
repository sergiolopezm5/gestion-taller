import { useEffect, useRef, useMemo } from 'react'
import type { Appointment } from '@/features/appointments/model/types'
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

export function MobileDateStrip({
  selectedDate,
  onSelectDate,
  appointments,
}: {
  selectedDate: Date
  onSelectDate: (date: Date) => void
  appointments: Appointment[]
}) {
  const containerRef = useRef<HTMLDivElement>(null)
  const selectedRef = useRef<HTMLButtonElement>(null)
  const today = useMemo(() => new Date(), [])
  const weekDays = useMemo(() => getWeekDays(selectedDate), [selectedDate])

  // Dates that have at least one appointment
  const datesWithAppointments = useMemo(() => {
    const set = new Set<string>()
    for (const appt of appointments) {
      const d = new Date(appt.startAt)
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
      className="flex gap-1 overflow-x-auto px-1 py-1 scrollbar-hide"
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
                ? 'bg-primary text-primary-foreground shadow-sm'
                : isToday
                  ? 'ring-1 ring-primary'
                  : 'text-foreground',
            )}
          >
            <span
              className={cn(
                'text-[10px] font-medium uppercase',
                isSelected ? 'text-primary-foreground/80' : 'text-muted-foreground',
              )}
            >
              {dayName}
            </span>
            <span className="text-base font-semibold">{day.getDate()}</span>
            {hasAppointments ? (
              <span
                className={cn(
                  'mt-0.5 h-1 w-1 rounded-full',
                  isSelected ? 'bg-primary-foreground' : 'bg-primary',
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
