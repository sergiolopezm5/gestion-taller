import { CalendarImportService } from './calendar-import.service';

const ICS = [
  'BEGIN:VCALENDAR',
  'VERSION:2.0',
  'PRODID:-//Test//ES',
  'BEGIN:VEVENT',
  'UID:cita-1',
  'DTSTAMP:20261101T080000Z',
  'DTSTART;TZID=Europe/Madrid:20261120T100000',
  'DTEND;TZID=Europe/Madrid:20261120T113000',
  'SUMMARY:Seat León 1234 BCD cambio de aceite',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:medico-1',
  'DTSTAMP:20261101T080000Z',
  'DTSTART;TZID=Europe/Madrid:20261121T090000',
  'DTEND;TZID=Europe/Madrid:20261121T100000',
  'SUMMARY:Dentista',
  'END:VEVENT',
  'END:VCALENDAR',
].join('\r\n');

type FakeAppointment = {
  id: string;
  tenantId: string;
  title: string;
  startAt: Date;
  status?: string;
  importKey?: string | null;
  vehiclePlateText?: string | null;
  vehicle?: { plate: string } | null;
};
type FakeEvent = {
  id: string;
  tenantId: string;
  source?: 'INTERNAL' | 'ICLOUD';
  title: string;
  startAt: Date;
  importKey?: string | null;
};

/** findMany en memoria que entiende los filtros que usa el servicio (y siempre el tenant). */
function fakeFindMany<
  T extends { tenantId: string; importKey?: string | null; startAt: Date },
>(rows: () => T[]) {
  return jest.fn(async ({ where }: { where: Record<string, any> }) => {
    if (where.sourceCalendarEvent) return [];
    return rows().filter((row) => {
      if (row.tenantId !== where.tenantId) return false;
      if ('importKey' in where) {
        if (where.importKey === null && row.importKey != null) return false;
        if (where.importKey?.not === null && row.importKey == null)
          return false;
        if (where.importKey?.in && !where.importKey.in.includes(row.importKey))
          return false;
      }
      if (
        where.startAt &&
        (row.startAt < where.startAt.gte || row.startAt > where.startAt.lte)
      )
        return false;
      if (where.status?.notIn?.includes((row as any).status ?? 'SCHEDULED'))
        return false;
      if (where.source && ((row as any).source ?? 'INTERNAL') !== where.source)
        return false;
      return true;
    });
  });
}

