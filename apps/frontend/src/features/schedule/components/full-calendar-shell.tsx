import type { ComponentProps, RefObject } from 'react'
import FullCalendar from '@fullcalendar/react'
import dayGridPlugin from '@fullcalendar/daygrid'
import timeGridPlugin from '@fullcalendar/timegrid'
import listPlugin from '@fullcalendar/list'
import interactionPlugin from '@fullcalendar/interaction'
import type { EventContentArg, EventInput } from '@fullcalendar/core'
import esLocale from '@fullcalendar/core/locales/es'
import { Car, Lock, Timer, TimerOff } from 'lucide-react'
import type { UnifiedAgendaItem } from '@/features/agenda/model/types'
import { loadTone } from '@/features/planning/lib/capacity-display'
import type { CapacityDay } from '@/features/planning/model/types'
import { itemKind } from '@/features/schedule/lib/agenda-items'
import { cn } from '@/lib/utils'

type FcProps = ComponentProps<typeof FullCalendar>

function toDateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function EventContent({ arg }: { arg: EventContentArg }) {
  const item = arg.event.extendedProps.item as UnifiedAgendaItem | undefined
  if (!item) return <span>{arg.event.title}</span>
  const isList = arg.view.type.startsWith('list')
  const isMonth = arg.view.type === 'dayGridMonth'

  if (item.kind === 'AGENDA_EVENT') {
    const who = item.event.user?.displayName || item.event.user?.email || item.event.bay?.name
    return (
      <div className="flex min-w-0 items-center gap-1 overflow-hidden">
        {item.event.source === 'ICLOUD' ? <Lock className="h-3 w-3 shrink-0 opacity-70" aria-hidden="true" /> : null}
        <span className="truncate font-medium">{item.title}</span>
        {who && !isMonth ? <span className="truncate opacity-75">· {who}</span> : null}
      </div>
    )
  }

  const slot = item.slot
  const plate = slot.vehicle.plate ?? 'Sin matrícula'
  const awaiting = itemKind(item) === 'appointment'
  if (item.allDay && !isMonth && !isList) {
    // Franja «Día»: cita sin hora (nunca se pinta una hora).
    return (
      <div className="flex min-w-0 items-center gap-1 overflow-hidden">
        <TimerOff className="h-3 w-3 shrink-0 opacity-70" aria-hidden="true" />
        <span className="shrink-0 font-mono font-bold">{plate}</span>
        <span className="truncate">{arg.event.title}</span>
        {slot.mechanic?.name ? <span className="truncate opacity-75">· {slot.mechanic.name}</span> : null}
      </div>
    )
  }
  if (isMonth || isList) {
    return (
      <div className="flex min-w-0 items-center gap-1 overflow-hidden">
        {!isList ? <span className="shrink-0 tabular-nums opacity-80">{arg.timeText}</span> : null}
        <span className="shrink-0 font-mono font-bold">{plate}</span>
        <span className="truncate">{arg.event.title}</span>
        {isList && slot.mechanic?.name ? <span className="truncate text-muted-foreground">· {slot.mechanic.name}</span> : null}
      </div>
    )
  }
  return (
    <div className="flex h-full min-w-0 flex-col gap-0.5 overflow-hidden leading-tight">
      <div className="flex items-center gap-1">
        {slot.status === 'IN_PROGRESS' ? <Timer className="h-3 w-3 shrink-0" aria-hidden="true" /> : null}
        {awaiting ? <Car className="h-3 w-3 shrink-0 opacity-70" aria-hidden="true" /> : null}
        <span className="font-mono text-[12px] font-bold">{plate}</span>
        <span className="ml-auto shrink-0 text-[10px] tabular-nums opacity-80">{arg.timeText}</span>
      </div>
      <span className="truncate text-[11px] font-medium">{arg.event.title}</span>
      {slot.mechanic?.name || slot.bay?.name ? (
        <span className="truncate text-[10px] opacity-80">{[slot.mechanic?.name, slot.bay?.name].filter(Boolean).join(' · ')}</span>
      ) : null}
    </div>
  )
}

