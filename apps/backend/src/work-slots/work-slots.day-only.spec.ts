import { BadRequestException, ConflictException } from '@nestjs/common';
import {
  WorkOrderStatus,
  WorkSlotStatus,
  WorkSlotWaitingReason,
} from '@prisma/client';
import { WorkSlotsService } from './work-slots.service';

const MECHANIC = '3f1c1f0e-8f5e-4d55-9a4f-0d3b0b7a1111';
const BAY = '3f1c1f0e-8f5e-4d55-9a4f-0d3b0b7a2222';
const day = (date: string) => new Date(`${date}T00:00:00.000Z`);

function baseSlot(extra: Record<string, unknown> = {}) {
  return {
    id: 's1',
    label: 'Revisión',
    startAt: null,
    endAt: null,
    scheduledDate: null,
    durationMinutes: 60,
    mechanicId: null,
    bayId: null,
    requiresBay: false,
    status: WorkSlotStatus.PLANNED,
    isPinned: false,
    waitingReason: null,
    notes: null,
    appointmentId: null,
    workOrderId: null,
    mechanic: null,
    bay: null,
    appointment: null,
    workOrder: null,
    workOrderServices: [],
    appointmentJobs: [],
    ...extra,
  };
}

function setup() {
  const db: any = {
    workSlot: {
      updateMany: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
      update: jest.fn(),
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest
        .fn()
        .mockImplementation(({ data }) =>
          Promise.resolve({ id: 'new', ...data }),
        ),
    },
    appointment: { updateMany: jest.fn() },
    tenantSettings: {
      findUnique: jest.fn().mockResolvedValue({
        timeZone: 'Europe/Madrid',
        autoPlanEnabled: false,
      }),
    },
    user: { findFirst: jest.fn().mockResolvedValue({ id: MECHANIC }) },
    bay: { findFirst: jest.fn().mockResolvedValue({ id: BAY }) },
  };
  const capacity = {
    suggest: jest.fn().mockResolvedValue({ suggestions: [] }),
    computeEnd: jest
      .fn()
      .mockImplementation((_t, start: Date, minutes: number) =>
        Promise.resolve(new Date(start.getTime() + minutes * 60_000)),
      ),
    getTimeZone: jest.fn().mockResolvedValue('Europe/Madrid'),
    workingMinutesBetween: jest.fn().mockResolvedValue(60),
    checkPlacements: jest.fn().mockResolvedValue({ items: [] }),
    checkDayOnly: jest.fn().mockResolvedValue({ items: [] }),
  };
  const service = new WorkSlotsService(
    db,
    capacity as any,
    { registerHook: jest.fn() } as any,
    { recalculateForWorkOrder: jest.fn() } as any,
  );
  return { db, capacity, service };
}

