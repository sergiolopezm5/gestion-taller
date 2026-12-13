import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Role } from '@prisma/client';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { PrismaService } from '../prisma/prisma.service';
import { WorkOrderTimeMetricsService } from '../work-orders/work-order-time-metrics.service';
import { WorkSlotsService } from '../work-slots/work-slots.service';
import { AdminCreateEntryDto } from './dto/admin-create-entry.dto';
import { StartOwnEntryDto } from './dto/start-own-entry.dto';
import { TimeEntriesService } from './time-entries.service';

const T = 'tenant-1';
const WO = 'wo-1';
const U = '11111111-1111-4111-8111-111111111111';
const WO_ID = '22222222-2222-4222-8222-222222222222';
const SRV = '33333333-3333-4333-8333-333333333333';

type LaborRow = {
  id: string;
  serviceId: string | null;
  mechanicId: string | null;
  status: string;
  workOrder: { status: string };
};

/**
 * Fichajes con servicio opcional (T-0054): el servicio sale de la M.O., del indicado o del principal.
 * `General de la OT` (M.O. sin servicio) no admite fichajes: van al principal.
 */
describe('TimeEntriesService - servicio de los fichajes (T-0054)', () => {
  let service: TimeEntriesService;
  const prismaMock: any = {
    $transaction: jest.fn(),
    timeEntry: { findFirst: jest.fn() },
    workOrder: { findFirst: jest.fn() },
  };
  const metricsMock = { recalculateForWorkOrder: jest.fn() };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module = await Test.createTestingModule({
      providers: [
        TimeEntriesService,
        { provide: PrismaService, useValue: prismaMock },
        { provide: WorkOrderTimeMetricsService, useValue: metricsMock },
        { provide: WorkSlotsService, useValue: { onTimerStarted: jest.fn() } },
      ],
    }).compile();
    service = module.get(TimeEntriesService);
  });

  function txFor(opts: {
    ownServiceIds?: string[];
    labor?: LaborRow | null;
    hasMain?: boolean;
  }) {
    const tx: any = {
      workOrder: {
        findFirst: jest.fn().mockResolvedValue({ id: WO, invoicedAt: null }),
      },
      user: { findFirst: jest.fn().mockResolvedValue({ id: 'u2' }) },
      workOrderService: {
        findFirst: jest.fn((args: any) => {
          expect(args.where.tenantId).toBe(T);
          if (args.where.id) {
            return Promise.resolve(
              (opts.ownServiceIds ?? []).includes(args.where.id) &&
                args.where.workOrderId === WO
                ? { id: args.where.id }
                : null,
            );
          }
          return Promise.resolve(
            opts.hasMain === false ? null : { id: 'srv-main' },
          );
        }),
      },
      workOrderServiceLabor: {
        findFirst: jest.fn((args: any) => {
          expect(args.where).toMatchObject({ tenantId: T, workOrderId: WO });
          return Promise.resolve(
            opts.labor && opts.labor.id === args.where.id ? opts.labor : null,
          );
        }),
        updateMany: jest.fn(),
      },
      timeEntry: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn(({ data }: any) =>
          Promise.resolve({ id: 'te-1', ...data }),
        ),
        update: jest.fn(),
      },
    };
    prismaMock.$transaction.mockImplementation((cb: any) => cb(tx));
    return tx;
  }

  const labor = (over: Partial<LaborRow> = {}): LaborRow => ({
    id: 'lab-1',
    serviceId: null,
    mechanicId: null,
    status: 'PENDING',
    workOrder: { status: 'IN_PROGRESS' },
    ...over,
  });

  describe('startOwn', () => {
    it('M.O. en General -> fichaje en el principal y la M.O. pasa a IN_PROGRESS (sin filtrar por servicio)', async () => {
      const tx = txFor({ labor: labor() });
      await service.startOwn(T, 'u1', {
        workOrderId: WO,
        workOrderServiceLaborId: 'lab-1',
      });
      expect(tx.timeEntry.create.mock.calls[0][0].data).toMatchObject({
        tenantId: T,
        workOrderServiceId: 'srv-main',
        workOrderServiceLaborId: 'lab-1',
      });
      expect(tx.workOrderServiceLabor.updateMany).toHaveBeenCalledWith({
        where: { id: 'lab-1', workOrderId: WO, tenantId: T },
        data: { status: 'IN_PROGRESS' },
      });
    });

    it('M.O. de un servicio y sin servicio indicado -> el servicio de la M.O.', async () => {
      const tx = txFor({
        labor: labor({ serviceId: 'srv-2' }),
        ownServiceIds: ['srv-2'],
      });
      await service.startOwn(T, 'u1', {
        workOrderId: WO,
        workOrderServiceLaborId: 'lab-1',
      });
      expect(tx.timeEntry.create.mock.calls[0][0].data.workOrderServiceId).toBe(
        'srv-2',
      );
    });

    it('M.O. de otro servicio distinto al indicado -> 404 sin fichar', async () => {
      const tx = txFor({
        labor: labor({ serviceId: 'srv-2' }),
        ownServiceIds: ['srv-3'],
      });
      await expect(
        service.startOwn(T, 'u1', {
          workOrderId: WO,
          workOrderServiceId: 'srv-3',
          workOrderServiceLaborId: 'lab-1',
        }),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(tx.timeEntry.create).not.toHaveBeenCalled();
    });

    it('M.O. en General con servicio indicado -> se ficha en el indicado', async () => {
      const tx = txFor({ labor: labor(), ownServiceIds: ['srv-3'] });
      await service.startOwn(T, 'u1', {
        workOrderId: WO,
        workOrderServiceId: 'srv-3',
        workOrderServiceLaborId: 'lab-1',
      });
      expect(tx.timeEntry.create.mock.calls[0][0].data.workOrderServiceId).toBe(
        'srv-3',
      );
    });

    it('servicio o M.O. de otra OT/tenant -> 404', async () => {
      const tx = txFor({ ownServiceIds: ['srv-3'], labor: null });
      await expect(
        service.startOwn(T, 'u1', {
          workOrderId: WO,
          workOrderServiceId: 'srv-foreign',
        }),
      ).rejects.toBeInstanceOf(NotFoundException);
      await expect(
        service.startOwn(T, 'u1', {
          workOrderId: WO,
          workOrderServiceLaborId: 'lab-foreign',
        }),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(tx.timeEntry.create).not.toHaveBeenCalled();
    });

    it('OT sin ningun servicio (dato inconsistente) -> 404, no fichaje huerfano', async () => {
      const tx = txFor({ hasMain: false });
      await expect(
        service.startOwn(T, 'u1', { workOrderId: WO }),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(tx.timeEntry.create).not.toHaveBeenCalled();
    });

    it('un mecanico no ficha una M.O. de General asignada a otro', async () => {
      const tx = txFor({ labor: labor({ mechanicId: 'otro' }) });
      await expect(
        service.startOwn(
          T,
          'u1',
          { workOrderId: WO, workOrderServiceLaborId: 'lab-1' },
          Role.MECHANIC,
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(tx.timeEntry.create).not.toHaveBeenCalled();
    });
  });

  describe('adminCreate', () => {
    const base = {
      workOrderId: WO,
      userId: 'u2',
      startedAt: '2026-11-16T08:00:00.000Z',
      finishedAt: '2026-11-16T09:00:00.000Z',
    };

    it('sin servicio ni M.O. -> principal', async () => {
      const tx = txFor({});
      await service.adminCreate(T, Role.ADMIN, base as any);
      expect(tx.timeEntry.create.mock.calls[0][0].data).toMatchObject({
        tenantId: T,
        workOrderServiceId: 'srv-main',
        workOrderServiceLaborId: null,
      });
    });

    it('con M.O. en General -> principal y conserva la M.O.', async () => {
      const tx = txFor({ labor: labor() });
      await service.adminCreate(T, Role.ADMIN, {
        ...base,
        workOrderServiceLaborId: 'lab-1',
      } as any);
      expect(tx.timeEntry.create.mock.calls[0][0].data).toMatchObject({
        workOrderServiceId: 'srv-main',
        workOrderServiceLaborId: 'lab-1',
      });
    });

    it('M.O. de otro servicio distinto al indicado -> 404', async () => {
      const tx = txFor({
        labor: labor({ serviceId: 'srv-2' }),
        ownServiceIds: ['srv-3'],
      });
      await expect(
        service.adminCreate(T, Role.ADMIN, {
          ...base,
          workOrderServiceId: 'srv-3',
          workOrderServiceLaborId: 'lab-1',
        } as any),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(tx.timeEntry.create).not.toHaveBeenCalled();
    });

    it('rol no permitido -> 403', async () => {
      txFor({});
      await expect(
        service.adminCreate(T, Role.MECHANIC, base as any),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });
  });

  describe('adminUpdate', () => {
    it('servicio null con M.O. en General -> principal', async () => {
      const tx = txFor({ labor: labor() });
      prismaMock.timeEntry.findFirst.mockResolvedValue({
        id: 'te-1',
        workOrderId: WO,
        workOrderServiceId: 'srv-old',
        workOrderServiceLaborId: 'lab-1',
        startedAt: new Date('2026-11-16T08:00:00Z'),
        finishedAt: new Date('2026-11-16T09:00:00Z'),
        notes: null,
      });
      prismaMock.workOrder.findFirst.mockResolvedValue({
        id: WO,
        invoicedAt: null,
      });
      await service.adminUpdate(T, 'te-1', Role.ADMIN, {
        workOrderServiceId: null,
      });
      expect(tx.timeEntry.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ workOrderServiceId: 'srv-main' }),
        }),
      );
    });
  });

  describe('adminUpdate: corregir horas de un fichaje cuya M.O. se movió de servicio', () => {
    it('solo cambian las horas -> el fichaje se queda en su servicio, sin 404', async () => {
      // El fichaje se hizo con la M.O. en General (fue al principal); después la M.O. pasó a SRV.
      const tx = txFor({ labor: labor({ serviceId: SRV }) });
      prismaMock.timeEntry.findFirst.mockResolvedValue({
        id: 'te-1',
        workOrderId: WO,
        workOrderServiceId: 'srv-main',
        workOrderServiceLaborId: 'lab-1',
        startedAt: new Date('2026-11-16T08:00:00Z'),
        finishedAt: new Date('2026-11-16T09:00:00Z'),
        notes: null,
      });
      prismaMock.workOrder.findFirst.mockResolvedValue({
        id: WO,
        invoicedAt: null,
      });

      await service.adminUpdate(T, 'te-1', Role.ADMIN, {
        finishedAt: '2026-11-16T09:30:00.000Z',
      });

      expect(tx.timeEntry.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            workOrderServiceId: 'srv-main',
            workOrderServiceLaborId: 'lab-1',
          }),
        }),
      );
    });

    it('cambia la M.O. sin indicar servicio -> el servicio de la nueva M.O.', async () => {
      const tx = txFor({
        labor: labor({ serviceId: SRV }),
        ownServiceIds: [SRV],
      });
      prismaMock.timeEntry.findFirst.mockResolvedValue({
        id: 'te-1',
        workOrderId: WO,
        workOrderServiceId: 'srv-main',
        workOrderServiceLaborId: null,
        startedAt: new Date('2026-11-16T08:00:00Z'),
        finishedAt: new Date('2026-11-16T09:00:00Z'),
        notes: null,
      });
      prismaMock.workOrder.findFirst.mockResolvedValue({
        id: WO,
        invoicedAt: null,
      });

      await service.adminUpdate(T, 'te-1', Role.ADMIN, {
        workOrderServiceLaborId: 'lab-1',
      });

      expect(tx.timeEntry.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ workOrderServiceId: SRV }),
        }),
      );
    });
  });

  describe('DTOs', () => {
    it.each([
      ['StartOwnEntryDto', StartOwnEntryDto, { workOrderId: WO_ID }],
      [
        'AdminCreateEntryDto',
        AdminCreateEntryDto,
        {
          workOrderId: WO_ID,
          userId: U,
          startedAt: '2026-11-16T08:00:00.000Z',
        },
      ],
    ])(
      '%s: workOrderServiceId es opcional pero, si llega, ha de ser UUID',
      async (_n, Dto, body) => {
        expect(
          await validate(plainToInstance(Dto as any, body) as object),
        ).toHaveLength(0);
        expect(
          await validate(
            plainToInstance(Dto as any, {
              ...body,
              workOrderServiceId: SRV,
            }) as object,
          ),
        ).toHaveLength(0);
        const bad = await validate(
          plainToInstance(Dto as any, {
            ...body,
            workOrderServiceId: 'no-uuid',
          }) as object,
        );
        expect(bad.map((e) => e.property)).toContain('workOrderServiceId');
      },
    );
  });
});