describe('CalendarImportService', () => {
  let db: { appointments: FakeAppointment[]; events: FakeEvent[] };
  const prismaMock = {
    tenantSettings: { findFirst: jest.fn() },
    appointment: { findMany: jest.fn() },
    agendaEvent: {
      findMany: jest.fn(),
      create: jest.fn(),
      deleteMany: jest.fn(),
    },
    vehicle: { findMany: jest.fn(), findFirst: jest.fn() },
    customer: { findMany: jest.fn() },
    user: { findFirst: jest.fn() },
    calendarIntegration: { findFirst: jest.fn() },
  };
  const appointmentsMock = { create: jest.fn() };
  let service: CalendarImportService;

  beforeEach(() => {
    jest.clearAllMocks();
    prismaMock.tenantSettings.findFirst.mockResolvedValue({
      timeZone: 'Europe/Madrid',
      weeklySchedule: {
        '1': [{ start: '08:30', end: '13:30' }],
        '5': [{ start: '08:30', end: '13:30' }],
      },
      workdayStartTime: '08:00',
      workdayEndTime: '18:00',
    });
    db = { appointments: [], events: [] };
    prismaMock.appointment.findMany.mockImplementation(
      fakeFindMany(() => db.appointments),
    );
    prismaMock.agendaEvent.findMany.mockImplementation(
      fakeFindMany(() => db.events),
    );
    prismaMock.agendaEvent.deleteMany.mockResolvedValue({ count: 0 });
    prismaMock.vehicle.findMany.mockResolvedValue([
      {
        id: 'veh-1',
        plate: '1234-BCD',
        brand: 'Seat',
        model: 'León',
        customerId: 'cus-1',
        customer: { id: 'cus-1', name: 'Ana López' },
      },
    ]);
    prismaMock.customer.findMany.mockResolvedValue([]);
    service = new CalendarImportService(
      prismaMock as any,
      {} as any,
      {} as any,
      appointmentsMock as any,
    );
  });

  it('classifies events from an .ics file and matches the vehicle by plate', async () => {
    const result = await service.preview('tenant-1', {
      source: 'FILE',
      icsText: ICS,
      from: '2026-11-01',
      to: '2026-11-30',
    });

    expect(result.rows).toHaveLength(2);
    const [appointment, medical] = result.rows;
    expect(appointment.suggestion.kind).toBe('APPOINTMENT');
    expect(appointment.startAt).toBe('2026-11-20T09:00:00.000Z');
    expect(appointment.vehicle?.id).toBe('veh-1');
    expect(appointment.customer?.name).toBe('Ana López');
    expect(medical.suggestion).toMatchObject({
      kind: 'EVENT',
      eventType: 'MEDICAL',
    });
    expect(result.summary).toEqual({
      appointments: 1,
      events: 1,
      alreadyImported: 0,
      possibleDuplicates: 0,
    });
    expect(appointment).toMatchObject({
      importedReason: null,
      movedFrom: null,
      possibleDuplicateOf: null,
    });
  });

  it('marks events imported before so they are not duplicated', async () => {
    db.events.push({
      id: 'ev-1',
      tenantId: 'tenant-1',
      title: 'Dentista',
      startAt: new Date('2026-11-21T08:00:00.000Z'),
      importKey: 'medico-1@2026-11-21T08:00:00.000Z',
    });

    const preview = await service.preview('tenant-1', {
      source: 'FILE',
      icsText: ICS,
      from: '2026-11-01',
      to: '2026-11-30',
    });
    expect(preview.rows.find((row) => row.uid === 'medico-1')).toMatchObject({
      alreadyImported: true,
      importedReason: 'SAME',
      possibleDuplicateOf: null,
    });

    const applied = await service.apply('tenant-1', 'user-1', {
      rows: [
        {
          key: 'medico-1@2026-11-21T08:00:00.000Z',
          uid: 'medico-1',
          kind: 'EVENT',
          title: 'Dentista',
          startAt: '2026-11-21T08:00:00.000Z',
          endAt: '2026-11-21T09:00:00.000Z',
          allDay: false,
          eventType: 'MEDICAL',
        },
      ],
    });
    expect(applied).toMatchObject({ events: 0, skipped: 1 });
    expect(prismaMock.agendaEvent.create).not.toHaveBeenCalled();
  });

  it('creates appointments with a slot at opening time for all-day events', async () => {
    prismaMock.vehicle.findFirst.mockResolvedValue({ customerId: 'cus-1' });

    const result = await service.apply('tenant-1', 'user-1', {
      rows: [
        {
          key: 'todo-dia@2026-11-19T23:00:00.000Z',
          uid: 'todo-dia',
          kind: 'APPOINTMENT',
          title: 'Dejar 1234BCD revisión',
          startAt: '2026-11-19T23:00:00.000Z',
          endAt: '2026-11-20T23:00:00.000Z',
          allDay: true,
          vehicleId: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
        },
      ],
    });

    expect(result).toMatchObject({ appointments: 1, errors: [] });
    const [, , dto, internal] = appointmentsMock.create.mock.calls[0];
    expect(internal).toEqual({
      importKey: 'todo-dia@2026-11-19T23:00:00.000Z',
      allowMissingVehicle: true,
    });
    expect(dto.customerId).toBe('cus-1');
    // Viernes 20-nov a las 08:30 en Madrid = 07:30 UTC.
    expect(dto.slots[0]).toMatchObject({
      startAt: '2026-11-20T07:30:00.000Z',
      durationMinutes: 60,
    });
    expect(prismaMock.agendaEvent.deleteMany).toHaveBeenCalled();
  });

  it('creates internal events with absence capacity rules', async () => {
    prismaMock.user.findFirst.mockResolvedValue({ id: 'mech-1' });
    await service.apply('tenant-1', 'user-1', {
      rows: [
        {
          key: 'vac@2026-12-01T00:00:00.000Z',
          kind: 'EVENT',
          title: 'Vacaciones Juan',
          startAt: '2026-11-30T23:00:00.000Z',
          endAt: '2026-12-02T23:00:00.000Z',
          allDay: true,
          eventType: 'ABSENCE',
          userId: '9b2f6c1e-1d4a-4c8e-9f3a-2b7d5e6f8a90',
        },
      ],
    });
    expect(prismaMock.agendaEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        tenantId: 'tenant-1',
        source: 'INTERNAL',
        eventType: 'ABSENCE',
        blocksCapacity: true,
        allDay: true,
        startAt: new Date('2026-11-30T23:00:00.000Z'),
        endAt: new Date('2026-12-02T23:00:00.000Z'),
        importKey: 'vac@2026-12-01T00:00:00.000Z',
      }),
    });
  });

  describe('duplicados (T-0063)', () => {
    const range = {
      source: 'FILE' as const,
      from: '2026-11-01',
      to: '2026-11-30',
    };
    const vevent = (lines: string[]) => [
      'BEGIN:VEVENT',
      'DTSTAMP:20261101T080000Z',
      ...lines,
      'END:VEVENT',
    ];
    const calendar = (...events: string[][]) =>
      [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'PRODID:-//Test//ES',
        ...events.flat(),
        'END:VCALENDAR',
      ].join('\r\n');
    const cita = vevent([
      'UID:cita-1',
      'DTSTART;TZID=Europe/Madrid:20261120T100000',
      'DTEND;TZID=Europe/Madrid:20261120T113000',
      'SUMMARY:Seat León 1234 BCD cambio de aceite',
    ]);
    const medico = (hour: string) =>
      vevent([
        'UID:medico-1',
        `DTSTART;TZID=Europe/Madrid:20261121T${hour}0000`,
        `DTEND;TZID=Europe/Madrid:20261121T${hour}3000`,
        'SUMMARY:Dentista',
      ]);
    const imported = (tenantId: string, importKey: string): FakeEvent => ({
      id: `ev-${importKey}`,
      tenantId,
      title: 'importado',
      startAt: new Date(importKey.slice(importKey.lastIndexOf('@') + 1)),
      importKey,
    });
    const toApply = (row: {
      key: string;
      uid: string;
      title: string;
      startAt: string;
      endAt: string;
      allDay: boolean;
      isRecurring: boolean;
    }) => ({
      key: row.key,
      uid: row.uid,
      kind: 'EVENT' as const,
      title: row.title,
      startAt: row.startAt,
      endAt: row.endAt,
      allDay: row.allDay,
      isRecurring: row.isRecurring,
      eventType: 'OTHER' as const,
    });

    it('a second import with new events only brings the new ones', async () => {
      db.events.push(
        imported('tenant-1', 'cita-1@2026-11-20T09:00:00.000Z'),
        imported('tenant-1', 'medico-1@2026-11-21T08:00:00.000Z'),
      );
      const ics = calendar(
        cita,
        medico('09'),
        vevent([
          'UID:nuevo-1',
          'DTSTART:20261124T150000Z',
          'DTEND:20261124T160000Z',
          'SUMMARY:Curso de diagnosis',
        ]),
        vevent([
          'UID:nuevo-2@icloud.com',
          'DTSTART:20261125T150000Z',
          'DTEND:20261125T160000Z',
          'SUMMARY:Gestoría',
        ]),
      );

      const preview = await service.preview('tenant-1', {
        ...range,
        icsText: ics,
      });
      const fresh = preview.rows.filter((row) => !row.alreadyImported);
      expect(fresh.map((row) => row.uid)).toEqual([
        'nuevo-1',
        'nuevo-2@icloud.com',
      ]);
      expect(preview.summary.alreadyImported).toBe(2);

      // Aunque el cliente mandase todo, el servidor vuelve a comprobarlo.
      const applied = await service.apply('tenant-1', 'user-1', {
        rows: preview.rows.map(toApply),
      });
      expect(applied).toMatchObject({ events: 2, skipped: 2, errors: [] });
      expect(prismaMock.agendaEvent.create).toHaveBeenCalledTimes(2);
    });

    it('treats a non-recurring event moved to another time as already imported', async () => {
      db.events.push(imported('tenant-1', 'medico-1@2026-11-21T08:00:00.000Z'));

      const preview = await service.preview('tenant-1', {
        ...range,
        icsText: calendar(medico('12')),
      });
      expect(preview.rows[0]).toMatchObject({
        key: 'medico-1@2026-11-21T11:00:00.000Z',
        alreadyImported: true,
        importedReason: 'MOVED',
        movedFrom: '2026-11-21T08:00:00.000Z',
      });

      const applied = await service.apply('tenant-1', 'user-1', {
        rows: [toApply(preview.rows[0])],
      });
      expect(applied).toMatchObject({ events: 0, skipped: 1 });
      expect(prismaMock.agendaEvent.create).not.toHaveBeenCalled();
    });

    it('does not treat other occurrences of a recurring event as moved', async () => {
      db.events.push(
        imported('tenant-1', 'semanal-1@2026-11-02T09:00:00.000Z'),
      );
      const ics = calendar(
        vevent([
          'UID:semanal-1',
          'DTSTART:20261102T090000Z',
          'DTEND:20261102T100000Z',
          'RRULE:FREQ=WEEKLY;COUNT=3',
          'SUMMARY:Reunión',
        ]),
      );

      const preview = await service.preview('tenant-1', {
        ...range,
        icsText: ics,
      });
      expect(
        preview.rows.map((row) => [row.importedReason, row.alreadyImported]),
      ).toEqual([
        ['SAME', true],
        [null, false],
        [null, false],
      ]);

      const applied = await service.apply('tenant-1', 'user-1', {
        rows: preview.rows.slice(1).map(toApply),
      });
      expect(applied).toMatchObject({ events: 2, skipped: 0 });
    });

    it('flags a manual appointment at the same time with the same plate as a possible duplicate', async () => {
      db.appointments.push(
        {
          id: 'apt-manual',
          tenantId: 'tenant-1',
          title: 'Revisión Seat',
          startAt: new Date('2026-11-20T09:10:00.000Z'),
          vehicle: { plate: '1234-BCD' },
        },
        // Anulada: no cuenta.
        {
          id: 'apt-anulada',
          tenantId: 'tenant-1',
          title: 'Seat León 1234 BCD cambio de aceite',
          startAt: new Date('2026-11-20T09:00:00.000Z'),
          status: 'CANCELLED',
        },
      );
      db.events.push(
        // Mismo título normalizado (acentos, mayúsculas y espacios) y 10 min de diferencia.
        {
          id: 'ev-manual',
          tenantId: 'tenant-1',
          title: '  DENTÍSTA ',
          startAt: new Date('2026-11-21T08:10:00.000Z'),
        },
        // Copia de la sincronización antigua: se borra al importar, no es un duplicado.
        {
          id: 'ev-sync',
          tenantId: 'tenant-1',
          source: 'ICLOUD',
          title: 'Dentista',
          startAt: new Date('2026-11-21T08:00:00.000Z'),
        },
      );

      const preview = await service.preview('tenant-1', {
        ...range,
        icsText: calendar(cita, medico('09')),
      });
      const [appointment, medical] = preview.rows;
      expect(appointment).toMatchObject({
        alreadyImported: false,
        possibleDuplicateOf: {
          id: 'apt-manual',
          kind: 'APPOINTMENT',
          title: 'Revisión Seat',
          startAt: '2026-11-20T09:10:00.000Z',
          plate: '1234-BCD',
        },
      });
      expect(medical.possibleDuplicateOf).toMatchObject({
        id: 'ev-manual',
        kind: 'EVENT',
      });
      expect(preview.summary.possibleDuplicates).toBe(2);
    });

    it('does not flag appointments more than 15 minutes away or with another plate and title', async () => {
      db.appointments.push(
        {
          id: 'apt-lejos',
          tenantId: 'tenant-1',
          title: 'Otra',
          startAt: new Date('2026-11-20T09:20:00.000Z'),
          vehiclePlateText: '1234BCD',
        },
        {
          id: 'apt-otra',
          tenantId: 'tenant-1',
          title: 'Otra',
          startAt: new Date('2026-11-20T09:00:00.000Z'),
          vehiclePlateText: '9999ZZZ',
        },
      );
      const preview = await service.preview('tenant-1', {
        ...range,
        icsText: calendar(cita),
      });
      expect(preview.rows[0].possibleDuplicateOf).toBeNull();
    });

    it('keeps a single row when the file repeats the same occurrence', async () => {
      // RDATE que coincide con una repetición del RRULE: el parser la da dos veces.
      const ics = calendar(
        vevent([
          'UID:rd-1',
          'DTSTART:20261102T090000Z',
          'DTEND:20261102T100000Z',
          'RRULE:FREQ=WEEKLY;COUNT=2',
          'RDATE:20261109T090000Z',
          'SUMMARY:Pedido semanal',
        ]),
      );
      const preview = await service.preview('tenant-1', {
        ...range,
        icsText: ics,
      });
      expect(preview.rows.map((row) => row.key)).toEqual([
        'rd-1@2026-11-02T09:00:00.000Z',
        'rd-1@2026-11-09T09:00:00.000Z',
      ]);
    });

    it('never matches imports or manual appointments from another tenant', async () => {
      db.events.push(
        imported('tenant-2', 'cita-1@2026-11-20T09:00:00.000Z'),
        imported('tenant-2', 'medico-1@2026-11-21T07:00:00.000Z'),
      );
      db.appointments.push({
        id: 'apt-otro-taller',
        tenantId: 'tenant-2',
        title: 'Seat León 1234 BCD cambio de aceite',
        startAt: new Date('2026-11-20T09:00:00.000Z'),
        vehicle: { plate: '1234-BCD' },
      });

      const preview = await service.preview('tenant-1', {
        ...range,
        icsText: calendar(cita, medico('09')),
      });
      expect(
        preview.rows.every(
          (row) => !row.alreadyImported && !row.possibleDuplicateOf,
        ),
      ).toBe(true);

      const applied = await service.apply('tenant-1', 'user-1', {
        rows: preview.rows.map(toApply),
      });
      expect(applied).toMatchObject({ events: 2, skipped: 0 });

      for (const mock of [
        prismaMock.appointment.findMany,
        prismaMock.agendaEvent.findMany,
      ]) {
        expect(mock).toHaveBeenCalled();
        for (const [args] of mock.mock.calls)
          expect(args.where.tenantId).toBe('tenant-1');
      }
    });
  });
});
