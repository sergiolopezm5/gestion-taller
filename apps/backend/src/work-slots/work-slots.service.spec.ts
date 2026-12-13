import {
  WorkOrderStatus,
  WorkSlotStatus,
  WorkSlotWaitingReason,
} from '@prisma/client';
import { WorkSlotsService } from './work-slots.service';

function setup() {
  const db: any = {
    workSlot: {
      updateMany: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
      update: jest.fn(),
      deleteMany: jest.fn(),
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest
        .fn()
        .mockImplementation(({ data }) =>
          Promise.resolve({ id: `new-${data.label}`, ...data }),
        ),
    },
    appointment: { updateMany: jest.fn() },
    tenantSettings: {
      findUnique: jest.fn().mockResolvedValue({ autoPlanEnabled: true }),
    },
    user: { findFirst: jest.fn().mockResolvedValue({ id: 'mec-1' }) },
    bay: { findFirst: jest.fn().mockResolvedValue({ id: 'bay-1' }) },
  };
  const capacity = {
    suggest: jest.fn().mockResolvedValue({
      suggestions: [
        {
          startAt: new Date('2026-11-19T08:00:00Z'),
          endAt: new Date('2026-11-19T10:00:00Z'),
          mechanicId: 'mec-1',
          bayId: null,
        },
      ],
    }),
    computeEnd: jest
      .fn()
      .mockImplementation((_t, start: Date, minutes: number) =>
        Promise.resolve(new Date(start.getTime() + minutes * 60_000)),
      ),
    getTimeZone: jest.fn().mockResolvedValue('Europe/Madrid'),
    workingStartFrom: jest
      .fn()
      .mockImplementation((_t, at: Date) => Promise.resolve(at)),
    workingMinutesBetween: jest.fn().mockResolvedValue(120),
    checkPlacements: jest.fn().mockResolvedValue({ items: [] }),
  };
  const statusService = { registerHook: jest.fn() };
  const timeMetrics = {
    recalculateForWorkOrder: jest.fn().mockResolvedValue(undefined),
  };
  const service = new WorkSlotsService(
    db,
    capacity as any,
    statusService as any,
    timeMetrics as any,
  );
  return { db, capacity, statusService, timeMetrics, service };
}

