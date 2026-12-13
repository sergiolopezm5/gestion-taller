import { parseIcs } from './ics-parser';
import {
  classifyCalendarEvent,
  extractPlate,
} from './calendar-import-classifier';

const ICS = `BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//Apple Inc.//macOS//EN
BEGIN:VTIMEZONE
TZID:Europe/Madrid
BEGIN:DAYLIGHT
TZOFFSETFROM:+0100
TZOFFSETTO:+0200
DTSTART:19810329T020000
RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU
TZNAME:CEST
END:DAYLIGHT
BEGIN:STANDARD
TZOFFSETFROM:+0200
TZOFFSETTO:+0100
DTSTART:19961027T030000
RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU
TZNAME:CET
END:STANDARD
END:VTIMEZONE
BEGIN:VEVENT
UID:frenos-1
DTSTART;TZID=Europe/Madrid:20261116T090000
DTEND;TZID=Europe/Madrid:20261116T103000
SUMMARY:Frenos 1234 BCD - Laura
DESCRIPTION:Tel 600 123 456
END:VEVENT
BEGIN:VEVENT
UID:gym
DTSTART;TZID=Europe/Madrid:20261102T180000
DTEND;TZID=Europe/Madrid:20261102T190000
RRULE:FREQ=WEEKLY;COUNT=4
SUMMARY:Fisio
END:VEVENT
BEGIN:VEVENT
UID:gym
RECURRENCE-ID;TZID=Europe/Madrid:20261116T180000
DTSTART;TZID=Europe/Madrid:20261116T200000
DTEND;TZID=Europe/Madrid:20261116T210000
SUMMARY:Fisio (movido)
END:VEVENT
BEGIN:VEVENT
UID:fest
DTSTART;VALUE=DATE:20261208
DTEND;VALUE=DATE:20261209
SUMMARY:Festivo Inmaculada
END:VEVENT
BEGIN:VEVENT
UID:utc
DTSTART:20261117T150000Z
DTEND:20261117T153000Z
SUMMARY:Llamar proveedor
END:VEVENT
END:VCALENDAR`;

describe('parseIcs', () => {
  const range = {
    from: new Date('2026-11-01T00:00:00Z'),
    to: new Date('2026-12-31T00:00:00Z'),
  };
  const items = parseIcs([ICS], range, 'Europe/Madrid');

  it('converts TZID times to UTC', () => {
    const frenos = items.find((i) => i.uid === 'frenos-1')!;
    expect(frenos.startAt.toISOString()).toBe('2026-11-16T08:00:00.000Z');
    expect(frenos.endAt.toISOString()).toBe('2026-11-16T09:30:00.000Z');
  });

  it('expands recurrences and applies moved occurrences', () => {
    const gym = items.filter((i) => i.uid === 'gym');
    expect(gym).toHaveLength(4);
    const moved = gym.find((i) => i.title === 'Fisio (movido)')!;
    expect(moved.startAt.toISOString()).toBe('2026-11-16T19:00:00.000Z');
    expect(new Set(gym.map((g) => g.key)).size).toBe(4);
  });

  it('keeps all-day events in the shop time zone and UTC events as is', () => {
    const fest = items.find((i) => i.uid === 'fest')!;
    expect(fest.allDay).toBe(true);
    expect(fest.startAt.toISOString()).toBe('2026-12-07T23:00:00.000Z');
    expect(items.find((i) => i.uid === 'utc')!.startAt.toISOString()).toBe(
      '2026-11-17T15:00:00.000Z',
    );
  });
});

describe('classifyCalendarEvent', () => {
  it('detects workshop appointments by plate and personal events by keywords', () => {
    expect(
      classifyCalendarEvent('Frenos 1234 BCD - Laura', 'Tel 600 123 456'),
    ).toMatchObject({
      kind: 'APPOINTMENT',
      plate: '1234BCD',
      phone: '600123456',
    });
    expect(classifyCalendarEvent('Médico Juan', null)).toMatchObject({
      kind: 'EVENT',
      eventType: 'MEDICAL',
    });
    expect(classifyCalendarEvent('Festivo Inmaculada', null)).toMatchObject({
      kind: 'EVENT',
      eventType: 'CLOSURE',
    });
    expect(classifyCalendarEvent('Revisión aceite Seat', null)).toMatchObject({
      kind: 'APPOINTMENT',
      plate: null,
    });
  });

  it('recognises old plates', () => {
    expect(extractPlate('Golf M-1234-AB')).toBe('M1234AB');
  });
});
