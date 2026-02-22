import type { RefObject } from 'react'
import FullCalendar from '@fullcalendar/react'
import dayGridPlugin from '@fullcalendar/daygrid'
import timeGridPlugin from '@fullcalendar/timegrid'
import listPlugin from '@fullcalendar/list'
import interactionPlugin from '@fullcalendar/interaction'
import type { EventInput } from '@fullcalendar/core'
import esLocale from '@fullcalendar/core/locales/es'

export function FullCalendarShell({
  calendarRef,
  events,
  onDatesSet,
  onDateClick,
  onEventClick,
  onEventDrop,
  onEventResize,
}: {
  calendarRef: RefObject<FullCalendar | null>
  events: EventInput[]
  onDatesSet: (arg: any) => void
  onDateClick: (arg: any) => void
  onEventClick: (arg: any) => void
  onEventDrop: (arg: any) => void
  onEventResize: (arg: any) => void
}) {
  return (
    <div className="rounded-xl border bg-card p-3 shadow-sm">
      <style>{`
        .fc .fc-toolbar { display:none; }
        .fc .fc-scrollgrid { border-radius: 12px; overflow: hidden; border-color: hsl(var(--border)); }
        .fc .fc-col-header-cell { background: hsl(var(--muted) / 0.35); padding: 8px 0; }
        .fc .fc-daygrid-day-frame { min-height: 108px; }
        .fc .fc-daygrid-event {
          border: 0;
          background: hsl(var(--primary) / 0.12);
          color: hsl(var(--primary));
          border-radius: 6px;
          padding: 1px 4px;
          font-weight: 500;
        }
        .fc .fc-timegrid-event {
          border: 0;
          background: hsl(var(--primary) / 0.18);
          color: hsl(var(--foreground));
          border-left: 3px solid hsl(var(--primary));
          border-radius: 8px;
        }
        .fc .fc-list-event:hover td { background: hsl(var(--muted) / 0.3); }
        .fc-theme-standard td, .fc-theme-standard th { border-color: hsl(var(--border)); }
        .fc .fc-button-primary { background: hsl(var(--primary)); border-color: hsl(var(--primary)); }
      `}</style>

      <FullCalendar
        ref={calendarRef}
        plugins={[dayGridPlugin, timeGridPlugin, listPlugin, interactionPlugin]}
        initialView="dayGridMonth"
        headerToolbar={false}
        height="auto"
        locale={esLocale}
        firstDay={1}
        nowIndicator
        selectable
        editable
        eventStartEditable
        eventDurationEditable
        eventResizableFromStart
        dayMaxEvents
        events={events}
        datesSet={onDatesSet}
        dateClick={onDateClick}
        eventClick={onEventClick}
        eventDrop={onEventDrop}
        eventResize={onEventResize}
        views={{
          dayGridMonth: { buttonText: 'Mes' },
          timeGridWeek: { buttonText: 'Semana' },
          timeGridDay: { buttonText: 'Día' },
          listWeek: { buttonText: 'Lista' },
        }}
      />
    </div>
  )
}
