import { BadRequestException } from '@nestjs/common';
import { Role } from '@prisma/client';
import {
  BAY_1,
  MECH_JUAN,
  MECH_LUIS,
  T,
  T2,
  buildHarness,
  llmJson,
} from './testing/harness';

/** Jueves 3-dic-2026, 10:00 en Madrid (UTC+1). */
const NOW = new Date('2026-12-03T09:00:00Z');
const R = { userId: 'user-r', role: Role.RECEPTIONIST };
const M = { userId: 'user-m', role: Role.MECHANIC };
const TEXT = 'la cita de la 1234 BCD';
const OTHER_TENANT_MECH = '99999999-9999-4999-8999-999999999999';

const MONDAY_9 = {
  mode: 'EXACT',
  day: { kind: 'WEEKDAY', weekday: 1 },
  time: '09:00',
  partOfDay: 'ANY',
};
const FIRST_FREE = {
  mode: 'FIRST_FREE',
  day: null,
  time: null,
  partOfDay: 'ANY',
};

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

const llm = (action: Record<string, unknown>) =>
  llmJson({ plate: '[MATRICULA_1]', actions: [action], notUnderstood: [] });

const reschedule = (extra: Record<string, unknown> = {}) =>
  llm({
    type: 'RESCHEDULE_APPOINTMENT',
    target: null,
    when: MONDAY_9,
    mechanicHint: null,
    ...extra,
  });
const setStatus = (status: string) =>
  llm({ type: 'SET_APPOINTMENT_STATUS', target: null, status });
const addJobs = (jobs: unknown[]) =>
  llm({ type: 'ADD_APPOINTMENT_JOBS', target: null, jobs });
const assign = (mechanicHint: string) =>
  llm({ type: 'ASSIGN_APPOINTMENT_MECHANIC', target: null, mechanicHint });

const placement =
  (conflicts: { code: string; message: string; info?: boolean }[]) =>
  async (_t: string, items: any[]) => ({
    items: items.map((i) => ({
      key: i.key,
      startAt: i.startAt,
      endAt: new Date(i.startAt.getTime() + i.durationMinutes * 60_000),
      conflicts,
    })),
  });
const BUSY = {
  code: 'MECHANIC_BUSY',
  message: 'Luis ya tiene «Frenos» (09:00–10:00).',
};
const OUTSIDE = {
  code: 'OUTSIDE_HOURS',
  message: 'Fuera del horario de trabajo (18:00–19:00).',
};

const JOB = {
  id: 'job-1',
  name: 'Cambio de aceite',
  description: null,
  durationMinutes: 30,
  position: 0,
  requiresBay: false,
  estimateSource: 'HISTORY',
  estimateConfidence: 'high',
};
const SLOT = {
  id: 'slot-1',
  label: 'Cambio de aceite',
  startAt: new Date('2026-12-04T08:00:00Z'), // viernes 09:00 Madrid
  endAt: new Date('2026-12-04T08:30:00Z'),
  durationMinutes: 30,
  mechanicId: MECH_JUAN,
  bayId: null,
  requiresBay: false,
  status: 'PLANNED',
};

function appointment(extra: Record<string, unknown> = {}) {
  return {
    id: 'apt-x',
    tenantId: T,
    startAt: SLOT.startAt,
    endAt: SLOT.endAt,
    status: 'SCHEDULED',
    title: 'Cambio de aceite',
    vehiclePlateText: null,
    vehicleId: 'veh-1',
    workOrderId: null,
    vehicle: { plate: '1234 BCD' },
    jobs: [{ ...JOB }],
    slots: [{ ...SLOT }],
    ...extra,
  };
}

async function setup(
  completion: string,
  opts: { actor?: typeof R; rows?: Record<string, unknown>[] } = {},
) {
  const h = buildHarness({ appointments: true, completion });
  h.db.appointments.push(...(opts.rows ?? [appointment()]));
  const created = await h.service.create(T, opts.actor ?? R, { text: TEXT });
  return { h, created, action: created.actions[0] };
}

const patch = (
  h: ReturnType<typeof buildHarness>,
  id: string,
  revision: number,
  resolved: Record<string, unknown>,
) =>
  h.service.update(T, R, id, {
    revision,
    actions: [{ key: 'a1', resolved }],
  } as any);

const row = (h: ReturnType<typeof buildHarness>, id = 'apt-x') =>
  h.db.appointments.find((a) => a.id === id)!;

describe('roles y plan', () => {
  it.each([
    ['RESCHEDULE_APPOINTMENT', reschedule()],
    ['SET_APPOINTMENT_STATUS', setStatus('CANCELLED')],
    ['ADD_APPOINTMENT_JOBS', addJobs([{ name: 'frenos', minutes: 30 }])],
    ['ASSIGN_APPOINTMENT_MECHANIC', assign('Luis')],
  ])('%s: MECHANIC bloqueado, R con un toque', async (type, completion) => {
    const blocked = await setup(completion, { actor: M as any });
    expect(blocked.action).toMatchObject({
      type,
      status: 'BLOCKED',
      blockedReason: 'Tu rol no gestiona citas',
    });
    const ok = await setup(completion);
    expect(ok.action.type).toBe(type);
    expect(ok.action.status).not.toBe('BLOCKED');
  });

  it('con applier registrado ya no sale «Disponible próximamente»', async () => {
    const { h } = await setup(setStatus('CANCELLED'));
    const implemented = h.registry.implementedTypes();
    for (const t of [
      'RESCHEDULE_APPOINTMENT',
      'SET_APPOINTMENT_STATUS',
      'ADD_APPOINTMENT_JOBS',
      'ASSIGN_APPOINTMENT_MECHANIC',
    ] as const)
      expect(implemented.has(t)).toBe(true);
  });
});

