import { WorkSlotStatus } from '@prisma/client';
import { settle } from '../push/testing/push-harness';
import {
  runAsRequest,
  seedPushShop,
  sentNotifications,
} from '../push/testing/push-http';
import { ShopDayService } from './shop-day.service';

const T = 't1';
// Lunes 7-dic-2026 en Madrid (UTC+1).
const DATE = '2026-12-07';
const OTS = [
  '1f0c2b4e-9a3d-4c1e-8b7a-0d5e6f7a8b01',
  '1f0c2b4e-9a3d-4c1e-8b7a-0d5e6f7a8b02',
  '1f0c2b4e-9a3d-4c1e-8b7a-0d5e6f7a8b03',
];

function candidate(i: number, mechanicId: string | null) {
  return {
    id: `slot-${i}`,
    label: `Visita ${i}`,
    startAt: new Date(`${DATE}T1${i}:00:00.000Z`),
    endAt: new Date(`${DATE}T1${i}:30:00.000Z`),
    durationMinutes: 30,
    status: WorkSlotStatus.PLANNED,
    isPinned: false,
    mechanicId,
    bayId: null,
    requiresBay: false,
    appointmentId: null,
    workOrderId: OTS[i],
    workOrder: {
      priority: 'NORMAL',
      promisedAt: null,
      status: 'PENDING_REPAIR',
    },
    mechanic: null,
  };
}

function setup(slots: ReturnType<typeof candidate>[], target: string | null) {
  jest.useFakeTimers({
    now: new Date('2026-12-06T08:00:00Z'),
    doNotFake: ['nextTick', 'setImmediate'],
  });
  const shop = seedPushShop(T);
  const tx = {
    workSlot: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
    appointment: { updateMany: jest.fn() },
  };
  const prisma: any = {
    workSlot: {
      findMany: jest
        .fn()
        .mockImplementation(({ where }) =>
          Promise.resolve(where?.isPinned === false ? slots : []),
        ),
    },
    $transaction: jest.fn((cb: (c: unknown) => unknown) => cb(tx)),
  };
  let n = 0;
  const capacity: any = {
    getTimeZone: jest.fn().mockResolvedValue('Europe/Madrid'),
    loadContext: jest.fn().mockResolvedValue({ mechanics: [], slots: [] }),
    buildDay: jest.fn().mockReturnValue({}),
    findFitsForDay: jest.fn(() => [
      {
        start: Date.UTC(2026, 11, 7, 8, 30 * n++),
        end: Date.UTC(2026, 11, 7, 9, 30 * n),
      },
    ]),
    resourcesOfFit: jest
      .fn()
      .mockReturnValue({ mechanicId: target, bayId: null }),
  };
  const service = new ShopDayService(prisma, capacity, shop.push);
  const enqueue = jest.spyOn(shop.push, 'enqueue');
  return { shop, tx, service, enqueue };
}

describe('ShopDayService.autoPlan · aviso de asignación (T-0037)', () => {
  afterEach(() => jest.useRealTimers());

  it('con apply, 3 visitas que pasan a Y: 3 eventos y UN aviso agrupado a Y', async () => {
    const { shop, service, enqueue } = setup(
      [candidate(0, null), candidate(1, 'mec'), candidate(2, null)],
      'mec2',
    );
    await runAsRequest(shop.push, { tenantId: T, userId: 'admin' }, () =>
      service.autoPlan(T, DATE, { apply: true, includeBacklog: false }),
    );
    expect(enqueue).toHaveBeenCalledTimes(3);
    expect(enqueue.mock.calls.map((c) => c[0].target)).toEqual(
      OTS.map((workOrderId) => ({ workOrderId })),
    );
    await settle(shop.sender);
    const sent = sentNotifications(shop.client);
    expect(sent).toHaveLength(1);
    expect(sent[0].userId).toBe('mec2');
    expect(sent[0].payload.body).toBe('Tienes 3 trabajos nuevos asignados');
  });

  it('una visita fijada entre medias (updateMany sin filas) no avisa', async () => {
    const { shop, tx, service, enqueue } = setup(
      [candidate(0, null), candidate(1, null)],
      'mec2',
    );
    tx.workSlot.updateMany
      .mockResolvedValueOnce({ count: 0 })
      .mockResolvedValueOnce({ count: 1 });
    await runAsRequest(shop.push, { tenantId: T, userId: 'admin' }, () =>
      service.autoPlan(T, DATE, { apply: true, includeBacklog: false }),
    );
    expect(enqueue).toHaveBeenCalledTimes(1);
    expect(enqueue.mock.calls[0][0].target).toEqual({ workOrderId: OTS[1] });
  });

  it('sin apply (vista previa) no avisa', async () => {
    const { shop, service, enqueue } = setup([candidate(0, null)], 'mec2');
    await runAsRequest(shop.push, { tenantId: T, userId: 'admin' }, () =>
      service.autoPlan(T, DATE, { apply: false, includeBacklog: false }),
    );
    expect(enqueue).not.toHaveBeenCalled();
  });

  it('visitas que conservan su mecánico (o quedan sin él) no avisan', async () => {
    const same = setup([candidate(0, 'mec2')], 'mec2');
    await runAsRequest(same.shop.push, { tenantId: T, userId: 'admin' }, () =>
      same.service.autoPlan(T, DATE, { apply: true, includeBacklog: false }),
    );
    expect(same.enqueue).not.toHaveBeenCalled();
    const none = setup([candidate(0, 'mec')], null);
    await runAsRequest(none.shop.push, { tenantId: T, userId: 'admin' }, () =>
      none.service.autoPlan(T, DATE, { apply: true, includeBacklog: false }),
    );
    expect(none.enqueue).not.toHaveBeenCalled();
  });
});
