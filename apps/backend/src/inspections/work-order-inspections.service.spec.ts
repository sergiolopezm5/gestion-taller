import { ConflictException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { WorkOrderInspectionsService } from './work-order-inspections.service';

describe('WorkOrderInspectionsService', () => {
  let service: WorkOrderInspectionsService;

  const prismaMock = {
    workOrder: { findFirst: jest.fn() },
    workOrderService: { findFirst: jest.fn() },
    inspectionTemplate: { findFirst: jest.fn() },
    workOrderInspection: {
      findFirst: jest.fn(),
      deleteMany: jest.fn(),
      updateMany: jest.fn(),
    },
    workOrderInspectionItem: {
      findFirst: jest.fn(),
      updateMany: jest.fn(),
      count: jest.fn(),
    },
    workOrderServiceInspectionLink: {
      deleteMany: jest.fn(),
      createMany: jest.fn(),
    },
    $transaction: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        WorkOrderInspectionsService,
        { provide: PrismaService, useValue: prismaMock },
      ],
    }).compile();

    service = module.get<WorkOrderInspectionsService>(
      WorkOrderInspectionsService,
    );
  });

  it('reuses existing inspection snapshot when linking a template to a service', async () => {
    prismaMock.workOrder.findFirst.mockResolvedValue({ id: 'wo-1' });
    prismaMock.workOrderService.findFirst.mockResolvedValue({ id: 'srv-1' });
    prismaMock.inspectionTemplate.findFirst.mockResolvedValue({
      id: 'tpl-1',
      isArchived: false,
      name: 'Checklist',
      description: null,
      sections: [],
    });
    prismaMock.$transaction.mockImplementation(async (callback: any) =>
      callback({
        workOrderInspection: {
          findFirst: jest.fn().mockResolvedValue({ id: 'insp-1' }),
        },
        workOrderServiceInspectionLink: {
          createMany: jest.fn().mockResolvedValue({ count: 1 }),
        },
      }),
    );
    prismaMock.workOrderInspection.findFirst.mockResolvedValue({
      id: 'insp-1',
      tenantId: 'tenant-1',
      workOrderId: 'wo-1',
      templateId: 'tpl-1',
      nameSnapshot: 'Checklist',
      descriptionSnapshot: null,
      status: 'IN_PROGRESS',
      completedAt: null,
      completedById: null,
      note: null,
      internalNote: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      completedBy: null,
      serviceLinks: [
        {
          service: {
            id: 'srv-1',
            name: 'Servicio base',
            position: 0,
          },
        },
      ],
      sections: [],
    });

    const result = await service.applyTemplateToService(
      'tenant-1',
      'wo-1',
      'srv-1',
      {
        templateId: 'tpl-1',
      },
    );

    expect(result.id).toBe('insp-1');
    expect(result.linkedServices).toEqual([
      { id: 'srv-1', name: 'Servicio base' },
    ]);
  });

  describe('work order invoiced', () => {
    const user = { userId: 'u1', role: 'ADMIN' } as never;
    const calls: Array<[string, () => Promise<unknown>]> = [
      [
        'applyTemplate',
        () =>
          service.applyTemplate('tenant-1', 'wo-1', { templateId: 'tpl-1' }),
      ],
      [
        'applyTemplateToService',
        () =>
          service.applyTemplateToService('tenant-1', 'wo-1', 'srv-1', {
            templateId: 'tpl-1',
          }),
      ],
      [
        'unlinkServiceInspection',
        () =>
          service.unlinkServiceInspection(
            'tenant-1',
            'wo-1',
            'srv-1',
            'insp-1',
          ),
      ],
      ['remove', () => service.remove('tenant-1', 'wo-1', 'insp-1')],
      [
        'update',
        () => service.update('tenant-1', 'wo-1', 'insp-1', { note: 'x' }),
      ],
      [
        'updateItem',
        () =>
          service.updateItem(
            'tenant-1',
            'wo-1',
            'insp-1',
            'item-1',
            { rating: 1 } as never,
            user,
          ),
      ],
      [
        'resetItem',
        () => service.resetItem('tenant-1', 'wo-1', 'insp-1', 'item-1'),
      ],
      ['complete', () => service.complete('tenant-1', 'wo-1', 'insp-1', user)],
      ['uncomplete', () => service.uncomplete('tenant-1', 'wo-1', 'insp-1')],
    ];

    it.each(calls)('%s returns 409 and writes nothing', async (_name, call) => {
      prismaMock.workOrder.findFirst.mockResolvedValue({
        id: 'wo-1',
        invoicedAt: new Date('2026-06-20T10:00:00.000Z'),
      });

      await expect(call()).rejects.toBeInstanceOf(ConflictException);
      expect(prismaMock.$transaction).not.toHaveBeenCalled();
      expect(prismaMock.workOrderInspection.deleteMany).not.toHaveBeenCalled();
      expect(prismaMock.workOrderInspection.updateMany).not.toHaveBeenCalled();
      expect(
        prismaMock.workOrderInspectionItem.updateMany,
      ).not.toHaveBeenCalled();
      expect(
        prismaMock.workOrderServiceInspectionLink.deleteMany,
      ).not.toHaveBeenCalled();
    });
  });

  it('fails unlink when service-inspection link does not exist', async () => {
    prismaMock.workOrder.findFirst.mockResolvedValue({ id: 'wo-1' });
    prismaMock.workOrderService.findFirst.mockResolvedValue({ id: 'srv-1' });
    prismaMock.workOrderInspection.findFirst.mockResolvedValue({
      id: 'insp-1',
    });
    prismaMock.workOrderServiceInspectionLink.deleteMany.mockResolvedValue({
      count: 0,
    });

    await expect(
      service.unlinkServiceInspection('tenant-1', 'wo-1', 'srv-1', 'insp-1'),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('stores item completion audit on first rating and completes inspection when all items are rated', async () => {
    prismaMock.$transaction.mockImplementation(async (callback: any) =>
      callback(prismaMock),
    );
    prismaMock.workOrderInspectionItem.findFirst.mockResolvedValue({
      id: 'item-1',
      rating: null,
    });
    prismaMock.workOrderInspectionItem.updateMany.mockResolvedValue({
      count: 1,
    });
    prismaMock.workOrderInspectionItem.count
      .mockResolvedValueOnce(2)
      .mockResolvedValueOnce(0);
    prismaMock.workOrderInspection.findFirst
      .mockResolvedValueOnce({ status: 'IN_PROGRESS' })
      .mockResolvedValueOnce(buildInspectionResponse());
    prismaMock.workOrderInspection.updateMany.mockResolvedValue({ count: 1 });

    await service.updateItem(
      'tenant-1',
      'wo-1',
      'insp-1',
      'item-1',
      { rating: 'OK' as any },
      { userId: 'user-1', tenantId: 'tenant-1', role: 'MECHANIC' as any },
    );

    expect(prismaMock.workOrderInspectionItem.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          rating: 'OK',
          completedAt: expect.any(Date),
          completedById: 'user-1',
        }),
      }),
    );
    expect(prismaMock.workOrderInspection.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: 'COMPLETED',
          completedAt: expect.any(Date),
          completedById: 'user-1',
        }),
      }),
    );
  });

  it('does not overwrite item completion audit when changing an already rated item', async () => {
    prismaMock.$transaction.mockImplementation(async (callback: any) =>
      callback(prismaMock),
    );
    prismaMock.workOrderInspectionItem.findFirst.mockResolvedValue({
      id: 'item-1',
      rating: 'OK',
    });
    prismaMock.workOrderInspectionItem.updateMany.mockResolvedValue({
      count: 1,
    });
    prismaMock.workOrderInspectionItem.count
      .mockResolvedValueOnce(2)
      .mockResolvedValueOnce(0);
    prismaMock.workOrderInspection.findFirst
      .mockResolvedValueOnce({ status: 'COMPLETED' })
      .mockResolvedValueOnce(buildInspectionResponse());

    await service.updateItem(
      'tenant-1',
      'wo-1',
      'insp-1',
      'item-1',
      { rating: 'NEED_ATTENTION' as any },
      { userId: 'user-2', tenantId: 'tenant-1', role: 'MECHANIC' as any },
    );

    expect(prismaMock.workOrderInspectionItem.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.not.objectContaining({
          completedAt: expect.any(Date),
          completedById: expect.any(String),
        }),
      }),
    );
    expect(prismaMock.workOrderInspection.updateMany).not.toHaveBeenCalled();
  });

  it('clears item audit and marks inspection in progress when resetting an item', async () => {
    prismaMock.$transaction.mockImplementation(async (callback: any) =>
      callback(prismaMock),
    );
    prismaMock.workOrderInspectionItem.findFirst.mockResolvedValue({
      id: 'item-1',
      rating: 'OK',
    });
    prismaMock.workOrderInspectionItem.updateMany.mockResolvedValue({
      count: 1,
    });
    prismaMock.workOrderInspection.updateMany.mockResolvedValue({ count: 1 });
    prismaMock.workOrderInspection.findFirst.mockResolvedValue(
      buildInspectionResponse(),
    );

    await service.resetItem('tenant-1', 'wo-1', 'insp-1', 'item-1');

    expect(prismaMock.workOrderInspectionItem.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          rating: null,
          completedAt: null,
          completedById: null,
        },
      }),
    );
    expect(prismaMock.workOrderInspection.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          status: 'IN_PROGRESS',
          completedAt: null,
          completedById: null,
        },
      }),
    );
  });

  it('does not update an item outside the tenant/work order/inspection scope', async () => {
    prismaMock.$transaction.mockImplementation(async (callback: any) =>
      callback(prismaMock),
    );
    prismaMock.workOrderInspectionItem.findFirst.mockResolvedValue(null);

    await expect(
      service.updateItem(
        'tenant-1',
        'wo-1',
        'insp-1',
        'item-1',
        { rating: 'OK' as any },
        { userId: 'user-1', tenantId: 'tenant-1', role: 'MECHANIC' as any },
      ),
    ).rejects.toBeInstanceOf(NotFoundException);

    expect(prismaMock.workOrderInspectionItem.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          tenantId: 'tenant-1',
          id: 'item-1',
          inspectionSection: {
            inspectionId: 'insp-1',
            inspection: {
              workOrderId: 'wo-1',
            },
          },
        }),
      }),
    );
    expect(
      prismaMock.workOrderInspectionItem.updateMany,
    ).not.toHaveBeenCalled();
  });
});

function buildInspectionResponse() {
  return {
    id: 'insp-1',
    tenantId: 'tenant-1',
    workOrderId: 'wo-1',
    templateId: 'tpl-1',
    nameSnapshot: 'Checklist',
    descriptionSnapshot: null,
    status: 'IN_PROGRESS',
    completedAt: null,
    completedById: null,
    note: null,
    internalNote: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    completedBy: null,
    serviceLinks: [],
    sections: [],
  };
}