export function FullCalendarShell({
  calendarRef,
  events,
  initialView,
  initialDate,
  slotMinTime,
  slotMaxTime,
  slotMinutes = 15,
  businessHours,
  loadByDate,
  onDatesSet,
  onSelectRange,
  onDateClick,
  onEventClick,
  onEventDrop,
  onEventResize,
  onExternalDrop,
}: {
  calendarRef: RefObject<FullCalendar | null>
  events: EventInput[]
  initialView: string
  /** Día con el que abre (AAAA-MM-DD); por defecto, hoy. */
  initialDate?: string
  slotMinTime?: string
  slotMaxTime?: string
  slotMinutes?: number
  businessHours?: FcProps['businessHours']
  loadByDate: Map<string, CapacityDay>
  onDatesSet: NonNullable<FcProps['datesSet']>
  onSelectRange?: (start: Date, end: Date, allDay: boolean, anchor?: { x: number; y: number }) => void
  onDateClick?: NonNullable<FcProps['dateClick']>
  onEventClick: NonNullable<FcProps['eventClick']>
  onEventDrop: NonNullable<FcProps['eventDrop']>
  onEventResize: NonNullable<FcProps['eventResize']>
  onExternalDrop?: NonNullable<FcProps['drop']>
}) {
  const slotDuration = `00:${String(Math.min(59, Math.max(5, slotMinutes))).padStart(2, '0')}:00`
  return (
    <div className="agenda-calendar h-full min-h-[400px] bg-card p-2">
      <style>{`
        .agenda-calendar .fc .fc-toolbar { display: none; }
        .agenda-calendar .fc { --fc-border-color: hsl(var(--border)); --fc-today-bg-color: hsl(var(--primary) / 0.05); --fc-now-indicator-color: hsl(var(--destructive)); --fc-non-business-color: hsl(var(--muted) / 0.6); --fc-page-bg-color: hsl(var(--card)); --fc-neutral-bg-color: hsl(var(--muted)); --fc-list-event-hover-bg-color: hsl(var(--muted)); }
        .agenda-calendar .fc .fc-scrollgrid { border-radius: 10px; overflow: hidden; }
        .agenda-calendar .fc .fc-col-header-cell { background: hsl(var(--muted) / 0.5); padding: 4px 0; }
        .agenda-calendar .fc .fc-timegrid .fc-scroller { overflow-y: auto !important; }
        .agenda-calendar .fc .fc-event { border-radius: 6px; font-size: 12px; cursor: pointer; }
        .agenda-calendar .fc .fc-timegrid-event { border: 1px solid transparent; border-left-width: 4px; }
        .agenda-calendar .fc .fc-timegrid-event .fc-event-main { padding: 2px 4px; color: hsl(var(--foreground)); }
        .agenda-calendar .fc .fc-daygrid-event { padding: 1px 4px; color: hsl(var(--foreground)); }
        .agenda-calendar .fc .fc-agenda--workorder { background: hsl(var(--info) / 0.14); border-color: hsl(var(--info) / 0.25); border-left-color: hsl(var(--info)); }
        .agenda-calendar .fc .fc-agenda--appointment { background: hsl(var(--card)); border: 1px dashed hsl(var(--primary) / 0.7); border-left: 4px solid hsl(var(--primary)); }
        .agenda-calendar .fc .fc-agenda--segment { border-style: dashed; }
        .agenda-calendar .fc .fc-agenda--running { background: hsl(var(--success) / 0.16); border-left-color: hsl(var(--success)); }
        .agenda-calendar .fc .fc-agenda--done { opacity: 0.55; }
        .agenda-calendar .fc .fc-agenda--priority { box-shadow: inset 0 0 0 1px hsl(var(--destructive) / 0.5); }
        .agenda-calendar .fc .fc-agenda--absence { background: repeating-linear-gradient(135deg, hsl(var(--muted)), hsl(var(--muted)) 6px, hsl(var(--card)) 6px, hsl(var(--card)) 12px); border-color: hsl(var(--border)); border-left-color: hsl(var(--muted-foreground)); }
        .agenda-calendar .fc .fc-agenda--closure { background: hsl(var(--destructive) / 0.1); border-color: hsl(var(--destructive) / 0.3); border-left-color: hsl(var(--destructive)); }
        .agenda-calendar .fc .fc-agenda--event { background: hsl(var(--warning) / 0.12); border-color: hsl(var(--warning) / 0.3); border-left-color: hsl(var(--warning)); }
        .agenda-calendar .fc .fc-agenda--imported { background: hsl(var(--muted)); border-color: hsl(var(--border)); border-left-color: hsl(var(--muted-foreground)); opacity: 0.85; }
        .agenda-calendar .fc .fc-agenda--soft { opacity: 0.7; }
        .agenda-calendar .fc .fc-agenda--day-only { background: hsl(var(--primary) / 0.08); border: 1px dashed hsl(var(--primary) / 0.7); border-left: 4px solid hsl(var(--primary)); }
        .agenda-calendar .fc .fc-daygrid-day-frame { min-height: 5.5rem; }
        .agenda-calendar .fc .fc-list-event td { color: hsl(var(--foreground)); }
      `}</style>
      <FullCalendar
        ref={calendarRef}
        plugins={[dayGridPlugin, timeGridPlugin, listPlugin, interactionPlugin]}
        initialView={initialView}
        initialDate={initialDate}
        locale={esLocale}
        firstDay={1}
        headerToolbar={false}
        height="100%"
        nowIndicator
        allDaySlot
        allDayText="Día"
        slotDuration={slotDuration}
        snapDuration={slotDuration}
        slotLabelInterval="01:00"
        slotMinTime={slotMinTime}
        slotMaxTime={slotMaxTime}
        businessHours={businessHours}
        events={events}
        eventContent={(arg) => <EventContent arg={arg} />}
        eventTimeFormat={{ hour: '2-digit', minute: '2-digit', hour12: false }}
        slotLabelFormat={{ hour: '2-digit', minute: '2-digit', hour12: false }}
        dayMaxEvents={4}
        moreLinkText={(n) => `+${n} más`}
        noEventsText="Nada planificado en estas fechas"
        selectable={Boolean(onSelectRange)}
        selectMirror
        select={(info) => {
          onSelectRange?.(info.start, info.end, info.allDay, info.jsEvent ? { x: info.jsEvent.clientX, y: info.jsEvent.clientY } : undefined)
          info.view.calendar.unselect()
        }}
        dateClick={onDateClick}
        droppable={Boolean(onExternalDrop)}
        drop={onExternalDrop}
        eventClick={onEventClick}
        eventDrop={onEventDrop}
        eventResize={onEventResize}
        datesSet={onDatesSet}
        dayCellContent={(arg) => {
          const day = arg.view.type === 'dayGridMonth' ? loadByDate.get(toDateKey(arg.date)) : undefined
          return (
            <div className="flex w-full items-center justify-between gap-1">
              {day && !day.isClosed ? (
                <span
                  className={cn('h-1.5 w-10 overflow-hidden rounded-full bg-muted')}
                  title={`${day.loadPercent}% ocupado`}
                >
                  <span className={cn('block h-full', loadTone(day.loadPercent))} style={{ width: `${Math.min(100, day.loadPercent)}%` }} />
                </span>
              ) : (
                <span />
              )}
              <span>{arg.dayNumberText}</span>
            </div>
          )
        }}
        dayHeaderContent={(arg) => {
          const day = arg.view.type.startsWith('timeGrid') ? loadByDate.get(toDateKey(arg.date)) : undefined
          return (
            <div className="flex flex-col items-center gap-0.5">
              <span className="text-xs font-semibold capitalize">{arg.text}</span>
              {day ? (
                day.isClosed ? (
                  <span className="text-[10px] font-normal text-muted-foreground">Cerrado</span>
                ) : (
                  <span
                    className={cn(
                      'text-[10px] font-medium',
                      day.loadPercent >= 100 ? 'text-destructive' : day.loadPercent >= 80 ? 'text-warning' : 'text-muted-foreground',
                    )}
                  >
                    {day.loadPercent}% ocupado
                  </span>
                )
              ) : null}
            </div>
          )
        }}
      />
    </div>
  )
}