describe('WorkSlotsService', () => {
  it('registers itself as a work-order status hook', () => {
    const { service, statusService } = setup();
    service.onModuleInit();
    expect(statusService.registerHook).toHaveBeenCalledTimes(1);
  });

  it('releases future slots when the work order starts waiting for parts', async () => {
    const { service, db } = setup();
    await service.onWorkOrderStatusChange(
      db,
      't1',
      'wo-1',
      WorkOrderStatus.WAITING_PARTS,
      WorkOrderStatus.IN_PROGRESS,
    );
    expect(db.workSlot.updateMany).toHaveBeenCalledWith({
      where: expect.objectContaining({ tenantId: 't1', workOrderId: 'wo-1' }),
      data: expect.objectContaining({
        status: WorkSlotStatus.UNSCHEDULED,
        startAt: null,
        waitingReason: WorkSlotWaitingReason.PARTS,
      }),
    });
  });

  it('places pending slots automatically when the parts arrive', async () => {
    const { service, db, capacity } = setup();
    db.workSlot.findMany.mockResolvedValue([
      {
        id: 's1',
        durationMinutes: 120,
        mechanicId: null,
        bayId: null,
        requiresBay: false,
      },
    ]);
    await service.onWorkOrderStatusChange(
      db,
      't1',
      'wo-1',
      WorkOrderStatus.PENDING_REPAIR,
      WorkOrderStatus.WAITING_PARTS,
    );
    expect(capacity.suggest).toHaveBeenCalledWith(
      't1',
      expect.objectContaining({ durationMinutes: 120, excludeSlotIds: ['s1'] }),
    );
    expect(db.workSlot.update).toHaveBeenCalledWith({
      where: { id: 's1' },
      data: expect.objectContaining({
        status: WorkSlotStatus.PLANNED,
        mechanicId: 'mec-1',
        isPinned: false,
        startAt: new Date('2026-11-19T08:00:00Z'),
      }),
    });
  });

  it('places several pending slots of the same work order one after another', async () => {
    const { service, db, capacity } = setup();
    db.workSlot.findMany.mockResolvedValue([
      {
        id: 's1',
        durationMinutes: 30,
        mechanicId: null,
        bayId: null,
        requiresBay: false,
      },
      {
        id: 's2',
        durationMinutes: 120,
        mechanicId: null,
        bayId: null,
        requiresBay: true,
      },
    ]);
    await service.onWorkOrderStatusChange(
      db,
      't1',
      'wo-1',
      WorkOrderStatus.PENDING_REPAIR,
      WorkOrderStatus.WAITING_PARTS,
    );
    const second = capacity.suggest.mock.calls[1][1];
    // El segundo va detrás del primero y la búsqueda lee dentro de la transacción (ve lo colocado).
    expect(second.notBefore).toEqual(new Date('2026-11-19T10:00:00Z'));
    expect(second.db).toBe(db);
  });

  it('leaves pending slots in the backlog when automatic planning is off', async () => {
    const { service, db, capacity } = setup();
    db.tenantSettings.findUnique.mockResolvedValue({ autoPlanEnabled: false });
    await service.onWorkOrderStatusChange(
      db,
      't1',
      'wo-1',
      WorkOrderStatus.PENDING_REPAIR,
      WorkOrderStatus.WAITING_PARTS,
    );
    expect(capacity.suggest).not.toHaveBeenCalled();
  });

  it('cancels pending slots when the work order is cancelled', async () => {
    const { service, db } = setup();
    await service.onWorkOrderStatusChange(
      db,
      't1',
      'wo-1',
      WorkOrderStatus.CANCELLED,
      WorkOrderStatus.RECEIVED,
    );
    expect(db.workSlot.updateMany).toHaveBeenCalledWith({
      where: expect.objectContaining({ workOrderId: 'wo-1' }),
      data: { status: WorkSlotStatus.CANCELLED },
    });
  });

  it('pins slots placed by hand and leaves auto-placed ones free to reorganise', async () => {
    const { service, db } = setup();
    const manual = await service.createInTx(db, 't1', 'u1', {
      label: 'Diagnosis',
      durationMinutes: 30,
      startAt: '2026-11-16T08:00:00.000Z',
      workOrderId: 'wo-1',
    });
    expect(manual).toMatchObject({
      isPinned: true,
      status: WorkSlotStatus.PLANNED,
    });

    const automatic = await service.createInTx(db, 't1', 'u1', {
      label: 'Reparación',
      durationMinutes: 120,
      autoPlace: true,
      workOrderId: 'wo-1',
    });
    expect(automatic).toMatchObject({
      isPinned: false,
      status: WorkSlotStatus.PLANNED,
      mechanicId: 'mec-1',
    });

    const pending = await service.createInTx(db, 't1', 'u1', {
      label: 'Pintura',
      durationMinutes: 60,
      workOrderId: 'wo-1',
    });
    expect(pending).toMatchObject({
      status: WorkSlotStatus.UNSCHEDULED,
      startAt: null,
    });
  });

  describe('syncOwnerSlots ("Editar visitas")', () => {
    const slot = (over: Record<string, unknown>) => ({
      id: 's1',
      label: 'Diagnosis',
      durationMinutes: 30,
      startAt: new Date('2026-11-16T08:00:00Z'),
      endAt: new Date('2026-11-16T08:30:00Z'),
      mechanicId: null,
      bayId: null,
      requiresBay: false,
      notes: null,
      status: WorkSlotStatus.PLANNED,
      isPinned: true,
      waitingReason: null,
      appointmentId: 'apt-1',
      workOrderId: null,
      ...over,
    });

    it('updates, creates and deletes visits to match the list', async () => {
      const { service, db } = setup();
      db.workSlot.findMany.mockResolvedValue([
        slot({}),
        slot({
          id: 's2',
          label: 'Pintura',
          startAt: null,
          endAt: null,
          status: WorkSlotStatus.UNSCHEDULED,
        }),
      ]);
      const touched = await service.syncOwnerSlots(
        db,
        't1',
        { appointmentId: 'apt-1' },
        [
          {
            id: 's1',
            label: 'Diagnosis',
            durationMinutes: 30,
            startAt: '2026-11-17T09:00:00.000Z',
          },
          { label: 'Reparación', durationMinutes: 120, startAt: null },
        ],
        { userId: 'u1', requireDated: true },
      );
      expect(db.workSlot.deleteMany).toHaveBeenCalledWith({
        where: expect.objectContaining({ id: { in: ['s2'] } }),
      });
      expect(db.workSlot.update).toHaveBeenCalledWith({
        where: { id: 's1' },
        data: expect.objectContaining({
          startAt: new Date('2026-11-17T09:00:00.000Z'),
          isPinned: true,
          status: WorkSlotStatus.PLANNED,
        }),
      });
      expect(db.workSlot.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          label: 'Reparación',
          status: WorkSlotStatus.UNSCHEDULED,
          appointmentId: 'apt-1',
        }),
      });
      expect(touched).toEqual(['s1', 'new-Reparación']);
    });

    it('keeps visits that have already started and refuses to reschedule them', async () => {
      const { service, db } = setup();
      db.workSlot.findMany.mockResolvedValue([
        slot({ status: WorkSlotStatus.IN_PROGRESS }),
      ]);
      await expect(
        service.syncOwnerSlots(
          db,
          't1',
          { workOrderId: 'wo-1' },
          [
            {
              id: 's1',
              label: 'Diagnosis',
              durationMinutes: 30,
              startAt: '2026-11-18T09:00:00.000Z',
            },
          ],
          { userId: 'u1' },
        ),
      ).rejects.toThrow('ya está empezada');

      // Si no aparece en la lista, se conserva (no se borra).
      await service.syncOwnerSlots(db, 't1', { workOrderId: 'wo-1' }, [], {
        userId: 'u1',
      });
      expect(db.workSlot.deleteMany).not.toHaveBeenCalled();
    });

    it('rejects visits from another appointment or order', async () => {
      const { service, db } = setup();
      db.workSlot.findMany.mockResolvedValue([slot({})]);
      await expect(
        service.syncOwnerSlots(
          db,
          't1',
          { appointmentId: 'apt-1' },
          [
            {
              id: 'other',
              label: 'X',
              durationMinutes: 30,
              startAt: '2026-11-18T09:00:00.000Z',
            },
          ],
          { userId: 'u1' },
        ),
      ).rejects.toThrow('no pertenece');
    });

    it('requires at least one dated visit for an open appointment', async () => {
      const { service, db } = setup();
      db.workSlot.findMany.mockResolvedValue([slot({})]);
      await expect(
        service.syncOwnerSlots(
          db,
          't1',
          { appointmentId: 'apt-1' },
          [
            {
              id: 's1',
              label: 'Diagnosis',
              durationMinutes: 30,
              startAt: null,
            },
          ],
          { userId: 'u1', requireDated: true },
        ),
      ).rejects.toThrow('al menos una visita con fecha');
    });

    it('does not re-pin a visit whose time did not change', async () => {
      const { service, db } = setup();
      db.workSlot.findMany.mockResolvedValue([slot({ isPinned: false })]);
      await service.syncOwnerSlots(
        db,
        't1',
        { appointmentId: 'apt-1' },
        [
          {
            id: 's1',
            label: 'Diagnosis revisada',
            durationMinutes: 30,
            startAt: '2026-11-16T08:00:00.000Z',
          },
        ],
        { userId: 'u1' },
      );
      expect(db.workSlot.update).toHaveBeenCalledWith({
        where: { id: 's1' },
        data: expect.objectContaining({
          label: 'Diagnosis revisada',
          isPinned: false,
        }),
      });
    });
  });

  it('uses working minutes (without the break) when a slot is resized', async () => {
    const { service, db, capacity } = setup();
    db.workSlot.findFirst
      .mockResolvedValueOnce({
        id: 's1',
        status: WorkSlotStatus.PLANNED,
        durationMinutes: 60,
        startAt: new Date('2026-11-16T12:00:00Z'),
        endAt: new Date('2026-11-16T13:00:00Z'),
        mechanicId: null,
        bayId: null,
        workOrderId: null,
        appointmentId: null,
        isPinned: true,
      })
      .mockResolvedValue({
        id: 's1',
        label: 'X',
        startAt: null,
        endAt: null,
        mechanic: null,
        bay: null,
        appointment: null,
        workOrder: null,
        customer: {},
      });
    await service
      .update('t1', 's1', {
        startAt: '2026-11-16T12:00:00.000Z',
        endAt: '2026-11-16T16:00:00.000Z',
      })
      .catch(() => undefined);
    expect(capacity.workingMinutesBetween).toHaveBeenCalled();
    expect(db.workSlot.update).toHaveBeenCalledWith({
      where: { id: 's1' },
      data: expect.objectContaining({ durationMinutes: 120 }),
    });
  });

  describe('ejecución desde Hoy', () => {
    function withTx(db: any) {
      db.timeEntry = {
        updateMany: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn(),
      };
      db.$transaction = jest
        .fn()
        .mockImplementation((fn: (tx: any) => unknown) => fn(db));
      return db;
    }

    it('recalculates the worked time of the order when a slot is paused', async () => {
      const { service, db, timeMetrics } = setup();
      withTx(db);
      db.workSlot.findFirst.mockResolvedValue({
        id: 's1',
        workOrderId: 'wo-1',
        mechanicId: null,
      });
      jest.spyOn(service, 'get').mockResolvedValue({} as any);
      await service.pauseSlot('t1', 's1', { userId: 'u1', role: 'ADMIN' });
      expect(db.timeEntry.updateMany).toHaveBeenCalledWith({
        where: expect.objectContaining({
          tenantId: 't1',
          workSlotId: 's1',
          finishedAt: null,
        }),
        data: { finishedAt: expect.any(Date) },
      });
      expect(timeMetrics.recalculateForWorkOrder).toHaveBeenCalledWith(
        't1',
        'wo-1',
        db,
        expect.any(Date),
      );
    });

    it('recalculates the worked time of the order when a slot is completed', async () => {
      const { service, db, timeMetrics } = setup();
      withTx(db);
      db.workSlot.findFirst.mockResolvedValue({
        id: 's1',
        workOrderId: 'wo-1',
        mechanicId: null,
        status: WorkSlotStatus.IN_PROGRESS,
      });
      db.workSlot.count = jest.fn().mockResolvedValue(1);
      jest.spyOn(service, 'get').mockResolvedValue({} as any);
      const result = await service.completeSlot('t1', 's1', {
        userId: 'u1',
        role: 'ADMIN',
      });
      expect(timeMetrics.recalculateForWorkOrder).toHaveBeenCalledWith(
        't1',
        'wo-1',
        db,
        expect.any(Date),
      );
      expect(result.isLastPending).toBe(false);
    });

    it('recalculates both orders when starting a slot stops another running timer', async () => {
      const { service, db, timeMetrics } = setup();
      withTx(db);
      db.workSlot.findFirst.mockResolvedValue({
        id: 's1',
        workOrderId: 'wo-1',
        mechanicId: 'u1',
        status: WorkSlotStatus.PLANNED,
        startAt: new Date('2026-11-16T08:00:00Z'),
        startedAt: null,
        durationMinutes: 60,
        workOrder: {
          id: 'wo-1',
          status: WorkOrderStatus.IN_PROGRESS,
          invoicedAt: null,
        },
      });
      db.timeEntry.findMany.mockResolvedValue([{ workOrderId: 'wo-2' }]);
      db.workOrderService = {
        findFirst: jest.fn().mockResolvedValue({ id: 'svc-1' }),
      };
      db.workOrder = {
        findFirst: jest
          .fn()
          .mockResolvedValue({ status: WorkOrderStatus.IN_PROGRESS }),
      };
      jest.spyOn(service, 'get').mockResolvedValue({} as any);
      await service.startSlot('t1', 's1', { userId: 'u1', role: 'MECHANIC' });
      expect(timeMetrics.recalculateForWorkOrder).toHaveBeenCalledWith(
        't1',
        'wo-1',
        db,
        expect.any(Date),
      );
      expect(timeMetrics.recalculateForWorkOrder).toHaveBeenCalledWith(
        't1',
        'wo-2',
        db,
        expect.any(Date),
      );
    });

    describe('servicio del fichaje al empezar (T-0054)', () => {
      const slot = {
        id: 's1',
        workOrderId: 'wo-1',
        mechanicId: 'u1',
        status: WorkSlotStatus.PLANNED,
        startAt: new Date('2026-11-16T08:00:00Z'),
        startedAt: null,
        durationMinutes: 60,
        workOrder: {
          id: 'wo-1',
          status: WorkOrderStatus.IN_PROGRESS,
          invoicedAt: null,
        },
      };

      function arrange(visitService: { id: string } | null) {
        const ctx = setup();
        withTx(ctx.db);
        ctx.db.workSlot.findFirst.mockResolvedValue(slot);
        ctx.db.workOrderService = {
          findFirst: jest.fn((args: any) => {
            if (args.where.workSlotId) return Promise.resolve(visitService);
            return Promise.resolve(
              args.where.isDefault ? { id: 'srv-main' } : { id: 'srv-first' },
            );
          }),
        };
        ctx.db.workOrder = {
          findFirst: jest
            .fn()
            .mockResolvedValue({ status: WorkOrderStatus.IN_PROGRESS }),
        };
        jest.spyOn(ctx.service, 'get').mockResolvedValue({} as any);
        return ctx;
      }

      it('visita sin servicio ligado -> el principal de la OT (no el primero por position)', async () => {
        const { service, db } = arrange(null);
        await service.startSlot('t1', 's1', { userId: 'u1', role: 'MECHANIC' });
        expect(db.timeEntry.create).toHaveBeenCalledWith({
          data: expect.objectContaining({
            tenantId: 't1',
            workOrderServiceId: 'srv-main',
            workSlotId: 's1',
          }),
        });
        for (const [args] of db.workOrderService.findFirst.mock.calls) {
          expect(args.where.tenantId).toBe('t1');
        }
      });

      it('visita con servicio ligado -> ese servicio', async () => {
        const { service, db } = arrange({ id: 'srv-visit' });
        await service.startSlot('t1', 's1', { userId: 'u1', role: 'MECHANIC' });
        expect(db.timeEntry.create).toHaveBeenCalledWith({
          data: expect.objectContaining({ workOrderServiceId: 'srv-visit' }),
        });
      });
    });

    it('does not start a slot of an invoiced work order (T-0051)', async () => {
      const { service, db, timeMetrics } = setup();
      withTx(db);
      db.workSlot.findFirst.mockResolvedValue({
        id: 's1',
        workOrderId: 'wo-1',
        mechanicId: 'u1',
        status: WorkSlotStatus.PLANNED,
        workOrder: {
          id: 'wo-1',
          status: WorkOrderStatus.DONE,
          invoicedAt: new Date('2026-12-01T10:00:00Z'),
        },
      });
      await expect(
        service.startSlot('t1', 's1', { userId: 'u1', role: 'MECHANIC' }),
      ).rejects.toMatchObject({ status: 409 });
      expect(db.timeEntry.updateMany).not.toHaveBeenCalled();
      expect(db.timeEntry.create).not.toHaveBeenCalled();
      expect(db.workSlot.update).not.toHaveBeenCalled();
      expect(timeMetrics.recalculateForWorkOrder).not.toHaveBeenCalled();
    });
  });

  it('does not auto-place a slot of an invoiced work order (T-0051)', async () => {
    const { service, db, capacity } = setup();
    db.workSlot.findFirst.mockResolvedValue({
      id: 's1',
      workOrderId: 'wo-1',
      status: WorkSlotStatus.UNSCHEDULED,
      startAt: null,
      scheduledDate: null,
    });
    db.workOrder = {
      findFirst: jest.fn().mockResolvedValue({
        id: 'wo-1',
        invoicedAt: new Date('2026-12-01T10:00:00Z'),
        status: WorkOrderStatus.DONE,
      }),
    };
    await expect(service.autoPlace('t1', 's1')).rejects.toMatchObject({
      status: 409,
    });
    expect(db.workOrder.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ tenantId: 't1', id: 'wo-1' }),
      }),
    );
    expect(capacity.suggest).not.toHaveBeenCalled();
    expect(db.workSlot.update).not.toHaveBeenCalled();
  });
});