describe('RESCHEDULE_APPOINTMENT', () => {
  it('hora dictada: hueco con la visita excluida, mecánico y elevador conservados', async () => {
    const { h, action } = await setup(reschedule());
    expect(action.status).toBe('READY');
    expect(action.doubts).toEqual([]);
    expect(action.resolved).toMatchObject({
      appointmentId: 'apt-x',
      slotSource: 'EXACT',
      slot: {
        startAt: '2026-12-07T08:00:00.000Z',
        mechanicId: MECH_JUAN,
        bayId: null,
      },
      visit: { id: 'slot-1', startAt: '2026-12-04T08:00:00.000Z' },
      visitCount: 1,
      durationMinutes: 30,
    });
    expect(h.capacity!.checkPlacements).toHaveBeenCalledWith(
      T,
      [expect.objectContaining({ mechanicId: MECH_JUAN })],
      { excludeSlotIds: ['slot-1'] },
    );
  });

  it('confirmar mueve la visita con WorkSlotsService.update (solo la hora) y es idempotente', async () => {
    const { h, created } = await setup(reschedule());
    const done = await h.service.confirm(T, R, created.id);
    expect(done.status).toBe('APPLIED');
    expect(h.workSlots!.update).toHaveBeenCalledTimes(1);
    const [tenant, slotId, dto] = h.workSlots!.update.mock.calls[0];
    expect(tenant).toBe(T);
    expect(slotId).toBe('slot-1');
    expect({ ...dto }).toEqual({ startAt: '2026-12-07T08:00:00.000Z' });
    expect(done.actions[0].result).toEqual({
      appointmentId: 'apt-x',
      workSlotId: 'slot-1',
      startAt: '2026-12-07T08:00:00.000Z',
    });
    // Con `result` guardado, aplicar otra vez no vuelve a mover.
    const applier = h.registry.get('RESCHEDULE_APPOINTMENT')!;
    await applier.apply(
      { tenantId: T, userId: R.userId, role: R.role, draftId: created.id },
      done.actions[0] as any,
    );
    expect(h.workSlots!.update).toHaveBeenCalledTimes(1);
  });

  it('con otro mecánico dictado, update lleva mecánico', async () => {
    const { h, created, action } = await setup(
      reschedule({ mechanicHint: 'Luis' }),
    );
    expect(action.resolved).toMatchObject({
      mechanicId: MECH_LUIS,
      slot: { mechanicId: MECH_LUIS },
    });
    await h.service.confirm(T, R, created.id);
    expect({ ...h.workSlots!.update.mock.calls[0][2] }).toEqual({
      startAt: '2026-12-07T08:00:00.000Z',
      mechanicId: MECH_LUIS,
    });
  });

  it('primer hueco: duda CHOICE con tres y el primero elegido; suggest excluye la visita', async () => {
    const { h, action } = await setup(reschedule({ when: FIRST_FREE }));
    expect(action.status).toBe('READY');
    expect(action.doubts[0]).toMatchObject({ field: 'slot', kind: 'CHOICE' });
    expect(action.doubts[0].options).toHaveLength(3);
    expect(h.capacity!.suggest).toHaveBeenCalledWith(
      T,
      expect.objectContaining({
        excludeSlotIds: ['slot-1'],
        mechanicId: MECH_JUAN,
      }),
    );
  });

  it('hora fuera de horario: NEEDS_INPUT con tres huecos y sin preselección (D-151)', async () => {
    const h = buildHarness({ appointments: true, completion: reschedule() });
    h.db.appointments.push(appointment());
    h.capacity!.checkPlacements.mockImplementation(placement([OUTSIDE]));
    const created = await h.service.create(T, R, { text: TEXT });
    expect(created.actions[0].status).toBe('NEEDS_INPUT');
    expect(created.actions[0].warnings).toContain(OUTSIDE.message);
    expect(created.actions[0].doubts[0].defaultOptionId).toBeUndefined();
  });

  it('PATCH: «otra hora» bloqueada → 400; elegir un hueco de la lista; cambiar de mecánico recalcula', async () => {
    const { h, created } = await setup(reschedule({ when: FIRST_FREE }));
    const opts = created.actions[0].doubts[0].options!;
    const picked = await patch(h, created.id, created.revision, {
      slotId: opts[1].id,
    });
    expect(picked.actions[0].resolved.slot).toMatchObject({ id: opts[1].id });
    expect(picked.actions[0].doubts[0].defaultOptionId).toBe(opts[1].id);

    h.capacity!.checkPlacements.mockImplementation(placement([OUTSIDE]));
    await expect(
      patch(h, created.id, picked.revision, {
        startAt: '2026-12-08T19:00:00.000Z',
      }),
    ).rejects.toThrow(BadRequestException);
    h.capacity!.checkPlacements.mockImplementation(placement([]));
    await expect(
      patch(h, created.id, picked.revision, {
        mechanicId: OTHER_TENANT_MECH,
      }),
    ).rejects.toThrow('El mecánico indicado no existe');
    // nada se guardó
    const stored = h.db.drafts[0].actions[0];
    expect(stored.resolved.slot.id).toBe(opts[1].id);
  });

  it('cita con varias visitas: solo la principal, con aviso', async () => {
    const second = {
      ...SLOT,
      id: 'slot-2',
      startAt: new Date('2026-12-10T08:00:00Z'),
      endAt: new Date('2026-12-10T08:30:00Z'),
    };
    const { action } = await setup(reschedule(), {
      rows: [appointment({ slots: [second, { ...SLOT }] })],
    });
    expect(action.resolved.visit).toMatchObject({ id: 'slot-1' });
    expect(action.resolved.visitCount).toBe(2);
    expect(action.warnings).toContain(
      'La cita tiene 2 visitas: solo se cambia la principal',
    );
  });

  it('visita empezada: bloqueada', async () => {
    const { action } = await setup(reschedule(), {
      rows: [appointment({ slots: [{ ...SLOT, status: 'IN_PROGRESS' }] })],
    });
    expect(action.status).toBe('BLOCKED');
    expect(action.blockedReason).toContain('ya ha empezado');
  });

  it('cambia el hueco entre medias: FAILED («se ha ocupado») y se vuelve a resolver con refreshSlots', async () => {
    const { h, created } = await setup(reschedule({ when: FIRST_FREE }));
    h.capacity!.checkPlacements.mockImplementation(placement([BUSY]));
    const failed = await h.service.confirm(T, R, created.id);
    expect(failed.actions[0]).toMatchObject({ status: 'FAILED' });
    expect(failed.actions[0].error).toContain('El hueco se ha ocupado');
    expect(h.workSlots!.update).not.toHaveBeenCalled();
    h.capacity!.checkPlacements.mockImplementation(placement([]));
    const again = await patch(h, created.id, failed.revision, {
      refreshSlots: true,
    });
    expect(again.actions[0]).toMatchObject({ status: 'READY', error: null });
    expect((await h.service.confirm(T, R, created.id)).status).toBe('APPLIED');
    expect(h.workSlots!.update).toHaveBeenCalledTimes(1);
  });

  it('otro usuario la movió, la anuló o la recibió: FAILED con el motivo', async () => {
    const moved = await setup(reschedule());
    row(moved.h).startAt = new Date('2026-12-09T08:00:00Z');
    row(moved.h).slots[0].startAt = new Date('2026-12-09T08:00:00Z');
    const f1 = await moved.h.service.confirm(T, R, moved.created.id);
    expect(f1.actions[0].error).toContain('se ha movido');

    const cancelled = await setup(reschedule());
    row(cancelled.h).status = 'CANCELLED';
    const f2 = await cancelled.h.service.confirm(T, R, cancelled.created.id);
    expect(f2.actions[0].error).toContain('está anulada');

    const received = await setup(reschedule());
    row(received.h).status = 'COMPLETED';
    const f3 = await received.h.service.confirm(T, R, received.created.id);
    expect(f3.actions[0].error).toContain('ya se ha recibido');
    for (const x of [moved, cancelled, received])
      expect(x.h.workSlots!.update).not.toHaveBeenCalled();
  });

  it('«Volver a hablar» con la misma pista conserva el hueco elegido; con otra, no', async () => {
    const { h, created } = await setup(reschedule({ when: FIRST_FREE }));
    const opts = created.actions[0].doubts[0].options!;
    const picked = await patch(h, created.id, created.revision, {
      slotId: opts[2].id,
    });
    const same = await h.service.redictate(T, R, created.id, {
      revision: picked.revision,
      text: 'la cita de la 1234 BCD, mejor en el primer hueco',
    } as any);
    expect(same.actions[0].resolved.slot).toMatchObject({ id: opts[2].id });

    h.completeJson.mockResolvedValue(reschedule({ when: MONDAY_9 }));
    const other = await h.service.redictate(T, R, created.id, {
      revision: same.revision,
      text: 'la cita de la 1234 BCD, mejor el lunes a las 9',
    } as any);
    expect(other.actions[0].resolved.slot).toMatchObject({
      startAt: '2026-12-07T08:00:00.000Z',
    });
  });
});

