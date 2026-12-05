import { useMemo } from 'react'
import { ChevronRight, Inbox, TimerOff } from 'lucide-react'
import type { UnifiedAgendaItem } from '@/features/agenda/model/types'
import { DayLoadBar } from '@/features/planning/components/day-load-bar'
import type { CapacityDay } from '@/features/planning/model/types'
import { MobileAgendaEventCard } from '@/features/schedule/components/mobile-agenda-event-card'
import { MobileDateStrip } from '@/features/schedule/components/mobile-date-strip'
import { dayOnlyDate, isDayOnlyItem } from '@/features/schedule/lib/agenda-items'
import { toDateOnly } from '@/shared/lib/date-time'
import { EmptyState } from '@/shared/ui/states'

export function MobileAgendaView({
  date,
  onDateChange,
  onPrevWeek,
  onNextWeek,
  items,
  loadByDate,
  unscheduledByOwner,
  backlogCount = 0,
  onOpenBacklog,
  onItemClick,
}: {
  date: Date
  onDateChange: (date: Date) => void
  onPrevWeek: () => void
  onNextWeek: () => void
  items: UnifiedAgendaItem[]
  loadByDate: Map<string, CapacityDay>
  /** Visitas sin fecha por cita u orden ("+1 sin fecha" en sus tarjetas). */
  unscheduledByOwner?: Map<string, number>
  /** Visitas sin fecha y órdenes sin planificar. */
  backlogCount?: number
  onOpenBacklog?: () => void
  onItemClick: (item: UnifiedAgendaItem) => void
}) {
  const dayKey = toDateOnly(date)
  // Las citas sin hora salen en su bloque «Sin hora» (se sitúan por su día, no por `startAt`).
  const { dayOnlyItems, dayItems } = useMemo(() => {
    const onDay = items.filter((item) =>
      isDayOnlyItem(item)
        ? dayOnlyDate(item) === dayKey
        : toDateOnly(new Date(item.startAt)) === dayKey || (item.allDay && new Date(item.startAt) <= date && new Date(item.endAt) > date),
    )
    return {
      dayOnlyItems: onDay.filter(isDayOnlyItem),
      dayItems: onDay
        .filter((item) => !isDayOnlyItem(item))
        .sort((a, b) => new Date(a.startAt).getTime() - new Date(b.startAt).getTime()),
    }
  }, [items, dayKey, date])
  const pendingFor = (item: UnifiedAgendaItem) =>
    item.kind === 'SLOT'
      ? (unscheduledByOwner?.get(item.slot.appointmentId ?? '') ?? unscheduledByOwner?.get(item.slot.workOrderId ?? '') ?? 0)
      : 0
  const dayLabel = date.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' })

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="space-y-2 border-b bg-background px-3 pb-2 pt-1">
        <MobileDateStrip selectedDate={date} onSelectDate={onDateChange} onPrevWeek={onPrevWeek} onNextWeek={onNextWeek} appointments={items} />
        <DayLoadBar day={loadByDate.get(dayKey)} />
      </div>
      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3 pb-24">
        {onOpenBacklog && backlogCount > 0 ? (
          <button
            type="button"
            onClick={onOpenBacklog}
            className="flex w-full items-center gap-2 rounded-xl border border-dashed border-primary/40 bg-primary/5 px-3 py-2.5 text-left text-sm transition-colors active:bg-primary/10"
          >
            <Inbox className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            <span className="min-w-0 flex-1">
              <span className="block font-medium">Por organizar</span>
              <span className="block text-xs text-muted-foreground">Visitas sin fecha y órdenes sin planificar</span>
            </span>
            <span className="rounded-full bg-primary px-2 py-0.5 text-xs font-semibold text-primary-foreground">{backlogCount}</span>
            <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          </button>
        ) : null}
        <p className="px-1 pt-1 text-xs font-medium text-muted-foreground first-letter:uppercase">{dayLabel}</p>
        {dayOnlyItems.length > 0 ? (
          <section className="space-y-2" aria-label="Sin hora">
            <p className="flex items-center gap-1.5 px-1 text-xs font-medium text-muted-foreground">
              <TimerOff className="h-3.5 w-3.5" aria-hidden="true" /> Sin hora
            </p>
            {dayOnlyItems.map((item) => (
              <MobileAgendaEventCard key={item.id} item={item} pendingVisits={pendingFor(item)} onClick={() => onItemClick(item)} />
            ))}
          </section>
        ) : null}
        {dayItems.length === 0 && dayOnlyItems.length === 0 ? <EmptyState title="Nada planificado" subtitle="Pulsa “Nueva cita” para añadir trabajo." /> : null}
        {dayItems.map((item) => (
          <MobileAgendaEventCard
            key={item.id}
            item={item}
            pendingVisits={pendingFor(item)}
            onClick={() => onItemClick(item)}
          />
        ))}
      </div>
    </div>
  )
}
