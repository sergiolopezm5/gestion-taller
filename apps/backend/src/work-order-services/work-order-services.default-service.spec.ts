import { ConflictException, NotFoundException } from '@nestjs/common';
import { createValidationPipe } from '../common/pipes/validation.pipe';
import { Test } from '@nestjs/testing';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { PrismaService } from '../prisma/prisma.service';
import { WorkOrderTimeMetricsService } from '../work-orders/work-order-time-metrics.service';
import { CreateWorkOrderLaborDto } from './dto/create-work-order-labor.dto';
import { CreateWorkOrderServiceLaborDto } from './dto/create-work-order-service-labor.dto';
import { DeleteWorkOrderServiceQueryDto } from './dto/delete-work-order-service-query.dto';
import { isEmptyDefault, resolveLineServiceId } from './lib/default-service';
import { WorkOrderServicesService } from './work-order-services.service';

const T = 'tenant-1';
const WO = 'wo-1';

const EMPTY_MAIN = {
  id: 'srv-main',
  name: '',
  description: null,
  note: null,
  serviceTemplateId: null,
  estimatedMinutes: 0,
};

/** `workOrderService.findFirst` que distingue id explícito, principal marcado y fallback. */
function serviceFinder(opts: { ownIds?: string[]; main?: typeof EMPTY_MAIN }) {
  const own = opts.ownIds ?? [];
  const main = opts.main ?? EMPTY_MAIN;
  return jest.fn((args: any) => {
    expect(args.where.tenantId).toBe(T);
    if (args.where.id) {
      return Promise.resolve(
        own.includes(args.where.id) && args.where.workOrderId === WO
          ? { id: args.where.id }
          : null,
      );
    }
    return Promise.resolve(main);
  });
}