describe('ASSIGN_APPOINTMENT_MECHANIC', () => {
  it('resuelve entre los planificables, comprueba la hora de la visita y la aplica con update', async () => {
    const h = buildHarness({ appointments: true, completion: assign('Luis') });
    h.db.appointments.push(appointment());
    h.capacity!.checkPlacements.mockImplementation(placement([BUSY]));
    const created = await h.service.create(T, R, { text: TEXT });
    const a = created.actions[0];
    expect(a.status).toBe('READY');
    expect(a.resolved).toMatchObject({
      mechanicId: MECH_LUIS,
      mechanicLabel: 'Luis Gómez',
      acceptedConflicts: ['MECHANIC_BUSY'],
    });
    expect(a.warnings).toContain(BUSY.message);
    expect(h.capacity!.checkPlacements).toHaveBeenCalledWith(
      T,
      [expect.objectContaining({ mechanicId: MECH_LUIS })],
      { excludeSlotIds: ['slot-1'] },
    );
    const done = await h.service.confirm(T, R, created.id);
    expect(done.status).toBe('APPLIED');
    expect(h.workSlots!.update).toHaveBeenCalledWith(
      T,
      'slot-1',
      expect.objectContaining({ mechanicId: MECH_LUIS }),
    );
    expect(done.actions[0].result).toEqual({
      appointmentId: 'apt-x',
      workSlotId: 'slot-1',
      mechanicId: MECH_LUIS,
    });
  });

  it('un mecánico que no existe: duda con todos los planificables; el PATCH elige', async () => {
    const { h, created, action } = await setup(assign('Pedro'));
    expect(action.status).toBe('NEEDS_INPUT');
    expect(action.doubts[0]).toMatchObject({
      field: 'mechanicId',
      kind: 'MULTIPLE',
    });
    expect(action.doubts[0].options).toHaveLength(2);
    const chosen = await patch(h, created.id, created.revision, {
      mechanicId: MECH_LUIS,
    });
    expect(chosen.actions[0]).toMatchObject({
      status: 'READY',
      resolved: { mechanicId: MECH_LUIS, mechanicEdited: true },
    });
  });

  it('PATCH: mecánico de otro tenant, null o campo ajeno → 400', async () => {
    const { h, created } = await setup(assign('Luis'));
    for (const resolved of [
      { mechanicId: OTHER_TENANT_MECH },
      { mechanicId: null },
      { slotId: 'x|y|z' },
    ])
      await expect(
        patch(h, created.id, created.revision, resolved),
      ).rejects.toThrow(BadRequestException);
  });

  it('el mecánico se ocupa entre medias: FAILED; si ya la tenía no repite', async () => {
    const { h, created } = await setup(assign('Luis'));
    h.capacity!.checkPlacements.mockImplementation(placement([BUSY]));
    const failed = await h.service.confirm(T, R, created.id);
    expect(failed.actions[0].error).toContain('ya no está libre');
    expect(h.workSlots!.update).not.toHaveBeenCalled();

    h.capacity!.checkPlacements.mockImplementation(placement([]));
    row(h).slots[0].mechanicId = MECH_LUIS; // otro usuario ya lo asignó
    const done = await patch(h, created.id, failed.revision, {
      refreshSlots: true,
    });
    expect(done.actions[0].warnings).toContain(
      'La cita ya la tiene asignada Luis Gómez',
    );
    expect((await h.service.confirm(T, R, created.id)).status).toBe('APPLIED');
    expect(h.workSlots!.update).not.toHaveBeenCalled();
  });

  it('anulada: bloqueada («reactívala antes»)', async () => {
    const { action } = await setup(assign('Luis'), {
      rows: [appointment({ status: 'CANCELLED' })],
    });
    expect(action.status).toBe('BLOCKED');
  });
});

describe('SET_APPOINTMENT_STATUS', () => {
  it.each([
    ['CANCELLED', 'SCHEDULED'],
    ['CANCELLED', 'CONFIRMED'],
    ['NO_SHOW', 'SCHEDULED'],
  ])(
    '%s sobre una %s: un toque, setStatus del tenant',
    async (status, from) => {
      const { h, created, action } = await setup(setStatus(status), {
        rows: [appointment({ status: from })],
      });
      expect(action).toMatchObject({
        status: 'READY',
        doubts: [],
        resolved: { newStatus: status, previousStatus: from },
      });
      const done = await h.service.confirm(T, R, created.id);
      expect(done.status).toBe('APPLIED');
      expect(h.appointments!.setStatus).toHaveBeenCalledWith(
        T,
        'apt-x',
        status,
      );
      expect(done.actions[0].result).toEqual({
        appointmentId: 'apt-x',
        status,
      });
    },
  );

  it('reactivar con la hora ya pasada o con choque: aviso, no bloqueo, y se sugiere mover', async () => {
    const past = new Date('2026-12-03T08:00:00Z'); // hoy 09:00 Madrid, ya pasada
    const rows = [
      appointment({
        status: 'CANCELLED',
        startAt: past,
        slots: [{ ...SLOT, status: 'CANCELLED', startAt: past }],
      }),
    ];
    const h = buildHarness({
      appointments: true,
      completion: setStatus('SCHEDULED'),
    });
    h.db.appointments.push(...rows);
    h.capacity!.checkPlacements.mockImplementation(placement([BUSY]));
    const created = await h.service.create(T, R, { text: TEXT });
    const a = created.actions[0];
    expect(a.status).toBe('READY');
    expect(a.warnings).toEqual(
      expect.arrayContaining([
        BUSY.message,
        'La hora de la cita ya ha pasado',
        'Se reactiva igualmente: puedes moverla a otra hora después',
      ]),
    );
    const done = await h.service.confirm(T, R, created.id);
    expect(done.status).toBe('APPLIED');
    expect(h.appointments!.setStatus).toHaveBeenCalledWith(
      T,
      'apt-x',
      'SCHEDULED',
    );
  });

  it('reactivar sin conflicto no avisa de nada', async () => {
    const { action } = await setup(setStatus('SCHEDULED'), {
      rows: [
        appointment({
          status: 'CANCELLED',
          slots: [{ ...SLOT, status: 'CANCELLED' }],
        }),
      ],
    });
    expect(action.warnings).toEqual([]);
  });

  it('otro usuario la recibió: FAILED; si ya estaba anulada no repite', async () => {
    const a = await setup(setStatus('CANCELLED'));
    row(a.h).status = 'COMPLETED';
    const failed = await a.h.service.confirm(T, R, a.created.id);
    expect(failed.actions[0].error).toContain('ya se ha recibido');
    expect(a.h.appointments!.setStatus).not.toHaveBeenCalled();

    const b = await setup(setStatus('CANCELLED'));
    row(b.h).status = 'CANCELLED';
    const done = await b.h.service.confirm(T, R, b.created.id);
    expect(done.status).toBe('APPLIED');
    expect(b.h.appointments!.setStatus).not.toHaveBeenCalled();
  });

  it('cambió de estado a otro distinto entre medias: FAILED con el motivo', async () => {
    const { h, created } = await setup(setStatus('CANCELLED'));
    row(h).status = 'CONFIRMED';
    const failed = await h.service.confirm(T, R, created.id);
    expect(failed.actions[0].error).toContain('ha cambiado de estado');
  });

  it('un error de la agenda al aplicar queda como motivo y no se pierde la cita', async () => {
    const { h, created } = await setup(setStatus('CANCELLED'));
    h.appointments!.setStatus.mockRejectedValueOnce(
      new BadRequestException('La cita ya no se puede anular'),
    );
    const failed = await h.service.confirm(T, R, created.id);
    expect(failed.actions[0]).toMatchObject({
      status: 'FAILED',
      error: 'La cita ya no se puede anular',
    });
    const retry = await h.service.confirm(T, R, created.id);
    expect(retry.status).toBe('APPLIED');
    expect(h.appointments!.setStatus).toHaveBeenCalledTimes(2);
  });
});

