import { settle } from '../push/testing/push-harness';
import {
  runAsRequest,
  seedPushShop,
  sentNotifications,
} from '../push/testing/push-http';
import { WorkOrderServicesService } from './work-order-services.service';

const T = 't1';
const OT = '1f0c2b4e-9a3d-4c1e-8b7a-0d5e6f7a8b9c';

function setup(currentMechanic: string | null = null) {
  const shop = seedPushShop(T);
  const labor = {
    id: 'l1',
    serviceId: null,
    mechanicId: currentMechanic,
    position: 0,
    tags: [],
    tagColors: {},
    billedMinutes: 30,
    rateSnapshot: null,
    discountPercent: null,
    discountAmount: null,
  };
  const db: any = {
    workOrder: {
      findFirst: jest
        .fn()
        .mockResolvedValue({ id: OT, invoicedAt: null, status: 'RECEIVED' }),
    },
    workOrderService: {
      findFirst: jest.fn().mockResolvedValue({ id: 'srv-1' }),
      count: jest.fn().mockResolvedValue(1),
    },
    user: { findFirst: jest.fn().mockResolvedValue({ id: 'x' }) },
    workOrderServiceLabor: {
      findFirst: jest.fn().mockResolvedValue(labor),
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn(({ data }) => Promise.resolve({ id: 'l-new', ...data })),
      updateMany: jest.fn(),
    },
    $transaction: jest.fn((fn: (tx: unknown) => unknown) => fn(db)),
  };
  const metrics = { recalculateForWorkOrder: jest.fn() };
  const service = new WorkOrderServicesService(db, metrics as any, shop.push);
  const enqueue = jest.spyOn(shop.push, 'enqueue');
  const as = <R>(userId: string, fn: () => Promise<R>) =>
    runAsRequest(shop.push, { tenantId: T, userId }, fn);
  return { shop, db, service, enqueue, as };
}

describe('WorkOrderServicesService · aviso de mano de obra asignada (T-0037)', () => {
  it('crear mano de obra asignada a Y avisa a Y con la OT', async () => {
    const { shop, service, enqueue, as } = setup();
    await as('admin', () =>
      service.createWorkOrderLabor(T, OT, {
        name: 'Cambio de pastillas',
        mechanicId: 'mec2',
      } as any),
    );
    expect(enqueue).toHaveBeenCalledWith({
      tenantId: T,
      kind: 'MECHANIC_ASSIGNMENT',
      recipientUserIds: ['mec2'],
      target: { workOrderId: OT },
    });
    await settle(shop.sender);
    expect(sentNotifications(shop.client).map((s) => s.userId)).toEqual([
      'mec2',
    ]);
  });

  it('crear sin mecánico no avisa', async () => {
    const { service, enqueue, as } = setup();
    await as('admin', () =>
      service.createWorkOrderLabor(T, OT, { name: 'Sin asignar' } as any),
    );
    expect(enqueue).not.toHaveBeenCalled();
  });

  it('actualizar: cambiar de X a Y avisa a Y; mismo mecánico, quitarlo u otro campo, no', async () => {
    const { service, enqueue, as } = setup('mec');
    await as('admin', () =>
      service.updateWorkOrderLabor(T, OT, 'l1', { mechanicId: 'mec2' } as any),
    );
    expect(enqueue).toHaveBeenCalledTimes(1);
    expect(enqueue.mock.calls[0][0]).toMatchObject({
      recipientUserIds: ['mec2'],
      target: { workOrderId: OT },
    });
    enqueue.mockClear();
    await as('admin', () =>
      service.updateWorkOrderLabor(T, OT, 'l1', { mechanicId: 'mec' } as any),
    );
    await as('admin', () =>
      service.updateWorkOrderLabor(T, OT, 'l1', { mechanicId: null } as any),
    );
    await as('admin', () =>
      service.updateWorkOrderLabor(T, OT, 'l1', { name: 'Otro nombre' } as any),
    );
    expect(enqueue).not.toHaveBeenCalled();
  });

  it('asignarse la mano de obra a uno mismo no envía nada', async () => {
    const { shop, service, as } = setup();
    await as('mec2', () =>
      service.updateWorkOrderLabor(T, OT, 'l1', { mechanicId: 'mec2' } as any),
    );
    await settle(shop.sender);
    expect(sentNotifications(shop.client)).toEqual([]);
  });

  it('createLabor (el camino de ADD_LABOR del asistente) pasa por el aviso', async () => {
    const { service, enqueue, as } = setup();
    await as('admin', () =>
      service.createLabor(T, OT, 'srv-1', {
        name: 'Mano de obra',
        mechanicId: 'mec2',
      } as any),
    );
    expect(enqueue).toHaveBeenCalledTimes(1);
  });
});
