import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { TimeEntryHistoryPdfService } from './time-entry-history-pdf.service';
import type { TimeEntryHistoryResult } from './time-entries.service';

describe('TimeEntryHistoryPdfService', () => {
  let service: TimeEntryHistoryPdfService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TimeEntryHistoryPdfService,
        {
          provide: PrismaService,
          useValue: {
            tenant: {
              findUnique: jest.fn().mockResolvedValue({
                name: 'Taller Prueba',
                settings: { companyName: 'Taller Prueba SL' },
              }),
            },
          },
        },
      ],
    }).compile();

    service = module.get(TimeEntryHistoryPdfService);
  });

  it('generates a valid PDF for an empty daily report', async () => {
    const history = {
      from: '2026-07-01T00:00:00.000Z',
      to: '2026-07-02T00:00:00.000Z',
      entries: [],
      totalSeconds: 0,
      totalsByMechanic: [],
      totalsByWorkOrder: [],
      mechanics: [],
      filters: { workOrderId: null, vehicleId: null, userId: null },
    } as TimeEntryHistoryResult;

    const pdf = await service.generate('tenant-1', history, {
      from: history.from,
      to: history.to,
      date: '2026-07-01',
      timeZone: 'Europe/Madrid',
    });

    expect(pdf.subarray(0, 4).toString()).toBe('%PDF');
    expect(pdf.length).toBeGreaterThan(500);
  });

  it('renders work-order and mechanic groups with detail rows', async () => {
    const history = {
      from: '2026-07-01T00:00:00.000Z',
      to: '2026-07-02T00:00:00.000Z',
      entries: [
        {
          id: 'entry-1',
          tenantId: 'tenant-1',
          workOrderId: 'work-order-1',
          userId: 'user-1',
          workOrderServiceId: 'service-1',
          startedAt: new Date('2026-07-01T08:00:00.000Z'),
          finishedAt: new Date('2026-07-01T09:30:00.000Z'),
          notes: null,
          createdAt: new Date(),
          updatedAt: new Date(),
          durationSeconds: 5400,
          user: {
            id: 'user-1',
            email: 'mecanico@taller.test',
            displayName: 'Mecánico Uno',
            role: 'MECHANIC',
          },
          workOrder: {
            id: 'work-order-1',
            internalNumber: 'OT-1',
            vehicleId: 'vehicle-1',
            vehiclePlateText: null,
            vehicle: { plate: '1234ABC', brand: 'Seat', model: 'León' },
            customer: { name: 'Cliente' },
          },
          workOrderService: { id: 'service-1', name: 'Revisión general' },
        },
      ],
      totalSeconds: 5400,
      totalsByMechanic: [
        {
          userId: 'user-1',
          email: 'mecanico@taller.test',
          displayName: 'Mecánico Uno',
          totalSeconds: 5400,
        },
      ],
      totalsByWorkOrder: [
        {
          workOrderId: 'work-order-1',
          internalNumber: 'OT-1',
          vehicleLabel: '1234ABC · Seat León',
          totalSeconds: 5400,
        },
      ],
      mechanics: [],
      filters: { workOrderId: null, vehicleId: null, userId: null },
    } as TimeEntryHistoryResult;

    const pdf = await service.generate('tenant-1', history, {
      from: history.from,
      to: history.to,
      date: '2026-07-01',
      timeZone: 'Europe/Madrid',
    });

    expect(pdf.subarray(0, 4).toString()).toBe('%PDF');
    expect(pdf.length).toBeGreaterThan(1000);
  });
});