describe('ADD_APPOINTMENT_JOBS', () => {
  const NEW = [{ name: 'revisar frenos', minutes: 45 }];

  it('minutos dictados: update solo con jobs (existentes intactos con id + nuevos), sin slots, con aviso', async () => {
    const { h, created, action } = await setup(addJobs(NEW));
    expect(action.status).toBe('READY');
    expect(action.resolved).toMatchObject({
      durationMinutes: 45,
      existingJobIds: ['job-1'],
      jobs: [{ name: 'revisar frenos', minutes: 45, source: 'DICTATED' }],
    });
    expect(action.warnings).toContain(
      'La visita sigue durando 30 min; amplíala en la agenda si hace falta',
    );
    const done = await h.service.confirm(T, R, created.id);
    expect(done.status).toBe('APPLIED');
    const [tenant, id, dto, userId] = h.appointments!.update.mock.calls[0];
    expect([tenant, id, userId]).toEqual([T, 'apt-x', R.userId]);
    expect(Object.keys(dto)).toEqual(['jobs']);
    expect(dto.jobs).toHaveLength(2);
    expect({ ...dto.jobs[0] }).toEqual({
      id: 'job-1',
      name: 'Cambio de aceite',
      description: null,
      durationMinutes: 30,
      position: 0,
      requiresBay: false,
      estimateSource: 'HISTORY',
      estimateConfidence: 'high',
    });
    expect({ ...dto.jobs[1] }).toMatchObject({
      name: 'revisar frenos',
      durationMinutes: 45,
      position: 1,
      estimateSource: 'MANUAL',
    });
    expect(dto.jobs[1].id).toBeUndefined();
    expect(done.actions[0].result).toEqual({
      appointmentId: 'apt-x',
      addedJobs: 1,
      jobCount: 2,
    });
  });

  it('sin minutos usa el estimador (con estimateId) y lo manda al aplicar', async () => {
    const { h, created, action } = await setup(
      addJobs([{ name: 'revisar frenos' }]),
    );
    expect(action.status).toBe('READY');
    expect(action.resolved.jobs).toEqual([
      expect.objectContaining({
        minutes: 30,
        source: 'HISTORY',
        estimateId: 'est-j0',
      }),
    ]);
    await h.service.confirm(T, R, created.id);
    expect(h.appointments!.update.mock.calls[0][2].jobs[1]).toMatchObject({
      estimateSource: 'HISTORY',
      estimateId: 'est-j0',
    });
  });

  it('sin minutos y sin estimación: 60 min por defecto con aviso; el PATCH con jobs lo cambia', async () => {
    const h = buildHarness({
      appointments: true,
      completion: addJobs([{ name: 'revisar frenos' }]),
    });
    h.db.appointments.push(appointment());
    h.estimations!.estimate.mockResolvedValue({
      jobs: [{ key: 'j0', name: 'x', suggestion: null }],
    });
    const created = await h.service.create(T, R, { text: TEXT });
    expect(created.actions[0].status).toBe('READY');
    expect(created.actions[0].doubts).toEqual([]);
    expect(created.actions[0].resolved.jobs[0]).toMatchObject({
      minutes: 60,
      source: 'DEFAULT',
    });
    expect(created.actions[0].warnings).toContain(
      'Tiempo por defecto (1 h): la estimación no estaba disponible. Puedes cambiarlo',
    );
    const fixed = await patch(h, created.id, created.revision, {
      jobs: [{ name: 'revisar frenos', estimatedMinutes: 20 }],
    });
    expect(fixed.actions[0]).toMatchObject({
      status: 'READY',
      resolved: { jobsEdited: true, durationMinutes: 20 },
    });
  });

  it('anulada o recibida: bloqueada', async () => {
    for (const status of ['CANCELLED', 'COMPLETED']) {
      const { action } = await setup(addJobs(NEW), {
        rows: [appointment({ status })],
      });
      expect(action.status).toBe('BLOCKED');
    }
  });

  it('un reintento no duplica: si ya están los nuevos al final, no vuelve a llamar a update', async () => {
    const { h, created } = await setup(addJobs(NEW));
    // Se aplicó pero se perdió la respuesta: la cita ya tiene el trabajo nuevo.
    row(h).jobs.push({
      ...JOB,
      id: 'job-2',
      name: 'revisar frenos',
      position: 1,
    });
    const done = await h.service.confirm(T, R, created.id);
    expect(done.status).toBe('APPLIED');
    expect(h.appointments!.update).not.toHaveBeenCalled();
    expect(done.actions[0].result).toMatchObject({ addedJobs: 1 });
  });

  it('los trabajos cambiaron entre medias: FAILED y no se toca nada', async () => {
    const { h, created } = await setup(addJobs(NEW));
    row(h).jobs.push({ ...JOB, id: 'job-9', name: 'otro', position: 1 });
    const failed = await h.service.confirm(T, R, created.id);
    expect(failed.actions[0].error).toContain(
      'Los trabajos de la cita han cambiado',
    );
    expect(h.appointments!.update).not.toHaveBeenCalled();
  });

  it('cambia la cita entre medias (movida o recibida): FAILED', async () => {
    const { h, created } = await setup(addJobs(NEW));
    row(h).startAt = new Date('2026-12-09T08:00:00Z');
    const failed = await h.service.confirm(T, R, created.id);
    expect(failed.actions[0].error).toContain('se ha movido');
  });
});