describe('WorkSlotsService · trabajos de cada visita', () => {
  const service = (id: string, overrides: Record<string, unknown> = {}) => ({
    id,
    name: id,
    status: 'DRAFT',
    position: 0,
    estimatedMinutes: 60,
    workedMinutes: 0,
    workSlotId: null,
    createdAt: new Date('2026-11-01T08:00:00Z'),
    labors: [],
    ...overrides,
  });
  const slot = (id: string, overrides: Record<string, unknown> = {}) => ({
    id,
    status: WorkSlotStatus.UNSCHEDULED,
    startAt: null,
    endAt: null,
    durationMinutes: 150,
    waitingReason: null,
    completedAt: null,
    label: 'Reparación',
    mechanicId: null,
    bayId: null,
    requiresBay: false,
    notes: null,
    appointmentId: null,
    workOrderId: 'wo-1',
    ...overrides,
  });

  function withOrder(services: unknown[], slots: unknown[]) {
    const ctx = setup();
    ctx.db.$transaction = jest
      .fn()
      .mockImplementation((cb: (tx: unknown) => unknown) => cb(ctx.db));
    ctx.db.workSlot.delete = jest.fn();
    ctx.db.workOrderService = { updateMany: jest.fn() };
    ctx.db.appointmentJob = { updateMany: jest.fn() };
    ctx.db.workOrder = {
      findFirst: jest.fn().mockResolvedValue({
        id: 'wo-1',
        invoicedAt: null,
        status: WorkOrderStatus.IN_PROGRESS,
        title: 'Revisión',
        estimatedMinutes: 0,
        workedMinutes: 0,
        createdAt: new Date('2026-11-01T08:00:00Z'),
        workOrderServices: services,
        workSlots: slots,
      }),
    };
    return ctx;
  }

  it('takes a job out of the general visit and shortens it', async () => {
    const { service: slots, db } = withOrder(
      [service('aceite'), service('frenos', { estimatedMinutes: 90 })],
      [slot('general'), slot('nueva', { status: WorkSlotStatus.PLANNED })],
    );
    await (slots as any).linkJobs(
      db,
      't1',
      { id: 'nueva', appointmentId: null, workOrderId: 'wo-1' },
      ['frenos'],
    );
    expect(db.workOrderService.updateMany).toHaveBeenCalledWith({
      where: expect.objectContaining({
        workOrderId: 'wo-1',
        id: { in: ['frenos'] },
      }),
      data: { workSlotId: 'nueva' },
    });
    // Le queda el aceite (1 h); el nombre de una visita general de OT se respeta.
    expect(db.workSlot.update).toHaveBeenCalledWith({
      where: { id: 'general' },
      data: { durationMinutes: 60, label: undefined, endAt: null },
    });
    expect(db.workSlot.delete).not.toHaveBeenCalled();
  });

  it('deletes the visit a job leaves when it covered nothing else', async () => {
    const { service: slots, db } = withOrder(
      [
        service('aceite', { workSlotId: 'vieja' }),
        service('frenos', { workSlotId: 'otra' }),
      ],
      [
        slot('vieja', { status: WorkSlotStatus.UNSCHEDULED }),
        slot('otra'),
        slot('nueva', { status: WorkSlotStatus.PLANNED }),
      ],
    );
    await (slots as any).linkJobs(
      db,
      't1',
      { id: 'nueva', appointmentId: null, workOrderId: 'wo-1' },
      ['aceite'],
    );
    expect(db.workSlot.delete).toHaveBeenCalledWith({ where: { id: 'vieja' } });
  });

  it('rejects jobs that belong to another order', async () => {
    const { service: slots, db } = withOrder(
      [service('aceite')],
      [slot('nueva')],
    );
    await expect(
      (slots as any).linkJobs(
        db,
        't1',
        { id: 'nueva', appointmentId: null, workOrderId: 'wo-1' },
        ['de-otra-ot'],
      ),
    ).rejects.toThrow('Algún trabajo no pertenece');
  });

  it('splits a general visit into one visit per job, one after another', async () => {
    const original = slot('general', {
      status: WorkSlotStatus.PLANNED,
      startAt: new Date('2026-11-23T08:00:00Z'),
      endAt: new Date('2026-11-23T10:30:00Z'),
      mechanicId: 'mec-1',
    });
    // Frenos no tiene tiempo: se queda lo que sobra de la visita (2 h 30 − 1 h).
    const { service: slots, db } = withOrder(
      [service('aceite'), service('frenos', { estimatedMinutes: 0 })],
      [original],
    );
    db.workSlot.findFirst.mockResolvedValue(original);
    const result = await slots.split('t1', 'u1', 'general');
    expect(db.workSlot.delete).toHaveBeenCalledWith({
      where: { id: 'general' },
    });
    const created = db.workSlot.create.mock.calls.map(
      ([args]: any[]) => args.data,
    );
    expect(created).toEqual([
      expect.objectContaining({
        label: 'aceite',
        durationMinutes: 60,
        mechanicId: 'mec-1',
        startAt: new Date('2026-11-23T08:00:00Z'),
      }),
      expect.objectContaining({
        label: 'frenos',
        durationMinutes: 90,
        mechanicId: 'mec-1',
        startAt: new Date('2026-11-23T09:00:00Z'),
      }),
    ]);
    expect(db.workOrderService.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: { workSlotId: 'new-frenos' } }),
    );
    expect(result.slots).toHaveLength(2);
  });

  it('does not split a visit with a single job', async () => {
    const original = slot('general', { status: WorkSlotStatus.PLANNED });
    const { service: slots, db } = withOrder([service('aceite')], [original]);
    db.workSlot.findFirst.mockResolvedValue(original);
    await expect(slots.split('t1', 'u1', 'general')).rejects.toThrow(
      'varios trabajos',
    );
  });
});

