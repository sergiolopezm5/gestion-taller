import type { ReactNode } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { addDays, formatRelativeDay, toDateOnly } from '@/shared/lib/date-time'
import { cn } from '@/lib/utils'

export type TodayMode = 'shop' | 'plan' | 'mine'

const TODAY_MODE_LABELS: Record<TodayMode, string> = {
  shop: 'Taller',
  plan: 'Plan',
  mine: 'Mis trabajos',
}

function dayLabel(date: string) {
  const value = new Date(`${date}T12:00:00`)
  const relative = formatRelativeDay(value)
  const short = value.toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' }).replace(/[.,]/g, '')
  return ['Hoy', 'Mañana', 'Ayer'].includes(relative) ? `${relative} · ${short}` : short
}

/** "Volver a hoy" o, si hoy está cerrado, "Volver al lunes". */
function homeLabel(homeDate: string, today: string) {
  if (homeDate === today) return 'Volver a hoy'
  const weekday = new Date(`${homeDate}T12:00:00`).toLocaleDateString('es-ES', { weekday: 'long' })
  return `Volver al ${weekday}`
}

/**
 * Fecha (‹ día ›) y modo de la vista Hoy, dentro de la barra del Workflow.
 * `homeDate` es el día de trabajo: hoy o, si hoy está cerrado, el próximo día abierto.
 */
export function TodayControls({
  date,
  today,
  homeDate,
  onDateChange,
  onHome,
  modes,
  mode,
  onModeChange,
  actions,
}: {
  date: string
  today: string
  homeDate: string
  onDateChange: (date: string) => void
  onHome: () => void
  modes: TodayMode[]
  mode: TodayMode
  onModeChange: (mode: TodayMode) => void
  /** Acciones del modo (p. ej. "Organizar automáticamente"), a la derecha de la fecha. */
  actions?: ReactNode
}) {
  const shift = (days: number) => onDateChange(toDateOnly(addDays(new Date(`${date}T12:00:00`), days)))
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <div className="flex items-center gap-1">
        <Button type="button" variant="outline" size="icon" aria-label="Día anterior" onClick={() => shift(-1)}>
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <span className="min-w-[8.5rem] px-1 text-center text-sm font-semibold first-letter:uppercase" aria-live="polite">
          {dayLabel(date)}
        </span>
        <Button type="button" variant="outline" size="icon" aria-label="Día siguiente" onClick={() => shift(1)}>
          <ChevronRight className="h-4 w-4" />
        </Button>
        {date !== homeDate ? (
          <Button type="button" variant="outline" className="ml-1 px-2.5" onClick={onHome}>
            {homeLabel(homeDate, today)}
          </Button>
        ) : null}
      </div>
      {actions}
      {modes.length > 1 ? (
        <Tabs value={mode} onValueChange={(next) => onModeChange(next as TodayMode)} className="ml-auto max-sm:w-full">
          <TabsList className={cn('max-sm:grid max-sm:w-full', modes.length === 3 ? 'max-sm:grid-cols-3' : 'max-sm:grid-cols-2')}>
            {modes.map((value) => (
              <TabsTrigger key={value} value={value} className="px-3">
                {TODAY_MODE_LABELS[value]}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      ) : null}
    </div>
  )
}