describe('PATCH appointmentId en las acciones nuevas', () => {
  const rows = () => [
    appointment(),
    appointment({
      id: 'apt-y',
      startAt: new Date('2026-12-08T08:00:00Z'),
      slots: [
        { ...SLOT, id: 'slot-y', startAt: new Date('2026-12-08T08:00:00Z') },
      ],
    }),
    appointment({ id: 'apt-z', tenantId: T2 }),
  ];

  it('dos citas: duda; elegir una resuelve la acción; una de otro tenant → 400 sin guardar', async () => {
    const { h, created, action } = await setup(reschedule(), { rows: rows() });
    expect(action.status).toBe('NEEDS_INPUT');
    expect(action.doubts[0]).toMatchObject({ field: 'appointmentId' });
    expect(action.resolved.slot).toBeUndefined();
    await expect(
      patch(h, created.id, created.revision, { appointmentId: 'apt-z' }),
    ).rejects.toThrow(BadRequestException);
    expect(h.db.drafts[0].revision).toBe(created.revision);
    const picked = await patch(h, created.id, created.revision, {
      appointmentId: 'apt-y',
    });
    expect(picked.actions[0]).toMatchObject({
      status: 'READY',
      resolved: {
        appointmentId: 'apt-y',
        visit: { id: 'slot-y' },
        slot: { startAt: '2026-12-07T08:00:00.000Z' },
      },
    });
  });

  it('cambiar de cita descarta el hueco o el mecánico ya resueltos', async () => {
    const { h, created } = await setup(reschedule({ when: FIRST_FREE }), {
      rows: rows().slice(0, 2),
    });
    const x = await patch(h, created.id, created.revision, {
      appointmentId: 'apt-x',
    });
    const opts = x.actions[0].doubts.find(
      (d: any) => d.field === 'slot',
    )!.options!;
    const chosen = await patch(h, created.id, x.revision, {
      slotId: opts[2].id,
    });
    expect((chosen.actions[0].resolved.slot as any).id).toBe(opts[2].id);
    const y = await patch(h, created.id, chosen.revision, {
      appointmentId: 'apt-y',
    });
    expect(y.actions[0].resolved.appointmentId).toBe('apt-y');
    expect((y.actions[0].resolved.slot as any).id).toBe(opts[0].id);
  });
});

describe('PATCH newStatus (SET_APPOINTMENT_STATUS)', () => {
  it('cambia el estado pedido y se aplica con el corregido', async () => {
    const { h, created } = await setup(setStatus('CANCELLED'));
    const out = await patch(h, created.id, created.revision, {
      newStatus: 'NO_SHOW',
    });
    expect(out.actions[0]).toMatchObject({
      status: 'READY',
      resolved: { newStatus: 'NO_SHOW', statusEdited: true },
    });
    // Un PATCH posterior de otra cosa conserva lo corregido.
    const again = await patch(h, created.id, out.revision, {
      refreshSlots: true,
    });
    expect(again.actions[0].resolved.newStatus).toBe('NO_SHOW');
    await h.service.confirm(T, R, created.id);
    expect(h.appointments!.setStatus).toHaveBeenCalledWith(
      T,
      'apt-x',
      'NO_SHOW',
    );
  });

  it('un estado fuera de CANCELLED, NO_SHOW y SCHEDULED → 400 (servicio y DTO)', async () => {
    const { h, created } = await setup(setStatus('CANCELLED'));
    for (const bad of ['COMPLETED', 'CONFIRMED', 'DELETE'])
      await expect(
        patch(h, created.id, created.revision, { newStatus: bad }),
      ).rejects.toThrow(BadRequestException);
    expect(h.db.drafts[0].revision).toBe(created.revision);

    const { plainToInstance } = await import('class-transformer');
    const { validate } = await import('class-validator');
    const { ResolvedPatchDto } = await import('./dto/assistant.dto');
    for (const [value, errors] of [
      ['CANCELLED', 0],
      ['NO_SHOW', 0],
      ['SCHEDULED', 0],
      ['COMPLETED', 1],
      ['DELETE', 1],
    ] as const)
      expect(
        (
          await validate(
            plainToInstance(ResolvedPatchDto, { newStatus: value }),
          )
        ).length,
      ).toBe(errors);
  });

  it('anular ↔ reactivar recalcula las candidatas: la cita elegida deja de valer si ya no es elegible', async () => {
    const active = appointment({ id: 'apt-a' });
    const cancelled = appointment({
      id: 'apt-c',
      status: 'CANCELLED',
      startAt: new Date('2026-12-08T08:00:00Z'),
      slots: [],
    });
    const { h, created, action } = await setup(setStatus('CANCELLED'), {
      rows: [active, cancelled],
    });
    expect(action.resolved.appointmentId).toBe('apt-a');
    const flipped = await patch(h, created.id, created.revision, {
      newStatus: 'SCHEDULED',
    });
    expect(flipped.actions[0]).toMatchObject({
      status: 'READY',
      resolved: { appointmentId: 'apt-c', previousStatus: 'CANCELLED' },
    });

    // Con la cita elegida a mano entre dos activas, pasar a «reactivar» la descarta.
    const two = await setup(setStatus('CANCELLED'), {
      rows: [
        appointment({ id: 'apt-a' }),
        appointment({
          id: 'apt-b',
          startAt: new Date('2026-12-09T08:00:00Z'),
        }),
      ],
    });
    expect(two.action.status).toBe('NEEDS_INPUT');
    const chosen = await patch(two.h, two.created.id, two.created.revision, {
      appointmentId: 'apt-b',
    });
    expect(chosen.actions[0].resolved.appointmentId).toBe('apt-b');
    const switched = await patch(two.h, two.created.id, chosen.revision, {
      newStatus: 'SCHEDULED',
    });
    expect(switched.actions[0]).toMatchObject({
      status: 'BLOCKED',
      blockedReason: 'La cita ya está activa',
    });
  });
});

// ------------------------------------------------------------------ T-0032: citas sin hora

const DAY_START = new Date('2026-12-03T23:00:00Z'); // 00:00 locales del viernes 4-dic
const DAY_SLOT = {
  ...SLOT,
  startAt: null,
  endAt: null,
  scheduledDate: new Date('2026-12-04T00:00:00Z'),
};
const dayOnlyAppointment = (extra: Record<string, unknown> = {}) =>
  appointment({
    startAt: DAY_START,
    endAt: new Date(DAY_START.getTime() + 30 * 60_000),
    scheduledDate: new Date('2026-12-04T00:00:00Z'),
    slots: [{ ...DAY_SLOT }],
    ...extra,
  });
