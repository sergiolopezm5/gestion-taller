import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { WorkOrderPriority, WorkOrderStatus } from '@prisma/client';
import { WorkOrderStatusService } from '../work-order-status.service';
import {
  compareCards,
  WorkOrderWorkflowService,
} from './work-order-workflow.service';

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
      .mockResolvedValueOnce({
        id: 'col-progress',
        mappedStatus: WorkOrderStatus.IN_PROGRESS,
      })
      .mockResolvedValueOnce({ mappedStatus: WorkOrderStatus.RECEIVED });
    statusService.changeStatus.mockResolvedValue({
      changed: true,
      fromStatus: WorkOrderStatus.RECEIVED,
      toStatus: WorkOrderStatus.IN_PROGRESS,
    });

    const result = await service.moveWorkOrder(
      'tenant-1',
      {
        workOrderId: 'wo-1',
        fromColumnId: 'col-received',
        toColumnId: 'col-progress',
      },
      { userId: 'u1', role: 'MECHANIC' },
    );

    expect(result).toEqual({
      success: true,
      changed: true,
      status: WorkOrderStatus.IN_PROGRESS,
    });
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
      .mockResolvedValueOnce({
        id: 'col-progress',
        mappedStatus: WorkOrderStatus.IN_PROGRESS,
      })
      .mockResolvedValueOnce(null);
    await expect(
      service.moveWorkOrder(
        'tenant-1',
        {
          workOrderId: 'wo-1',
          fromColumnId: 'gone',
          toColumnId: 'col-progress',
        },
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
      {
        ...base,
        id: 'normal-late',
        priority: WorkOrderPriority.NORMAL,
        promisedAt: null,
      },
      {
        ...base,
        id: 'urgent',
        priority: WorkOrderPriority.URGENT,
        promisedAt: null,
      },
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
      order({
        vehiclePlateText: '9999ZZZ',
        vehicleBrandText: 'Seat',
        vehicleModelText: 'Ibiza',
      }),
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
      order({
        vehiclePlateText: '9999ZZZ',
        vehicleBrandText: null,
        vehicleModelText: null,
      }),
      new Map(),
      new Date(),
    );
    expect(card.vehicleBrandText).toBeNull();
    expect(card.vehicleModelText).toBeNull();
  });
});

describe('compareCards con alerta por tiempo', () => {
  const base = {
    priority: WorkOrderPriority.NORMAL,
    promisedAt: null,
    statusChangedAt: new Date('2026-12-01T00:00:00Z'),
    status: WorkOrderStatus.IN_PROGRESS,
  };
  const alert = (overdueMinutes: number) => ({ overdue: true, overdueMinutes });

  it('la alerta va por encima de una prioridad URGENT sin alerta', () => {
    const urgent = { ...base, priority: WorkOrderPriority.URGENT };
    const alerted = { ...base, statusAlert: alert(5) };
    expect([urgent, alerted].sort(compareCards)).toEqual([alerted, urgent]);
  });

  it('entre dos con alerta, la más pasada primero', () => {
    const a = { ...base, statusAlert: alert(10) };
    const b = { ...base, statusAlert: alert(90) };
    expect([a, b].sort(compareCards)).toEqual([b, a]);
  });

  it('sin alerta se mantiene el orden de siempre', () => {
    const urgent = { ...base, priority: WorkOrderPriority.URGENT };
    const normal = {
      ...base,
      statusAlert: { overdue: false, overdueMinutes: 0 },
    };
    expect([normal, urgent].sort(compareCards)).toEqual([urgent, normal]);
  });
});

describe('WorkOrderWorkflowService.updateColumn', () => {
  const prisma = {
    workOrderColumn: { findFirst: jest.fn(), update: jest.fn() },
  };
  let service: WorkOrderWorkflowService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new WorkOrderWorkflowService(prisma as never, {} as never);
    prisma.workOrderColumn.update.mockResolvedValue({});
  });

  it('404 si la columna no es del tenant y filtra por tenantId', async () => {
    prisma.workOrderColumn.findFirst.mockResolvedValue(null);
    await expect(
      service.updateColumn('t1', 'c1', { alertAfterMinutes: 30 }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(
      prisma.workOrderColumn.findFirst.mock.calls[0][0].where,
    ).toMatchObject({
      tenantId: 't1',
      id: 'c1',
    });
    expect(prisma.workOrderColumn.update).not.toHaveBeenCalled();
  });

  it('estado final con valor lanza BadRequest', async () => {
    prisma.workOrderColumn.findFirst.mockResolvedValue({
      id: 'c1',
      mappedStatus: WorkOrderStatus.DELIVERED,
    });
    await expect(
      service.updateColumn('t1', 'c1', { alertAfterMinutes: 30 }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('estado final con null quita el aviso', async () => {
    prisma.workOrderColumn.findFirst.mockResolvedValue({
      id: 'c1',
      mappedStatus: WorkOrderStatus.CANCELLED,
    });
    await service.updateColumn('t1', 'c1', { alertAfterMinutes: null });
    expect(prisma.workOrderColumn.update).toHaveBeenCalledWith({
      where: { id: 'c1' },
      data: { alertAfterMinutes: null },
    });
  });

  it('guarda el valor en un estado normal', async () => {
    prisma.workOrderColumn.findFirst.mockResolvedValue({
      id: 'c1',
      mappedStatus: WorkOrderStatus.DONE,
    });
    await service.updateColumn('t1', 'c1', { alertAfterMinutes: 45 });
    expect(prisma.workOrderColumn.update).toHaveBeenCalledWith({
      where: { id: 'c1' },
      data: { alertAfterMinutes: 45 },
    });
  });
});

describe('WorkOrderWorkflowService.toCard · statusAlert (T-0033)', () => {
  const service = new WorkOrderWorkflowService({} as never, {} as never);
  const now = new Date('2026-12-05T12:00:00Z');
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
      createdAt: now,
      updatedAt: now,
      invoicedAt: null,
      statusChangedAt: new Date(now.getTime() - 30 * 60_000),
      ...extra,
    }) as never;

  it('con límite superado la tarjeta trae overdue y el exceso', () => {
    const limits = new Map([[WorkOrderStatus.RECEIVED, 5]]);
    const card = service.toCard(order({}), new Map(), now, limits);
    expect(card.statusAlert).toEqual({
      overdue: true,
      minutesInStatus: 30,
      limitMinutes: 5,
      overdueMinutes: 25,
    });
  });

  it('sin mapa de límites o con límite nulo no alerta', () => {
    expect(service.toCard(order({}), new Map(), now).statusAlert.overdue).toBe(
      false,
    );
    const limits = new Map([[WorkOrderStatus.RECEIVED, null]]);
    expect(
      service.toCard(order({}), new Map(), now, limits).statusAlert,
    ).toMatchObject({ overdue: false, limitMinutes: null });
  });

  it('el límite de otro estado no afecta a la OT', () => {
    const limits = new Map([[WorkOrderStatus.IN_PROGRESS, 5]]);
    expect(
      service.toCard(order({}), new Map(), now, limits).statusAlert.overdue,
    ).toBe(false);
  });

  it('una OT facturada no alerta aunque pase del límite', () => {
    const limits = new Map([[WorkOrderStatus.RECEIVED, 5]]);
    const card = service.toCard(
      order({ invoicedAt: now }),
      new Map(),
      now,
      limits,
    );
    expect(card.statusAlert.overdue).toBe(false);
  });
});
