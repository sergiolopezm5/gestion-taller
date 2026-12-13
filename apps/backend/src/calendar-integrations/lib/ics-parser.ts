import { addDaysToDateOnly, zonedToUtc } from '../../common/time/zoned-time';

/*
 * ical.js 2.x se publica con una build CommonJS cuya exportación es el propio
 * espacio de nombres, pero sus tipos declaran un export por defecto. Se carga
 * con require y se tipa lo justo que se usa.
 */
interface IcalTimezone {
  tzid: string;
}
interface IcalTime {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  isDate: boolean;
  zone?: IcalTimezone;
  timezone?: string;
  toJSDate(): Date;
  toString(): string;
}
interface IcalComponent {
  name: string;
  getAllSubcomponents(name: string): IcalComponent[];
  getFirstPropertyValue(name: string): unknown;
}
interface IcalEvent {
  uid: string;
  summary: string;
  description: string;
  location: string;
  startDate: IcalTime;
  endDate: IcalTime | null;
  recurrenceId: IcalTime | null;
  isRecurring(): boolean;
  isRecurrenceException(): boolean;
  relateException(event: IcalEvent): void;
  iterator(): { next(): IcalTime | null };
  getOccurrenceDetails(time: IcalTime): {
    item: IcalEvent;
    startDate: IcalTime;
    endDate: IcalTime;
  };
}
interface IcalModule {
  parse(text: string): unknown;
  Component: new (jcal: unknown) => IcalComponent;
  Event: new (component: IcalComponent) => IcalEvent;
  TimezoneService: {
    has(tzid: string): boolean;
    register(component: IcalComponent): void;
  };
}
// eslint-disable-next-line @typescript-eslint/no-require-imports
const ICAL = require('ical.js') as IcalModule;

export type ParsedOccurrence = {
  /** uid + inicio de la ocurrencia: identifica cada repetición. */
  key: string;
  uid: string;
  title: string;
  description: string | null;
  location: string | null;
  startAt: Date;
  endAt: Date;
  allDay: boolean;
  isRecurring: boolean;
};

/**
 * Tope de repeticiones recorridas por evento (desde su primera fecha): un
 * evento diario de hace 30 años sigue llegando al rango pedido.
 */
const MAX_ITERATIONS_PER_EVENT = 20_000;

function isValidTimeZone(tz: string | null | undefined): tz is string {
  if (!tz) return false;
  try {
    new Intl.DateTimeFormat('es-ES', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

function pad(value: number) {
  return String(value).padStart(2, '0');
}

/** Convierte una hora iCal a instante UTC respetando TZID / UTC / hora flotante. */
function toUtc(time: IcalTime, fallbackTz: string): Date {
  const dateOnly = `${time.year}-${pad(time.month)}-${pad(time.day)}`;
  if (time.isDate) return zonedToUtc(dateOnly, 0, fallbackTz);
  const zone = time.zone;
  if (zone && zone.tzid === 'UTC') return time.toJSDate();
  const tzid = time.timezone ?? zone?.tzid;
  if (
    zone &&
    zone.tzid &&
    zone.tzid !== 'floating' &&
    ICAL.TimezoneService.has(zone.tzid)
  ) {
    return time.toJSDate();
  }
  const tz = isValidTimeZone(tzid) ? tzid : fallbackTz;
  return zonedToUtc(dateOnly, time.hour * 60 + time.minute, tz);
}

function textOf(
  event: IcalEvent,
  prop: 'summary' | 'description' | 'location',
) {
  const value = event[prop];
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

/**
 * Lee uno o varios calendarios en formato iCalendar (.ics) y devuelve las
 * ocurrencias dentro de [from, to), expandiendo eventos recurrentes.
 */
export function parseIcs(
  texts: string[],
  range: { from: Date; to: Date },
  fallbackTz: string,
): ParsedOccurrence[] {
  const masters = new Map<string, IcalEvent>();
  const exceptions: IcalEvent[] = [];

  for (const text of texts) {
    let root: IcalComponent;
    try {
      root = new ICAL.Component(ICAL.parse(text));
    } catch {
      continue;
    }
    const calendars =
      root.name === 'vcalendar'
        ? [root]
        : root.getAllSubcomponents('vcalendar');
    for (const calendar of calendars) {
      for (const vtimezone of calendar.getAllSubcomponents('vtimezone')) {
        try {
          const tzid = vtimezone.getFirstPropertyValue('tzid');
          if (typeof tzid === 'string' && !ICAL.TimezoneService.has(tzid)) {
            ICAL.TimezoneService.register(vtimezone);
          }
        } catch {
          // Zona mal formada: se usará la conversión por nombre IANA.
        }
      }
      for (const vevent of calendar.getAllSubcomponents('vevent')) {
        const event = new ICAL.Event(vevent);
        if (!event.uid || !event.startDate) continue;
        if (event.isRecurrenceException()) exceptions.push(event);
        else masters.set(event.uid, event);
      }
    }
  }
  for (const exception of exceptions) {
    const master = masters.get(exception.uid);
    if (master) master.relateException(exception);
    else
      masters.set(
        `${exception.uid}#${exception.recurrenceId?.toString()}`,
        exception,
      );
  }

  const out: ParsedOccurrence[] = [];
  const fromMs = range.from.getTime();
  const toMs = range.to.getTime();

  const push = (
    event: IcalEvent,
    start: IcalTime,
    end: IcalTime | null,
    isRecurring: boolean,
  ) => {
    const allDay = start.isDate;
    const startAt = toUtc(start, fallbackTz);
    let endAt = end ? toUtc(end, fallbackTz) : null;
    if (!endAt || endAt <= startAt) {
      endAt = allDay
        ? zonedToUtc(
            addDaysToDateOnly(
              `${start.year}-${pad(start.month)}-${pad(start.day)}`,
              1,
            ),
            0,
            fallbackTz,
          )
        : new Date(startAt.getTime() + 60 * 60_000);
    }
    if (endAt.getTime() <= fromMs || startAt.getTime() >= toMs) return;
    out.push({
      key: `${event.uid}@${startAt.toISOString()}`,
      uid: event.uid,
      title: textOf(event, 'summary') ?? '(Sin título)',
      description: textOf(event, 'description'),
      location: textOf(event, 'location'),
      startAt,
      endAt,
      allDay,
      isRecurring,
    });
  };

  for (const event of masters.values()) {
    if (event.isRecurring()) {
      const iterator = event.iterator();
      let next: IcalTime | null;
      let count = 0;
      while ((next = iterator.next()) && count < MAX_ITERATIONS_PER_EVENT) {
        count += 1;
        const details = event.getOccurrenceDetails(next);
        if (toUtc(details.startDate, fallbackTz).getTime() >= toMs) break;
        push(details.item, details.startDate, details.endDate, true);
      }
    } else {
      push(event, event.startDate, event.endDate, false);
    }
  }

  return out.sort((a, b) => a.startAt.getTime() - b.startAt.getTime());
}
