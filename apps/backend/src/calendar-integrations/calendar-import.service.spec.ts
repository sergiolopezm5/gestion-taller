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

describe('CalendarImportService', () => {
  const prismaMock = {
    tenantSettings: { findFirst: jest.fn() },
    appointment: { findMany: jest.fn() },
    agendaEvent: { findMany: jest.fn(), create: jest.fn(), deleteMany: jest.fn() },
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
      weeklySchedule: { '1': [{ start: '08:30', end: '13:30' }], '5': [{ start: '08:30', end: '13:30' }] },
      workdayStartTime: '08:00',
      workdayEndTime: '18:00',
    });
    prismaMock.appointment.findMany.mockResolvedValue([]);
    prismaMock.agendaEvent.findMany.mockResolvedValue([]);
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
    service = new CalendarImportService(prismaMock as any, {} as any, {} as any, appointmentsMock as any);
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
    expect(medical.suggestion).toMatchObject({ kind: 'EVENT', eventType: 'MEDICAL' });
    expect(result.summary).toEqual({ appointments: 1, events: 1, alreadyImported: 0 });
  });

  it('marks events imported before so they are not duplicated', async () => {
    prismaMock.agendaEvent.findMany.mockResolvedValue([{ importKey: 'medico-1@2026-11-21T08:00:00.000Z' }]);

    const preview = await service.preview('tenant-1', {
      source: 'FILE',
      icsText: ICS,
      from: '2026-11-01',
      to: '2026-11-30',
    });
    expect(preview.rows.find((row) => row.uid === 'medico-1')?.alreadyImported).toBe(true);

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
    expect(internal).toEqual({ importKey: 'todo-dia@2026-11-19T23:00:00.000Z', allowMissingVehicle: true });
    expect(dto.customerId).toBe('cus-1');
    // Viernes 20-nov a las 08:30 en Madrid = 07:30 UTC.
    expect(dto.slots[0]).toMatchObject({ startAt: '2026-11-20T07:30:00.000Z', durationMinutes: 60 });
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
});
