import { BadRequestException } from '@nestjs/common';
import { ROLES_KEY } from '../common/decorators/roles.decorator';
import { MaintenanceController } from './maintenance.controller';
import { MaintenanceService } from './maintenance.service';
import { ProcurementForceDeleteService } from './procurement-force-delete.service';

describe('MaintenanceService', () => {
  const tx = {
    workOrder: {
      findFirst: jest.fn(),
      deleteMany: jest.fn(),
    },
    workOrderPart: { findMany: jest.fn(), deleteMany: jest.fn() },
    appointment: { updateMany: jest.fn() },
    timeEntry: { deleteMany: jest.fn() },
    workOrderInspection: { deleteMany: jest.fn() },
    workOrderServiceLabor: { deleteMany: jest.fn() },
    workOrderService: { deleteMany: jest.fn() },
    workOrderConsent: { deleteMany: jest.fn() },
  };
  const prisma = {
    $transaction: jest.fn((fn: (client: typeof tx) => unknown) => fn(tx)),
  };
  const procurement = { forceDelete: jest.fn() };
  let service: MaintenanceService;

  beforeEach(() => {
    jest.clearAllMocks();
    tx.workOrderPart.findMany.mockResolvedValue([]);
    tx.workOrder.deleteMany.mockResolvedValue({ count: 1 });
    service = new MaintenanceService(prisma as never, procurement as never);
  });

  it('is only reachable by SUPERADMIN', () => {
    expect(Reflect.getMetadata(ROLES_KEY, MaintenanceController)).toEqual([
      'SUPERADMIN',
    ]);
  });

  it('refuses to purge without the confirmation word', async () => {
    await expect(
      service.purge('tenant-1', {
        appointments: true,
        workOrders: true,
        documents: true,
        confirmation: 'si',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('refuses to purge when nothing is selected', async () => {
    await expect(
      service.purge('tenant-1', {
        appointments: false,
        workOrders: false,
        documents: false,
        confirmation: 'BORRAR',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('force-deletes a work order keeping its documents when asked to', async () => {
    tx.workOrder.findFirst.mockResolvedValue({
      id: 'wo-1',
      internalNumber: 'RO26-000001',
    });

    await expect(
      service.forceDeleteWorkOrder('tenant-1', 'wo-1', {
        deleteDocuments: false,
      }),
    ).resolves.toEqual({ success: true, deletedDocuments: 0 });

    expect(procurement.forceDelete).not.toHaveBeenCalled();
    expect(tx.workOrder.deleteMany).toHaveBeenCalledWith({
      where: expect.objectContaining({ tenantId: 'tenant-1', id: 'wo-1' }),
    });
  });
});

describe('ProcurementForceDeleteService', () => {
  it('rejects unknown document types', async () => {
    const service = new ProcurementForceDeleteService({} as never);
    await expect(
      service.forceDelete({} as never, 'tenant-1', 'customers', 'id-1'),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
