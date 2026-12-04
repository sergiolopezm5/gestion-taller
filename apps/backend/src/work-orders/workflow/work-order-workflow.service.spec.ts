import { ConflictException } from '@nestjs/common';
import { WorkOrderPriority, WorkOrderStatus } from '@prisma/client';
import { WorkOrderStatusService } from '../work-order-status.service';
import { compareCards, WorkOrderWorkflowService } from './work-order-workflow.service';

describe('WorkOrderWorkflowService', () => {
  const prisma = {
    workOrderColumn: { findFirst: jest.fn() },
  };
  const statusService = {
    changeStatus: jest.fn(),
    ensureStatusColumns: jest.fn(),
  };
  let service: WorkOrderWorkflowService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new WorkOrderWorkflowService(
      prisma as never,
      statusService as unknown as WorkOrderStatusService,
    );
  });

  it('moves a freshly created work order using the status of the source column (no 409)', async () => {
    prisma.workOrderColumn.findFirst
      .mockResolvedValueOnce({ id: 'col-progress', mappedStatus: WorkOrderStatus.IN_PROGRESS })
      .mockResolvedValueOnce({ mappedStatus: WorkOrderStatus.RECEIVED });
    statusService.changeStatus.mockResolvedValue({
      changed: true,
      fromStatus: WorkOrderStatus.RECEIVED,
      toStatus: WorkOrderStatus.IN_PROGRESS,
    });

    const result = await service.moveWorkOrder(
      'tenant-1',
      { workOrderId: 'wo-1', fromColumnId: 'col-received', toColumnId: 'col-progress' },
      { userId: 'u1', role: 'MECHANIC' },
    );

    expect(result).toEqual({ success: true, changed: true, status: WorkOrderStatus.IN_PROGRESS });
    expect(statusService.changeStatus).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: 'tenant-1',
        workOrderId: 'wo-1',
        toStatus: WorkOrderStatus.IN_PROGRESS,
        expectedFromStatus: WorkOrderStatus.RECEIVED,
        force: false,
        source: 'BOARD',
      }),
    );
  });

  it('only lets administrators force a transition', async () => {
    prisma.workOrderColumn.findFirst.mockResolvedValue({
      id: 'col-waiting',
      mappedStatus: WorkOrderStatus.WAITING_PARTS,
    });
    statusService.changeStatus.mockResolvedValue({ changed: true });

    await service.moveWorkOrder(
      'tenant-1',
      { workOrderId: 'wo-1', toColumnId: 'col-waiting', force: true },
      { userId: 'u1', role: 'MECHANIC' },
    );
    expect(statusService.changeStatus).toHaveBeenLastCalledWith(
      expect.objectContaining({ force: false }),
    );

    await service.moveWorkOrder(
      'tenant-1',
      { workOrderId: 'wo-1', toColumnId: 'col-waiting', force: true },
      { userId: 'u1', role: 'ADMIN' },
    );
    expect(statusService.changeStatus).toHaveBeenLastCalledWith(
      expect.objectContaining({ force: true }),
    );
  });

  it('returns a conflict when the source column no longer exists', async () => {
    prisma.workOrderColumn.findFirst
      .mockResolvedValueOnce({ id: 'col-progress', mappedStatus: WorkOrderStatus.IN_PROGRESS })
      .mockResolvedValueOnce(null);
    await expect(
      service.moveWorkOrder(
        'tenant-1',
        { workOrderId: 'wo-1', fromColumnId: 'gone', toColumnId: 'col-progress' },
        { userId: 'u1', role: 'ADMIN' },
      ),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('sorts cards by priority, promised date and age in status', () => {
    const base = {
      status: WorkOrderStatus.RECEIVED,
      statusChangedAt: new Date('2026-11-10T08:00:00Z'),
    };
    const cards = [
      { ...base, id: 'normal-late', priority: WorkOrderPriority.NORMAL, promisedAt: null },
      { ...base, id: 'urgent', priority: WorkOrderPriority.URGENT, promisedAt: null },
      {
        ...base,
        id: 'normal-promised',
        priority: WorkOrderPriority.NORMAL,
        promisedAt: new Date('2026-11-12T10:00:00Z'),
      },
    ];
    expect([...cards].sort(compareCards).map((c) => c.id)).toEqual([
      'urgent',
      'normal-promised',
      'normal-late',
    ]);
  });
});

describe('WorkOrderWorkflowService.toCard · vehículo temporal (T-0029)', () => {
  const service = new WorkOrderWorkflowService({} as never, {} as never);
  const order = (extra: object) =>
    ({
      id: 'wo-1',
      internalNumber: 'OT-1',
      title: null,
      status: WorkOrderStatus.RECEIVED,
      priority: WorkOrderPriority.NORMAL,
      tags: [],
      tagColors: {},
      consent: null,
      workOrderServiceLabors: [],
      timeEntries: [],
      stagingAssignments: [],
      workSlots: [],
      _count: { purchaseRequestLines: 0 },
      customer: null,
      vehicle: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      statusChangedAt: new Date(),
      ...extra,
    }) as never;

  it('devuelve matrícula, marca y modelo temporales', () => {
    const card = service.toCard(
      order({ vehiclePlateText: '9999ZZZ', vehicleBrandText: 'Seat', vehicleModelText: 'Ibiza' }),
      new Map(),
      new Date(),
    );
    expect(card).toMatchObject({
      vehiclePlateText: '9999ZZZ',
      vehicleBrandText: 'Seat',
      vehicleModelText: 'Ibiza',
    });
  });

  it('sin marca ni modelo los devuelve null', () => {
    const card = service.toCard(
      order({ vehiclePlateText: '9999ZZZ', vehicleBrandText: null, vehicleModelText: null }),
      new Map(),
      new Date(),
    );
    expect(card.vehicleBrandText).toBeNull();
    expect(card.vehicleModelText).toBeNull();
  });
});
