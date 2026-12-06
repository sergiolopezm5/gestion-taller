import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { WorkOrderStatus, WorkSlotStatus } from '@prisma/client';
import { WorkSlotsService } from './work-slots.service';

const MECHANIC = '3f1c1f0e-8f5e-4d55-9a4f-0d3b0b7a1111';
const BAY = '3f1c1f0e-8f5e-4d55-9a4f-0d3b0b7a2222';
const day = (date: string) => new Date(`${date}T00:00:00.000Z`);

function slotRow(extra: Record<string, unknown> = {}) {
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
    startedAt: null,
    appointmentId: 'a1',
    workOrderId: null,
    ...extra,
  };
}

function setup() {
  const db: any = {
    workSlot: {
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn().mockResolvedValue(null),
      update: jest.fn(),
      updateMany: jest.fn(),
      deleteMany: jest.fn(),
      delete: jest.fn(),
      create: jest
        .fn()
        .mockImplementation(({ data }) =>
          Promise.resolve({ id: 'new', endAt: null, ...data }),
        ),
    },
    appointment: { updateMany: jest.fn(), findFirst: jest.fn() },
    appointmentJob: { updateMany: jest.fn() },
    workOrder: { findFirst: jest.fn().mockResolvedValue(null) },
    workOrderService: { findFirst: jest.fn().mockResolvedValue(null) },
    timeEntry: {
      findMany: jest.fn().mockResolvedValue([]),
      updateMany: jest.fn(),
      create: jest.fn(),
    },
    tenantSettings: {
      findUnique: jest.fn().mockResolvedValue({ timeZone: 'Europe/Madrid' }),
    },
    user: { findFirst: jest.fn().mockResolvedValue({ id: MECHANIC }) },
    bay: { findFirst: jest.fn().mockResolvedValue({ id: BAY }) },
    $transaction: jest.fn(),
  };
  db.$transaction.mockImplementation((cb: (tx: unknown) => unknown) => cb(db));
  const capacity = {
    suggest: jest.fn().mockResolvedValue({ suggestions: [] }),
    computeEnd: jest
      .fn()
      .mockImplementation((_t, start: Date, minutes: number) =>
        Promise.resolve(new Date(start.getTime() + minutes * 60_000)),
      ),
    getTimeZone: jest.fn().mockResolvedValue('Europe/Madrid'),
    workingStartFrom: jest
      .fn()
      .mockImplementation((_t, from: Date) => Promise.resolve(from)),
    checkPlacements: jest.fn().mockResolvedValue({ items: [] }),
    checkDayOnly: jest.fn().mockResolvedValue({ items: [] }),
  };
  const metrics = { recalculateForWorkOrder: jest.fn() };
  const service = new WorkSlotsService(
    db,
    capacity as any,
    { registerHook: jest.fn(), changeStatus: jest.fn() } as any,
    metrics as any,
  );
  // Las vistas se prueban aparte: aquí basta con que `get` no consulte nada más.
  jest.spyOn(service, 'get').mockResolvedValue({ id: 's1' } as any);
  jest.spyOn(service, 'conflictsFor').mockResolvedValue(new Map());
  return { db, capacity, service };
}

