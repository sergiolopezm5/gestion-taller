import type { RefObject } from 'react'
import FullCalendar from '@fullcalendar/react'
import dayGridPlugin from '@fullcalendar/daygrid'
import timeGridPlugin from '@fullcalendar/timegrid'
import listPlugin from '@fullcalendar/list'
import interactionPlugin from '@fullcalendar/interaction'
import type { EventInput } from '@fullcalendar/core'
import esLocale from '@fullcalendar/core/locales/es'
import type { Appointment, AppointmentStatus } from '@/features/appointments/model/types'

function eventStatusClass(status: AppointmentStatus | undefined): string {
  switch (status) {
    case 'CONFIRMED':
      return 'fc-event--confirmed'
    case 'CANCELLED':
      return 'fc-event--cancelled'
    case 'NO_SHOW':
      return 'fc-event--no-show'
    case 'COMPLETED':
      return 'fc-event--completed'
    default:
      return ''
  }
}

export function FullCalendarShell({
  calendarRef,
  events,
  initialDate,
  slotMinTime,
  slotMaxTime,
  businessHours,
  editable: editableProp = true,
  onDatesSet,
  onDateClick,
  onEventClick,
  onEventDrop,
  onEventResize,
}: {
  calendarRef: RefObject<FullCalendar | null>
  events: EventInput[]
  initialDate?: Date | string
  slotMinTime?: string
  slotMaxTime?: string
  businessHours?: { daysOfWeek: number[]; startTime: string; endTime: string }
  onDatesSet: (arg: any) => void
  onDateClick: (arg: any) => void
  onEventClick: (arg: any) => void
  onEventDrop: (arg: any) => void
  onEventResize: (arg: any) => void
  editable?: boolean
}) {
  return (
    <div className="min-h-[400px] rounded-xl border bg-card p-3 shadow-sm md:h-full">
      <style>{`
        .fc .fc-toolbar { display:none; }
        .fc .fc-scrollgrid { border-radius: 12px; overflow: hidden; border-color: hsl(var(--border)); }
        .fc .fc-col-header-cell { background: hsl(var(--muted) / 0.35); padding: 8px 0; }

        /* Month & list views: no internal scroll on desktop, rows expand to fill */
        @media (min-width: 768px) {
          .fc .fc-daygrid .fc-scroller { overflow: hidden !important; }
          .fc .fc-daygrid .fc-scroller-liquid-absolute { position: relative !important; }
          .fc .fc-list .fc-scroller { overflow: hidden !important; }
        }
        /* Mobile: allow natural scroll */
        @media (max-width: 767px) {
          .fc .fc-daygrid .fc-scroller { overflow: auto !important; }
          .fc .fc-daygrid .fc-scroller-liquid-absolute { position: relative !important; }
          .fc .fc-list .fc-scroller { overflow: auto !important; }
        }

        /* TimeGrid (week/day): internal vertical scroll within the bounded container */
        .fc .fc-timegrid .fc-scroller { overflow-y: auto !important; overflow-x: hidden !important; }

        /* Default event styles */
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
          background: hsl(var(--primary) / 0.14);
          border-left: 3px solid hsl(var(--primary));
          border-radius: 8px;
        }
        .fc .fc-timegrid-event .fc-event-main { padding: 4px 6px; }

        /* Status: CONFIRMED — daygrid */
        .fc .fc-daygrid-event.fc-event--confirmed {
          background: hsl(142 71% 45% / 0.15);
          color: hsl(142 71% 28%);
        }
        /* Status: CONFIRMED — timegrid (text color from JSX) */
        .fc .fc-timegrid-event.fc-event--confirmed {
          background: hsl(142 71% 45% / 0.15);
          border-left-color: hsl(142 71% 45%);
        }

        /* Status: CANCELLED — daygrid */
        .fc .fc-daygrid-event.fc-event--cancelled {
          background: hsl(var(--muted) / 0.5);
          color: hsl(var(--muted-foreground));
          opacity: 0.7;
        }
        /* Status: CANCELLED — timegrid */
        .fc .fc-timegrid-event.fc-event--cancelled {
          background: hsl(var(--muted) / 0.5);
          border-left-color: hsl(var(--muted-foreground) / 0.5);
          opacity: 0.7;
        }

        /* Status: NO_SHOW — daygrid */
        .fc .fc-daygrid-event.fc-event--no-show {
          background: hsl(var(--destructive) / 0.12);
          color: hsl(var(--destructive));
        }
        /* Status: NO_SHOW — timegrid */
        .fc .fc-timegrid-event.fc-event--no-show {
          background: hsl(var(--destructive) / 0.12);
          border-left-color: hsl(var(--destructive));
        }

        /* Status: COMPLETED — daygrid */
        .fc .fc-daygrid-event.fc-event--completed {
          background: hsl(var(--muted) / 0.4);
          color: hsl(var(--muted-foreground));
        }
        /* Status: COMPLETED — timegrid */
        .fc .fc-timegrid-event.fc-event--completed {
          background: hsl(var(--muted) / 0.4);
          border-left-color: hsl(var(--muted-foreground) / 0.4);
        }

        /* Non-working hours shading */
        .fc .fc-non-business { background: hsl(var(--muted) / 0.25); }

        .fc .fc-list-event:hover td { background: hsl(var(--muted) / 0.3); }
        .fc-theme-standard td, .fc-theme-standard th { border-color: hsl(var(--border)); }
        .fc .fc-button-primary { background: hsl(var(--primary)); border-color: hsl(var(--primary)); }
      `}</style>

      <FullCalendar
        ref={calendarRef}
        plugins={[dayGridPlugin, timeGridPlugin, listPlugin, interactionPlugin]}
        initialView="dayGridMonth"
        initialDate={initialDate}
        headerToolbar={false}
        height="100%"
        expandRows
        locale={esLocale}
        firstDay={1}
        nowIndicator
        selectable
        editable={editableProp}
        eventStartEditable={editableProp}
        eventDurationEditable={editableProp}
        eventResizableFromStart={editableProp}
        dayMaxEvents
        slotMinTime={slotMinTime}
        slotMaxTime={slotMaxTime}
        businessHours={businessHours}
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
        eventClassNames={(arg) => {
          const appointment = arg.event.extendedProps?.appointment as Appointment | undefined
          const cls = eventStatusClass(appointment?.status)
          return cls ? [cls] : []
        }}
        eventContent={(arg) => {
          const appointment = arg.event.extendedProps?.appointment as Appointment | undefined
          const viewType = arg.view.type

          if (viewType === 'dayGridMonth') {
            const timeStr = arg.event.start
              ? new Date(arg.event.start).toLocaleTimeString('es-ES', {
                  hour: '2-digit',
                  minute: '2-digit',
                })
              : ''
            return (
              <div className="flex items-center gap-1 overflow-hidden px-1 text-xs">
                {timeStr ? (
                  <span className="shrink-0 font-semibold">{timeStr}</span>
                ) : null}
                <span className="shrink-0 truncate">{arg.event.title}</span>
                {appointment?.customer?.name ? (
                  <span className="truncate opacity-70">· {appointment.customer.name}</span>
                ) : null}
              </div>
            )
          }

          if (viewType === 'timeGridWeek' || viewType === 'timeGridDay') {
            const plate = appointment?.vehicle?.plate ?? appointment?.vehiclePlateText
            return (
              <div className="overflow-hidden text-xs leading-snug">
                <p className="truncate font-semibold text-foreground">{arg.event.title}</p>
                {appointment?.customer?.name ? (
                  <p className="truncate text-[11px] font-medium text-foreground/70">{appointment.customer.name}</p>
                ) : null}
                {plate ? (
                  <p className="truncate text-[11px] font-mono text-foreground/55">{plate}</p>
                ) : null}
              </div>
            )
          }

          return undefined
        }}
      />
    </div>
  )
}
