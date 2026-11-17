import { BadRequestException } from '@nestjs/common';
import { AgendaService } from './agenda.service';

describe('AgendaService', () => {
  const workSlotsMock = { listRange: jest.fn() };
  const capacityMock = {
    getTimeZone: jest.fn().mockResolvedValue('Europe/Madrid'),
    segmentsFor: jest.fn().mockResolvedValue(new Map()),
  };
  const prismaMock = {
    appointment: {
      findMany: jest.fn(),
    },
    agendaEvent: {
      findMany: jest.fn(),
      create: jest.fn(),
      findFirst: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
      delete: jest.fn(),
    },
  };

  let service: AgendaService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new AgendaService(prismaMock as any, workSlotsMock as any, capacityMock as any);
  });

  it('lists work slots and agenda events with tenant-safe filters in the shop time zone', async () => {
    workSlotsMock.listRange.mockResolvedValue([
      { id: 's1', label: 'Diagnosis', startAt: new Date('2026-08-01T07:00:00Z'), endAt: new Date('2026-08-01T07:30:00Z') },
    ]);
    prismaMock.agendaEvent.findMany.mockResolvedValue([]);

    const items = await service.list('tenant-1', { from: '2026-08-01', to: '2026-08-31' });

    expect(workSlotsMock.listRange).toHaveBeenCalledWith('tenant-1', '2026-08-01', '2026-08-31');
    expect(items[0]).toMatchObject({ kind: 'SLOT', slotId: 's1' });
    // 1-ago en Madrid empieza el 31-jul a las 22:00 UTC.
    expect(prismaMock.agendaEvent.findMany.mock.calls[0][0].where.endAt.gt.toISOString()).toBe(
      '2026-07-31T22:00:00.000Z',
    );
    expect(prismaMock.agendaEvent.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ tenantId: 'tenant-1' }),
      }),
    );
  });

  it('does not allow editing remote event date or title through normal update', async () => {
    prismaMock.agendaEvent.findFirst.mockResolvedValue({
      id: 'event-1',
      tenantId: 'tenant-1',
      source: 'ICLOUD',
      startAt: new Date('2026-08-12T08:00:00Z'),
      endAt: new Date('2026-08-12T09:00:00Z'),
    });

    await expect(
      service.update('tenant-1', 'event-1', { title: 'Changed' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prismaMock.agendaEvent.update).not.toHaveBeenCalled();
  });

  it('allows local metadata updates for remote events', async () => {
    prismaMock.agendaEvent.findFirst.mockResolvedValue({
      id: 'event-1',
      tenantId: 'tenant-1',
      source: 'ICLOUD',
      appointment: null,
    });
    prismaMock.agendaEvent.update.mockResolvedValue({
      id: 'event-1',
      eventType: 'MEDICAL',
      blocksCapacity: true,
    });

    await service.updateMetadata('tenant-1', 'event-1', {
      eventType: 'MEDICAL',
      blocksCapacity: true,
      title: 'Ignored',
    });

    expect(prismaMock.agendaEvent.update).toHaveBeenCalledWith({
      where: { id: 'event-1' },
      data: {
        eventType: 'MEDICAL',
        blocksCapacity: true,
        color: undefined,
      },
      include: expect.any(Object),
    });
  });
});
