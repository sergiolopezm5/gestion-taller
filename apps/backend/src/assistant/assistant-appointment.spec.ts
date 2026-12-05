import { BadRequestException } from '@nestjs/common';
import { Role } from '@prisma/client';
import { AssistantAppointmentApplier } from './assistant-appointment.applier';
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
const OTHER_TENANT_MECH = '99999999-9999-4999-8999-999999999999';

const THURSDAY_10 = {
  mode: 'EXACT',
  day: { kind: 'WEEKDAY', weekday: 4 },
  time: '10:00',
  partOfDay: 'ANY',
};
const FIRST_FREE = {
  mode: 'FIRST_FREE',
  day: null,
  time: null,
  partOfDay: 'ANY',
};

const appt = (extra: Record<string, unknown> = {}, plate = '[MATRICULA_1]') =>
  llmJson({
    plate,
    actions: [
      {
        type: 'CREATE_APPOINTMENT',
        jobs: [{ name: 'cambio de aceite', minutes: 30 }],
        when: THURSDAY_10,
        contact: null,
        mechanicHint: null,
        note: null,
        ...extra,
      },
    ],
    notUnderstood: [],
  });

const TEXT = 'cita para la 1234 BCD el jueves a las 10, cambio de aceite';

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

const OUTSIDE = {
  code: 'OUTSIDE_HOURS',
  message: 'Fuera del horario de trabajo (18:00–19:00).',
};
const BUSY = {
  code: 'MECHANIC_BUSY',
  message: 'Juan ya tiene «Frenos» (10:00–11:00).',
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

async function draft(
  completion: string,
  opts: { text?: string; actor?: typeof R; contextWorkOrderId?: string } = {},
) {
  const h = buildHarness({ appointments: true, completion });
  const created = await h.service.create(T, opts.actor ?? R, {
    text: opts.text ?? TEXT,
    ...(opts.contextWorkOrderId
      ? { contextWorkOrderId: opts.contextWorkOrderId }
      : {}),
  });
  return { h, created, action: created.actions[0] };
}

const patch = (
  h: ReturnType<typeof buildHarness>,
  id: string,
  revision: number,
  resolved: Record<string, unknown>,
  actor = R,
) =>
  h.service.update(T, actor, id, {
    revision,
    actions: [{ key: 'a1', resolved }],
  } as any);

describe('resolución de la cita por modo', () => {
  it('EXACT: hora dictada, vehículo del taller, un solo hueco y sin duda de elección', async () => {
    const { h, created, action } = await draft(appt());
    expect(created.usedAi).toBe(true);
    expect(action).toMatchObject({
      type: 'CREATE_APPOINTMENT',
      status: 'READY',
      doubts: [],
      resolved: {
        vehicleId: 'veh-1',
        customerId: 'cust-1',
        durationMinutes: 30,
        slotSource: 'EXACT',
        slot: {
          startAt: '2026-12-10T09:00:00.000Z',
          endAt: '2026-12-10T09:30:00.000Z',
          mechanicId: null,
          bayId: null,
        },
        when: { mode: 'EXACT', date: '2026-12-10', time: '10:00' },
        acceptedConflicts: [],
      },
    });
    expect(action.resolved.slot).toMatchObject({
      id: '2026-12-10T09:00:00.000Z||',
    });
    expect(h.estimations!.estimate).not.toHaveBeenCalled();
    expect(h.capacity!.suggest).not.toHaveBeenCalled();
    expect(h.capacity!.checkPlacements).toHaveBeenCalledWith(T, [
      expect.objectContaining({ durationMinutes: 30 }),
    ]);
  });

  it('EXACT con aviso: se puede confirmar y los códigos quedan aceptados', async () => {
    const h = buildHarness({ appointments: true, completion: appt() });
    h.capacity!.checkPlacements.mockImplementation(placement([BUSY]));
    const created = await h.service.create(T, R, { text: TEXT });
    expect(created.actions[0]).toMatchObject({
      status: 'READY',
      warnings: [BUSY.message],
      resolved: { acceptedConflicts: ['MECHANIC_BUSY'] },
    });
  });

  it('EXACT fuera de horario: NEEDS_INPUT con el motivo y 3 huecos sin preselección', async () => {
    const h = buildHarness({ appointments: true, completion: appt() });
    h.capacity!.checkPlacements.mockImplementation(placement([OUTSIDE]));
    const created = await h.service.create(T, R, { text: TEXT });
    const a = created.actions[0];
    expect(a.status).toBe('NEEDS_INPUT');
    expect(a.warnings).toContain(OUTSIDE.message);
    expect(a.resolved.slot).toBeNull();
    expect(a.doubts).toHaveLength(1);
    expect(a.doubts[0]).toMatchObject({ field: 'slot', kind: 'MULTIPLE' });
    expect(a.doubts[0].options).toHaveLength(3);
    expect(a.doubts[0].defaultOptionId).toBeUndefined();
    expect(h.capacity!.suggest).toHaveBeenCalledWith(
      T,
      expect.objectContaining({
        fromDate: '2026-12-10',
        horizonDays: 21,
        limit: 3,
      }),
    );
  });

  it('EXACT bloqueado sin ningún hueco en 21 días: duda MISSING con motivo', async () => {
    const h = buildHarness({ appointments: true, completion: appt() });
    h.capacity!.checkPlacements.mockImplementation(placement([OUTSIDE]));
    h.capacity!.suggest.mockResolvedValue({ suggestions: [], reason: null });
    const created = await h.service.create(T, R, { text: TEXT });
    expect(created.actions[0].status).toBe('NEEDS_INPUT');
    expect(created.actions[0].doubts[0]).toMatchObject({
      field: 'slot',
      kind: 'MISSING',
      message: expect.stringContaining('no hay huecos'),
    });
  });

  it('FIRST_FREE: 3 huecos desde hoy a 21 días, el primero preseleccionado y la acción lista', async () => {
    const { h, action } = await draft(appt({ when: FIRST_FREE }));
    expect(h.capacity!.suggest).toHaveBeenCalledWith(T, {
      durationMinutes: 30,
      fromDate: '2026-12-03',
      horizonDays: 21,
      preference: 'ANY',
      mechanicId: null,
      // «cambio de aceite» sube al elevador según la regla del estimador
      requiresBay: true,
      limit: 3,
      notBefore: NOW,
    });
    expect(action.status).toBe('READY');
    expect(action.doubts).toHaveLength(1);
    const [doubt] = action.doubts;
    expect(doubt).toMatchObject({ field: 'slot', kind: 'CHOICE' });
    expect(doubt.options).toHaveLength(3);
    expect(doubt.defaultOptionId).toBe(doubt.options![0].id);
    expect(action.resolved.slot).toMatchObject({ id: doubt.defaultOptionId });
    expect(action.resolved.slotSource).toBe('SUGGESTED');
    expect(action.resolved.acceptedConflicts).toEqual([]);
  });

  it('ON_DAY de un día con parte del día como preferencia', async () => {
    const { h, action } = await draft(
      appt({
        when: {
          mode: 'ON_DAY',
          day: { kind: 'WEEKDAY', weekday: 5 },
          time: null,
          partOfDay: 'AM',
        },
      }),
    );
    expect(h.capacity!.suggest).toHaveBeenCalledTimes(1);
    expect(h.capacity!.suggest).toHaveBeenCalledWith(
      T,
      expect.objectContaining({
        fromDate: '2026-12-04',
        horizonDays: 1,
        preference: 'AM',
      }),
    );
    expect(action.status).toBe('READY');
    expect(action.warnings).toEqual([]);
    expect(action.resolved.when).toMatchObject({
      mode: 'ON_DAY',
      date: '2026-12-04',
      partOfDay: 'AM',
    });
  });

  it('ON_DAY que no cabe: 3 desde ese día a 21 días y el aviso con el nombre del día', async () => {
    const h = buildHarness({
      appointments: true,
      completion: appt({
        when: {
          mode: 'ON_DAY',
          day: { kind: 'WEEKDAY', weekday: 4 },
          time: null,
          partOfDay: 'AM',
        },
      }),
    });
    h.capacity!.suggest.mockResolvedValueOnce({
      suggestions: [],
      reason: null,
    });
    const created = await h.service.create(T, R, { text: TEXT });
    const calls = h.capacity!.suggest.mock.calls.map((c: any[]) => [
      c[1].fromDate,
      c[1].horizonDays,
    ]);
    expect(calls).toEqual([
      ['2026-12-10', 1],
      ['2026-12-10', 21],
    ]);
    expect(created.actions[0].warnings).toContain('El jueves no cabe');
    expect(created.actions[0].status).toBe('READY');
  });

  it('la semana que viene: 7 días desde el lunes', async () => {
    const { h } = await draft(
      appt({
        when: {
          mode: 'ON_DAY',
          day: { kind: 'NEXT_WEEK' },
          time: null,
          partOfDay: 'ANY',
        },
      }),
    );
    expect(h.capacity!.suggest).toHaveBeenCalledWith(
      T,
      expect.objectContaining({ fromDate: '2026-12-07', horizonDays: 7 }),
    );
  });

  it('sin ningún hueco: NEEDS_INPUT con motivo', async () => {
    const h = buildHarness({
      appointments: true,
      completion: appt({ when: FIRST_FREE }),
    });
    h.capacity!.suggest.mockResolvedValue({ suggestions: [], reason: null });
    const created = await h.service.create(T, R, { text: TEXT });
    expect(created.actions[0].status).toBe('NEEDS_INPUT');
    expect(created.actions[0].doubts[0]).toMatchObject({
      field: 'slot',
      kind: 'MISSING',
    });
    expect(created.actions[0].resolved.slot).toBeNull();
  });

  it('una hora que ya pasó es duda PAST con mensaje, sin saltar al día siguiente', async () => {
    const { h, action } = await draft(
      appt({
        when: {
          mode: 'EXACT',
          day: { kind: 'TODAY' },
          time: '08:00',
          partOfDay: 'ANY',
        },
      }),
    );
    expect(action.status).toBe('NEEDS_INPUT');
    expect(action.doubts[0]).toMatchObject({
      field: 'slot',
      kind: 'MISSING',
      message: expect.stringContaining('ya ha pasado'),
    });
    expect(h.capacity!.checkPlacements).not.toHaveBeenCalled();
  });

  it('"a las 9" que cabe por la mañana y por la tarde: las dos horas, comprobadas y sin elegir', async () => {
    const h = buildHarness({
      appointments: true,
      completion: appt({
        when: {
          mode: 'EXACT',
          day: { kind: 'TOMORROW' },
          time: '09:00',
          partOfDay: 'ANY',
        },
      }),
    });
    h.capacity!.getResources.mockResolvedValue({
      timeZone: 'Europe/Madrid',
      shopSchedule: { '5': [{ start: '06:00', end: '22:00' }] },
      mechanics: [],
      bays: [],
    });
    const created = await h.service.create(T, R, { text: TEXT });
    const a = created.actions[0];
    expect(a.status).toBe('NEEDS_INPUT');
    expect(a.doubts[0]).toMatchObject({ field: 'slot', kind: 'MULTIPLE' });
    expect(a.doubts[0].options!.map((o) => o.id)).toEqual([
      '2026-12-04T08:00:00.000Z||',
      '2026-12-04T20:00:00.000Z||',
    ]);
    expect(a.doubts[0].defaultOptionId).toBeUndefined();
    expect(a.doubts[0].message).toContain('mañana o de la tarde');
  });

  it('sin when coherente: pregunta cuándo', async () => {
    const { action } = await draft(appt({ when: { mode: 'EXACT' } }));
    expect(action.status).toBe('NEEDS_INPUT');
    expect(action.doubts[0]).toMatchObject({ field: 'slot', kind: 'MISSING' });
  });
});

describe('minutos por trabajo', () => {
  it('los dictados mandan y no se llama al estimador', async () => {
    const { h, action } = await draft(appt());
    expect(h.estimations!.estimate).not.toHaveBeenCalled();
    expect(action.resolved.jobs).toEqual([
      expect.objectContaining({
        name: 'cambio de aceite',
        minutes: 30,
        source: 'DICTATED',
      }),
    ]);
  });

  it('sin minutos: estimador (vehículo del taller por id) y se guarda estimateId y fuente', async () => {
    const { h, action } = await draft(
      appt({
        jobs: [
          { name: 'cambio de aceite', minutes: 20 },
          { name: 'revisión de frenos' },
        ],
      }),
    );
    expect(h.estimations!.estimate).toHaveBeenCalledWith(
      T,
      {
        vehicleId: 'veh-1',
        jobs: [{ key: 'j1', name: 'revisión de frenos' }],
      },
      { aiBudgetMs: 12_000 },
    );
    expect(action.resolved.jobs).toEqual([
      expect.objectContaining({ minutes: 20, source: 'DICTATED' }),
      expect.objectContaining({
        minutes: 30,
        source: 'HISTORY',
        estimateId: 'est-j1',
        confidence: 'high',
      }),
    ]);
    expect(action.resolved.durationMinutes).toBe(50);
    expect(action.status).toBe('READY');
  });

  it('matrícula sin dar de alta: el estimador no recibe la matrícula', async () => {
    const { h } = await draft(
      appt({ jobs: [{ name: 'revisión de frenos' }] }),
      { text: 'cita para la 9876 KLM el jueves a las 10, frenos' },
    );
    const call = h.estimations!.estimate.mock.calls[0];
    expect(call[1]).toEqual({
      vehicle: {},
      jobs: [{ key: 'j0', name: 'revisión de frenos' }],
    });
    expect(JSON.stringify(call)).not.toMatch(/9876|KLM/);
  });

  const DEFAULT_WARNING =
    'Tiempo por defecto (1 h): la estimación no estaba disponible. Puedes cambiarlo';

  it('el estimador no sabe: 60 min por defecto, aviso, sin duda y con hueco', async () => {
    const h = buildHarness({
      appointments: true,
      completion: appt({ jobs: [{ name: 'algo raro' }] }),
    });
    h.estimations!.estimate.mockResolvedValue({
      jobs: [{ key: 'j0', name: 'algo raro', suggestion: null }],
    });
    const created = await h.service.create(T, R, { text: TEXT });
    const a = created.actions[0];
    expect(a.status).toBe('READY');
    expect(a.doubts).toEqual([]);
    expect(a.resolved.jobs).toEqual([
      expect.objectContaining({ minutes: 60, source: 'DEFAULT' }),
    ]);
    expect(a.resolved.durationMinutes).toBe(60);
    expect(a.warnings.filter((w) => w === DEFAULT_WARNING)).toHaveLength(1);
    expect(h.capacity!.checkPlacements).toHaveBeenCalled();
  });

  it('si el estimador falla no se rompe el borrador: 60 min por defecto y se puede confirmar', async () => {
    const h = buildHarness({
      appointments: true,
      completion: appt({ jobs: [{ name: 'algo raro' }] }),
    });
    h.estimations!.estimate.mockRejectedValue(new Error('IA caída'));
    const created = await h.service.create(T, R, { text: TEXT });
    const a = created.actions[0];
    expect(a.status).toBe('READY');
    expect(a.doubts).toEqual([]);
    expect(a.resolved.jobs[0]).toMatchObject({
      minutes: 60,
      source: 'DEFAULT',
    });
    expect(a.warnings).toContain(DEFAULT_WARNING);
    await expect(h.service.confirm(T, R, created.id)).resolves.toBeDefined();
    expect(h.appointments!.create).toHaveBeenCalled();
  });

  it('sin trabajos: duda de trabajos', async () => {
    const { action } = await draft(appt({ jobs: [] }));
    expect(action.status).toBe('NEEDS_INPUT');
    expect(action.doubts).toContainEqual({ field: 'jobs', kind: 'MISSING' });
  });

  it('la suma de minutos es la duración de un único hueco; con elevador si algún trabajo lo pide', async () => {
    const { h, action } = await draft(
      appt({
        jobs: [
          { name: 'cambio de aceite', minutes: 30 },
          { name: 'pastillas de freno', minutes: 60 },
        ],
        when: FIRST_FREE,
      }),
    );
    expect(action.resolved.durationMinutes).toBe(90);
    expect(h.capacity!.suggest).toHaveBeenCalledWith(
      T,
      expect.objectContaining({ durationMinutes: 90, requiresBay: true }),
    );
  });
});

describe('mecánico', () => {
  it('una pista que encaja con uno: ese mecánico se pasa a la capacidad', async () => {
    const { h, action } = await draft(
      appt({ mechanicHint: 'Juan', when: FIRST_FREE }),
    );
    expect(action.resolved).toMatchObject({
      mechanicId: MECH_JUAN,
      mechanicLabel: 'Juan Pérez',
    });
    expect(h.capacity!.suggest).toHaveBeenCalledWith(
      T,
      expect.objectContaining({ mechanicId: MECH_JUAN }),
    );
  });

  it('la pista del mecánico no se manda al LLM como dato propio: se resuelve en local', async () => {
    const { h } = await draft(appt({ mechanicHint: 'luis' }));
    expect(h.capacity!.checkPlacements).toHaveBeenCalledWith(T, [
      expect.objectContaining({ mechanicId: MECH_LUIS }),
    ]);
  });

  it('varios que encajan: duda MULTIPLE', async () => {
    const h = buildHarness({
      appointments: true,
      completion: appt({ mechanicHint: 'Juan' }),
    });
    h.capacity!.getResources.mockResolvedValue({
      timeZone: 'Europe/Madrid',
      shopSchedule: {},
      mechanics: [
        { id: MECH_JUAN, name: 'Juan Pérez' },
        { id: MECH_LUIS, name: 'Juan Gómez' },
      ],
      bays: [],
    });
    const created = await h.service.create(T, R, { text: TEXT });
    const a = created.actions[0];
    expect(a.status).toBe('NEEDS_INPUT');
    expect(a.doubts).toContainEqual({
      field: 'mechanicId',
      kind: 'MULTIPLE',
      options: [
        { id: MECH_JUAN, label: 'Juan Pérez' },
        { id: MECH_LUIS, label: 'Juan Gómez' },
      ],
    });
  });

  it('ninguno: aviso y sin mecánico, la cita sigue lista', async () => {
    const { action } = await draft(appt({ mechanicHint: 'Pedro' }));
    expect(action.status).toBe('READY');
    expect(action.resolved.mechanicId).toBeNull();
    expect(action.warnings).toEqual([expect.stringContaining('«Pedro»')]);
  });
});

describe('contacto y vehículo', () => {
  const TEXT_NEW =
    'cita para la 9876 KLM el jueves a las 10, cambio de aceite, a nombre de Luis García, teléfono 600 12 34 56';

  it('matrícula sin dar de alta + contacto dictado; el LLM no vio nombre, teléfono ni matrícula', async () => {
    const { h, action } = await draft(
      appt({ contact: { name: '[NOMBRE_1]', phone: '[TELEFONO_1]' } }),
      { text: TEXT_NEW },
    );
    const sent = (h.completeJson.mock.calls[0][0] as { user: string }).user;
    expect(sent).not.toMatch(/Luis|García|600 ?12|9876|KLM/);
    expect(sent).toContain('[NOMBRE_1]');
    expect(action.status).toBe('READY');
    expect(action.resolved).toMatchObject({
      vehiclePlateText: '9876 KLM',
      customerContactName: 'Luis García',
      customerContactPhone: '600 12 34 56',
    });
    expect(action.resolved.vehicleId).toBeUndefined();
    expect(action.warnings).toEqual([
      expect.stringContaining('la cita se creará con matrícula temporal'),
    ]);
  });

  it('con vehículo del taller no hay contacto temporal', async () => {
    const { action } = await draft(
      appt({ contact: { name: '[NOMBRE_1]', phone: '[TELEFONO_1]' } }),
      { text: TEXT_NEW.replace('9876 KLM', '1234 BCD') },
    );
    expect(action.resolved.vehicleId).toBe('veh-1');
    expect(action.resolved.customerContactName).toBeUndefined();
    expect(action.resolved.customerContactPhone).toBeUndefined();
  });

  it('sin vehículo y sin nombre ni teléfono: aviso, no bloqueo', async () => {
    const { action } = await draft(appt(), {
      text: 'cita para la 9876 KLM el jueves a las 10, aceite',
    });
    expect(action.status).toBe('READY');
    expect(action.warnings.join(' ')).toContain('contacto');
  });

  it('sin matrícula: duda de vehículo', async () => {
    const { action } = await draft(appt({}, null as any), {
      text: 'cita el jueves a las 10 para cambio de aceite',
    });
    expect(action.status).toBe('NEEDS_INPUT');
    expect(action.doubts).toContainEqual({
      field: 'vehicleId',
      kind: 'MISSING',
    });
  });
});

describe('cita de continuación (contextWorkOrderId)', () => {
  it('con una OT abierta hereda su vehículo y la enlaza', async () => {
    const { action } = await draft(appt({}, null as any), {
      text: 'cita el jueves a las 10 para cambio de aceite',
      contextWorkOrderId: 'wo-1',
    });
    expect(action.status).toBe('READY');
    expect(action.resolved).toMatchObject({
      workOrderId: 'wo-1',
      vehicleId: 'veh-1',
    });
  });

  it.each([
    ['facturada', { invoicedAt: new Date() }],
    ['anulada', { status: 'CANCELLED' }],
    ['entregada', { status: 'DELIVERED' }],
  ])(
    'una OT %s queda bloqueada con el motivo de la agenda',
    async (_n, extra) => {
      const h = buildHarness({ appointments: true, completion: appt() });
      h.db.workOrders.push({
        id: 'wo-closed',
        tenantId: T,
        internalNumber: 'OT-9',
        title: null,
        status: 'IN_PROGRESS',
        createdAt: new Date(),
        vehiclePlateText: null,
        invoicedAt: null,
        vehicleId: 'veh-1',
        vehicle: { plate: '1234BCD' },
        ...extra,
      });
      const created = await h.service.create(T, R, {
        text: TEXT,
        contextWorkOrderId: 'wo-closed',
      });
      expect(created.actions[0]).toMatchObject({
        status: 'BLOCKED',
        blockedReason: 'La orden está cerrada: no se le pueden añadir citas',
      });
    },
  );
});

describe('roles y plan', () => {
  it('RECEPTIONIST, ADMINISTRATION y ADMIN confirman con un toque; MECHANIC queda bloqueado', async () => {
    for (const role of [Role.RECEPTIONIST, Role.ADMINISTRATION, Role.ADMIN]) {
      const { action } = await draft(appt(), {
        actor: { userId: `u-${role}`, role } as any,
      });
      expect(action.status).toBe('READY');
    }
    const { action } = await draft(appt(), { actor: M as any });
    expect(action).toMatchObject({
      status: 'BLOCKED',
      blockedReason: 'Tu rol no gestiona citas',
    });
  });

  it('sin voiceAi no hay acción y se avisa del plan', async () => {
    const h = buildHarness({ appointments: true, voiceAi: false });
    const created = await h.service.create(T, R, {
      text: 'cita para la 1234 BCD el jueves a las 10',
    });
    expect(created.actions).toEqual([]);
    expect(created.notice).toEqual(expect.any(String));
    expect(h.completeJson).not.toHaveBeenCalled();
  });
});

describe('PATCH de la cita', () => {
  async function suggested() {
    const out = await draft(appt({ when: FIRST_FREE }));
    return { ...out, id: out.created.id };
  }

  it('slotId de la lista: cambia el hueco y el elegido pasa a ser el valor por defecto', async () => {
    const { h, id, action } = await suggested();
    const second = action.doubts[0].options![1].id;
    const updated = await patch(h, id, 0, { slotId: second });
    const a = updated.actions[0];
    expect(a.status).toBe('READY');
    expect(a.resolved.slot).toMatchObject({ id: second });
    expect(a.resolved.slotSource).toBe('SUGGESTED');
    expect(a.doubts[0]).toMatchObject({
      kind: 'CHOICE',
      defaultOptionId: second,
    });
    expect(a.doubts[0].options).toHaveLength(3);
    expect(h.capacity!.checkPlacements).toHaveBeenCalled();
  });

  it('slotId con un mecánico de otro tenant: 400 y no se guarda nada', async () => {
    const { h, id, created } = await suggested();
    await expect(
      patch(h, id, 0, {
        slotId: `2026-12-10T09:00:00.000Z|${OTHER_TENANT_MECH}|`,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      patch(h, id, 0, {
        slotId: `2026-12-10T09:00:00.000Z||${OTHER_TENANT_MECH}`,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    const stored = await h.service.get(T, R, id);
    expect(stored.revision).toBe(created.revision);
    expect(stored.actions[0].resolved.slot).toEqual(
      created.actions[0].resolved.slot,
    );
  });

  it('slotId mal formado o en el pasado: 400', async () => {
    const { h, id } = await suggested();
    for (const slotId of [
      'basura',
      '2026-12-10T09:00:00||',
      '2026-12-03T08:00:00.000Z||',
    ])
      await expect(patch(h, id, 0, { slotId })).rejects.toBeInstanceOf(
        BadRequestException,
      );
  });

  it('slotId con el elevador del taller y un mecánico del taller es válido', async () => {
    const { h, id } = await suggested();
    const slotId = `2026-12-10T09:00:00.000Z|${MECH_JUAN}|${BAY_1}`;
    const updated = await patch(h, id, 0, { slotId });
    expect(updated.actions[0].resolved.slot).toMatchObject({
      id: slotId,
      mechanicId: MECH_JUAN,
      bayId: BAY_1,
    });
  });

  it('slotId bloqueado por la capacidad: 400 con el motivo', async () => {
    const { h, id } = await suggested();
    h.capacity!.checkPlacements.mockImplementation(placement([OUTSIDE]));
    await expect(
      patch(h, id, 0, { slotId: '2026-12-10T17:30:00.000Z||' }),
    ).rejects.toThrow(OUTSIDE.message);
  });

  it('startAt («Otra hora») válido: CUSTOM, con los avisos', async () => {
    const { h, id } = await suggested();
    h.capacity!.checkPlacements.mockImplementation(placement([BUSY]));
    const updated = await patch(h, id, 0, {
      startAt: '2026-12-10T10:30:00.000Z',
    });
    const a = updated.actions[0];
    expect(a.status).toBe('READY');
    expect(a.resolved.slotSource).toBe('CUSTOM');
    expect(a.resolved.slot).toMatchObject({
      startAt: '2026-12-10T10:30:00.000Z',
    });
    expect(a.warnings).toContain(BUSY.message);
    expect(a.resolved.acceptedConflicts).toEqual(['MECHANIC_BUSY']);
  });

  it('startAt fuera de horario: 400 con el motivo; en el pasado: 400', async () => {
    const { h, id } = await suggested();
    h.capacity!.checkPlacements.mockImplementation(placement([OUTSIDE]));
    await expect(
      patch(h, id, 0, { startAt: '2026-12-10T20:00:00.000Z' }),
    ).rejects.toThrow(OUTSIDE.message);
    await expect(
      patch(h, id, 0, { startAt: '2026-12-02T10:00:00.000Z' }),
    ).rejects.toThrow('ya ha pasado');
    expect((await h.service.get(T, R, id)).revision).toBe(0);
  });

  it('slotId y startAt a la vez: 400', async () => {
    const { h, id } = await suggested();
    await expect(
      patch(h, id, 0, {
        slotId: '2026-12-10T09:00:00.000Z||',
        startAt: '2026-12-10T10:30:00.000Z',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('mecánico: recalcula los huecos con ese mecánico; null = sin mecánico; uno de otro taller, 400', async () => {
    const { h, id } = await suggested();
    h.capacity!.suggest.mockClear();
    const withJuan = await patch(h, id, 0, { mechanicId: MECH_JUAN });
    expect(h.capacity!.suggest).toHaveBeenCalledWith(
      T,
      expect.objectContaining({ mechanicId: MECH_JUAN }),
    );
    expect(withJuan.actions[0].resolved).toMatchObject({
      mechanicId: MECH_JUAN,
      mechanicEdited: true,
    });
    const none = await patch(h, id, 1, { mechanicId: null });
    expect(h.capacity!.suggest).toHaveBeenLastCalledWith(
      T,
      expect.objectContaining({ mechanicId: null }),
    );
    expect(none.actions[0].resolved.mechanicId).toBeNull();
    await expect(
      patch(h, id, 2, { mechanicId: OTHER_TENANT_MECH }),
    ).rejects.toThrow('mecánico indicado no existe');
  });

  it('el mecánico elegido a mano manda sobre la pista dictada al corregir otra cosa', async () => {
    const out = await draft(appt({ mechanicHint: 'Juan', when: FIRST_FREE }));
    const none = await patch(out.h, out.created.id, 0, { mechanicId: null });
    expect(none.actions[0].resolved.mechanicId).toBeNull();
    const again = await patch(out.h, out.created.id, 1, {
      vehiclePlateText: '5555 ZZZ',
    });
    expect(again.actions[0].resolved.mechanicId).toBeNull();
  });

  it('refreshSlots vuelve a pedir huecos', async () => {
    const { h, id } = await suggested();
    h.capacity!.suggest.mockClear();
    const updated = await patch(h, id, 0, { refreshSlots: true });
    expect(h.capacity!.suggest).toHaveBeenCalledTimes(1);
    expect(updated.actions[0].status).toBe('READY');
  });

  it('cambiar los trabajos recalcula la duración y los huecos', async () => {
    const { h, id } = await suggested();
    h.capacity!.suggest.mockClear();
    const updated = await patch(h, id, 0, {
      jobs: [{ name: 'distribución', estimatedMinutes: 180 }],
    });
    expect(h.capacity!.suggest).toHaveBeenCalledWith(
      T,
      expect.objectContaining({ durationMinutes: 180 }),
    );
    expect(updated.actions[0].resolved).toMatchObject({
      durationMinutes: 180,
      jobsEdited: true,
    });
    // una corrección posterior no vuelve a las minutos dictados
    const again = await patch(h, id, 1, { vehiclePlateText: '5555 ZZZ' });
    expect(again.actions[0].resolved.durationMinutes).toBe(180);
  });

  it('vehículo de otro tenant: 400; campos de otras acciones: 400', async () => {
    const { h, id } = await suggested();
    h.db.vehicles.push({
      id: 'veh-other',
      tenantId: T2,
      plate: '1111 AAA',
      brand: null,
      model: null,
      customerId: 'cx',
    });
    await expect(patch(h, id, 0, { vehicleId: 'veh-other' })).rejects.toThrow(
      'El vehículo indicado no existe',
    );
    await expect(
      patch(h, id, 0, { minutes: 30 } as any),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('MECHANIC sigue bloqueado aunque corrija', async () => {
    const out = await draft(appt(), { actor: M as any });
    const updated = await patch(
      out.h,
      out.created.id,
      0,
      { refreshSlots: true },
      M as any,
    );
    expect(updated.actions[0].status).toBe('BLOCKED');
  });
});

describe('aplicar la cita', () => {
  it('crea la cita con el usuario del JWT, un único slot y los trabajos con su estimación', async () => {
    const { h, created } = await draft(
      appt({
        jobs: [{ name: 'cambio de aceite', minutes: 30 }, { name: 'frenos' }],
        mechanicHint: 'Juan',
        note: 'trae filtro',
        contact: null,
      }),
    );
    const confirmed = await h.service.confirm(T, R, created.id);
    expect(confirmed.status).toBe('APPLIED');
    expect(confirmed.actions[0]).toMatchObject({
      status: 'APPLIED',
      result: { appointmentId: 'apt-1', startAt: '2026-12-10T09:00:00.000Z' },
    });
    expect(h.appointments!.create).toHaveBeenCalledTimes(1);
    const [tenant, user, dto] = h.appointments!.create.mock.calls[0];
    expect(tenant).toBe(T);
    expect(user).toBe(R.userId);
    expect(dto).toMatchObject({
      vehicleId: 'veh-1',
      customerId: 'cust-1',
      notes: 'trae filtro',
      jobs: [
        {
          name: 'cambio de aceite',
          durationMinutes: 30,
          estimateSource: 'MANUAL',
        },
        {
          name: 'frenos',
          durationMinutes: 30,
          estimateSource: 'HISTORY',
          estimateId: 'est-j1',
          estimateConfidence: 'high',
        },
      ],
    });
    expect(dto.slots).toHaveLength(1);
    expect(dto.slots[0]).toMatchObject({
      startAt: '2026-12-10T09:00:00.000Z',
      durationMinutes: 60,
      mechanicId: MECH_JUAN,
      bayId: null,
    });
  });

  it('matrícula temporal y contacto temporal van a la cita', async () => {
    const { h, created } = await draft(
      appt({ contact: { name: '[NOMBRE_1]', phone: '[TELEFONO_1]' } }),
      {
        text: 'cita para la 9876 KLM el jueves a las 10, aceite, a nombre de Luis García, teléfono 600 12 34 56',
      },
    );
    await h.service.confirm(T, R, created.id);
    const dto = h.appointments!.create.mock.calls[0][2];
    expect(dto).toMatchObject({
      vehiclePlateText: '9876 KLM',
      customerContactName: 'Luis García',
      customerContactPhone: '600 12 34 56',
    });
    expect(dto.vehicleId).toBeUndefined();
  });

  it('cita de continuación: lleva workOrderId', async () => {
    const { h, created } = await draft(appt({}, null as any), {
      text: 'cita el jueves a las 10 para cambio de aceite',
      contextWorkOrderId: 'wo-1',
    });
    await h.service.confirm(T, R, created.id);
    expect(h.appointments!.create.mock.calls[0][2]).toMatchObject({
      workOrderId: 'wo-1',
      vehicleId: 'veh-1',
    });
  });

  it('un aviso aceptado al confirmar no frena la aplicación', async () => {
    const h = buildHarness({ appointments: true, completion: appt() });
    h.capacity!.checkPlacements.mockImplementation(placement([BUSY]));
    const created = await h.service.create(T, R, { text: TEXT });
    const confirmed = await h.service.confirm(T, R, created.id);
    expect(confirmed.status).toBe('APPLIED');
  });

  it('hueco ocupado entre medias: FAILED con motivo, no se crea y se puede volver a buscar', async () => {
    const h = buildHarness({
      appointments: true,
      completion: appt({ when: FIRST_FREE }),
    });
    const created = await h.service.create(T, R, { text: TEXT });
    h.capacity!.checkPlacements.mockImplementation(placement([BUSY]));
    const failed = await h.service.confirm(T, R, created.id);
    expect(failed.status).toBe('OPEN');
    expect(failed.actions[0]).toMatchObject({
      status: 'FAILED',
      error: expect.stringContaining('se ha ocupado'),
    });
    expect(h.appointments!.create).not.toHaveBeenCalled();

    h.capacity!.checkPlacements.mockImplementation(placement([]));
    const refreshed = await patch(h, created.id, failed.revision, {
      refreshSlots: true,
    });
    expect(refreshed.actions[0]).toMatchObject({
      status: 'READY',
      error: null,
    });
    const done = await h.service.confirm(T, R, created.id);
    expect(done.status).toBe('APPLIED');
    expect(h.appointments!.create).toHaveBeenCalledTimes(1);
  });

  it('bloqueo al aplicar (taller cerrado): FAILED con el motivo', async () => {
    const h = buildHarness({ appointments: true, completion: appt() });
    const created = await h.service.create(T, R, { text: TEXT });
    h.capacity!.checkPlacements.mockImplementation(
      placement([
        { code: 'SHOP_CLOSED', message: 'El taller está cerrado ese día.' },
      ]),
    );
    const failed = await h.service.confirm(T, R, created.id);
    expect(failed.actions[0]).toMatchObject({
      status: 'FAILED',
      error: 'El hueco ya no es posible: El taller está cerrado ese día.',
    });
    expect(h.appointments!.create).not.toHaveBeenCalled();
  });

  it('un error de la agenda (OT cerrada entre medias) se muestra como motivo', async () => {
    const h = buildHarness({ appointments: true, completion: appt() });
    const created = await h.service.create(T, R, { text: TEXT });
    const { ConflictException } = jest.requireActual('@nestjs/common');
    h.appointments!.create.mockRejectedValue(
      new ConflictException(
        'La orden está cerrada: no se le pueden añadir citas',
      ),
    );
    const failed = await h.service.confirm(T, R, created.id);
    expect(failed.actions[0]).toMatchObject({
      status: 'FAILED',
      error: 'La orden está cerrada: no se le pueden añadir citas',
    });
  });

  it('idempotente: con result.appointmentId no crea otra cita', async () => {
    const h = buildHarness({ appointments: true, completion: appt() });
    const applier = h.registry.get(
      'CREATE_APPOINTMENT',
    ) as AssistantAppointmentApplier;
    const result = await applier.apply(
      { tenantId: T, userId: R.userId, role: R.role, draftId: 'd' },
      {
        key: 'a1',
        type: 'CREATE_APPOINTMENT',
        status: 'APPLIED',
        blockedReason: null,
        input: {},
        resolved: {},
        doubts: [],
        warnings: [],
        result: { appointmentId: 'apt-9', startAt: 'x' },
        error: null,
      },
    );
    expect(result).toEqual({ appointmentId: 'apt-9', startAt: 'x' });
    expect(h.appointments!.create).not.toHaveBeenCalled();
  });

  it('un hueco que ya pasó al aplicar: FAILED', async () => {
    const h = buildHarness({ appointments: true, completion: appt() });
    const created = await h.service.create(T, R, { text: TEXT });
    jest.setSystemTime(new Date('2026-12-11T09:00:00Z'));
    try {
      const failed = await h.service.confirm(T, R, created.id);
      expect(failed.actions[0]).toMatchObject({
        status: 'FAILED',
        error: expect.stringContaining('ya ha pasado'),
      });
    } finally {
      jest.setSystemTime(NOW);
    }
  });

  it('los datos de un tenant no llegan a otro: el vehículo se vuelve a leer del tenant al aplicar', async () => {
    const h = buildHarness({ appointments: true, completion: appt() });
    const created = await h.service.create(T, R, { text: TEXT });
    h.db.vehicles = h.db.vehicles.map((v) =>
      v.id === 'veh-1' ? { ...v, tenantId: T2 } : v,
    );
    const failed = await h.service.confirm(T, R, created.id);
    expect(failed.actions[0]).toMatchObject({ status: 'FAILED' });
    expect(h.appointments!.create).not.toHaveBeenCalled();
  });
});

describe('«Volver a hablar» conserva el hueco si la pista no cambia', () => {
  async function redo(second: string) {
    const h = buildHarness({
      appointments: true,
      completion: appt({ when: FIRST_FREE }),
    });
    const created = await h.service.create(T, R, { text: TEXT });
    const chosen = created.actions[0].doubts[0].options![2].id;
    const edited = await patch(h, created.id, 0, { slotId: chosen });
    h.completeJson.mockResolvedValue(second);
    const redone = await h.service.redictate(T, R, created.id, {
      revision: edited.revision,
      text: TEXT + ', otra vez',
    } as any);
    return { chosen, a: redone.actions[0], first: created.actions[0] };
  }

  it('misma pista: se mantiene el hueco elegido', async () => {
    const { chosen, a, first } = await redo(appt({ when: FIRST_FREE }));
    expect(first.resolved.slot).not.toMatchObject({ id: chosen });
    expect(a.resolved.slot).toMatchObject({ id: chosen });
    expect(a.resolved.slotSource).toBe('SUGGESTED');
    expect(a.doubts[0]).toMatchObject({
      kind: 'CHOICE',
      defaultOptionId: chosen,
    });
  });

  it('otra pista: huecos nuevos', async () => {
    const { chosen, a } = await redo(
      appt({
        when: {
          mode: 'ON_DAY',
          day: { kind: 'WEEKDAY', weekday: 5 },
          time: null,
          partOfDay: 'PM',
        },
      }),
    );
    expect(a.resolved.slot).not.toMatchObject({ id: chosen });
    expect(a.doubts[0].defaultOptionId).toBe(a.doubts[0].options![0].id);
  });
});

describe('contacto dictado en CREATE_WORK_ORDER', () => {
  const wo = (extra: Record<string, unknown> = {}) =>
    llmJson({
      plate: '[MATRICULA_1]',
      actions: [
        {
          type: 'CREATE_WORK_ORDER',
          jobs: [{ name: 'frenos', minutes: 60 }],
          contact: { name: '[NOMBRE_1]', phone: '[TELEFONO_1]' },
          note: null,
          ...extra,
        },
      ],
    });
  const TEXT_WO =
    'abre una orden para la 9876 KLM, frenos, a nombre de Luis García, teléfono 600 12 34 56';

  it('sin vehículo: el contacto dictado entra en la OT temporal', async () => {
    const h = buildHarness({ completion: wo() });
    const created = await h.service.create(T, R, { text: TEXT_WO });
    expect(created.actions[0].resolved).toMatchObject({
      vehiclePlateText: '9876 KLM',
      customerContactName: 'Luis García',
      customerContactPhone: '600 12 34 56',
    });
    const sent = (h.completeJson.mock.calls[0][0] as { user: string }).user;
    expect(sent).not.toMatch(/Luis|600 ?12|9876/);
  });

  it('con vehículo del taller no se guarda contacto', async () => {
    const h = buildHarness({ completion: wo() });
    const created = await h.service.create(T, R, {
      text: TEXT_WO.replace('9876 KLM', '1234 BCD'),
    });
    expect(created.actions[0].resolved.customerContactName).toBeUndefined();
  });

  it('el PATCH manda sobre lo dictado y un contacto borrado no reaparece', async () => {
    const h = buildHarness({ completion: wo() });
    const created = await h.service.create(T, R, { text: TEXT_WO });
    const edited = await patch(h, created.id, 0, {
      customerContactName: 'Ana',
      customerContactPhone: '',
    });
    expect(edited.actions[0].resolved).toMatchObject({
      customerContactName: 'Ana',
      contactEdited: true,
    });
    expect(edited.actions[0].resolved.customerContactPhone).toBeUndefined();
    const again = await patch(h, created.id, 1, {
      vehiclePlateText: '5555 ZZZ',
    });
    expect(again.actions[0].resolved).toMatchObject({
      customerContactName: 'Ana',
    });
    expect(again.actions[0].resolved.customerContactPhone).toBeUndefined();
  });

  it('se aplica a la OT con el contacto', async () => {
    const h = buildHarness({ completion: wo() });
    const created = await h.service.create(T, R, { text: TEXT_WO });
    await h.service.confirm(T, R, created.id);
    expect(h.workOrders.create.mock.calls[0][1]).toMatchObject({
      vehiclePlateText: '9876 KLM',
      customerContactName: 'Luis García',
      customerContactPhone: '600 12 34 56',
    });
  });
});

describe('marca y modelo del vehículo temporal (T-0029)', () => {
  const VEH = { brand: 'Seat', model: 'Ibiza' };
  const TEXT_TEMP =
    'cita para la 9876 KLM el jueves a las 10, un Seat Ibiza, aceite';

  it('cita con matrícula temporal: rellena marca y modelo y los aplica al confirmar', async () => {
    const { h, created, action } = await draft(appt({ vehicle: VEH }), {
      text: TEXT_TEMP,
    });
    expect(action.resolved).toMatchObject({
      vehiclePlateText: '9876 KLM',
      vehicleBrandText: 'Seat',
      vehicleModelText: 'Ibiza',
    });
    await h.service.confirm(T, R, created.id);
    expect(h.appointments!.create.mock.calls[0][2]).toMatchObject({
      vehiclePlateText: '9876 KLM',
      vehicleBrandText: 'Seat',
      vehicleModelText: 'Ibiza',
    });
  });

  it('solo marca o nada dicho', async () => {
    const onlyBrand = await draft(
      appt({ vehicle: { brand: 'Seat', model: null } }),
      {
        text: TEXT_TEMP,
      },
    );
    expect(onlyBrand.action.resolved.vehicleBrandText).toBe('Seat');
    expect(onlyBrand.action.resolved.vehicleModelText).toBeUndefined();
    const none = await draft(appt({ vehicle: null }), { text: TEXT_TEMP });
    expect(none.action.resolved.vehicleBrandText).toBeUndefined();
    await none.h.service.confirm(T, R, none.created.id);
    const dto = none.h.appointments!.create.mock.calls[0][2];
    expect(dto.vehicleBrandText).toBeUndefined();
    expect(dto.vehicleModelText).toBeUndefined();
  });

  it('matrícula de un vehículo registrado: se ignoran marca y modelo dictados', async () => {
    const { h, created, action } = await draft(appt({ vehicle: VEH }));
    expect(action.resolved.vehicleId).toBe('veh-1');
    expect(action.resolved.vehicleBrandText).toBeUndefined();
    await h.service.confirm(T, R, created.id);
    const dto = h.appointments!.create.mock.calls[0][2];
    expect(dto.vehicleBrandText).toBeUndefined();
    expect(dto.vehicleModelText).toBeUndefined();
  });

  it('PATCH: corrige, vacío borra, no reaparece; vehicleId + marca → 400; elegir vehículo los borra', async () => {
    const { h, created } = await draft(appt({ vehicle: VEH }), {
      text: TEXT_TEMP,
    });
    const edited = await patch(h, created.id, 0, {
      vehicleBrandText: 'Renault',
      vehicleModelText: '',
    });
    expect(edited.actions[0].resolved).toMatchObject({
      vehicleBrandText: 'Renault',
      vehicleEdited: true,
    });
    expect(edited.actions[0].resolved.vehicleModelText).toBeUndefined();
    const again = await patch(h, created.id, 1, { customerContactName: 'Ana' });
    expect(again.actions[0].resolved).toMatchObject({
      vehicleBrandText: 'Renault',
    });
    expect(again.actions[0].resolved.vehicleModelText).toBeUndefined();
    await expect(
      patch(h, created.id, 2, { vehicleId: 'veh-1', vehicleBrandText: 'Seat' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    const chosen = await patch(h, created.id, 2, { vehicleId: 'veh-1' });
    expect(chosen.actions[0].resolved.vehicleId).toBe('veh-1');
    expect(chosen.actions[0].resolved.vehicleBrandText).toBeUndefined();
    expect(chosen.actions[0].resolved.vehicleModelText).toBeUndefined();
  });

  it('cita de seguimiento: hereda marca y modelo de la OT con matrícula temporal', async () => {
    const h = buildHarness({
      appointments: true,
      completion: appt({}, null as any),
    });
    h.db.workOrders.push({
      id: 'wo-temp',
      tenantId: T,
      internalNumber: 'OT-7',
      title: null,
      status: 'IN_PROGRESS',
      createdAt: new Date(),
      vehiclePlateText: '9876 KLM',
      vehicleBrandText: 'Seat',
      vehicleModelText: 'Ibiza',
      invoicedAt: null,
      vehicleId: null,
      vehicle: null,
    });
    const created = await h.service.create(T, R, {
      text: 'cita el jueves a las 10 para aceite',
      contextWorkOrderId: 'wo-temp',
    });
    expect(created.actions[0].resolved).toMatchObject({
      vehiclePlateText: '9876 KLM',
      vehicleBrandText: 'Seat',
      vehicleModelText: 'Ibiza',
    });
  });

  it('«Volver a hablar»: si lo dictado cambia, no se arrastra la marca anterior', async () => {
    const h = buildHarness({
      appointments: true,
      completion: appt({ vehicle: VEH }),
    });
    const created = await h.service.create(T, R, { text: TEXT_TEMP });
    h.completeJson.mockResolvedValue(
      appt({ vehicle: { brand: 'Ford', model: null } }),
    );
    const redone = await h.service.redictate(T, R, created.id, {
      revision: created.revision,
      text: TEXT_TEMP + ', mejor un Ford',
    } as any);
    expect(redone.actions[0].resolved.vehicleBrandText).toBe('Ford');
    expect(redone.actions[0].resolved.vehicleModelText).toBeUndefined();
  });
});

describe('capacidades', () => {
  it('el tipo nuevo figura con su política por rol', async () => {
    const { rolePolicyFor } = await import('./lib/action-policy');
    expect(rolePolicyFor('CREATE_APPOINTMENT', Role.RECEPTIONIST).mode).toBe(
      'TAP',
    );
    expect(rolePolicyFor('CREATE_APPOINTMENT', Role.MECHANIC)).toEqual({
      mode: 'BLOCKED',
      reason: 'Tu rol no gestiona citas',
    });
  });
});

// ------------------------------------------------------------------ T-0032: cita de día sin hora

const FRIDAY = {
  mode: 'ON_DAY',
  day: { kind: 'WEEKDAY', weekday: 5 },
  time: null,
  partOfDay: 'ANY',
};
const DAY_ID = '2026-12-04||';
const dayConflict = (code: string, message: string) => ({ code, message });
const CLOSED = dayConflict('SHOP_CLOSED', 'El taller está cerrado ese día.');
const OVERLOADED = dayConflict('DAY_OVERLOADED', 'Ese día ya está completo.');
const ABSENT = dayConflict('MECHANIC_ABSENT', 'Juan no trabaja ese día.');
const dayPlacement =
  (conflicts: { code: string; message: string }[]) =>
  async (_t: string, items: any[]) => ({
    items: items.map((i) => ({ key: i.key, conflicts })),
  });

describe('cita de día sin hora por voz (D-211, D-215)', () => {
  it('«el viernes»: cita de día sin hora por defecto y los huecos de ese día como alternativa', async () => {
    const { h, action } = await draft(appt({ when: FRIDAY }));
    expect(action.status).toBe('READY');
    expect(action.resolved.slot).toEqual({
      id: DAY_ID,
      startAt: null,
      endAt: null,
      scheduledDate: '2026-12-04',
      mechanicId: null,
      bayId: null,
      label: 'viernes 4 de diciembre · sin hora',
      dayLabel: 'viernes 4 de diciembre',
    });
    expect(action.resolved.slotSource).toBe('SUGGESTED');
    expect(action.resolved.acceptedConflicts).toEqual([]);
    expect(action.doubts).toHaveLength(1);
    const [doubt] = action.doubts;
    expect(doubt).toMatchObject({
      field: 'slot',
      kind: 'CHOICE',
      defaultOptionId: DAY_ID,
    });
    expect(doubt.options).toHaveLength(4);
    expect(doubt.options![0]).toEqual({
      id: DAY_ID,
      label: 'viernes 4 de diciembre · sin hora',
    });
    expect(doubt.options![1].label).not.toMatch(/sin hora/);
    expect(h.capacity!.suggest).toHaveBeenCalledWith(
      T,
      expect.objectContaining({ fromDate: '2026-12-04', horizonDays: 1 }),
    );
    expect(h.capacity!.checkDayOnly).toHaveBeenCalledWith(T, [
      expect.objectContaining({ date: '2026-12-04', durationMinutes: 30 }),
    ]);
    expect(h.capacity!.checkPlacements).not.toHaveBeenCalled();
    expect(JSON.stringify(action.resolved)).not.toContain('00:00');
  });

  it('con mecánico dictado: el id y la etiqueta llevan su nombre', async () => {
    const { action } = await draft(
      appt({ when: FRIDAY, mechanicHint: 'Juan' }),
    );
    expect(action.resolved.slot).toMatchObject({
      id: `2026-12-04|${MECH_JUAN}|`,
      mechanicId: MECH_JUAN,
      label: 'viernes 4 de diciembre · sin hora · Juan Pérez',
    });
  });

  it('hoy, mañana o una fecha concreta también son de día sin hora', async () => {
    for (const day of [{ kind: 'TOMORROW' }, { kind: 'DATE', date: '15-12' }]) {
      const { action } = await draft(appt({ when: { ...FRIDAY, day } }));
      expect(action.resolved.slot).toMatchObject({ startAt: null });
    }
  });

  it('día completo o mecánico ausente: avisos aceptados que no frenan', async () => {
    const h = buildHarness({
      appointments: true,
      completion: appt({ when: FRIDAY, mechanicHint: 'Juan' }),
    });
    h.capacity!.checkDayOnly.mockImplementation(
      dayPlacement([OVERLOADED, ABSENT]),
    );
    const created = await h.service.create(T, R, { text: TEXT });
    const a = created.actions[0];
    expect(a.status).toBe('READY');
    expect(a.warnings).toEqual(
      expect.arrayContaining([OVERLOADED.message, ABSENT.message]),
    );
    expect(a.resolved.acceptedConflicts).toEqual([
      'DAY_OVERLOADED',
      'MECHANIC_ABSENT',
    ]);
    expect((await h.service.confirm(T, R, created.id)).status).toBe('APPLIED');
  });

  it('día cerrado: aviso y huecos desde ese día, sin cita elegida (como una hora imposible)', async () => {
    const h = buildHarness({
      appointments: true,
      completion: appt({ when: FRIDAY }),
    });
    h.capacity!.checkDayOnly.mockImplementation(dayPlacement([CLOSED]));
    const created = await h.service.create(T, R, { text: TEXT });
    const a = created.actions[0];
    expect(a.status).toBe('NEEDS_INPUT');
    expect(a.warnings).toContain(CLOSED.message);
    expect(a.resolved.slot).toBeNull();
    expect(a.doubts[0]).toMatchObject({ field: 'slot', kind: 'MULTIPLE' });
    expect(a.doubts[0].options).toHaveLength(3);
    expect(h.capacity!.suggest).toHaveBeenCalledWith(
      T,
      expect.objectContaining({ fromDate: '2026-12-04', horizonDays: 21 }),
    );
  });

  it('día + parte del día, «la semana que viene», hora exacta y primer hueco: no cambian', async () => {
    for (const when of [
      { ...FRIDAY, partOfDay: 'AM' },
      { ...FRIDAY, partOfDay: 'PM' },
      { ...FRIDAY, day: { kind: 'NEXT_WEEK' } },
      FIRST_FREE,
      THURSDAY_10,
    ]) {
      const { h, action } = await draft(appt({ when }));
      expect(action.resolved.slot).toMatchObject({
        startAt: expect.any(String),
      });
      expect(h.capacity!.checkDayOnly).not.toHaveBeenCalled();
    }
  });

  it('PATCH slotId: de «sin hora» a un hueco y de vuelta; la lista se conserva', async () => {
    const { h, created } = await draft(appt({ when: FRIDAY }));
    const options = created.actions[0].doubts[0].options!;
    const timed = await patch(h, created.id, created.revision, {
      slotId: options[1].id,
    });
    expect(timed.actions[0].resolved.slot).toMatchObject({ id: options[1].id });
    expect(timed.actions[0].doubts[0]).toMatchObject({
      kind: 'CHOICE',
      defaultOptionId: options[1].id,
    });
    expect(timed.actions[0].doubts[0].options!.map((o) => o.id)).toEqual(
      options.map((o) => o.id),
    );
    const back = await patch(h, created.id, timed.revision, {
      slotId: DAY_ID,
    });
    expect(back.actions[0].resolved.slot).toMatchObject({
      id: DAY_ID,
      startAt: null,
      scheduledDate: '2026-12-04',
    });
    expect(back.actions[0].doubts[0].defaultOptionId).toBe(DAY_ID);
  });

  it('PATCH scheduledDate: «Sin hora» desde un hueco con hora; se conserva al corregir otra cosa', async () => {
    const { h, created } = await draft(appt());
    const day = await patch(h, created.id, created.revision, {
      scheduledDate: '2026-12-08',
    });
    expect(day.actions[0].resolved).toMatchObject({
      slotSource: 'CUSTOM',
      slot: {
        id: '2026-12-08||',
        startAt: null,
        scheduledDate: '2026-12-08',
        label: 'martes 8 de diciembre · sin hora',
      },
    });
    const notes = await patch(h, created.id, day.revision, { notes: 'x' });
    expect(notes.actions[0].resolved.slot).toMatchObject({
      scheduledDate: '2026-12-08',
      startAt: null,
    });
    // Cambiar de mecánico conserva el día elegido a mano.
    const mech = await patch(h, created.id, notes.revision, {
      mechanicId: MECH_LUIS,
    });
    expect(mech.actions[0].resolved.slot).toMatchObject({
      id: `2026-12-08|${MECH_LUIS}|`,
      scheduledDate: '2026-12-08',
    });
  });

  it('PATCH scheduledDate: con slotId o startAt, pasado o imposible → 400 sin guardar', async () => {
    const { h, created } = await draft(appt());
    for (const body of [
      { scheduledDate: '2026-12-08', slotId: DAY_ID },
      { scheduledDate: '2026-12-08', startAt: '2026-12-09T09:00:00.000Z' },
      { scheduledDate: '2026-12-02' },
      { scheduledDate: '2026-02-30' },
    ])
      await expect(
        patch(h, created.id, created.revision, body),
      ).rejects.toThrow(BadRequestException);
    expect(h.db.drafts[0].actions[0].resolved.slot.startAt).toBe(
      '2026-12-10T09:00:00.000Z',
    );
  });

  it('PATCH scheduledDate: día cerrado → 400', async () => {
    const { h, created } = await draft(appt());
    h.capacity!.checkDayOnly.mockImplementation(dayPlacement([CLOSED]));
    await expect(
      patch(h, created.id, created.revision, { scheduledDate: '2026-12-06' }),
    ).rejects.toThrow(CLOSED.message);
  });

  it('PATCH slotId de día: mecánico de otro tenant, con elevador o malformado → 400', async () => {
    const { h, created } = await draft(appt({ when: FRIDAY }));
    for (const slotId of [
      `2026-12-04|${OTHER_TENANT_MECH}|`,
      `2026-12-04|${MECH_JUAN}|${BAY_1}`,
      '2026-02-30||',
      '2026-12-04|juan|',
    ])
      await expect(
        patch(h, created.id, created.revision, { slotId }),
      ).rejects.toThrow(BadRequestException);
    h.db.expectAllScopedTo(T);
  });

  it('PATCH slotId de día en el pasado → 400', async () => {
    const { h, created } = await draft(appt({ when: FRIDAY }));
    await expect(
      patch(h, created.id, created.revision, { slotId: '2026-12-02||' }),
    ).rejects.toThrow('Ese día ya ha pasado');
  });
});

describe('aplicar la cita de día sin hora', () => {
  it('crea con slots[{scheduledDate}] sin startAt, autoPlace ni elevador (igual que el formulario)', async () => {
    const { h, created } = await draft(
      appt({ when: FRIDAY, mechanicHint: 'Juan' }),
    );
    const confirmed = await h.service.confirm(T, R, created.id);
    expect(confirmed.status).toBe('APPLIED');
    expect(confirmed.actions[0].result).toEqual({
      appointmentId: 'apt-1',
      startAt: null,
      scheduledDate: '2026-12-04',
    });
    const dto = h.appointments!.create.mock.calls[0][2];
    expect(dto.slots).toHaveLength(1);
    const slot = { ...dto.slots[0] };
    expect(slot).toEqual({
      // Como con hora, la visita lleva la etiqueta del hueco resuelto.
      label: 'viernes 4 de diciembre · sin hora · Juan Pérez',
      durationMinutes: 30,
      scheduledDate: '2026-12-04',
      mechanicId: MECH_JUAN,
      requiresBay: true,
    });
    expect(slot).not.toHaveProperty('startAt');
    expect(slot).not.toHaveProperty('bayId');
    expect(slot).not.toHaveProperty('autoPlace');
    expect(h.capacity!.checkPlacements).not.toHaveBeenCalled();
  });

  it('elegido «sin hora» tras ver los huecos: se crea sin hora; elegido un hueco, con hora', async () => {
    const { h, created } = await draft(appt({ when: FRIDAY }));
    const options = created.actions[0].doubts[0].options!;
    await patch(h, created.id, created.revision, { slotId: options[2].id });
    await h.service.confirm(T, R, created.id);
    expect(h.appointments!.create.mock.calls[0][2].slots[0]).toMatchObject({
      startAt: expect.any(String),
    });
  });

  const applyRaw = (
    h: ReturnType<typeof buildHarness>,
    slot: Record<string, unknown>,
    extra: Record<string, unknown> = {},
  ) =>
    h.registry
      .get('CREATE_APPOINTMENT')!
      .apply({ tenantId: T, userId: R.userId, role: R.role, draftId: 'd' }, {
        key: 'a1',
        type: 'CREATE_APPOINTMENT',
        resolved: {
          vehicleId: 'veh-1',
          jobs: [{ name: 'aceite', minutes: 30, requiresBay: false }],
          acceptedConflicts: [],
          slot,
          ...extra,
        },
      } as any);
  const DAY_SLOT = {
    id: DAY_ID,
    startAt: null,
    endAt: null,
    scheduledDate: '2026-12-04',
    mechanicId: null,
    bayId: null,
    label: 'viernes 4 de diciembre · sin hora',
  };

  it('día cerrado al confirmar → 409 y no se crea', async () => {
    const h = buildHarness({ appointments: true });
    h.capacity!.checkDayOnly.mockImplementation(dayPlacement([CLOSED]));
    await expect(applyRaw(h, DAY_SLOT)).rejects.toThrow(
      `El día ya no es posible: ${CLOSED.message}`,
    );
    expect(h.appointments!.create).not.toHaveBeenCalled();
  });

  it('día que se ha llenado o mecánico ausente entre medias → 409; si ya estaba aceptado, pasa', async () => {
    const h = buildHarness({ appointments: true });
    h.capacity!.checkDayOnly.mockImplementation(
      dayPlacement([OVERLOADED, ABSENT]),
    );
    await expect(applyRaw(h, DAY_SLOT)).rejects.toThrow('El día se ha ocupado');
    await expect(
      applyRaw(h, DAY_SLOT, { acceptedConflicts: ['DAY_OVERLOADED'] }),
    ).rejects.toThrow(ABSENT.message);
    expect(h.appointments!.create).not.toHaveBeenCalled();
    await applyRaw(h, DAY_SLOT, {
      acceptedConflicts: ['DAY_OVERLOADED', 'MECHANIC_ABSENT'],
    });
    expect(h.appointments!.create).toHaveBeenCalledTimes(1);
  });

  it('día pasado → 409; elevador → 400; mecánico ajeno al taller → 409', async () => {
    const h = buildHarness({ appointments: true });
    await expect(
      applyRaw(h, { ...DAY_SLOT, scheduledDate: '2026-12-02' }),
    ).rejects.toThrow('El día de la cita ya ha pasado');
    await expect(applyRaw(h, { ...DAY_SLOT, bayId: BAY_1 })).rejects.toThrow(
      BadRequestException,
    );
    await expect(
      applyRaw(h, { ...DAY_SLOT, mechanicId: OTHER_TENANT_MECH }),
    ).rejects.toThrow('El mecánico del hueco ya no está disponible');
    await expect(
      applyRaw(h, { ...DAY_SLOT, scheduledDate: '2026-02-30' }),
    ).rejects.toThrow(BadRequestException);
    expect(h.appointments!.create).not.toHaveBeenCalled();
  });

  it('hoy cuenta como día válido (se compara con la fecha del taller, no con la hora)', async () => {
    const h = buildHarness({ appointments: true });
    await applyRaw(h, { ...DAY_SLOT, scheduledDate: '2026-12-03' });
    expect(h.appointments!.create).toHaveBeenCalledTimes(1);
  });
});
