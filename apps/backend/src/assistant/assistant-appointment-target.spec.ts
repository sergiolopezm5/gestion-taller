import { BadRequestException } from '@nestjs/common';
import { Role } from '@prisma/client';
import { AssistantActionV1 } from './lib/assistant.types';
import { RECEIVED_REASON } from './lib/appointment-target';
import { T, T2, buildHarness } from './testing/harness';

/** Jueves 3-dic-2026, 10:00 en Madrid (UTC+1). */
const NOW = new Date('2026-12-03T09:00:00Z');
const R = { userId: 'user-r', role: Role.RECEPTIONIST };

beforeAll(() => {
  jest.useFakeTimers({
    now: NOW,
    doNotFake: [
      'nextTick',
      'setImmediate',
      'clearImmediate',
      'setInterval',
      'clearInterval',
      'setTimeout',
      'clearTimeout',
      'queueMicrotask',
      'hrtime',
      'performance',
    ],
  });
});
afterAll(() => jest.useRealTimers());

let seq = 0;
/** Cita en hora de Madrid (UTC+1 en diciembre): `day` 2026-12-DD, `hour` local. */
function appt(
  day: number,
  hour: number,
  extra: Record<string, unknown> = {},
  tenantId = T,
) {
  const startAt = new Date(Date.UTC(2026, 11, day, hour - 1, 0));
  return {
    id: `apt-${++seq}`,
    tenantId,
    startAt,
    endAt: new Date(startAt.getTime() + 30 * 60_000),
    status: 'SCHEDULED',
    title: 'Cambio de aceite',
    vehiclePlateText: null,
    workOrderId: null,
    vehicle: null,
    jobs: [],
    slots: [],
    ...extra,
  };
}

const withPlate = (plate: string) => ({ vehicle: { plate } });

function setup() {
  const h = buildHarness({ appointments: true });
  const rows = {
    today11: appt(3, 11, withPlate('1234 BCD'), T),
    today9: appt(3, 9, { vehiclePlateText: '4444 CCC' }),
    fri9: appt(4, 9, { ...withPlate('1234 BCD'), title: 'Frenos' }),
    fri12: appt(4, 12, { vehiclePlateText: '5678-FGH' }),
    cancelled: appt(7, 9, {
      vehiclePlateText: '9999 ZZZ',
      status: 'CANCELLED',
    }),
    noShow: appt(8, 9, { vehiclePlateText: '9999 ZZZ', status: 'NO_SHOW' }),
    completed: appt(4, 15, {
      vehiclePlateText: '7777 AAA',
      status: 'COMPLETED',
    }),
    yesterday: appt(2, 10, withPlate('1234 BCD')),
    other: appt(4, 9, withPlate('1234 BCD'), T2),
    otherOnly: appt(4, 10, withPlate('3333 DDD'), T2),
  };
  h.db.appointments.push(...Object.values(rows));
  const resolve = (
    type:
      | 'RESCHEDULE_APPOINTMENT'
      | 'SET_APPOINTMENT_STATUS'
      | 'ADD_APPOINTMENT_JOBS'
      | 'ASSIGN_APPOINTMENT_MECHANIC',
    input: Record<string, unknown>,
    contextWorkOrderId: string | null = null,
  ) =>
    h.resolver.resolveExistingAppointment(
      T,
      R,
      type,
      { plateHint: null, digitsHint: null, ...input },
      { contextWorkOrderId },
    );
  return { h, rows, resolve };
}

const cancel = (extra: Record<string, unknown>) => ({
  status: 'CANCELLED',
  target: null,
  ...extra,
});

