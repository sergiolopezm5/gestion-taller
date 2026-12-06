import { WorkSlotStatus } from '@prisma/client';
import { settle } from '../push/testing/push-harness';
import {
  runAsRequest,
  seedPushShop,
  sentNotifications,
} from '../push/testing/push-http';
import { WorkSlotsService } from './work-slots.service';

const T = 't1';
const OT = '1f0c2b4e-9a3d-4c1e-8b7a-0d5e6f7a8b9c';

function setup() {
  const shop = seedPushShop(T);
  const baseSlot = {
    id: 's1',
    tenantId: T,
    workOrderId: OT,
    appointmentId: null,
    label: 'Frenos',
    status: WorkSlotStatus.PLANNED,
    durationMinutes: 60,
    mechanicId: 'mec',
    bayId: null,
    requiresBay: false,
    startAt: new Date('2026-12-07T09:00:00Z'),
    endAt: new Date('2026-12-07T10:00:00Z'),
    scheduledDate: null,
    isPinned: true,
    waitingReason: null,
  };
  const db: any = {
    workSlot: {
      findFirst: jest.fn().mockResolvedValue(baseSlot),
      findMany: jest.fn().mockResolvedValue([]),
      update: jest.fn(),
      create: jest.fn(({ data }) => Promise.resolve({ id: 'new', ...data })),
    },
    workOrder: {
      findFirst: jest
        .fn()
        .mockResolvedValue({ id: OT, invoicedAt: null, status: 'RECEIVED' }),
    },
    user: { findFirst: jest.fn().mockResolvedValue({ id: 'x' }) },
    bay: { findFirst: jest.fn().mockResolvedValue({ id: 'bay-1' }) },
    $transaction: jest.fn((fn: (tx: unknown) => unknown) => fn(db)),
  };
  const capacity = {
    computeEnd: jest.fn((_t, start: Date, minutes: number) =>
      Promise.resolve(new Date(start.getTime() + minutes * 60_000)),
    ),
    workingMinutesBetween: jest.fn().mockResolvedValue(60),
    getTimeZone: jest.fn().mockResolvedValue('Europe/Madrid'),
    suggest: jest.fn().mockResolvedValue({ suggestions: [] }),
  };
  const service = new WorkSlotsService(
    db,
    capacity as any,
    { registerHook: jest.fn() } as any,
    {} as any,
    shop.push,
  );
  // La respuesta (lecturas y avisos de solape) no es lo que se prueba aquí.
  (service as any).afterWrite = jest.fn().mockResolvedValue({});
  const enqueue = jest.spyOn(shop.push, 'enqueue');
  const as = <R>(userId: string, fn: () => Promise<R>) =>
    runAsRequest(shop.push, { tenantId: T, userId }, fn);
  return { shop, db, capacity, service, enqueue, as, baseSlot };
}

const dto = (o: object) => o as any;