describe('default-service helpers (T-0054)', () => {
  describe('resolveLineServiceId', () => {
    it('1 servicio y sin serviceId -> el principal', async () => {
      const db: any = {
        workOrderService: {
          count: jest.fn().mockResolvedValue(1),
          findFirst: serviceFinder({}),
        },
      };
      await expect(resolveLineServiceId(db, T, WO, undefined)).resolves.toBe(
        'srv-main',
      );
      await expect(resolveLineServiceId(db, T, WO, '  ')).resolves.toBe(
        'srv-main',
      );
    });

    it('2 o mas servicios y sin serviceId -> null (General)', async () => {
      const db: any = {
        workOrderService: {
          count: jest.fn().mockResolvedValue(2),
          findFirst: serviceFinder({}),
        },
      };
      await expect(resolveLineServiceId(db, T, WO, null)).resolves.toBeNull();
      expect(db.workOrderService.findFirst).not.toHaveBeenCalled();
    });

    it('serviceId propio -> el mismo; ajeno (otra OT o tenant) -> 404', async () => {
      const db: any = {
        workOrderService: {
          count: jest.fn(),
          findFirst: serviceFinder({ ownIds: ['srv-2'] }),
        },
      };
      await expect(resolveLineServiceId(db, T, WO, 'srv-2')).resolves.toBe(
        'srv-2',
      );
      await expect(
        resolveLineServiceId(db, T, WO, 'srv-other-tenant'),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(db.workOrderService.findFirst).toHaveBeenLastCalledWith(
        expect.objectContaining({
          where: { id: 'srv-other-tenant', workOrderId: WO, tenantId: T },
        }),
      );
    });
  });

  describe('isEmptyDefault', () => {
    const dbWith = (labors: number, parts: number, entries: number): any => ({
      workOrderServiceLabor: { count: jest.fn().mockResolvedValue(labors) },
      workOrderPart: { count: jest.fn().mockResolvedValue(parts) },
      timeEntry: { count: jest.fn().mockResolvedValue(entries) },
    });

    it('vacio de verdad -> true y cuenta siempre dentro del tenant', async () => {
      const db = dbWith(0, 0, 0);
      await expect(isEmptyDefault(db, T, WO, EMPTY_MAIN)).resolves.toBe(true);
      expect(db.timeEntry.count).toHaveBeenCalledWith({
        where: { workOrderId: WO, tenantId: T, workOrderServiceId: 'srv-main' },
      });
    });

    it.each([
      ['nombre', { name: 'Frenos' }],
      ['plantilla', { serviceTemplateId: 'tpl' }],
      ['descripcion', { description: 'x' }],
      ['nota', { note: 'x' }],
      ['estimacion', { estimatedMinutes: 30 }],
    ])('con %s -> no vacio (sin consultar lineas)', async (_n, patch) => {
      const db = dbWith(0, 0, 0);
      await expect(
        isEmptyDefault(db, T, WO, { ...EMPTY_MAIN, ...patch }),
      ).resolves.toBe(false);
      expect(db.workOrderServiceLabor.count).not.toHaveBeenCalled();
    });

    it.each([
      ['M.O.', 1, 0, 0],
      ['material', 0, 1, 0],
      ['fichajes', 0, 0, 1],
    ])('con %s -> no vacio', async (_n, l, p, e) => {
      await expect(
        isEmptyDefault(dbWith(l, p, e), T, WO, EMPTY_MAIN),
      ).resolves.toBe(false);
    });
  });
});

describe('WorkOrderServicesService - servicio principal (T-0054)', () => {
  let service: WorkOrderServicesService;
  const prismaMock: any = {
    workOrder: { findFirst: jest.fn() },
    workOrderService: { findFirst: jest.fn(), count: jest.fn() },
    workOrderServiceLabor: {
      findFirst: jest.fn(),
      count: jest.fn(),
      updateMany: jest.fn(),
    },
    user: { findFirst: jest.fn() },
    $transaction: jest.fn(),
  };
  const metricsMock = { recalculateForWorkOrder: jest.fn() };

  beforeEach(async () => {
    jest.clearAllMocks();
    prismaMock.workOrder.findFirst.mockResolvedValue({
      id: WO,
      invoicedAt: null,
    });
    const module = await Test.createTestingModule({
      providers: [
        WorkOrderServicesService,
        { provide: PrismaService, useValue: prismaMock },
        { provide: WorkOrderTimeMetricsService, useValue: metricsMock },
      ],
    }).compile();
    service = module.get(WorkOrderServicesService);
  });

  describe('M.O. sin serviceId', () => {
    function laborTx(totalServices: number, ownIds: string[] = []) {
      const create = jest.fn(({ data }: any) =>
        Promise.resolve({ id: 'l', ...data }),
      );
      const tx = {
        workOrderService: {
          count: jest.fn().mockResolvedValue(totalServices),
          findFirst: serviceFinder({ ownIds }),
        },
        workOrderServiceLabor: {
          count: jest.fn().mockResolvedValue(3),
          create,
        },
      };
      prismaMock.$transaction = jest.fn((cb: any) => cb(tx));
      return { tx, create };
    }

    it('con 1 servicio va al principal y sin nombre se guarda «Mano de obra»', async () => {
      const { create } = laborTx(1);
      await service.createWorkOrderLabor(T, WO, { billedMinutes: 30 } as any);
      expect(create.mock.calls[0][0].data).toMatchObject({
        tenantId: T,
        serviceId: 'srv-main',
        name: 'Mano de obra',
        position: 3,
      });
    });

    it('con 2 o mas servicios queda en General (null)', async () => {
      const { create } = laborTx(2);
      await service.createWorkOrderLabor(T, WO, { name: ' Diag ' });
      expect(create.mock.calls[0][0].data).toMatchObject({
        serviceId: null,
        name: 'Diag',
      });
    });

    it('createLabor por la ruta del servicio: nombre en blanco tambien guarda «Mano de obra»', async () => {
      const { create } = laborTx(3, ['srv-2']);
      await service.createLabor(T, WO, 'srv-2', { name: '   ' } as any);
      expect(create.mock.calls[0][0].data).toMatchObject({
        serviceId: 'srv-2',
        name: 'Mano de obra',
      });
    });

    it('serviceId de otra OT o tenant -> 404 y no crea nada', async () => {
      const { create } = laborTx(3, ['srv-2']);
      await expect(
        service.createWorkOrderLabor(T, WO, { serviceId: 'srv-foreign' }),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(create).not.toHaveBeenCalled();
    });
  });

  describe('updateWorkOrderLabor: mover de servicio', () => {
    const currentLabor = {
      id: 'lab-1',
      serviceId: 'srv-2',
      mechanicId: null,
      position: 0,
      tags: [],
      tagColors: {},
      billedMinutes: null,
      rateSnapshot: null,
      discountPercent: null,
      discountAmount: null,
    };

    function setup(totalServices: number, ownIds: string[]) {
      prismaMock.workOrderServiceLabor.findFirst.mockResolvedValue({
        ...currentLabor,
      });
      prismaMock.workOrderService.count.mockResolvedValue(totalServices);
      prismaMock.workOrderService.findFirst = serviceFinder({ ownIds });
      prismaMock.workOrderServiceLabor.count.mockResolvedValue(5);
      const tx = {
        workOrderServiceLabor: { updateMany: jest.fn() },
        workOrderPart: {
          findMany: jest.fn().mockResolvedValue([{ id: 'p1' }, { id: 'p2' }]),
          count: jest.fn().mockResolvedValue(7),
          updateMany: jest.fn(),
        },
      };
      prismaMock.$transaction = jest.fn((cb: any) => cb(tx));
      return tx;
    }

    it('a otro servicio arrastra el material ligado a la M.O. (al final del destino)', async () => {
      const tx = setup(3, ['srv-3']);
      await service.updateWorkOrderLabor(T, WO, 'lab-1', {
        serviceId: 'srv-3',
      });

      expect(tx.workOrderServiceLabor.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'lab-1', workOrderId: WO, tenantId: T },
          data: expect.objectContaining({ serviceId: 'srv-3', position: 5 }),
        }),
      );
      expect(tx.workOrderPart.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { workOrderId: WO, laborId: 'lab-1', tenantId: T },
        }),
      );
      expect(tx.workOrderPart.updateMany).toHaveBeenNthCalledWith(1, {
        where: { id: 'p1', workOrderId: WO, tenantId: T },
        data: { serviceId: 'srv-3', position: 7 },
      });
      expect(tx.workOrderPart.updateMany).toHaveBeenNthCalledWith(2, {
        where: { id: 'p2', workOrderId: WO, tenantId: T },
        data: { serviceId: 'srv-3', position: 8 },
      });
    });

    it('a null con 2 o mas servicios -> General', async () => {
      const tx = setup(2, []);
      await service.updateWorkOrderLabor(T, WO, 'lab-1', { serviceId: null });
      expect(tx.workOrderServiceLabor.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ serviceId: null }),
        }),
      );
      expect(tx.workOrderPart.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          data: { serviceId: null, position: 7 },
        }),
      );
    });

    it('a null con 1 servicio -> principal (sin 400)', async () => {
      const tx = setup(1, []);
      prismaMock.workOrderServiceLabor.findFirst.mockResolvedValue({
        ...currentLabor,
        serviceId: null,
      });
      await service.updateWorkOrderLabor(T, WO, 'lab-1', { serviceId: null });
      expect(tx.workOrderServiceLabor.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ serviceId: 'srv-main' }),
        }),
      );
    });

    it('serviceId de otra OT/tenant -> 404 y no escribe', async () => {
      const tx = setup(3, ['srv-3']);
      await expect(
        service.updateWorkOrderLabor(T, WO, 'lab-1', {
          serviceId: 'srv-foreign',
        }),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(tx.workOrderServiceLabor.updateMany).not.toHaveBeenCalled();
      expect(
        prismaMock.workOrderServiceLabor.updateMany,
      ).not.toHaveBeenCalled();
    });

    it('sin cambio de servicio no toca el material', async () => {
      const tx = setup(3, ['srv-2']);
      await service.updateWorkOrderLabor(T, WO, 'lab-1', {
        serviceId: 'srv-2',
      });
      expect(tx.workOrderPart.updateMany).not.toHaveBeenCalled();
      expect(prismaMock.workOrderServiceLabor.updateMany).toHaveBeenCalled();
    });
  });

  describe('createService / applyTemplate sobre el principal', () => {
    function createTx(
      main: typeof EMPTY_MAIN,
      used = { labors: 0, parts: 0, entries: 0 },
    ) {
      return {
        workOrder: {
          findFirst: jest.fn().mockResolvedValue({ id: WO, invoicedAt: null }),
        },
        workOrderService: {
          findFirst: jest.fn().mockResolvedValue(main),
          findFirstOrThrow: jest.fn().mockResolvedValue({ id: main.id }),
          count: jest.fn().mockResolvedValue(1),
          updateMany: jest.fn(),
          create: jest.fn().mockResolvedValue({ id: 'srv-new' }),
        },
        workOrderServiceLabor: {
          count: jest.fn().mockResolvedValue(used.labors),
          create: jest.fn(),
        },
        workOrderPart: {
          count: jest.fn().mockResolvedValue(used.parts),
          create: jest.fn(),
        },
        timeEntry: { count: jest.fn().mockResolvedValue(used.entries) },
        tenantSettings: {
          findUnique: jest
            .fn()
            .mockResolvedValue({ allowNegativeStock: false }),
        },
        serviceTemplate: {
          findFirst: jest.fn().mockResolvedValue({
            id: 'tpl-1',
            name: 'Cambio de aceite',
            description: null,
            isArchived: false,
            labors: [
              {
                name: 'Aceite',
                estimatedMinutes: 30,
                billedMinutes: 30,
                rateSnapshot: null,
                discountPercent: null,
                discountAmount: null,
                description: null,
              },
            ],
            parts: [],
          }),
        },
      };
    }

    it.each([
      ['con nombre', { ...EMPTY_MAIN, name: 'Revision' }, undefined],
      ['con M.O.', EMPTY_MAIN, { labors: 1, parts: 0, entries: 0 }],
      ['con material', EMPTY_MAIN, { labors: 0, parts: 1, entries: 0 }],
      ['con fichajes', EMPTY_MAIN, { labors: 0, parts: 0, entries: 1 }],
    ])(
      'createService con principal %s -> crea otro servicio (no es principal)',
      async (_n, main, used) => {
        const tx = createTx(main, used);
        prismaMock.$transaction = jest.fn((cb: any) => cb(tx));
        await service.createService(T, WO, { name: 'Frenos' });
        expect(tx.workOrderService.updateMany).not.toHaveBeenCalled();
        expect(tx.workOrderService.create).toHaveBeenCalledWith({
          data: expect.objectContaining({
            tenantId: T,
            name: 'Frenos',
            isDefault: false,
            position: 1,
          }),
        });
      },
    );

    it('applyTemplate con principal vacio lo rellena y cuelga las lineas de el', async () => {
      const tx = createTx(EMPTY_MAIN);
      prismaMock.$transaction = jest.fn((cb: any) => cb(tx));
      const out = await service.applyTemplate(T, WO, {
        templateId: 'tpl-1',
      } as any);

      expect(out).toEqual({ serviceId: 'srv-main' });
      expect(tx.workOrderService.create).not.toHaveBeenCalled();
      expect(tx.workOrderService.updateMany).toHaveBeenCalledWith({
        where: { id: 'srv-main', workOrderId: WO, tenantId: T },
        data: expect.objectContaining({
          name: 'Cambio de aceite',
          serviceTemplateId: 'tpl-1',
          estimatedMinutes: 30,
        }),
      });
      expect(
        tx.workOrderServiceLabor.create.mock.calls[0][0].data,
      ).toMatchObject({
        serviceId: 'srv-main',
        tenantId: T,
      });
    });

    it('applyTemplate con principal ya usado crea un servicio nuevo no principal', async () => {
      const tx = createTx({ ...EMPTY_MAIN, name: 'Revision' });
      prismaMock.$transaction = jest.fn((cb: any) => cb(tx));
      await service.applyTemplate(T, WO, { templateId: 'tpl-1' } as any);
      expect(tx.workOrderService.updateMany).not.toHaveBeenCalled();
      expect(tx.workOrderService.create.mock.calls[0][0].data).toMatchObject({
        isDefault: false,
        serviceTemplateId: 'tpl-1',
      });
    });
  });

  describe('deleteService: casos que faltaban', () => {
    it('OT facturada -> 409 y no mueve nada', async () => {
      const tx = {
        workOrder: {
          findFirst: jest
            .fn()
            .mockResolvedValue({ id: WO, invoicedAt: new Date() }),
        },
        workOrderService: { deleteMany: jest.fn(), findFirst: jest.fn() },
        timeEntry: { updateMany: jest.fn() },
      };
      prismaMock.$transaction = jest.fn((cb: any) => cb(tx));
      await expect(
        service.deleteService(T, WO, 'srv-1', 'general'),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(tx.workOrderService.deleteMany).not.toHaveBeenCalled();
      expect(tx.timeEntry.updateMany).not.toHaveBeenCalled();
    });

    it('servicio de otra OT/tenant -> 404', async () => {
      const tx = {
        workOrder: {
          findFirst: jest.fn().mockResolvedValue({ id: WO, invoicedAt: null }),
        },
        workOrderService: {
          findFirst: jest.fn().mockResolvedValue(null),
          deleteMany: jest.fn(),
        },
      };
      prismaMock.$transaction = jest.fn((cb: any) => cb(tx));
      await expect(
        service.deleteService(T, WO, 'srv-foreign'),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(tx.workOrderService.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'srv-foreign', workOrderId: WO, tenantId: T },
        }),
      );
    });
  });
});