describe('localizar la cita', () => {
  it('una sola por matrícula (texto temporal normalizado a los dos lados) → identificada', async () => {
    const { rows, resolve } = setup();
    const out = await resolve(
      'SET_APPOINTMENT_STATUS',
      cancel({ plateHint: '5678FGH' }),
    );
    expect(out.status).toBe('READY');
    expect(out.doubts).toEqual([]);
    expect(out.resolved.appointmentId).toBe(rows.fri12.id);
    expect(out.resolved.appointment).toMatchObject({
      id: rows.fri12.id,
      status: 'SCHEDULED',
      plate: '5678 FGH',
      title: 'Cambio de aceite',
    });
    expect(out.resolved.newStatus).toBe('CANCELLED');
    expect(out.resolved.previousStatus).toBe('SCHEDULED');
    expect(out.resolved.candidates).toEqual([]);
  });

  it('varias de la misma matrícula → duda MULTIPLE con fecha, hora, matrícula y título; sin las de ayer ni de otro tenant', async () => {
    const { rows, resolve } = setup();
    const out = await resolve(
      'SET_APPOINTMENT_STATUS',
      cancel({ plateHint: '1234BCD' }),
    );
    expect(out.status).toBe('NEEDS_INPUT');
    expect(out.resolved.appointmentId).toBeNull();
    expect(out.doubts).toHaveLength(1);
    const doubt = out.doubts[0];
    expect(doubt).toMatchObject({ field: 'appointmentId', kind: 'MULTIPLE' });
    expect(doubt.options!.map((o) => o.id)).toEqual([
      rows.today11.id,
      rows.fri9.id,
    ]);
    expect(doubt.options![1].label).toBe(
      'Viernes 4 de diciembre, 09:00 · 1234 BCD · Frenos',
    );
    expect(out.resolved.candidates).toHaveLength(2);
  });

  it('matrícula + día (mañana) → una', async () => {
    const { rows, resolve } = setup();
    const out = await resolve(
      'SET_APPOINTMENT_STATUS',
      cancel({
        plateHint: '1234BCD',
        target: { day: { kind: 'TOMORROW' }, time: null },
      }),
    );
    expect(out.status).toBe('READY');
    expect(out.resolved.appointmentId).toBe(rows.fri9.id);
  });

  it('solo día y hora, sin matrícula; «a las 9» acepta las 09:00', async () => {
    const { rows, resolve } = setup();
    const out = await resolve(
      'SET_APPOINTMENT_STATUS',
      cancel({ target: { day: { kind: 'TOMORROW' }, time: '09:00' } }),
    );
    expect(out.resolved.appointmentId).toBe(rows.fri9.id);
    const two = await resolve(
      'SET_APPOINTMENT_STATUS',
      cancel({ target: { day: { kind: 'TOMORROW' }, time: null } }),
    );
    expect(two.doubts[0].kind).toBe('MULTIPLE');
    expect(two.doubts[0].options).toHaveLength(2); // fri9 y fri12 (la COMPLETED no es elegible)
  });

  it('las de hoy anteriores a la hora actual siguen siendo candidatas (no se presentó)', async () => {
    const { rows, resolve } = setup();
    const out = await resolve('SET_APPOINTMENT_STATUS', {
      status: 'NO_SHOW',
      plateHint: '4444CCC',
    });
    expect(out.resolved.appointmentId).toBe(rows.today9.id);
  });

  it('solo dígitos dictados', async () => {
    const { resolve } = setup();
    const out = await resolve(
      'SET_APPOINTMENT_STATUS',
      cancel({ digitsHint: '1234' }),
    );
    expect(out.doubts[0].options).toHaveLength(2);
  });

  it('ninguna → BLOQUEADA con motivo', async () => {
    const { resolve } = setup();
    const out = await resolve(
      'SET_APPOINTMENT_STATUS',
      cancel({ plateHint: '0000ZZZ' }),
    );
    expect(out.status).toBe('BLOCKED');
    expect(out.blockedReason).toBe(
      'No encuentro ninguna cita pendiente de la 0000 ZZZ',
    );
  });

  it('matrícula sin cita pero con citas ese día → las ofrece (nunca elige una)', async () => {
    const { rows, resolve } = setup();
    const out = await resolve(
      'SET_APPOINTMENT_STATUS',
      cancel({
        plateHint: '0000ZZZ',
        target: { day: { kind: 'TOMORROW' }, time: null },
      }),
    );
    expect(out.status).toBe('NEEDS_INPUT');
    expect(out.resolved.appointmentId).toBeNull();
    expect(out.doubts[0].options!.map((o) => o.id)).toEqual([
      rows.fri9.id,
      rows.fri12.id,
    ]);
    expect(out.doubts[0].message).toContain(
      'No encuentro citas de la 0000 ZZZ',
    );
  });

  it('matrícula con citas pero otro día → ofrece las de la matrícula, incluso si es una sola', async () => {
    const { rows, resolve } = setup();
    const out = await resolve(
      'SET_APPOINTMENT_STATUS',
      cancel({
        plateHint: '5678FGH',
        target: { day: { kind: 'DAY_AFTER' }, time: null },
      }),
    );
    // pasado mañana = sábado 5: la 5678 FGH solo tiene el viernes
    expect(out.status).toBe('NEEDS_INPUT');
    expect(out.doubts[0].options!.map((o) => o.id)).toEqual([rows.fri12.id]);
  });

  it('anulada: mover, añadir trabajos y asignar → bloqueadas («reactívala antes»)', async () => {
    const { resolve } = setup();
    for (const type of [
      'RESCHEDULE_APPOINTMENT',
      'ADD_APPOINTMENT_JOBS',
      'ASSIGN_APPOINTMENT_MECHANIC',
    ] as const) {
      const out = await resolve(type, { plateHint: '9999ZZZ' });
      expect(out.status).toBe('BLOCKED');
      expect(out.blockedReason).toBe('La cita está anulada: reactívala antes');
    }
  });

  it('reactivar solo ve las anuladas y las no presentadas; las activas ya lo están', async () => {
    const { rows, resolve } = setup();
    const out = await resolve('SET_APPOINTMENT_STATUS', {
      status: 'SCHEDULED',
      plateHint: '9999ZZZ',
    });
    expect(out.doubts[0]).toMatchObject({ kind: 'MULTIPLE' });
    expect(out.doubts[0].options!.map((o) => o.id)).toEqual([
      rows.cancelled.id,
      rows.noShow.id,
    ]);
    expect(out.doubts[0].options![0].label).toContain('(anulada)');
    expect(out.doubts[0].options![1].label).toContain('(no se presentó)');

    const active = await resolve('SET_APPOINTMENT_STATUS', {
      status: 'SCHEDULED',
      plateHint: '5678FGH',
    });
    expect(active.status).toBe('BLOCKED');
    expect(active.blockedReason).toBe('La cita ya está activa');

    const again = await resolve('SET_APPOINTMENT_STATUS', {
      status: 'NO_SHOW',
      plateHint: '9999ZZZ',
      target: { day: { kind: 'WEEKDAY', weekday: 1 }, time: null },
    });
    expect(again.status).toBe('BLOCKED');
    expect(again.blockedReason).toBe(
      'La cita ya está anulada o marcada como no presentada',
    );
  });

  it('reactivar una sola anulada la identifica', async () => {
    const { rows, resolve } = setup();
    const out = await resolve('SET_APPOINTMENT_STATUS', {
      status: 'SCHEDULED',
      plateHint: '9999ZZZ',
      target: { day: { kind: 'WEEKDAY', weekday: 1 }, time: null },
    });
    expect(out.status).toBe('READY');
    expect(out.resolved.appointmentId).toBe(rows.cancelled.id);
    expect(out.resolved.previousStatus).toBe('CANCELLED');
  });

  it('recibida (COMPLETED) → bloqueada con el motivo de la OT', async () => {
    const { resolve } = setup();
    for (const type of [
      'RESCHEDULE_APPOINTMENT',
      'SET_APPOINTMENT_STATUS',
      'ADD_APPOINTMENT_JOBS',
      'ASSIGN_APPOINTMENT_MECHANIC',
    ] as const) {
      const out = await resolve(type, {
        plateHint: '7777AAA',
        status: 'CANCELLED',
      });
      expect(out.status).toBe('BLOCKED');
      expect(out.blockedReason).toBe(RECEIVED_REASON);
    }
  });

  it('de otro tenant: no aparece, y toda consulta lleva el tenantId', async () => {
    const { h, resolve } = setup();
    const out = await resolve(
      'SET_APPOINTMENT_STATUS',
      cancel({ plateHint: '3333DDD' }),
    );
    expect(out.status).toBe('BLOCKED');
    h.db.expectAllScopedTo(T);
    expect(h.db.wheres.some((w) => w.op === 'appointment.findMany')).toBe(true);
  });

  it('sin matrícula, día ni hora → duda MISSING', async () => {
    const { resolve } = setup();
    const out = await resolve('SET_APPOINTMENT_STATUS', cancel({}));
    expect(out.status).toBe('NEEDS_INPUT');
    expect(out.doubts[0]).toMatchObject({
      field: 'appointmentId',
      kind: 'MISSING',
    });
  });

  it('desde la ficha de una OT prioriza sus citas de continuación', async () => {
    const { h, rows, resolve } = setup();
    h.db.appointments.find((a) => a.id === rows.fri9.id)!.workOrderId = 'wo-1';
    const withPlateHint = await resolve(
      'SET_APPOINTMENT_STATUS',
      cancel({ plateHint: '1234BCD' }),
      'wo-1',
    );
    expect(withPlateHint.status).toBe('READY');
    expect(withPlateHint.resolved.appointmentId).toBe(rows.fri9.id);
    const noHints = await resolve('SET_APPOINTMENT_STATUS', cancel({}), 'wo-1');
    expect(noHints.resolved.appointmentId).toBe(rows.fri9.id);
    const none = await resolve('SET_APPOINTMENT_STATUS', cancel({}), 'wo-9');
    expect(none.status).toBe('BLOCKED');
    expect(none.blockedReason).toBe('Esta orden no tiene citas pendientes');
  });
});