const FRIDAY = {
  mode: 'ON_DAY',
  day: { kind: 'WEEKDAY', weekday: 5 },
  time: null,
  partOfDay: 'ANY',
};
const MONDAY = {
  mode: 'ON_DAY',
  day: { kind: 'WEEKDAY', weekday: 1 },
  time: null,
  partOfDay: 'ANY',
};
const AT_10 = { mode: 'EXACT', day: null, time: '10:00', partOfDay: 'ANY' };
const CLOSED = {
  code: 'SHOP_CLOSED',
  message: 'El taller está cerrado ese día.',
};
const OVERLOADED = {
  code: 'DAY_OVERLOADED',
  message: 'Ese día está completo.',
};
const ABSENT = { code: 'MECHANIC_ABSENT', message: 'Juan no trabaja ese día.' };
const dayPlacement =
  (conflicts: { code: string; message: string }[]) =>
  async (_t: string, items: any[]) => ({
    items: items.map((i) => ({ key: i.key, conflicts })),
  });
const day = (rows: Record<string, unknown>[] = [dayOnlyAppointment()]) => ({
  rows,
});

describe('RESCHEDULE_APPOINTMENT con citas de día sin hora', () => {
  it('«pásala a las 10» a una cita sin hora: a las 10 de su día (D-213), con la visita excluida', async () => {
    const { h, created, action } = await setup(
      reschedule({ when: AT_10 }),
      day(),
    );
    expect(action.status).toBe('READY');
    expect(action.resolved).toMatchObject({
      slotSource: 'EXACT',
      slot: { startAt: '2026-12-04T09:00:00.000Z', mechanicId: MECH_JUAN },
      visit: { id: 'slot-1', startAt: null, scheduledDate: '2026-12-04' },
      appointment: { scheduledDate: '2026-12-04' },
    });
    expect(action.resolved.appointment).toMatchObject({
      label: 'Viernes 4 de diciembre · sin hora · 1234 BCD · Cambio de aceite',
    });
    expect(h.capacity!.checkPlacements).toHaveBeenCalledWith(
      T,
      [expect.objectContaining({ startAt: new Date('2026-12-04T09:00:00Z') })],
      { excludeSlotIds: ['slot-1'] },
    );
    const done = await h.service.confirm(T, R, created.id);
    expect(done.status).toBe('APPLIED');
    // Dar hora = startAt; el servicio de visitas borra `scheduledDate`.
    expect({ ...h.workSlots!.update.mock.calls[0][2] }).toEqual({
      startAt: '2026-12-04T09:00:00.000Z',
    });
    expect(done.actions[0].result).toEqual({
      appointmentId: 'apt-x',
      workSlotId: 'slot-1',
      startAt: '2026-12-04T09:00:00.000Z',
    });
  });

  it('con una cita con hora, «a las 10» sin día sigue siendo hoy (sin cambios)', async () => {
    const { action } = await setup(
      reschedule({ when: { ...AT_10, time: '15:00' } }),
    );
    expect(action.resolved.slot).toMatchObject({
      startAt: '2026-12-03T14:00:00.000Z',
    });
  });

  it('«pásala al lunes» a una cita sin hora: sin hora ese día, con la lista de huecos', async () => {
    const { h, created, action } = await setup(
      reschedule({ when: MONDAY }),
      day(),
    );
    expect(action.status).toBe('READY');
    expect(action.resolved).toMatchObject({
      slotSource: 'SUGGESTED',
      slot: {
        id: `2026-12-07|${MECH_JUAN}|`,
        startAt: null,
        scheduledDate: '2026-12-07',
        mechanicId: MECH_JUAN,
        label: 'lunes 7 de diciembre · sin hora · Juan Pérez',
      },
    });
    expect(action.doubts[0]).toMatchObject({
      kind: 'CHOICE',
      defaultOptionId: `2026-12-07|${MECH_JUAN}|`,
    });
    expect(action.doubts[0].options).toHaveLength(4);
    expect(h.capacity!.checkDayOnly).toHaveBeenCalledWith(T, [
      expect.objectContaining({ slotId: 'slot-1', date: '2026-12-07' }),
    ]);
    const done = await h.service.confirm(T, R, created.id);
    expect({ ...h.workSlots!.update.mock.calls[0][2] }).toEqual({
      scheduledDate: '2026-12-07',
    });
    expect(done.actions[0].result).toEqual({
      appointmentId: 'apt-x',
      workSlotId: 'slot-1',
      startAt: null,
      scheduledDate: '2026-12-07',
    });
  });

  it('«pásala al viernes» cuando ya está ese día sin hora: aviso y es idempotente', async () => {
    const { h, created, action } = await setup(
      reschedule({ when: FRIDAY }),
      day(),
    );
    expect(action.warnings).toContain('La cita ya está ese día sin hora');
    await h.service.confirm(T, R, created.id);
    expect(h.workSlots!.update).not.toHaveBeenCalled();
  });

  it('día cerrado: aviso y huecos desde ese día, sin elegir ninguno', async () => {
    const h = buildHarness({
      appointments: true,
      completion: reschedule({ when: MONDAY }),
    });
    h.db.appointments.push(dayOnlyAppointment());
    h.capacity!.checkDayOnly.mockImplementation(dayPlacement([CLOSED]));
    const created = await h.service.create(T, R, { text: TEXT });
    const a = created.actions[0];
    expect(a.status).toBe('NEEDS_INPUT');
    expect(a.warnings).toContain(CLOSED.message);
    expect(a.resolved.slot).toBeNull();
    expect(a.doubts[0]).toMatchObject({ kind: 'MULTIPLE' });
  });

  it('día completo o mecánico ausente: avisos aceptados', async () => {
    const h = buildHarness({
      appointments: true,
      completion: reschedule({ when: MONDAY }),
    });
    h.db.appointments.push(dayOnlyAppointment());
    h.capacity!.checkDayOnly.mockImplementation(
      dayPlacement([OVERLOADED, ABSENT]),
    );
    const created = await h.service.create(T, R, { text: TEXT });
    expect(created.actions[0].status).toBe('READY');
    expect(created.actions[0].resolved.acceptedConflicts).toEqual([
      'DAY_OVERLOADED',
      'MECHANIC_ABSENT',
    ]);
    expect((await h.service.confirm(T, R, created.id)).status).toBe('APPLIED');
  });

  it('«pásala al lunes» a una cita con hora: mantiene su hora local (D-212), también la 1-11 y la de tarde', async () => {
    // 09:00 local (08:00Z) del viernes → lunes 09:00
    const morning = await setup(reschedule({ when: MONDAY }));
    expect(morning.action.status).toBe('READY');
    expect(morning.action.doubts).toEqual([]);
    expect(morning.action.resolved).toMatchObject({
      slotSource: 'EXACT',
      slot: { startAt: '2026-12-07T08:00:00.000Z' },
    });
    expect(morning.h.capacity!.checkDayOnly).not.toHaveBeenCalled();
    // 16:00 local (15:00Z) → lunes 16:00, sin preguntar mañana o tarde
    const late = new Date('2026-12-04T15:00:00Z');
    const afternoon = await setup(reschedule({ when: MONDAY }), {
      rows: [
        appointment({
          startAt: late,
          slots: [{ ...SLOT, startAt: late, endAt: late }],
        }),
      ],
    });
    expect(afternoon.action.doubts).toEqual([]);
    expect(afternoon.action.resolved.slot).toMatchObject({
      startAt: '2026-12-07T15:00:00.000Z',
    });
    // 03:00 local: la hora 1-11 no cae en la ambigüedad mañana/tarde
    const early = new Date('2026-12-04T02:00:00Z');
    const night = await setup(reschedule({ when: MONDAY }), {
      rows: [
        appointment({
          startAt: early,
          slots: [{ ...SLOT, startAt: early, endAt: early }],
        }),
      ],
    });
    expect(night.action.resolved.slot).toMatchObject({
      startAt: '2026-12-07T02:00:00.000Z',
    });
  });

  it('D-212 con el día cerrado a esa hora: bloquea como una hora dictada y ofrece huecos', async () => {
    const h = buildHarness({
      appointments: true,
      completion: reschedule({ when: MONDAY }),
    });
    h.db.appointments.push(appointment());
    h.capacity!.checkPlacements.mockImplementation(placement([OUTSIDE]));
    const created = await h.service.create(T, R, { text: TEXT });
    expect(created.actions[0].status).toBe('NEEDS_INPUT');
    expect(created.actions[0].doubts[0].options).toHaveLength(3);
  });

  it('con hora + «el lunes por la mañana», «la semana que viene» o «primer hueco»: huecos como siempre', async () => {
    for (const when of [
      { ...MONDAY, partOfDay: 'AM' },
      { ...MONDAY, day: { kind: 'NEXT_WEEK' } },
      FIRST_FREE,
    ]) {
      const { h, action } = await setup(reschedule({ when }));
      expect(action.doubts[0]).toMatchObject({ kind: 'CHOICE' });
      expect(h.capacity!.checkDayOnly).not.toHaveBeenCalled();
    }
  });

  it('PATCH scheduledDate: una cita con hora pasa a sin hora ese día; el elevador no viaja', async () => {
    const withBay = new Date('2026-12-04T08:00:00Z');
    const { h, created } = await setup(reschedule(), {
      rows: [
        appointment({
          slots: [{ ...SLOT, bayId: BAY_1, startAt: withBay }],
        }),
      ],
    });
    const out = await patch(h, created.id, created.revision, {
      scheduledDate: '2026-12-09',
    });
    expect(out.actions[0].resolved).toMatchObject({
      slotSource: 'CUSTOM',
      slot: { startAt: null, scheduledDate: '2026-12-09', bayId: null },
    });
    await h.service.confirm(T, R, created.id);
    expect({ ...h.workSlots!.update.mock.calls[0][2] }).toEqual({
      scheduledDate: '2026-12-09',
    });
  });

  it('PATCH slotId: de sin hora a un hueco del día y de vuelta', async () => {
    const { h, created } = await setup(reschedule({ when: MONDAY }), day());
    const options = created.actions[0].doubts[0].options!;
    const timed = await patch(h, created.id, created.revision, {
      slotId: options[1].id,
    });
    expect(timed.actions[0].resolved.slot).toMatchObject({ id: options[1].id });
    const back = await patch(h, created.id, timed.revision, {
      slotId: options[0].id,
    });
    expect(back.actions[0].resolved.slot).toMatchObject({
      id: options[0].id,
      startAt: null,
    });
    await patch(h, created.id, back.revision, { slotId: options[1].id });
    await h.service.confirm(T, R, created.id);
    expect({ ...h.workSlots!.update.mock.calls[0][2] }).toEqual({
      startAt: expect.any(String),
    });
  });

  it('PATCH: scheduledDate con slotId o startAt, o con el id de un mecánico de otro taller → 400', async () => {
    const { h, created } = await setup(reschedule({ when: MONDAY }), day());
    for (const body of [
      { scheduledDate: '2026-12-09', slotId: '2026-12-09||' },
      { scheduledDate: '2026-12-09', startAt: '2026-12-09T09:00:00.000Z' },
      { slotId: `2026-12-09|${OTHER_TENANT_MECH}|` },
      { slotId: `2026-12-09|${MECH_JUAN}|${BAY_1}` },
      { scheduledDate: '2026-12-01' },
    ])
      await expect(
        patch(h, created.id, created.revision, body),
      ).rejects.toThrow(BadRequestException);
  });

  it('confirmar: día cerrado o aviso nuevo → FAILED sin tocar la visita', async () => {
    const closed = await setup(reschedule({ when: MONDAY }), day());
    closed.h.capacity!.checkDayOnly.mockImplementation(dayPlacement([CLOSED]));
    const f1 = await closed.h.service.confirm(T, R, closed.created.id);
    expect(f1.actions[0].error).toContain('El día ya no es posible');
    const busy = await setup(reschedule({ when: MONDAY }), day());
    busy.h.capacity!.checkDayOnly.mockImplementation(
      dayPlacement([OVERLOADED]),
    );
    const f2 = await busy.h.service.confirm(T, R, busy.created.id);
    expect(f2.actions[0].error).toContain('El día se ha ocupado');
    expect(closed.h.workSlots!.update).not.toHaveBeenCalled();
    expect(busy.h.workSlots!.update).not.toHaveBeenCalled();
  });

  it('otro usuario movió la visita sin hora de día: FAILED («se ha movido»)', async () => {
    const { h, created } = await setup(reschedule({ when: MONDAY }), day());
    row(h).slots[0].scheduledDate = new Date('2026-12-08T00:00:00Z');
    const failed = await h.service.confirm(T, R, created.id);
    expect(failed.actions[0].error).toContain('se ha movido');
    expect(h.workSlots!.update).not.toHaveBeenCalled();
  });

  it('otro usuario le dio hora a la visita: FAILED («se ha movido»)', async () => {
    const { h, created } = await setup(reschedule({ when: MONDAY }), day());
    row(h).slots[0].scheduledDate = null;
    row(h).slots[0].startAt = new Date('2026-12-04T08:00:00Z');
    const failed = await h.service.confirm(T, R, created.id);
    expect(failed.actions[0].error).toContain('se ha movido');
  });

  it('día pasado al confirmar → FAILED', async () => {
    const { h, created } = await setup(reschedule({ when: MONDAY }), day());
    const applier = h.registry.get('RESCHEDULE_APPOINTMENT')!;
    await expect(
      applier.apply(
        { tenantId: T, userId: R.userId, role: R.role, draftId: 'd' },
        {
          ...created.actions[0],
          resolved: {
            ...created.actions[0].resolved,
            slot: {
              ...(created.actions[0].resolved.slot as object),
              scheduledDate: '2026-12-02',
            },
          },
        } as any,
      ),
    ).rejects.toThrow('El día de la cita ya ha pasado');
  });

  it('el backlog (UNSCHEDULED sin fecha) no se confunde con «sin hora»', async () => {
    const backlogSlot = {
      ...SLOT,
      startAt: null,
      endAt: null,
      scheduledDate: null,
      status: 'UNSCHEDULED',
    };
    const { action } = await setup(reschedule(), {
      rows: [appointment({ slots: [backlogSlot] })],
    });
    expect(action.resolved.visit).toMatchObject({
      startAt: null,
      scheduledDate: null,
    });
    expect(action.resolved.slot).toMatchObject({
      startAt: '2026-12-07T08:00:00.000Z',
    });
  });
});