describe('WorkSlotsService · visitas de solo día', () => {
  describe('createInTx', () => {
    it('crea la visita PLANNED sin hora, con día y mecánico, sin elevador ni hueco', async () => {
      const { db, capacity, service } = setup();
      await service.createInTx(db, 't1', 'u1', {
        label: 'Revisión',
        durationMinutes: 60,
        scheduledDate: '2026-12-07',
        mechanicId: MECHANIC,
        appointmentId: 'a1',
      });
      expect(db.workSlot.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          tenantId: 't1',
          startAt: null,
          endAt: null,
          bayId: null,
          mechanicId: MECHANIC,
          scheduledDate: day('2026-12-07'),
          status: WorkSlotStatus.PLANNED,
          isPinned: false,
        }),
      });
      expect(capacity.suggest).not.toHaveBeenCalled();
      expect(capacity.computeEnd).not.toHaveBeenCalled();
    });

    it.each([
      ['elevador', { bayId: BAY }],
      ['hora', { startAt: '2026-12-07T09:00:00.000Z' }],
      ['colocación automática', { autoPlace: true }],
    ])('rechaza el día junto con %s (400)', async (_name, extra) => {
      const { db, service } = setup();
      await expect(
        service.createInTx(db, 't1', 'u1', {
          label: 'X',
          durationMinutes: 60,
          scheduledDate: '2026-12-07',
          ...extra,
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(db.workSlot.create).not.toHaveBeenCalled();
    });

    it('con hora sigue guardando scheduledDate nulo', async () => {
      const { db, service } = setup();
      await service.createInTx(db, 't1', 'u1', {
        label: 'X',
        durationMinutes: 60,
        startAt: '2026-12-07T09:00:00.000Z',
      });
      expect(db.workSlot.create.mock.calls[0][0].data).toMatchObject({
        scheduledDate: null,
        status: WorkSlotStatus.PLANNED,
      });
    });
  });

  describe('update', () => {
    it('quitar la hora (scheduledDate) borra startAt, endAt y el elevador', async () => {
      const { db, service } = setup();
      const timed = baseSlot({
        startAt: new Date('2026-12-07T08:00:00Z'),
        endAt: new Date('2026-12-07T09:00:00Z'),
        bayId: BAY,
        isPinned: true,
      });
      db.workSlot.findFirst.mockResolvedValue(timed);
      await service.update('t1', 's1', { scheduledDate: '2026-12-09' });
      expect(db.workSlot.update.mock.calls[0][0].data).toMatchObject({
        startAt: null,
        endAt: null,
        bayId: null,
        scheduledDate: day('2026-12-09'),
        status: WorkSlotStatus.PLANNED,
        isPinned: false,
      });
    });

    it('dar hora (startAt) borra scheduledDate', async () => {
      const { db, service } = setup();
      db.workSlot.findFirst.mockResolvedValue(
        baseSlot({ scheduledDate: day('2026-12-07') }),
      );
      await service.update('t1', 's1', { startAt: '2026-12-07T09:00:00.000Z' });
      expect(db.workSlot.update.mock.calls[0][0].data).toMatchObject({
        startAt: new Date('2026-12-07T09:00:00.000Z'),
        scheduledDate: null,
        status: WorkSlotStatus.PLANNED,
      });
    });

    it('cambiar solo el mecánico conserva el día', async () => {
      const { db, service } = setup();
      db.workSlot.findFirst.mockResolvedValue(
        baseSlot({ scheduledDate: day('2026-12-07') }),
      );
      await service.update('t1', 's1', { mechanicId: MECHANIC });
      expect(db.workSlot.update.mock.calls[0][0].data).toMatchObject({
        mechanicId: MECHANIC,
        startAt: null,
        scheduledDate: day('2026-12-07'),
        status: WorkSlotStatus.PLANNED,
      });
    });

    it('scheduledDate null en una visita de solo día la deja sin fecha', async () => {
      const { db, service } = setup();
      db.workSlot.findFirst.mockResolvedValue(
        baseSlot({ scheduledDate: day('2026-12-07') }),
      );
      await service.update('t1', 's1', { scheduledDate: null });
      expect(db.workSlot.update.mock.calls[0][0].data).toMatchObject({
        scheduledDate: null,
        status: WorkSlotStatus.UNSCHEDULED,
      });
    });

    it('día + hora o día + elevador es un 400', async () => {
      const { db, service } = setup();
      db.workSlot.findFirst.mockResolvedValue(baseSlot());
      await expect(
        service.update('t1', 's1', {
          scheduledDate: '2026-12-07',
          startAt: '2026-12-07T09:00:00.000Z',
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
      await expect(
        service.update('t1', 's1', { scheduledDate: '2026-12-07', bayId: BAY }),
      ).rejects.toBeInstanceOf(BadRequestException);
      db.workSlot.findFirst.mockResolvedValue(
        baseSlot({ scheduledDate: day('2026-12-07') }),
      );
      await expect(
        service.update('t1', 's1', { bayId: BAY }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('una visita en curso no puede quedarse sin hora (409)', async () => {
      const { db, service } = setup();
      db.workSlot.findFirst.mockResolvedValue(
        baseSlot({ status: WorkSlotStatus.IN_PROGRESS, startAt: new Date() }),
      );
      await expect(
        service.update('t1', 's1', { scheduledDate: '2026-12-07' }),
      ).rejects.toBeInstanceOf(ConflictException);
    });
  });

  describe('autoPlace', () => {
    it('busca hueco solo en su día y borra scheduledDate al colocarla', async () => {
      const { db, capacity, service } = setup();
      db.workSlot.findFirst.mockResolvedValue(
        baseSlot({ scheduledDate: day('2026-12-07') }),
      );
      capacity.suggest.mockResolvedValue({
        suggestions: [
          {
            startAt: new Date('2026-12-07T09:00:00Z'),
            endAt: new Date('2026-12-07T10:00:00Z'),
            mechanicId: null,
            bayId: null,
          },
        ],
      });
      await service.autoPlace('t1', 's1');
      expect(capacity.suggest).toHaveBeenCalledWith(
        't1',
        expect.objectContaining({
          fromDate: '2026-12-07',
          horizonDays: 1,
          excludeSlotIds: ['s1'],
        }),
      );
      expect(db.workSlot.update.mock.calls[0][0].data).toMatchObject({
        startAt: new Date('2026-12-07T09:00:00Z'),
        scheduledDate: null,
        status: WorkSlotStatus.PLANNED,
      });
    });

    it('si no cabe ese día responde 409 y no cambia nada', async () => {
      const { db, service } = setup();
      db.workSlot.findFirst.mockResolvedValue(
        baseSlot({ scheduledDate: day('2026-12-07') }),
      );
      await expect(service.autoPlace('t1', 's1')).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(db.workSlot.update).not.toHaveBeenCalled();
    });
  });

  it('unschedule borra también scheduledDate', async () => {
    const { db, service } = setup();
    db.workSlot.findFirst.mockResolvedValue(
      baseSlot({ scheduledDate: day('2026-12-07') }),
    );
    await service.unschedule('t1', 's1');
    expect(db.workSlot.update.mock.calls[0][0].data).toMatchObject({
      startAt: null,
      scheduledDate: null,
      status: WorkSlotStatus.UNSCHEDULED,
    });
  });

  describe('estado de la OT', () => {
    it('en espera de piezas, las de solo día de hoy o futuras pasan a pendientes y las pasadas no', async () => {
      const { db, service } = setup();
      await service.onWorkOrderStatusChange(
        db,
        't1',
        'wo-1',
        WorkOrderStatus.WAITING_PARTS,
        WorkOrderStatus.IN_PROGRESS,
      );
      const call = db.workSlot.updateMany.mock.calls[0][0];
      expect(call.data).toMatchObject({
        status: WorkSlotStatus.UNSCHEDULED,
        scheduledDate: null,
        waitingReason: WorkSlotWaitingReason.PARTS,
      });
      const today = expect.objectContaining({
        startAt: null,
        scheduledDate: { gte: expect.any(Date) },
      });
      expect(call.where.OR).toEqual(expect.arrayContaining([today]));
      // Una de un día pasado no entra: ninguna condición acepta cualquier startAt nulo.
      expect(call.where.OR).not.toContainEqual({ startAt: null });
    });

    it('al cerrar la OT, la de un día pasado pasa a DONE y la de hoy o futura se anula', async () => {
      const { db, service } = setup();
      await service.onWorkOrderStatusChange(
        db,
        't1',
        'wo-1',
        WorkOrderStatus.DONE,
        WorkOrderStatus.IN_PROGRESS,
      );
      const calls = db.workSlot.updateMany.mock.calls.map((c: any[]) => c[0]);
      const cancel = calls.find(
        (c: any) => c.data.status === WorkSlotStatus.CANCELLED,
      );
      const done = calls
        .filter((c: any) => c.data.status === WorkSlotStatus.DONE)
        .pop();
      expect(cancel.where.OR).toContainEqual({
        status: WorkSlotStatus.PLANNED,
        startAt: null,
        scheduledDate: { gte: expect.any(Date) },
      });
      expect(done.where.OR).toContainEqual({
        status: WorkSlotStatus.PLANNED,
        startAt: null,
        scheduledDate: { lt: expect.any(Date) },
      });
    });
  });

  describe('conflictsFor', () => {
    it('comprueba las de solo día con checkDayOnly y las demás con checkPlacements', async () => {
      const { db, capacity, service } = setup();
      db.workSlot.findMany.mockResolvedValue([
        baseSlot({
          id: 'd1',
          scheduledDate: day('2026-12-07'),
          mechanicId: MECHANIC,
        }),
        baseSlot({
          id: 't1',
          startAt: new Date('2026-12-07T08:00:00Z'),
          endAt: new Date('2026-12-07T09:00:00Z'),
        }),
      ]);
      capacity.checkDayOnly.mockResolvedValue({
        items: [
          {
            key: 'd1',
            conflicts: [{ code: 'DAY_OVERLOADED', message: 'Completo' }],
          },
        ],
      });
      capacity.checkPlacements.mockResolvedValue({
        items: [{ key: 't1', conflicts: [] }],
      });
      const map = await service.conflictsFor('t1', ['d1', 't1']);
      expect(capacity.checkDayOnly).toHaveBeenCalledWith('t1', [
        expect.objectContaining({
          key: 'd1',
          date: '2026-12-07',
          mechanicId: MECHANIC,
          durationMinutes: 60,
        }),
      ]);
      expect(capacity.checkPlacements.mock.calls[0][1]).toHaveLength(1);
      expect(map.get('d1')).toEqual([
        { code: 'DAY_OVERLOADED', message: 'Completo' },
      ]);
      expect(map.get('t1')).toEqual([]);
    });
  });
});
