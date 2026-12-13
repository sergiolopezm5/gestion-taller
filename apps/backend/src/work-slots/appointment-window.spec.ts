import { pickWindowVisit, syncAppointmentWindow } from './appointment-window';

const TZ = 'Europe/Madrid';
const day = (date: string) => new Date(`${date}T00:00:00.000Z`);

describe('pickWindowVisit', () => {
  it('sin visitas con fecha no hay ventana', () => {
    expect(
      pickWindowVisit([{ startAt: null, scheduledDate: null }], TZ),
    ).toBeNull();
  });

  it('gana la visita más temprana por día', () => {
    const early = { startAt: null, scheduledDate: day('2026-12-07') };
    const late = {
      startAt: new Date('2026-12-09T08:00:00Z'),
      scheduledDate: null,
    };
    expect(pickWindowVisit([late, early], TZ)).toBe(early);
  });

  it('en el mismo día gana la que tiene hora', () => {
    const dayOnly = { startAt: null, scheduledDate: day('2026-12-07') };
    const timed = {
      startAt: new Date('2026-12-07T15:00:00Z'),
      scheduledDate: null,
    };
    expect(pickWindowVisit([dayOnly, timed], TZ)).toBe(timed);
  });

  it('compara el día local, no el UTC (00:30 local es el día anterior en UTC)', () => {
    const dayOnly = { startAt: null, scheduledDate: day('2026-12-07') };
    // 7-dic 00:30 en Madrid = 6-dic 23:30Z: el mismo día local que la visita sin hora.
    const timed = {
      startAt: new Date('2026-12-06T23:30:00Z'),
      scheduledDate: null,
    };
    expect(pickWindowVisit([dayOnly, timed], TZ)).toBe(timed);
  });
});

describe('syncAppointmentWindow', () => {
  function makeDb(timed: unknown, dayOnly: unknown) {
    return {
      workSlot: {
        findFirst: jest
          .fn()
          .mockImplementation(({ where }) =>
            Promise.resolve(where.scheduledDate ? dayOnly : timed),
          ),
      },
      tenantSettings: {
        findUnique: jest.fn().mockResolvedValue({ timeZone: TZ }),
      },
      appointment: { updateMany: jest.fn() },
    } as any;
  }

  it('con una visita con hora conserva el comportamiento de siempre y borra scheduledDate', async () => {
    const startAt = new Date('2026-12-07T08:00:00Z');
    const endAt = new Date('2026-12-07T09:00:00Z');
    const db = makeDb(
      { startAt, endAt, scheduledDate: null, durationMinutes: 60 },
      null,
    );
    await syncAppointmentWindow(db, 't1', 'a1');
    expect(db.appointment.updateMany).toHaveBeenCalledWith({
      where: { id: 'a1', tenantId: 't1' },
      data: { startAt, endAt, scheduledDate: null },
    });
  });

  it('con una visita sin hora la cita queda a las 00:00 locales con su duración', async () => {
    const db = makeDb(null, {
      startAt: null,
      endAt: null,
      scheduledDate: day('2026-12-07'),
      durationMinutes: 90,
    });
    await syncAppointmentWindow(db, 't1', 'a1');
    const data = db.appointment.updateMany.mock.calls[0][0].data;
    // 7-dic 00:00 en Madrid (UTC+1) = 6-dic 23:00Z.
    expect(data.startAt.toISOString()).toBe('2026-12-06T23:00:00.000Z');
    expect(data.endAt.toISOString()).toBe('2026-12-07T00:30:00.000Z');
    expect(data.scheduledDate.toISOString()).toBe('2026-12-07T00:00:00.000Z');
  });

  it('sin visitas con fecha no toca la hora de la cita y le quita el día sin hora', async () => {
    // Bug T-0030 (QA): al quitar de la agenda la única visita sin hora, la cita seguía como DAY_ONLY.
    const db = makeDb(null, null);
    await syncAppointmentWindow(db, 't1', 'a1');
    expect(db.appointment.updateMany).toHaveBeenCalledTimes(1);
    expect(db.appointment.updateMany).toHaveBeenCalledWith({
      where: { id: 'a1', tenantId: 't1', scheduledDate: { not: null } },
      data: { scheduledDate: null },
    });
  });
});
