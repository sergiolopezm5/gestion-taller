import { NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { WorkOrderInspectionsService } from './work-order-inspections.service';

describe('WorkOrderInspectionsService', () => {
  let service: WorkOrderInspectionsService;

  const prismaMock = {
    workOrder: { findFirst: jest.fn() },
    workOrderService: { findFirst: jest.fn() },
    inspectionTemplate: { findFirst: jest.fn() },
    workOrderInspection: { findFirst: jest.fn(), deleteMany: jest.fn() },
    workOrderServiceInspectionLink: { deleteMany: jest.fn() },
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

    service = module.get<WorkOrderInspectionsService>(WorkOrderInspectionsService);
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

    const result = await service.applyTemplateToService('tenant-1', 'wo-1', 'srv-1', {
      templateId: 'tpl-1',
    });

    expect(result.id).toBe('insp-1');
    expect(result.linkedServices).toEqual([{ id: 'srv-1', name: 'Servicio base' }]);
  });

  it('fails unlink when service-inspection link does not exist', async () => {
    prismaMock.workOrder.findFirst.mockResolvedValue({ id: 'wo-1' });
    prismaMock.workOrderService.findFirst.mockResolvedValue({ id: 'srv-1' });
    prismaMock.workOrderInspection.findFirst.mockResolvedValue({ id: 'insp-1' });
    prismaMock.workOrderServiceInspectionLink.deleteMany.mockResolvedValue({ count: 0 });

    await expect(
      service.unlinkServiceInspection('tenant-1', 'wo-1', 'srv-1', 'insp-1'),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