describe('WorkSlotsService · listBacklog con vehículo temporal (T-0029)', () => {
  const baseWo = {
    id: 'wo-9',
    internalNumber: 'OT-9',
    status: WorkOrderStatus.RECEIVED,
    priority: 'NORMAL',
    promisedAt: null,
    estimatedMinutes: 60,
    workedMinutes: 0,
    customerContactName: null,
    customer: null,
  };

  it('pide marca y modelo temporales (siempre con tenantId) y los usa como etiqueta sin ficha', async () => {
    const { service, db } = setup();
    db.workOrder = {
      findMany: jest.fn().mockResolvedValue([
        {
          ...baseWo,
          vehicle: null,
          vehiclePlateText: '9999ZZZ',
          vehicleBrandText: 'Seat',
          vehicleModelText: 'Ibiza',
        },
        {
          ...baseWo,
          id: 'wo-10',
          vehicle: null,
          vehiclePlateText: '8888YYY',
          vehicleBrandText: null,
          vehicleModelText: null,
        },
        {
          ...baseWo,
          id: 'wo-11',
          vehicle: { plate: '1234BCD', brand: 'Ford', model: 'Focus' },
          vehiclePlateText: null,
          vehicleBrandText: 'Seat',
          vehicleModelText: 'Ibiza',
        },
      ]),
    };
    const out = await service.listBacklog('t1');
    const call = db.workOrder.findMany.mock.calls[0][0];
    expect(call.where).toMatchObject({ tenantId: 't1' });
    expect(call.select).toMatchObject({
      vehicleBrandText: true,
      vehicleModelText: true,
    });
    expect(
      out.unplannedWorkOrders.map((w: any) => [w.id, w.plate, w.vehicleLabel]),
    ).toEqual([
      ['wo-9', '9999ZZZ', 'Seat Ibiza'],
      ['wo-10', '8888YYY', null],
      ['wo-11', '1234BCD', 'Ford Focus'],
    ]);
  });
});