describe('ASSIGN_APPOINTMENT_MECHANIC y reactivar con citas de día sin hora', () => {
  it('asignar: avisos del día con checkDayOnly (sin checkPlacements) y se aplica con update', async () => {
    const h = buildHarness({ appointments: true, completion: assign('Luis') });
    h.db.appointments.push(dayOnlyAppointment());
    h.capacity!.checkDayOnly.mockImplementation(dayPlacement([ABSENT]));
    const created = await h.service.create(T, R, { text: TEXT });
    const a = created.actions[0];
    expect(a.status).toBe('READY');
    expect(a.warnings).toContain(ABSENT.message);
    expect(a.resolved.acceptedConflicts).toEqual(['MECHANIC_ABSENT']);
    expect(a.resolved.visit).toMatchObject({ scheduledDate: '2026-12-04' });
    expect(h.capacity!.checkDayOnly).toHaveBeenCalledWith(T, [
      expect.objectContaining({
        slotId: 'slot-1',
        date: '2026-12-04',
        mechanicId: MECH_LUIS,
      }),
    ]);
    expect(h.capacity!.checkPlacements).not.toHaveBeenCalled();
    await h.service.confirm(T, R, created.id);
    expect({ ...h.workSlots!.update.mock.calls[0][2] }).toEqual({
      mechanicId: MECH_LUIS,
    });
  });

  it('asignar: si el día se complica entre medias → FAILED', async () => {
    const { h, created } = await setup(assign('Luis'), day());
    h.capacity!.checkDayOnly.mockImplementation(dayPlacement([OVERLOADED]));
    const failed = await h.service.confirm(T, R, created.id);
    expect(failed.actions[0].error).toContain('ya no está libre ese día');
    expect(h.workSlots!.update).not.toHaveBeenCalled();
  });

  it('reactivar una cita sin hora: avisos del día (taller cerrado) y se reactiva igualmente', async () => {
    const h = buildHarness({
      appointments: true,
      completion: setStatus('SCHEDULED'),
    });
    h.db.appointments.push(
      dayOnlyAppointment({
        status: 'CANCELLED',
        slots: [{ ...DAY_SLOT, status: 'CANCELLED' }],
      }),
    );
    h.capacity!.checkDayOnly.mockImplementation(dayPlacement([CLOSED]));
    const created = await h.service.create(T, R, { text: TEXT });
    const a = created.actions[0];
    expect(a.status).toBe('READY');
    expect(a.warnings).toContain(CLOSED.message);
    expect(h.capacity!.checkPlacements).not.toHaveBeenCalled();
  });

  it('añadir trabajos a una cita sin hora funciona y avisa de la duración de la visita', async () => {
    const { action } = await setup(
      addJobs([{ name: 'frenos', minutes: 30 }]),
      day(),
    );
    expect(action.status).toBe('READY');
    expect(action.warnings.join(' ')).toContain('La visita sigue durando');
  });
});