describe('WorkSlotsService · aviso de asignación de mecánico (T-0037)', () => {
  it('cambiar el mecánico de X a Y avisa a Y (y a nadie más)', async () => {
    const { shop, service, enqueue, as } = setup();
    await as('admin', () =>
      service.update(T, 's1', dto({ mechanicId: 'mec2' })),
    );
    expect(enqueue).toHaveBeenCalledTimes(1);
    expect(enqueue).toHaveBeenCalledWith({
      tenantId: T,
      kind: 'MECHANIC_ASSIGNMENT',
      recipientUserIds: ['mec2'],
      target: { workOrderId: OT },
    });
    await settle(shop.sender);
    const sent = sentNotifications(shop.client);
    expect(sent.map((s) => s.userId)).toEqual(['mec2']);
    expect(sent[0].payload.url).toBe(`/work-orders/${OT}`);
  });

  it('cambiar solo la hora no avisa', async () => {
    const { shop, service, enqueue, as } = setup();
    await as('admin', () =>
      service.update(T, 's1', dto({ startAt: '2026-12-07T11:00:00.000Z' })),
    );
    expect(enqueue).not.toHaveBeenCalled();
    await settle(shop.sender);
    expect(sentNotifications(shop.client)).toEqual([]);
  });

  it('reenviar el mismo mecánico o quitarlo no avisa', async () => {
    const { service, enqueue, as } = setup();
    await as('admin', () =>
      service.update(T, 's1', dto({ mechanicId: 'mec' })),
    );
    await as('admin', () => service.update(T, 's1', dto({ mechanicId: null })));
    expect(enqueue).not.toHaveBeenCalled();
  });

  it('asignarse a sí mismo no avisa (de punta a punta, lo quita flush)', async () => {
    const { shop, service, enqueue, as } = setup();
    await as('mec2', () =>
      service.update(T, 's1', dto({ mechanicId: 'mec2' })),
    );
    expect(enqueue).toHaveBeenCalledTimes(1); // se encola…
    await settle(shop.sender);
    expect(sentNotifications(shop.client)).toEqual([]); // …pero no sale
  });

  it('si la petición falla después de escribir, no se avisa', async () => {
    const { shop, service, as } = setup();
    await expect(
      as('admin', async () => {
        await service.update(T, 's1', dto({ mechanicId: 'mec2' }));
        throw new Error('falla el controlador');
      }),
    ).rejects.toThrow();
    await settle(shop.sender);
    expect(sentNotifications(shop.client)).toEqual([]);
  });

  it('visita de cita sin OT: el aviso lleva la fecha local del taller', async () => {
    const { baseSlot, db, service, enqueue, as } = setup();
    // 23:30 UTC del 7-dic = 00:30 del 8-dic en Madrid.
    db.workSlot.findFirst.mockResolvedValue({
      ...baseSlot,
      workOrderId: null,
      mechanicId: null,
      startAt: new Date('2026-12-07T23:30:00Z'),
      endAt: new Date('2026-12-08T00:30:00Z'),
    });
    await as('admin', () =>
      service.update(T, 's1', dto({ mechanicId: 'mec' })),
    );
    expect(enqueue.mock.calls[0][0]).toMatchObject({
      recipientUserIds: ['mec'],
      target: { date: '2026-12-08' },
    });
  });

  it('visita sin OT ni hora ni día: aviso sin destino', async () => {
    const { baseSlot, db, service, enqueue, as } = setup();
    db.workSlot.findFirst.mockResolvedValue({
      ...baseSlot,
      workOrderId: null,
      mechanicId: null,
      startAt: null,
      endAt: null,
      status: WorkSlotStatus.UNSCHEDULED,
    });
    await as('admin', () =>
      service.update(T, 's1', dto({ mechanicId: 'mec' })),
    );
    expect(enqueue.mock.calls[0][0].target).toBeUndefined();
  });

  it('crear una visita con mecánico avisa; sin mecánico no', async () => {
    const { service, enqueue, as } = setup();
    await as('admin', () =>
      service.create(
        T,
        'admin',
        dto({
          workOrderId: OT,
          label: 'Revisión',
          durationMinutes: 60,
          startAt: '2026-12-07T09:00:00.000Z',
          mechanicId: 'mec2',
        }),
      ),
    );
    expect(enqueue).toHaveBeenCalledTimes(1);
    expect(enqueue.mock.calls[0][0]).toMatchObject({
      recipientUserIds: ['mec2'],
      target: { workOrderId: OT },
    });
    enqueue.mockClear();
    await as('admin', () =>
      service.create(
        T,
        'admin',
        dto({
          workOrderId: OT,
          label: 'Otra',
          durationMinutes: 60,
          startAt: '2026-12-07T09:00:00.000Z',
        }),
      ),
    );
    expect(enqueue).not.toHaveBeenCalled();
  });

  it('createInTx con silent (separar visitas) no avisa aunque tenga mecánico', async () => {
    const { db, service, enqueue, as } = setup();
    await as('admin', () =>
      service.createInTx(
        db,
        T,
        'admin',
        {
          workOrderId: OT,
          label: 'Parte',
          durationMinutes: 30,
          startAt: '2026-12-07T09:00:00.000Z',
          mechanicId: 'mec',
        } as any,
        { silent: true },
      ),
    );
    expect(enqueue).not.toHaveBeenCalled();
  });

  it('autoPlace que pone mecánico donde no había avisa; si ya lo tenía, no', async () => {
    const { baseSlot, db, capacity, service, enqueue, as } = setup();
    capacity.suggest.mockResolvedValue({
      suggestions: [
        {
          startAt: new Date('2026-12-08T09:00:00Z'),
          endAt: new Date('2026-12-08T10:00:00Z'),
          mechanicId: 'mec2',
          bayId: null,
        },
      ],
    });
    db.workSlot.findFirst.mockResolvedValue({
      ...baseSlot,
      mechanicId: null,
      startAt: null,
      endAt: null,
      status: WorkSlotStatus.UNSCHEDULED,
    });
    await as('admin', () => service.autoPlace(T, 's1'));
    expect(enqueue).toHaveBeenCalledTimes(1);
    expect(enqueue.mock.calls[0][0]).toMatchObject({
      recipientUserIds: ['mec2'],
      target: { workOrderId: OT },
    });
    enqueue.mockClear();
    db.workSlot.findFirst.mockResolvedValue({
      ...baseSlot,
      mechanicId: 'mec2',
      startAt: null,
      endAt: null,
      status: WorkSlotStatus.UNSCHEDULED,
    });
    await as('admin', () => service.autoPlace(T, 's1'));
    expect(enqueue).not.toHaveBeenCalled();
  });

  it('syncOwnerSlots: cambia el mecánico de una visita existente y avisa solo a Y', async () => {
    const { baseSlot, db, service, enqueue, as } = setup();
    db.workSlot.findMany.mockResolvedValue([baseSlot]);
    await as('admin', () =>
      service.syncOwnerSlots(
        db,
        T,
        { workOrderId: OT },
        [
          {
            id: 's1',
            label: 'Frenos',
            durationMinutes: 60,
            startAt: '2026-12-07T09:00:00.000Z',
            mechanicId: 'mec2',
          },
        ] as any,
        { userId: 'admin' },
      ),
    );
    expect(enqueue).toHaveBeenCalledTimes(1);
    expect(enqueue.mock.calls[0][0]).toMatchObject({
      recipientUserIds: ['mec2'],
      target: { workOrderId: OT },
    });
  });

  it('syncOwnerSlots: una visita nueva con mecánico avisa y una sin cambios no', async () => {
    const { baseSlot, db, service, enqueue, as } = setup();
    db.workSlot.findMany.mockResolvedValue([baseSlot]);
    await as('admin', () =>
      service.syncOwnerSlots(
        db,
        T,
        { workOrderId: OT },
        [
          {
            id: 's1',
            label: 'Frenos',
            durationMinutes: 60,
            startAt: '2026-12-07T09:00:00.000Z',
            mechanicId: 'mec',
          },
          {
            label: 'Nueva',
            durationMinutes: 30,
            startAt: '2026-12-07T10:00:00.000Z',
            mechanicId: 'mec2',
          },
        ] as any,
        { userId: 'admin' },
      ),
    );
    expect(enqueue).toHaveBeenCalledTimes(1);
    expect(enqueue.mock.calls[0][0].recipientUserIds).toEqual(['mec2']);
  });
});