describe('WorkSlotsService · visitas de solo día (flujos)', () => {
  describe('syncOwnerSlots (PATCH /appointments/:id con slots)', () => {
    const owner = { appointmentId: 'a1' };

    it('quitar la hora: un item con scheduledDate borra hora y elevador de la visita con hora', async () => {
      const { db, service } = setup();
      db.workSlot.findMany.mockResolvedValue([
        slotRow({
          startAt: new Date('2026-12-07T08:00:00Z'),
          endAt: new Date('2026-12-07T09:00:00Z'),
          bayId: BAY,
          isPinned: true,
        }),
      ]);
      await service.syncOwnerSlots(
        db,
        't1',
        owner,
        [
          {
            id: 's1',
            label: 'Revisión',
            durationMinutes: 60,
            scheduledDate: '2026-12-09',
            mechanicId: MECHANIC,
          },
        ],
        { userId: 'u1', requireDated: true },
      );
      expect(db.workSlot.update.mock.calls[0][0].data).toMatchObject({
        startAt: null,
        endAt: null,
        bayId: null,
        mechanicId: MECHANIC,
        scheduledDate: day('2026-12-09'),
        status: WorkSlotStatus.PLANNED,
        isPinned: false,
      });
    });

    it('dar hora: un item con startAt borra el día', async () => {
      const { db, service } = setup();
      db.workSlot.findMany.mockResolvedValue([
        slotRow({ scheduledDate: day('2026-12-07') }),
      ]);
      await service.syncOwnerSlots(
        db,
        't1',
        owner,
        [
          {
            id: 's1',
            label: 'Revisión',
            durationMinutes: 60,
            startAt: '2026-12-07T09:00:00.000Z',
          },
        ],
        { userId: 'u1', requireDated: true },
      );
      expect(db.workSlot.update.mock.calls[0][0].data).toMatchObject({
        startAt: new Date('2026-12-07T09:00:00.000Z'),
        scheduledDate: null,
        status: WorkSlotStatus.PLANNED,
        isPinned: true,
      });
    });

    it('una visita nueva de solo día se crea sin hora ni elevador', async () => {
      const { db, service } = setup();
      await service.syncOwnerSlots(
        db,
        't1',
        owner,
        [{ label: 'Nueva', durationMinutes: 30, scheduledDate: '2026-12-10' }],
        { userId: 'u1', requireDated: true },
      );
      expect(db.workSlot.create.mock.calls[0][0].data).toMatchObject({
        tenantId: 't1',
        startAt: null,
        bayId: null,
        scheduledDate: day('2026-12-10'),
        appointmentId: 'a1',
      });
    });

    it('requireDated acepta una lista cuya única fecha es un día sin hora', async () => {
      const { db, service } = setup();
      db.workSlot.findMany.mockResolvedValue([slotRow()]);
      await expect(
        service.syncOwnerSlots(
          db,
          't1',
          owner,
          [
            {
              id: 's1',
              label: 'Revisión',
              durationMinutes: 60,
              scheduledDate: '2026-12-09',
            },
          ],
          { userId: 'u1', requireDated: true },
        ),
      ).resolves.toEqual(['s1']);
    });

    it('requireDated sigue rechazando una lista sin hora, sin día y sin autoPlace', async () => {
      const { db, service } = setup();
      db.workSlot.findMany.mockResolvedValue([slotRow()]);
      await expect(
        service.syncOwnerSlots(
          db,
          't1',
          owner,
          [{ id: 's1', label: 'Revisión', durationMinutes: 60 }],
          {
            userId: 'u1',
            requireDated: true,
          },
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(db.workSlot.update).not.toHaveBeenCalled();
    });

    it('día + elevador o día + hora en un item es un 400 y no escribe nada', async () => {
      const { db, service } = setup();
      db.workSlot.findMany.mockResolvedValue([slotRow()]);
      for (const extra of [
        { bayId: BAY },
        { startAt: '2026-12-07T09:00:00.000Z' },
        { autoPlace: true },
      ]) {
        await expect(
          service.syncOwnerSlots(
            db,
            't1',
            owner,
            [
              {
                id: 's1',
                label: 'X',
                durationMinutes: 60,
                scheduledDate: '2026-12-07',
                ...extra,
              },
            ],
            { userId: 'u1' },
          ),
        ).rejects.toBeInstanceOf(BadRequestException);
      }
      expect(db.workSlot.update).not.toHaveBeenCalled();
      expect(db.workSlot.create).not.toHaveBeenCalled();
    });

    it('una visita ya empezada no se puede pasar a solo día (409)', async () => {
      const { db, service } = setup();
      db.workSlot.findMany.mockResolvedValue([
        slotRow({
          status: WorkSlotStatus.IN_PROGRESS,
          startAt: new Date('2026-12-07T08:00:00Z'),
          endAt: new Date('2026-12-07T09:00:00Z'),
        }),
      ]);
      await expect(
        service.syncOwnerSlots(
          db,
          't1',
          owner,
          [
            {
              id: 's1',
              label: 'Revisión',
              durationMinutes: 60,
              scheduledDate: '2026-12-09',
            },
          ],
          { userId: 'u1' },
        ),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('aislamiento: el id de una visita de otra cita o tenant no está entre las de la cita (404)', async () => {
      const { db, service } = setup();
      db.workSlot.findMany.mockResolvedValue([slotRow()]);
      await expect(
        service.syncOwnerSlots(
          db,
          't1',
          owner,
          [
            {
              id: 'visita-de-otro-tenant',
              label: 'X',
              durationMinutes: 60,
              scheduledDate: '2026-12-09',
            },
          ],
          { userId: 'u1' },
        ),
      ).rejects.toBeInstanceOf(NotFoundException);
      // La consulta de las visitas existentes va filtrada por tenant.
      expect(db.workSlot.findMany.mock.calls[0][0].where).toMatchObject({
        tenantId: 't1',
        appointmentId: 'a1',
      });
    });

    it('aislamiento: un mecánico de otro tenant en un item sin hora es un 404', async () => {
      const { db, service } = setup();
      db.workSlot.findMany.mockResolvedValue([slotRow()]);
      db.user.findFirst.mockResolvedValue(null);
      await expect(
        service.syncOwnerSlots(
          db,
          't1',
          owner,
          [
            {
              id: 's1',
              label: 'X',
              durationMinutes: 60,
              scheduledDate: '2026-12-09',
              mechanicId: MECHANIC,
            },
          ],
          { userId: 'u1' },
        ),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(db.user.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ tenantId: 't1', id: MECHANIC }),
        }),
      );
      expect(db.workSlot.update).not.toHaveBeenCalled();
    });
  });

  describe('aislamiento entre tenants en las rutas de visita', () => {
    it('PATCH con scheduledDate sobre una visita de otro tenant es 404 y no escribe', async () => {
      const { db, service } = setup();
      db.workSlot.findFirst.mockResolvedValue(null);
      await expect(
        service.update('t1', 'ajena', { scheduledDate: '2026-12-09' }),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(db.workSlot.findFirst.mock.calls[0][0].where).toMatchObject({
        tenantId: 't1',
        id: 'ajena',
      });
      expect(db.workSlot.update).not.toHaveBeenCalled();
    });

    it('PATCH con scheduledDate y un mecánico de otro tenant es 404', async () => {
      const { db, service } = setup();
      db.workSlot.findFirst.mockResolvedValue(slotRow());
      db.user.findFirst.mockResolvedValue(null);
      await expect(
        service.update('t1', 's1', {
          scheduledDate: '2026-12-09',
          mechanicId: MECHANIC,
        }),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(db.workSlot.update).not.toHaveBeenCalled();
    });

    it('auto-place de una visita sin hora de otro tenant es 404 y no busca hueco', async () => {
      const { db, capacity, service } = setup();
      db.workSlot.findFirst.mockResolvedValue(null);
      await expect(service.autoPlace('t1', 'ajena')).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(capacity.suggest).not.toHaveBeenCalled();
      expect(db.workSlot.update).not.toHaveBeenCalled();
    });

    it('unschedule y start de una visita de otro tenant son 404', async () => {
      const { db, service } = setup();
      db.workSlot.findFirst.mockResolvedValue(null);
      await expect(service.unschedule('t1', 'ajena')).rejects.toBeInstanceOf(
        NotFoundException,
      );
      await expect(
        service.startSlot('t1', 'ajena', { userId: 'u1', role: 'MECHANIC' }),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(db.workSlot.update).not.toHaveBeenCalled();
      expect(db.timeEntry.create).not.toHaveBeenCalled();
    });

    it('split de una visita de otro tenant es 404', async () => {
      const { db, service } = setup();
      db.workSlot.findFirst.mockResolvedValue(null);
      await expect(service.split('t1', 'u1', 'ajena')).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(db.workSlot.create).not.toHaveBeenCalled();
    });
  });

  describe('unschedule', () => {
    it('al desplanificar una visita de solo día se recalcula la ventana de su cita', async () => {
      const { db, service } = setup();
      db.workSlot.findFirst.mockResolvedValue(
        slotRow({ scheduledDate: day('2026-12-07') }),
      );
      await service.unschedule('t1', 's1');
      // syncAppointmentWindow consulta las visitas de la cita (con tenant).
      expect(
        db.workSlot.findFirst.mock.calls.some(
          ([arg]: any[]) =>
            arg.where?.appointmentId === 'a1' && arg.where?.tenantId === 't1',
        ),
      ).toBe(true);
    });
  });

  describe('startSlot', () => {
    it('empezar una visita de solo día pone la hora de ahora y borra el día', async () => {
      const { db, service } = setup();
      const slot = slotRow({
        scheduledDate: day('2026-12-07'),
        workOrderId: 'wo-1',
        workOrder: {
          id: 'wo-1',
          status: WorkOrderStatus.IN_PROGRESS,
          invoicedAt: null,
        },
      });
      db.workSlot.findFirst.mockResolvedValue(slot);
      await service.startSlot('t1', 's1', { userId: 'u1', role: 'ADMIN' });
      const data = db.workSlot.update.mock.calls[0][0].data;
      expect(data).toMatchObject({
        status: WorkSlotStatus.IN_PROGRESS,
        scheduledDate: null,
        waitingReason: null,
      });
      expect(data.startAt).toBeInstanceOf(Date);
      expect(data.endAt).toBeInstanceOf(Date);
      expect(data.endAt.getTime() - data.startAt.getTime()).toBe(60 * 60_000);
    });

    it('empezar una visita con hora no toca scheduledDate', async () => {
      const { db, service } = setup();
      db.workSlot.findFirst.mockResolvedValue(
        slotRow({
          startAt: new Date('2026-12-07T08:00:00Z'),
          endAt: new Date('2026-12-07T09:00:00Z'),
          workOrderId: 'wo-1',
          workOrder: {
            id: 'wo-1',
            status: WorkOrderStatus.IN_PROGRESS,
            invoicedAt: null,
          },
        }),
      );
      await service.startSlot('t1', 's1', { userId: 'u1', role: 'ADMIN' });
      expect(db.workSlot.update.mock.calls[0][0].data).not.toHaveProperty(
        'scheduledDate',
      );
    });

    it('un mecánico no puede empezar la visita sin hora asignada a otro (403)', async () => {
      const { db, service } = setup();
      db.workSlot.findFirst.mockResolvedValue(
        slotRow({
          scheduledDate: day('2026-12-07'),
          mechanicId: MECHANIC,
          workOrderId: 'wo-1',
          workOrder: {
            id: 'wo-1',
            status: WorkOrderStatus.IN_PROGRESS,
            invoicedAt: null,
          },
        }),
      );
      await expect(
        service.startSlot('t1', 's1', { userId: 'otro', role: 'MECHANIC' }),
      ).rejects.toMatchObject({
        status: 403,
      });
      expect(db.workSlot.update).not.toHaveBeenCalled();
    });
  });

  describe('split', () => {
    it('cada visita nueva hereda el día y el mecánico, sin hora ni elevador', async () => {
      const { db, capacity, service } = setup();
      const created = new Date('2026-12-01T08:00:00Z');
      db.workSlot.findFirst.mockResolvedValue(
        slotRow({
          scheduledDate: day('2026-12-07'),
          mechanicId: MECHANIC,
          durationMinutes: 90,
        }),
      );
      db.appointment.findFirst.mockResolvedValue({
        id: 'a1',
        title: 'Cita',
        createdAt: created,
        jobs: [
          {
            id: 'j1',
            name: 'Aceite',
            position: 0,
            durationMinutes: 30,
            workSlotId: null,
            createdAt: created,
          },
          {
            id: 'j2',
            name: 'Frenos',
            position: 1,
            durationMinutes: 60,
            workSlotId: null,
            createdAt: created,
          },
        ],
        slots: [
          slotRow({
            scheduledDate: day('2026-12-07'),
            mechanicId: MECHANIC,
            durationMinutes: 90,
          }),
        ],
      });
      db.appointmentJob.updateMany.mockResolvedValue({ count: 1 });
      await service.split('t1', 'u1', 's1');
      expect(db.workSlot.delete).toHaveBeenCalledWith({ where: { id: 's1' } });
      expect(db.workSlot.create).toHaveBeenCalledTimes(2);
      for (const [{ data }] of db.workSlot.create.mock.calls) {
        expect(data).toMatchObject({
          startAt: null,
          endAt: null,
          bayId: null,
          mechanicId: MECHANIC,
          scheduledDate: day('2026-12-07'),
          status: WorkSlotStatus.PLANNED,
        });
      }
      expect(
        db.workSlot.create.mock.calls.map(
          ([{ data }]: any[]) => data.durationMinutes,
        ),
      ).toEqual([30, 60]);
      // Sin hora no se calcula ningún fin.
      expect(capacity.computeEnd).not.toHaveBeenCalled();
      expect(capacity.workingStartFrom).not.toHaveBeenCalled();
    });
  });
});