describe('localizar citas sin hora', () => {
  const targeted = (time: string | null, extra = {}) =>
    llm({
      type: 'RESCHEDULE_APPOINTMENT',
      target: { day: { kind: 'TOMORROW' }, time },
      when: MONDAY,
      mechanicHint: null,
      ...extra,
    });

  it('por día se encuentra; la etiqueta dice «sin hora» y nunca 00:00', async () => {
    const { action } = await setup(targeted(null), day());
    expect(action.resolved.appointmentId).toBe('apt-x');
    const resolved = action.resolved as any;
    expect(resolved.appointment.label).toBe(
      'Viernes 4 de diciembre · sin hora · 1234 BCD · Cambio de aceite',
    );
    expect(resolved.appointment.label).not.toContain('00:00');
  });

  it('una hora dictada no casa sola con una cita sin hora: se ofrece con duda, nunca elegida', async () => {
    const { action } = await setup(targeted('09:00'), day());
    expect(action.status).toBe('NEEDS_INPUT');
    expect(action.resolved.appointmentId).toBeNull();
    expect(action.doubts[0]).toMatchObject({
      field: 'appointmentId',
      kind: 'MULTIPLE',
    });
    expect(action.doubts[0].options).toEqual([
      {
        id: 'apt-x',
        label:
          'Viernes 4 de diciembre · sin hora · 1234 BCD · Cambio de aceite',
      },
    ]);
  });

  it('si hay otra cita con esa hora, gana esa y la sin hora no entra', async () => {
    const { action } = await setup(targeted('09:00'), {
      rows: [
        dayOnlyAppointment({ id: 'apt-day' }),
        appointment({ id: 'apt-timed' }),
      ],
    });
    expect(action.resolved.appointmentId).toBe('apt-timed');
    expect(action.resolved.candidates).toEqual([]);
  });

  it('una sin hora y una con hora el mismo día: dos candidatas, cada una con su etiqueta', async () => {
    const { action } = await setup(targeted(null), {
      rows: [
        dayOnlyAppointment({ id: 'apt-day' }),
        appointment({ id: 'apt-timed' }),
      ],
    });
    expect(action.doubts[0]).toMatchObject({ kind: 'MULTIPLE' });
    const labels = action.doubts[0].options!.map((o) => o.label);
    expect(labels).toEqual(
      expect.arrayContaining([
        expect.stringContaining('sin hora'),
        expect.stringContaining('09:00'),
      ]),
    );
    expect(labels.join()).not.toContain('00:00');
  });
});

describe('PATCH scheduledDate (DTO)', () => {
  it('acepta AAAA-MM-DD y rechaza otros formatos', async () => {
    const { plainToInstance } = await import('class-transformer');
    const { validate } = await import('class-validator');
    const { ResolvedPatchDto } = await import('./dto/assistant.dto');
    for (const [value, errors] of [
      ['2026-12-09', 0],
      ['2026-12-09T10:00:00Z', 1],
      ['09/12/2026', 1],
      ['mañana', 1],
    ] as const)
      expect(
        (
          await validate(
            plainToInstance(ResolvedPatchDto, { scheduledDate: value }),
          )
        ).length,
      ).toBe(errors);
  });
});
