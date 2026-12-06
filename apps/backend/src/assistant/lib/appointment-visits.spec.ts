import {
  VisitSlot,
  activeVisits,
  isDayOnlyVisit,
  mainVisit,
  visitView,
} from './appointment-visits';

const TZ = 'Europe/Madrid';
const visit = (id: string, extra: Partial<VisitSlot> = {}): VisitSlot => ({
  id,
  label: id,
  startAt: null,
  endAt: null,
  scheduledDate: null,
  durationMinutes: 30,
  mechanicId: null,
  bayId: null,
  requiresBay: false,
  status: 'PLANNED',
  ...extra,
});
const timed = (id: string, iso: string, extra: Partial<VisitSlot> = {}) =>
  visit(id, {
    startAt: new Date(iso),
    endAt: new Date(new Date(iso).getTime() + 30 * 60_000),
    ...extra,
  });
const dayOnly = (id: string, date: string, extra: Partial<VisitSlot> = {}) =>
  visit(id, { scheduledDate: new Date(`${date}T00:00:00Z`), ...extra });
const backlog = (id: string) => visit(id, { status: 'UNSCHEDULED' });

describe('visitas de una cita: principal y orden de la agenda', () => {
  it('por día; en el mismo día gana la que tiene hora; el backlog va al final', () => {
    const slots = [
      backlog('backlog'),
      dayOnly('sin-hora-lun', '2026-12-07'),
      timed('hora-lun', '2026-12-07T08:00:00Z'),
      dayOnly('sin-hora-vie', '2026-12-04'),
      timed('cancelada', '2026-12-03T08:00:00Z', { status: 'CANCELLED' }),
    ];
    expect(activeVisits(slots, TZ).map((s) => s.id)).toEqual([
      'sin-hora-vie',
      'hora-lun',
      'sin-hora-lun',
      'backlog',
    ]);
    expect(mainVisit(slots, TZ)!.id).toBe('sin-hora-vie');
  });

  it('una visita sin hora anterior en el día gana a una con hora de otro día posterior', () => {
    const slots = [
      timed('hora-sab', '2026-12-05T08:00:00Z'),
      dayOnly('sin-hora-vie', '2026-12-04'),
    ];
    expect(mainVisit(slots, TZ)!.id).toBe('sin-hora-vie');
  });

  it('el día de una visita con hora se mira en la zona del taller', () => {
    // 23:30Z del 4-dic es ya el 5-dic en Madrid: el día sin hora del 5 va después (misma fecha → hora gana).
    const slots = [
      dayOnly('sin-hora-5', '2026-12-05'),
      timed('hora-tarde', '2026-12-04T23:30:00Z'),
    ];
    expect(mainVisit(slots, TZ)!.id).toBe('hora-tarde');
  });

  it('backlog (UNSCHEDULED sin fecha) no es una visita sin hora', () => {
    expect(isDayOnlyVisit(backlog('b'))).toBe(false);
    expect(isDayOnlyVisit(dayOnly('d', '2026-12-04'))).toBe(true);
    expect(isDayOnlyVisit(timed('t', '2026-12-04T08:00:00Z'))).toBe(false);
    expect(visitView(backlog('b')).scheduledDate).toBeNull();
    expect(mainVisit([backlog('b')], TZ)!.id).toBe('b');
  });

  it('visitView incluye scheduledDate (o null) y nunca inventa una hora', () => {
    expect(visitView(dayOnly('d', '2026-12-04'))).toMatchObject({
      startAt: null,
      endAt: null,
      scheduledDate: '2026-12-04',
    });
    expect(visitView(timed('t', '2026-12-04T08:00:00Z'))).toMatchObject({
      startAt: '2026-12-04T08:00:00.000Z',
      scheduledDate: null,
    });
  });
});
