import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { formatWeekRange } from '@/shared/lib/date-time'

/** Navegación por semanas de la agenda móvil: ‹ Hoy › y la semana visible ("16 – 22 nov"). */
export function MobileAgendaHeader({
  date,
  onPrevWeek,
  onNextWeek,
  onToday,
}: {
  date: Date
  onPrevWeek: () => void
  onNextWeek: () => void
  onToday: () => void
}) {
  return (
    <div className="flex min-w-0 items-center gap-1">
      <Button type="button" variant="outline" size="icon" aria-label="Semana anterior" onClick={onPrevWeek}>
        <ChevronLeft className="h-4 w-4" />
      </Button>
      <Button type="button" variant="outline" className="px-3" onClick={onToday}>
        Hoy
      </Button>
      <Button type="button" variant="outline" size="icon" aria-label="Semana siguiente" onClick={onNextWeek}>
        <ChevronRight className="h-4 w-4" />
      </Button>
      <span className="ml-1.5 whitespace-nowrap text-sm font-semibold" aria-live="polite">
        {formatWeekRange(date)}
      </span>
    </div>
  )
}