describe('PATCH appointmentId', () => {
  async function multiple() {
    const ctx = setup();
    const first = await ctx.resolve(
      'SET_APPOINTMENT_STATUS',
      cancel({ plateHint: '1234BCD' }),
    );
    const action: AssistantActionV1 = {
      key: 'a1',
      type: 'SET_APPOINTMENT_STATUS',
      status: first.status,
      blockedReason: null,
      input: { plateHint: '1234BCD', digitsHint: null, ...cancel({}) },
      resolved: first.resolved,
      doubts: first.doubts,
      warnings: [],
      result: null,
      error: null,
    };
    const patch = (resolved: Record<string, unknown>, a = action) =>
      ctx.h.resolver.applyCorrection(T, R, null, a, resolved as any);
    return { ...ctx, action, patch };
  }

  it('elegir una candidata la identifica, la marca como elegida y deja CHOICE para cambiarla', async () => {
    const { rows, patch } = await multiple();
    const out = await patch({ appointmentId: rows.fri9.id });
    expect(out.status).toBe('READY');
    expect(out.resolved.appointmentId).toBe(rows.fri9.id);
    expect(out.resolved.appointmentEdited).toBe(true);
    expect(out.doubts).toEqual([
      expect.objectContaining({
        field: 'appointmentId',
        kind: 'CHOICE',
        defaultOptionId: rows.fri9.id,
      }),
    ]);
  });

  it('lo elegido se conserva en el siguiente PATCH sin appointmentId', async () => {
    const { rows, patch, action } = await multiple();
    const chosen = await patch({ appointmentId: rows.fri9.id });
    const again = await patch(
      {},
      { ...action, resolved: chosen.resolved, doubts: chosen.doubts },
    );
    expect(again.resolved.appointmentId).toBe(rows.fri9.id);
  });

  it('una cita de otro tenant → 400', async () => {
    const { rows, patch } = await multiple();
    await expect(patch({ appointmentId: rows.other.id })).rejects.toThrow(
      BadRequestException,
    );
  });

  it('una cita del tenant que no era candidata (otra matrícula, ayer, recibida) → 400', async () => {
    const { rows, patch } = await multiple();
    for (const id of [rows.fri12.id, rows.yesterday.id, rows.completed.id])
      await expect(patch({ appointmentId: id })).rejects.toThrow(
        'no es una de las candidatas',
      );
  });

  it('un id inexistente → 400', async () => {
    const { patch } = await multiple();
    await expect(
      patch({ appointmentId: '00000000-0000-4000-8000-000000000000' }),
    ).rejects.toThrow(BadRequestException);
  });

  it('con la acción bloqueada no hay candidatas: cualquier id → 400', async () => {
    const { h, rows, resolve } = setup();
    const out = await resolve('RESCHEDULE_APPOINTMENT', {
      plateHint: '9999ZZZ',
    });
    const action = {
      key: 'a1',
      type: 'RESCHEDULE_APPOINTMENT',
      status: out.status,
      blockedReason: out.blockedReason,
      input: { plateHint: '9999ZZZ' },
      resolved: out.resolved,
      doubts: [],
      warnings: [],
      result: null,
      error: null,
    } as AssistantActionV1;
    await expect(
      h.resolver.applyCorrection(T, R, null, action, {
        appointmentId: rows.cancelled.id,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('un campo que la acción no admite → 400 y CREATE_APPOINTMENT tampoco admite appointmentId', async () => {
    const { h, action, patch, rows } = await multiple();
    await expect(patch({ startAt: '2026-12-10T10:00:00Z' })).rejects.toThrow(
      BadRequestException,
    );
    const create = {
      ...action,
      type: 'CREATE_APPOINTMENT',
      input: {},
    } as AssistantActionV1;
    await expect(
      h.resolver.applyCorrection(T, R, null, create, {
        appointmentId: rows.fri9.id,
      }),
    ).rejects.toThrow(BadRequestException);
  });
});
