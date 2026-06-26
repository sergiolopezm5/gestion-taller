import { useCallback, useMemo } from 'react'
import { CalendarDays } from 'lucide-react'
import type { Appointment } from '@/features/appointments/model/types'
import { MobileAgendaHeader } from './mobile-agenda-header'
import { MobileDateStrip } from './mobile-date-strip'
import { MobileAgendaEventCard } from './mobile-agenda-event-card'

function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  )
}

function getMonthRange(date: Date): { from: string; to: string } {
  const y = date.getFullYear()
  const m = date.getMonth()
  const from = formatDateOnly(new Date(y, m, 1))
  const to = formatDateOnly(new Date(y, m + 1, 0))
  return { from, to }
}

function formatDateOnly(date: Date) {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function MobileAgendaView({
  appointments,
  isLoading,
  selectedDate,
  onSelectedDateChange,
  onVisibleRangeChange,
  onEventClick,
}: {
  appointments: Appointment[]
  isLoading: boolean
  selectedDate: Date
  onSelectedDateChange: (date: Date) => void
  onVisibleRangeChange: (range: { from: string; to: string }) => void
  onEventClick: (appointment: Appointment) => void
}) {
  const dayAppointments = useMemo(() => {
    return appointments
      .filter((appt) => isSameDay(new Date(appt.startAt), selectedDate))
      .sort(
        (a, b) =>
          new Date(a.startAt).getTime() - new Date(b.startAt).getTime(),
      )
  }, [appointments, selectedDate])

  const handleSelectDate = useCallback(
    (date: Date) => {
      onSelectedDateChange(date)
      // If the selected date crosses into a different month, update the fetch range
      if (date.getMonth() !== selectedDate.getMonth() || date.getFullYear() !== selectedDate.getFullYear()) {
        onVisibleRangeChange(getMonthRange(date))
      }
    },
    [selectedDate, onSelectedDateChange, onVisibleRangeChange],
  )

  const handlePrevWeek = useCallback(() => {
    const prev = new Date(selectedDate)
    prev.setDate(prev.getDate() - 7)
    onSelectedDateChange(prev)
    if (prev.getMonth() !== selectedDate.getMonth() || prev.getFullYear() !== selectedDate.getFullYear()) {
      onVisibleRangeChange(getMonthRange(prev))
    }
  }, [selectedDate, onSelectedDateChange, onVisibleRangeChange])

  const handleNextWeek = useCallback(() => {
    const next = new Date(selectedDate)
    next.setDate(next.getDate() + 7)
    onSelectedDateChange(next)
    if (next.getMonth() !== selectedDate.getMonth() || next.getFullYear() !== selectedDate.getFullYear()) {
      onVisibleRangeChange(getMonthRange(next))
    }
  }, [selectedDate, onSelectedDateChange, onVisibleRangeChange])

  const handleToday = useCallback(() => {
    const today = new Date()
    onSelectedDateChange(today)
    onVisibleRangeChange(getMonthRange(today))
  }, [onSelectedDateChange, onVisibleRangeChange])

  const dayLabel = selectedDate.toLocaleDateString('es-ES', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  })

  return (
    <div className="flex flex-1 flex-col">
      <div className="-mx-4 -mt-4 border-b bg-white px-4 pb-3 pt-2">
        <MobileAgendaHeader
          selectedDate={selectedDate}
          onPrevWeek={handlePrevWeek}
          onNextWeek={handleNextWeek}
          onToday={handleToday}
        />
        <div className="mt-2">
          <MobileDateStrip
            selectedDate={selectedDate}
            onSelectDate={handleSelectDate}
            appointments={appointments}
          />
        </div>
      </div>

      {/* Day label */}
      <p className="mt-3 px-1 text-xs font-medium capitalize text-muted-foreground">
        {dayLabel}
      </p>

      {/* Event list */}
      <div className="mt-2 flex flex-1 flex-col gap-2 pb-20">
        {isLoading ? (
          <div className="flex flex-1 items-center justify-center py-12">
            <p className="text-sm text-muted-foreground">Cargando agenda...</p>
          </div>
        ) : dayAppointments.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 py-12 text-center">
            <CalendarDays className="h-10 w-10 text-muted-foreground/50" />
            <p className="text-sm text-muted-foreground">
              No hay citas para este día
            </p>
          </div>
        ) : (
          dayAppointments.map((appt) => (
            <MobileAgendaEventCard
              key={appt.id}
              appointment={appt}
              onClick={() => onEventClick(appt)}
            />
          ))
        )}
      </div>

    </div>
  )
}