describe('DTOs de T-0054', () => {
  it('DeleteWorkOrderServiceQueryDto: default/general/ausente OK, otro valor -> error', async () => {
    for (const ok of [
      {},
      { moveLinesTo: 'default' },
      { moveLinesTo: 'general' },
    ]) {
      expect(
        await validate(plainToInstance(DeleteWorkOrderServiceQueryDto, ok)),
      ).toHaveLength(0);
    }
    const errors = await validate(
      plainToInstance(DeleteWorkOrderServiceQueryDto, { moveLinesTo: 'otro' }),
    );
    expect(errors).toHaveLength(1);
    expect(errors[0].property).toBe('moveLinesTo');
  });

  it('el ValidationPipe del controller responde 400 con un valor invalido', async () => {
    const pipe = createValidationPipe();
    await expect(
      pipe.transform(
        { moveLinesTo: 'nope' },
        { type: 'query', metatype: DeleteWorkOrderServiceQueryDto },
      ),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      pipe.transform(
        {},
        { type: 'query', metatype: DeleteWorkOrderServiceQueryDto },
      ),
    ).resolves.toBeInstanceOf(DeleteWorkOrderServiceQueryDto);
  });

  it.each([
    ['CreateWorkOrderLaborDto', CreateWorkOrderLaborDto],
    ['CreateWorkOrderServiceLaborDto', CreateWorkOrderServiceLaborDto],
  ])('%s acepta name ausente pero rechaza name no textual', async (_n, Dto) => {
    expect(
      await validate(
        plainToInstance(Dto as any, { billedMinutes: 30 }) as object,
      ),
    ).toHaveLength(0);
    const bad = await validate(
      plainToInstance(Dto as any, { name: 5 }) as object,
    );
    expect(bad.map((e) => e.property)).toContain('name');
  });
});
