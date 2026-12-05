import { CalendarOff, TimerOff } from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { formatRelativeDay, parseLocalDate } from '@/shared/lib/date-time'

export type DayStripTarget = {
  /** Día pulsado (`AAAA-MM-DD`). */
  date: string
  /** Posición del clic, para abrir el menú junto a la franja. */
  anchor: { x: number; y: number }
}

/** Menú al pulsar la franja «Día»: cita sin hora o ausencia / cierre (D-207). */
export function DayStripMenu({
  target,
  onClose,
  onAppointment,
  onEvent,
}: {
  target: DayStripTarget | null
  onClose: () => void
  onAppointment: (date: string) => void
  onEvent: (date: string) => void
}) {
  return (
    <DropdownMenu open={Boolean(target)} onOpenChange={(open) => !open && onClose()} modal={false}>
      <DropdownMenuTrigger asChild>
        <span
          aria-hidden="true"
          className="pointer-events-none fixed h-px w-px"
          style={{ left: target?.anchor.x ?? 0, top: target?.anchor.y ?? 0 }}
        />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-52">
        {target ? (
          <>
            <DropdownMenuLabel className="capitalize">{formatRelativeDay(parseLocalDate(target.date))}</DropdownMenuLabel>
            <DropdownMenuItem className="gap-2" onSelect={() => onAppointment(target.date)}>
              <TimerOff className="h-4 w-4" aria-hidden="true" /> Cita sin hora
            </DropdownMenuItem>
            <DropdownMenuItem className="gap-2" onSelect={() => onEvent(target.date)}>
              <CalendarOff className="h-4 w-4" aria-hidden="true" /> Ausencia / cierre
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
