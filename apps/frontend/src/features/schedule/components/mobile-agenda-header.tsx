import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'

export function MobileAgendaHeader({
  selectedDate,
  onPrevWeek,
  onNextWeek,
  onToday,
}: {
  selectedDate: Date
  onPrevWeek: () => void
  onNextWeek: () => void
  onToday: () => void
}) {
  const label = selectedDate.toLocaleDateString('es-ES', {
    month: 'long',
    year: 'numeric',
  })

  return (
    <div className="flex items-center justify-between px-1">
      <h2 className="text-lg font-semibold capitalize text-foreground">
        {label}
      </h2>
      <div className="flex items-center gap-1">
        <Button variant="ghost" size="sm" onClick={onToday}>
          Hoy
        </Button>
        <Button variant="ghost" size="icon" className="h-8 w-8" onClick={onPrevWeek}>
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <Button variant="ghost" size="icon" className="h-8 w-8" onClick={onNextWeek}>
          <ChevronRight className="h-4 w-4" />
        </Button>
      </div>
    </div>
  )
}
