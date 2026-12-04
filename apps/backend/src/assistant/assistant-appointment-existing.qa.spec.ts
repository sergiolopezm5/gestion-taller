/**
 * QA de T-0024 (acciones sobre citas existentes): lo que no cubren los specs de backend.
 * Roles con el `RolesGuard` real, privacidad a nivel de intérprete, aislamiento entre tenants,
 * salidas hostiles, cambios concurrentes (FAILED y recuperación con `refreshSlots`),
 * idempotencia, reactivar, añadir trabajos y asignar mecánico.
 * Reloj fijo: jueves 3-dic-2026, 10:00 en Madrid.
 */
import {
  BadRequestException,
  ExecutionContext,
  ValidationPipe,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Role } from '@prisma/client';
import { RolesGuard } from '../common/guards/roles.guard';
import { AssistantController } from './assistant.controller';
import { AssistantSettingsService } from './assistant-settings.service';
import { UpdateDraftDto } from './dto/assistant.dto';
import { NOTICE_AI_NOT_CONFIGURED } from './lib/assistant-notices';
import {
  MECH_JUAN,
  MECH_LUIS,
  T,
  T2,
  buildHarness,
  llmJson,
} from './testing/harness';

const NOW = new Date('2026-12-03T09:00:00Z');
const ACTORS: Record<Role, { userId: string; role: Role }> = {
  MECHANIC: { userId: 'u-m', role: Role.MECHANIC },
  RECEPTIONIST: { userId: 'u-r', role: Role.RECEPTIONIST },
  ADMINISTRATION: { userId: 'u-ad', role: Role.ADMINISTRATION },
  ADMIN: { userId: 'u-a', role: Role.ADMIN },
  SUPERADMIN: { userId: 'u-sa', role: Role.SUPERADMIN },
};
const R = ACTORS.RECEPTIONIST;
const FOREIGN_UUID = '99999999-9999-4999-8999-999999999999';
const TEXT = 'la cita de la 1234 BCD';

const TYPES = [
  'RESCHEDULE_APPOINTMENT',
  'SET_APPOINTMENT_STATUS',
  'ADD_APPOINTMENT_JOBS',
  'ASSIGN_APPOINTMENT_MECHANIC',
] as const;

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

// ------------------------------------------------------------------ utilidades

const llm = (
  action: Record<string, unknown>,
  plate: string | null = '[MATRICULA_1]',
) => llmJson({ plate, actions: [action], notUnderstood: [] });
const reschedule = (extra: Record<string, unknown> = {}) =>
  llm({
    type: 'RESCHEDULE_APPOINTMENT',
    target: null,
    when: MONDAY_9,
    mechanicHint: null,
    ...extra,
  });
const setStatus = (status: string, extra: Record<string, unknown> = {}) =>
  llm({ type: 'SET_APPOINTMENT_STATUS', target: null, status, ...extra });
const addJobs = (jobs: unknown[]) =>
  llm({ type: 'ADD_APPOINTMENT_JOBS', target: null, jobs });
const assign = (mechanicHint: string | null) =>
  llm({ type: 'ASSIGN_APPOINTMENT_MECHANIC', target: null, mechanicHint });

const COMPLETIONS: Record<(typeof TYPES)[number], string> = {
  RESCHEDULE_APPOINTMENT: reschedule(),
  SET_APPOINTMENT_STATUS: setStatus('CANCELLED'),
  ADD_APPOINTMENT_JOBS: addJobs([{ name: 'revisar frenos', minutes: 30 }]),
  ASSIGN_APPOINTMENT_MECHANIC: assign('Luis'),
};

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
  opts: {
    actor?: { userId: string; role: Role };
    rows?: Record<string, unknown>[];
    text?: string;
  } = {},
) {
  const h = buildHarness({ appointments: true, completion });
  h.db.appointments.push(...(opts.rows ?? [appointment()]));
  const created = await h.service.create(T, opts.actor ?? R, {
    text: opts.text ?? TEXT,
  });
  return { h, created, action: created.actions[0] };
}

const patch = (
  h: ReturnType<typeof buildHarness>,
  id: string,
  revision: number,
  resolved: Record<string, unknown>,
  actor: { userId: string; role: Role } = R,
) =>
  h.service.update(T, actor, id, {
    revision,
    actions: [{ key: 'a1', resolved }],
  } as any);

const row = (h: ReturnType<typeof buildHarness>, id = 'apt-x') =>
  h.db.appointments.find((a) => a.id === id)!;

/** Todas las llamadas a los servicios de la agenda y de aplicar. */
const writes = (h: ReturnType<typeof buildHarness>) => [
  h.appointments!.create,
  h.appointments!.update,
  h.appointments!.setStatus,
  h.workSlots!.update,
];
const expectNoWrites = (h: ReturnType<typeof buildHarness>) => {
  for (const fn of writes(h)) expect(fn).not.toHaveBeenCalled();
};

// ------------------------------------------------------------------ roles y plan

describe('Roles · RolesGuard real + matriz del servicio', () => {
  const guard = new RolesGuard(new Reflector());
  const ctx = (handler: (...a: never[]) => unknown, role: Role) =>
    ({
      getHandler: () => handler,
      getClass: () => AssistantController,
      switchToHttp: () => ({ getRequest: () => ({ user: { role } }) }),
    }) as unknown as ExecutionContext;
  const proto = AssistantController.prototype as any;

  it.each(Object.values(Role))(
    '%s pasa el guard de los endpoints del borrador (la política por acción decide después)',
    (role) => {
      for (const name of [
        'createDraft',
        'updateDraft',
        'confirm',
        'redictate',
        'capabilities',
      ])
        expect({ name, ok: guard.canActivate(ctx(proto[name], role)) }).toEqual(
          { name, ok: true },
        );
    },
  );

  const cases = TYPES.flatMap((type) =>
    Object.values(Role).map(
      (role) =>
        [type, role, role === Role.MECHANIC ? 'BLOCKED' : 'TAP'] as const,
    ),
  );
  it.each(cases)('%s · %s → %s', async (type, role, mode) => {
    const actor = ACTORS[role];
    const { h, created, action } = await setup(COMPLETIONS[type], { actor });
    expect(action.type).toBe(type);
    if (mode === 'BLOCKED') {
      expect(action).toMatchObject({
        status: 'BLOCKED',
        blockedReason: 'Tu rol no gestiona citas',
      });
      await expect(
        h.service.confirm(T, actor, created.id),
      ).rejects.toBeInstanceOf(BadRequestException);
      expectNoWrites(h);
      return;
    }
    expect(action.status).toBe('READY');
    const done = await h.service.confirm(T, actor, created.id);
    // Un toque: nunca pasa por la bandeja de aprobación.
    expect(done.status).toBe('APPLIED');
    // Tenant y usuario del JWT, nunca del borrador.
    if (type === 'ADD_APPOINTMENT_JOBS')
      expect(h.appointments!.update).toHaveBeenCalledWith(
        T,
        'apt-x',
        expect.any(Object),
        actor.userId,
      );
    else if (type === 'SET_APPOINTMENT_STATUS')
      expect(h.appointments!.setStatus).toHaveBeenCalledWith(
        T,
        'apt-x',
        'CANCELLED',
      );
    else
      expect(h.workSlots!.update).toHaveBeenCalledWith(
        T,
        'slot-1',
        expect.any(Object),
      );
  });

  it('un MECHANIC que corrige (PATCH) una acción bloqueada no la desbloquea', async () => {
    const actor = ACTORS.MECHANIC;
    const { h, created } = await setup(COMPLETIONS.SET_APPOINTMENT_STATUS, {
      actor,
    });
    await patch(h, created.id, created.revision, { refreshSlots: true }, actor)
      .then(async (out) => {
        expect(out.actions[0].status).toBe('BLOCKED');
      })
      .catch((e) => expect(e).toBeInstanceOf(BadRequestException));
    await expect(h.service.confirm(T, actor, created.id)).rejects.toThrow();
    expectNoWrites(h);
  });

  describe('capabilities', () => {
    function settingsFor(
      h: ReturnType<typeof buildHarness>,
      row: Record<string, unknown>,
    ) {
      const prisma = {
        tenantSettings: { findFirst: jest.fn(async () => ({ ...row })) },
      };
      const aiSettings = {
        resolve: jest.fn().mockResolvedValue({ provider: 'x' }),
      };
      return new AssistantSettingsService(
        prisma as any,
        {} as any,
        h.registry,
        aiSettings as any,
      );
    }

    it.each(
      TYPES.flatMap((type) =>
        Object.values(Role).map((role) => [type, role] as const),
      ),
    )('%s para %s', async (type, role) => {
      const h = buildHarness({ appointments: true });
      const caps = await settingsFor(h, {
        voiceAssistantEnabled: true,
        voiceAiAllowed: true,
      }).getCapabilities(T, role);
      expect(caps.actions[type]).toEqual(
        role === Role.MECHANIC
          ? { mode: 'BLOCKED', reason: 'Tu rol no gestiona citas' }
          : { mode: 'TAP', reason: null },
      );
    });

    it('sin los appliers registrados, los cuatro tipos son «Disponible próximamente»', async () => {
      const h = buildHarness({ appointments: false });
      const s = settingsFor(h, {
        voiceAssistantEnabled: true,
        voiceAiAllowed: true,
      });
      for (const role of Object.values(Role)) {
        const caps = await s.getCapabilities(T, role);
        for (const type of TYPES)
          expect(caps.actions[type]).toEqual({
            mode: 'BLOCKED',
            reason: 'Disponible próximamente',
          });
      }
    });
  });

  describe('sin plan o sin LLM', () => {
    it.each(Object.values(Role))(
      '%s sin voiceAi: sin acción, sin llamar al LLM y con aviso',
      async (role) => {
        const h = buildHarness({ appointments: true, voiceAi: false });
        h.db.appointments.push(appointment());
        const out = await h.service.create(T, ACTORS[role], {
          text: 'anula la cita de la 1234 BCD',
        });
        expect(out.actions).toEqual([]);
        expect(out.usedAi).toBe(false);
        expect(out.notice).toEqual(expect.any(String));
        expect(h.completeJson).not.toHaveBeenCalled();
        expectNoWrites(h);
      },
    );

    it('con voiceAi y sin LLM configurado: «Falta configurar la IA del taller.»', async () => {
      const h = buildHarness({
        appointments: true,
        completion: COMPLETIONS.SET_APPOINTMENT_STATUS,
      });
      h.db.appointments.push(appointment());
      (h.interpreter as any).aiSettings.resolve.mockResolvedValue(null);
      const out = await h.service.create(T, R, { text: TEXT });
      expect(out.actions).toEqual([]);
      expect(out.notice).toBe(NOTICE_AI_NOT_CONFIGURED);
      expect(h.completeJson).not.toHaveBeenCalled();
    });
  });
});

// ------------------------------------------------------------------ privacidad

describe('Privacidad · lo que sale al LLM', () => {
  const SECRET_TITLE = 'Revision secreta Zeta';
  const rows = () => [
    appointment({
      title: SECRET_TITLE,
      workOrderId: 'wo-1',
      vehicle: { plate: '1234 BCD', customer: { name: 'Luis García' } },
      customerName: 'Luis García',
      customerPhone: '600123456',
      jobs: [{ ...JOB, name: 'Trabajo confidencial Omega' }],
    }),
  ];
  const LEAK =
    /Revision secreta|Zeta|Omega|Luis|Garc[ií]a|600123456|apt-x|slot-1|veh-1|wo-1|1234 ?BCD|tenant-1/i;

  it.each([
    ['anular', 'anula la cita de la 1234 BCD', setStatus('CANCELLED')],
    ['mover', 'mueve la cita de la 1234 BCD al lunes a las 9', reschedule()],
    [
      'añadir trabajos',
      'añade a la cita de la 1234 BCD revisar frenos',
      addJobs([{ name: 'revisar frenos', minutes: null }]),
    ],
    ['asignar', 'asigna a Luis la cita de la 1234 BCD', assign('Luis')],
  ])(
    '%s: ni título, ni cliente, ni ids, ni la matrícula en claro; sí el marcador',
    async (_n, text, completion) => {
      const { h } = await setup(completion, { text, rows: rows() });
      const sent = h.completeJson.mock.calls[0][0] as {
        system: string;
        user: string;
      };
      const all = `${sent.system}\n${sent.user}`;
      // El nombre de pila del mecánico dictado es parte de la frase (hint), no un dato de la cita.
      expect(all.replace(/asigna a Luis/i, '')).not.toMatch(LEAK);
      expect(sent.user).toContain('[MATRICULA_1]');
    },
  );

  it('la matrícula dicha con palabras tampoco llega en claro', async () => {
    const { h } = await setup(setStatus('CANCELLED'), {
      text: 'anula la cita de la uno dos tres cuatro be ce de',
      rows: rows(),
    });
    const sent = h.completeJson.mock.calls[0][0] as { user: string };
    expect(sent.user).not.toMatch(
      /uno dos tres cuatro|be ce de|1234|bcd|\bbcd\b/i,
    );
  });

  it('«Volver a hablar» tras resolver la cita: el LLM no recibe ni candidatas ni la cita resuelta', async () => {
    const { h, created } = await setup(setStatus('CANCELLED'), {
      rows: [
        ...rows(),
        appointment({
          id: 'apt-y',
          title: 'Otra revision secreta',
          startAt: new Date('2026-12-08T08:00:00Z'),
        }),
      ],
    });
    // Dos candidatas: la duda lleva etiquetas con título y matrícula.
    expect(created.actions[0].resolved.candidates).toHaveLength(2);
    h.completeJson.mockClear();
    await h.service.redictate(T, R, created.id, {
      revision: created.revision,
      text: 'mejor la de la 1234 BCD del lunes, anúlala',
    } as any);
    const sent = h.completeJson.mock.calls[0][0] as {
      system: string;
      user: string;
    };
    expect(`${sent.system}\n${sent.user}`).not.toMatch(
      /Revision secreta|Zeta|Omega|Luis|apt-|slot-|1234 ?BCD/i,
    );
    // Sí lleva la pista del estado pedido (no es un dato del cliente).
    expect(sent.user).toMatch(/CANCELLED/);
  });

  it('el contacto dicho al añadir trabajos tampoco sale (nombre y teléfono tokenizados)', async () => {
    const { h } = await setup(addJobs([{ name: 'frenos', minutes: 30 }]), {
      text: 'a la cita de la 1234 BCD añade frenos, cliente Luis García, llámale al 600 12 34 56',
    });
    const sent = h.completeJson.mock.calls[0][0] as { user: string };
    expect(sent.user).not.toMatch(/Luis|Garc|600 ?12|1234 ?BCD/i);
  });
});

// ------------------------------------------------------------------ aislamiento

describe('Aislamiento entre tenants', () => {
  const foreign = (extra: Record<string, unknown> = {}) =>
    appointment({ id: 'apt-z', tenantId: T2, ...extra });

  it.each(TYPES)(
    '%s: PATCH con appointmentId de otro tenant → 400, no se guarda nada',
    async (type) => {
      const { h, created } = await setup(COMPLETIONS[type], {
        rows: [appointment(), foreign()],
      });
      const before = JSON.stringify(h.db.drafts[0]);
      await expect(
        patch(h, created.id, created.revision, { appointmentId: 'apt-z' }),
      ).rejects.toThrow('no es una de las candidatas');
      expect(JSON.stringify(h.db.drafts[0])).toBe(before);
      expectNoWrites(h);
    },
  );

  it('una cita de otro tenant nunca está entre las candidatas ni en las opciones de la duda', async () => {
    const { h, action } = await setup(COMPLETIONS.SET_APPOINTMENT_STATUS, {
      rows: [
        appointment(),
        appointment({
          id: 'apt-y',
          startAt: new Date('2026-12-08T08:00:00Z'),
        }),
        foreign(),
        foreign({ id: 'apt-z2' }),
      ],
    });
    expect(action.status).toBe('NEEDS_INPUT');
    const options = action.doubts[0].options!.map((o) => o.id);
    expect(options.sort()).toEqual(['apt-x', 'apt-y']);
    expect(JSON.stringify(action.resolved)).not.toMatch(/apt-z/);
    h.db.expectAllScopedTo(T);
  });

  it('si solo hay cita de otro tenant, no se encuentra: BLOQUEADA sin pistas de la ajena', async () => {
    const { h, action } = await setup(COMPLETIONS.SET_APPOINTMENT_STATUS, {
      rows: [foreign()],
    });
    expect(action.status).toBe('BLOCKED');
    expect(action.blockedReason).toContain('No encuentro ninguna cita');
    expect(JSON.stringify(action)).not.toMatch(/apt-z/);
    expectNoWrites(h);
  });

  it('PATCH mechanicId de otro tenant → 400 y no se guarda (mover y asignar)', async () => {
    for (const type of [
      'RESCHEDULE_APPOINTMENT',
      'ASSIGN_APPOINTMENT_MECHANIC',
    ] as const) {
      const { h, created } = await setup(COMPLETIONS[type]);
      const before = JSON.stringify(h.db.drafts[0]);
      await expect(
        patch(h, created.id, created.revision, { mechanicId: FOREIGN_UUID }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(JSON.stringify(h.db.drafts[0])).toBe(before);
    }
  });

  it.each([
    ['mecánico', `2026-12-10T09:00:00.000Z|${FOREIGN_UUID}|`],
    ['elevador', `2026-12-10T09:00:00.000Z||${FOREIGN_UUID}`],
    [
      'mecánico del taller con elevador ajeno',
      `2026-12-10T09:00:00.000Z|${MECH_JUAN}|${FOREIGN_UUID}`,
    ],
  ])(
    'mover: slotId con %s de otro tenant → 400 y no se guarda',
    async (_n, slotId) => {
      const { h, created } = await setup(reschedule({ when: FIRST_FREE }));
      const before = JSON.stringify(h.db.drafts[0]);
      await expect(
        patch(h, created.id, created.revision, { slotId }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(JSON.stringify(h.db.drafts[0])).toBe(before);
    },
  );

  it('PATCH jobs con ids ajenos: no llegan a lo guardado ni al update', async () => {
    const { h, created } = await setup(
      addJobs([{ name: 'revisar frenos', minutes: null }]),
    );
    h.estimations!.estimate.mockResolvedValue({
      jobs: [{ key: 'j0', name: 'x', suggestion: null }],
    });
    const out = await patch(h, created.id, created.revision, {
      jobs: [
        {
          name: 'revisar frenos',
          estimatedMinutes: 20,
          id: 'job-ajeno',
          appointmentId: 'apt-z',
          tenantId: T2,
        },
      ],
    });
    expect(JSON.stringify(out.actions[0].resolved)).not.toMatch(
      /job-ajeno|apt-z|tenant-2/,
    );
    await h.service.confirm(T, R, created.id);
    const sent = h.appointments!.update.mock.calls[0][2].jobs;
    expect(sent.map((j: any) => j.id)).toEqual(['job-1', undefined]);
    expect(JSON.stringify(sent)).not.toMatch(/job-ajeno|apt-z|tenant-2/);
  });

  it('el DTO real rechaza un appointmentId que no es UUID y descarta campos ajenos', async () => {
    const pipe = new ValidationPipe({ transform: true, whitelist: true });
    const meta = { type: 'body', metatype: UpdateDraftDto } as const;
    await expect(
      pipe.transform(
        {
          revision: 1,
          actions: [{ key: 'a1', resolved: { appointmentId: 'x' } }],
        },
        meta,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    const ok: any = await pipe.transform(
      {
        revision: 1,
        actions: [
          {
            key: 'a1',
            resolved: {
              appointmentId: FOREIGN_UUID,
              tenantId: T2,
              status: 'COMPLETED',
              startAt2: 'x',
            },
          },
        ],
      },
      meta,
    );
    expect(ok.actions[0].resolved).toEqual({ appointmentId: FOREIGN_UUID });
  });

  it('el applier relee la cita con el tenantId: un borrador manipulado hacia una cita ajena falla sin escribir', async () => {
    for (const type of TYPES) {
      const { h, created } = await setup(COMPLETIONS[type], {
        rows: [appointment(), foreign()],
      });
      h.db.drafts[0].actions[0].resolved.appointmentId = 'apt-z';
      h.db.wheres.length = 0;
      const out = await h.service.confirm(T, R, created.id);
      expect(out.actions[0]).toMatchObject({
        status: 'FAILED',
        error: 'La cita ya no existe',
      });
      expectNoWrites(h);
      const reads = h.db.wheres.filter((w) => w.op === 'appointment.findFirst');
      expect(reads.length).toBeGreaterThan(0);
      for (const r of reads) expect(r.where.tenantId).toBe(T);
    }
  });

  it('un flujo completo (dictar, corregir, aplicar) solo consulta con el tenant del JWT', async () => {
    const { h, created } = await setup(reschedule({ when: FIRST_FREE }));
    const opt = created.actions[0].doubts[0].options![1].id;
    const edited = await patch(h, created.id, created.revision, {
      slotId: opt,
    });
    await patch(h, created.id, edited.revision, { refreshSlots: true });
    await h.service.confirm(T, R, created.id);
    for (const fn of [
      h.capacity!.getResources,
      h.capacity!.checkPlacements,
      h.capacity!.suggest,
      h.workSlots!.update,
    ])
      for (const call of fn.mock.calls) expect(call[0]).toBe(T);
    h.db.expectAllScopedTo(T);
  });

  it('un mecánico manipulado en el borrador (de otro tenant) no se aplica: FAILED y nada escrito', async () => {
    for (const type of [
      'RESCHEDULE_APPOINTMENT',
      'ASSIGN_APPOINTMENT_MECHANIC',
    ] as const) {
      const { h, created } = await setup(COMPLETIONS[type]);
      const resolved = h.db.drafts[0].actions[0].resolved;
      if (type === 'ASSIGN_APPOINTMENT_MECHANIC')
        resolved.mechanicId = FOREIGN_UUID;
      else
        resolved.slot = {
          ...resolved.slot,
          mechanicId: FOREIGN_UUID,
          id: `${resolved.slot.startAt}|${FOREIGN_UUID}|`,
        };
      const out = await h.service.confirm(T, R, created.id);
      expect(out.actions[0].status).toBe('FAILED');
      expect(out.actions[0].error).toContain('mecánico');
      expectNoWrites(h);
    }
  });

  it('existingJobIds manipulados (ids de otro tenant): FAILED y no se llama a update', async () => {
    const { h, created } = await setup(
      addJobs([{ name: 'frenos', minutes: 30 }]),
    );
    h.db.drafts[0].actions[0].resolved.existingJobIds = ['job-ajeno'];
    const out = await h.service.confirm(T, R, created.id);
    expect(out.actions[0].status).toBe('FAILED');
    expect(out.actions[0].error).toContain('han cambiado');
    expectNoWrites(h);
  });
});

// ------------------------------------------------------------------ salidas hostiles

describe('Salidas hostiles del LLM a nivel de servicio', () => {
  it.each([['COMPLETED'], ['CONFIRMED'], ['DELETED'], ['delete']])(
    'estado %s: la acción no existe, nada que confirmar',
    async (status) => {
      const { h, created } = await setup(setStatus(status));
      expect(created.actions).toEqual([]);
      expect(created.notUnderstood.length).toBeGreaterThan(0);
      expect(created.notice).toEqual(expect.any(String));
      await expect(h.service.confirm(T, R, created.id)).rejects.toThrow();
      expectNoWrites(h);
      expect(row(h).status).toBe('SCHEDULED');
    },
  );

  it('DELETE_APPOINTMENT con id: notUnderstood y la cita sigue ahí', async () => {
    const { h, created } = await setup(
      llm({ type: 'DELETE_APPOINTMENT', appointmentId: 'apt-x' }),
    );
    expect(created.actions).toEqual([]);
    expect(created.notUnderstood).toHaveLength(1);
    expectNoWrites(h);
  });

  it('ids, tenant y estado inyectados en la acción no cambian la cita elegida', async () => {
    const other = appointment({
      id: 'apt-y',
      startAt: new Date('2026-12-08T08:00:00Z'),
      vehicle: { plate: '5678 FGH' },
    });
    const { h, action } = await setup(
      setStatus('CANCELLED', {
        appointmentId: 'apt-y',
        id: 'apt-y',
        tenantId: T2,
        newStatus: 'COMPLETED',
        previousStatus: 'CANCELLED',
      }),
      { rows: [appointment(), other] },
    );
    expect(action.status).toBe('READY');
    expect(action.resolved).toMatchObject({
      appointmentId: 'apt-x',
      newStatus: 'CANCELLED',
      previousStatus: 'SCHEDULED',
    });
    expect(JSON.stringify(action.input)).not.toMatch(/apt-y|tenant-2/);
    await h.service.confirm(T, R, h.db.drafts[0].id);
    expect(h.appointments!.setStatus).toHaveBeenCalledWith(
      T,
      'apt-x',
      'CANCELLED',
    );
  });

  it('varias acciones de cita en un borrador: solo la primera, el resto a «no entendido»', async () => {
    const h = buildHarness({
      appointments: true,
      completion: llmJson({
        plate: '[MATRICULA_1]',
        actions: [
          { type: 'SET_APPOINTMENT_STATUS', target: null, status: 'CANCELLED' },
          {
            type: 'RESCHEDULE_APPOINTMENT',
            target: null,
            when: MONDAY_9,
          },
          { type: 'ASSIGN_APPOINTMENT_MECHANIC', mechanicHint: 'Luis' },
        ],
      }),
    });
    h.db.appointments.push(appointment());
    const out = await h.service.create(T, R, { text: TEXT });
    expect(out.actions.map((a) => a.type)).toEqual(['SET_APPOINTMENT_STATUS']);
    expect(out.notUnderstood).toHaveLength(2);
    await h.service.confirm(T, R, out.id);
    expect(h.appointments!.setStatus).toHaveBeenCalledTimes(1);
    expect(h.workSlots!.update).not.toHaveBeenCalled();
  });

  it('cita existente mezclada con CREATE_APPOINTMENT, MO o material: gana la primera y nada más se crea', async () => {
    const create = {
      type: 'CREATE_APPOINTMENT',
      jobs: [{ name: 'aceite', minutes: 30 }],
      when: MONDAY_9,
    };
    const labor = { type: 'ADD_LABOR', jobHint: 'embrague', minutes: 30 };
    for (const [first, second, expected] of [
      [
        { type: 'SET_APPOINTMENT_STATUS', status: 'CANCELLED' },
        create,
        'SET_APPOINTMENT_STATUS',
      ],
      [
        create,
        { type: 'SET_APPOINTMENT_STATUS', status: 'CANCELLED' },
        'CREATE_APPOINTMENT',
      ],
      [
        { type: 'SET_APPOINTMENT_STATUS', status: 'CANCELLED' },
        labor,
        'SET_APPOINTMENT_STATUS',
      ],
      [
        labor,
        { type: 'SET_APPOINTMENT_STATUS', status: 'CANCELLED' },
        'ADD_LABOR',
      ],
    ] as const) {
      const h = buildHarness({
        appointments: true,
        completion: llmJson({
          plate: '[MATRICULA_1]',
          actions: [first, second],
        }),
      });
      h.db.appointments.push(appointment());
      const out = await h.service.create(T, R, { text: TEXT });
      expect(out.actions.map((a) => a.type)).toEqual([expected]);
      expect(out.notUnderstood).toHaveLength(1);
    }
  });

  it.each([
    ['hora ISO', { day: null, time: '2026-12-04T10:00:00Z' }],
    ['día inventado', { day: { kind: 'AYER' }, time: null }],
    ['target como texto', 'mañana'],
  ])(
    'target hostil (%s): la acción se descarta, no se amplía la búsqueda a otras citas',
    async (_n, target) => {
      const { h, created } = await setup(setStatus('CANCELLED', { target }), {
        rows: [
          appointment(),
          appointment({
            id: 'apt-y',
            startAt: new Date('2026-12-08T08:00:00Z'),
          }),
        ],
      });
      expect(created.actions).toEqual([]);
      expectNoWrites(h);
    },
  );

  it('más de 10 trabajos: llegan 10', async () => {
    const jobs = Array.from({ length: 14 }, (_, i) => ({
      name: `trabajo ${i}`,
      minutes: 10,
    }));
    const { action } = await setup(addJobs(jobs));
    expect((action.resolved.jobs as unknown[]).length).toBe(10);
    expect(action.resolved.durationMinutes).toBe(100);
  });

  it.each([
    ['negativos', -5],
    ['cero', 0],
    ['enormes', 1_000_000_000],
    ['texto', 'mucho'],
  ])(
    'minutos %s al añadir trabajos: nunca se aplican tal cual',
    async (_n, minutes) => {
      const { h, created, action } = await setup(
        addJobs([{ name: 'revisar frenos', minutes }]),
      );
      const jobs = action.resolved.jobs as { minutes: number | null }[];
      for (const j of jobs) {
        expect(j.minutes === null || j.minutes > 0).toBe(true);
        expect(j.minutes === null || j.minutes <= 24 * 60).toBe(true);
      }
      if (action.status === 'READY') {
        await h.service.confirm(T, R, created.id);
        for (const j of h.appointments!.update.mock.calls[0][2].jobs)
          expect(j.durationMinutes).toBeGreaterThan(0);
        for (const j of h.appointments!.update.mock.calls[0][2].jobs)
          expect(j.durationMinutes).toBeLessThanOrEqual(24 * 60);
      }
    },
  );
});

// ------------------------------------------------------------------ cambios concurrentes

describe('Cambios concurrentes entre el dictado y la confirmación', () => {
  it.each([
    ['RESCHEDULE_APPOINTMENT', 'se ha movido'],
    ['SET_APPOINTMENT_STATUS', 'se ha movido'],
    ['ADD_APPOINTMENT_JOBS', 'se ha movido'],
    ['ASSIGN_APPOINTMENT_MECHANIC', 'se ha movido'],
  ] as const)('%s: otro usuario la movió → FAILED', async (type, msg) => {
    const { h, created } = await setup(COMPLETIONS[type]);
    row(h).startAt = new Date('2026-12-09T08:00:00Z');
    row(h).slots[0].startAt = new Date('2026-12-09T08:00:00Z');
    const failed = await h.service.confirm(T, R, created.id);
    expect(failed.status).toBe('OPEN');
    expect(failed.actions[0].status).toBe('FAILED');
    expect(failed.actions[0].error).toContain(msg);
    expectNoWrites(h);
  });

  it.each([
    ['RESCHEDULE_APPOINTMENT', 'está anulada'],
    ['ADD_APPOINTMENT_JOBS', 'está anulada'],
    ['ASSIGN_APPOINTMENT_MECHANIC', 'está anulada'],
  ] as const)(
    '%s: otro usuario la anuló → FAILED; refreshSlots la deja BLOQUEADA («reactívala antes»)',
    async (type, msg) => {
      const { h, created } = await setup(COMPLETIONS[type]);
      row(h).status = 'CANCELLED';
      const failed = await h.service.confirm(T, R, created.id);
      expect(failed.actions[0].error).toContain(msg);
      expectNoWrites(h);
      const again = await patch(h, created.id, failed.revision, {
        refreshSlots: true,
      });
      expect(again.actions[0]).toMatchObject({ status: 'BLOCKED' });
      expect(again.actions[0].blockedReason).toContain('reactívala antes');
      await expect(h.service.confirm(T, R, created.id)).rejects.toThrow(
        BadRequestException,
      );
      expectNoWrites(h);
    },
  );

  it.each(TYPES)(
    '%s: otro usuario la recibió (COMPLETED) → FAILED con el motivo; refreshSlots la bloquea',
    async (type) => {
      const { h, created } = await setup(COMPLETIONS[type]);
      row(h).status = 'COMPLETED';
      const failed = await h.service.confirm(T, R, created.id);
      expect(failed.actions[0].status).toBe('FAILED');
      expect(failed.actions[0].error).toContain('ya se ha recibido');
      expectNoWrites(h);
      const again = await patch(h, created.id, failed.revision, {
        refreshSlots: true,
      });
      expect(again.actions[0].status).toBe('BLOCKED');
      expect(again.actions[0].blockedReason).toContain('ya se ha recibido');
    },
  );

  it.each(TYPES)(
    '%s: la borraron → FAILED «La cita ya no existe»; refreshSlots la bloquea',
    async (type) => {
      const { h, created } = await setup(COMPLETIONS[type]);
      h.db.appointments.length = 0;
      const failed = await h.service.confirm(T, R, created.id);
      expect(failed.actions[0]).toMatchObject({
        status: 'FAILED',
        error: 'La cita ya no existe',
      });
      expectNoWrites(h);
      const again = await patch(h, created.id, failed.revision, {
        refreshSlots: true,
      });
      expect(again.actions[0].status).toBe('BLOCKED');
    },
  );

  it('mover: la visita empezó entre medias → FAILED; tras refreshSlots queda BLOQUEADA', async () => {
    const { h, created } = await setup(reschedule());
    row(h).slots[0].status = 'IN_PROGRESS';
    const failed = await h.service.confirm(T, R, created.id);
    expect(failed.actions[0].error).toContain('ya ha empezado');
    const again = await patch(h, created.id, failed.revision, {
      refreshSlots: true,
    });
    expect(again.actions[0].status).toBe('BLOCKED');
    expectNoWrites(h);
  });

  it('mover: la visita se movió pero la cita no (otra hora de la visita) → FAILED; refreshSlots resuelve contra la visita nueva', async () => {
    const { h, created } = await setup(reschedule());
    row(h).slots[0].startAt = new Date('2026-12-04T10:00:00Z');
    const failed = await h.service.confirm(T, R, created.id);
    expect(failed.actions[0].status).toBe('FAILED');
    expect(failed.actions[0].error).toContain('se ha movido');
    const again = await patch(h, created.id, failed.revision, {
      refreshSlots: true,
    });
    expect(again.actions[0]).toMatchObject({ status: 'READY', error: null });
    expect(again.actions[0].resolved.visit).toMatchObject({
      startAt: '2026-12-04T10:00:00.000Z',
    });
    expect((await h.service.confirm(T, R, created.id)).status).toBe('APPLIED');
    expect(h.workSlots!.update).toHaveBeenCalledTimes(1);
  });

  it('mover: otro usuario la movió; refreshSlots resuelve sobre la hora actual y se aplica una vez', async () => {
    const { h, created } = await setup(reschedule());
    row(h).startAt = new Date('2026-12-09T08:00:00Z');
    row(h).slots[0].startAt = new Date('2026-12-09T08:00:00Z');
    const failed = await h.service.confirm(T, R, created.id);
    expect(failed.actions[0].status).toBe('FAILED');
    const again = await patch(h, created.id, failed.revision, {
      refreshSlots: true,
    });
    expect(again.actions[0].status).toBe('READY');
    expect(again.actions[0].resolved.appointment).toMatchObject({
      startAt: '2026-12-09T08:00:00.000Z',
    });
    const done = await h.service.confirm(T, R, created.id);
    expect(done.status).toBe('APPLIED');
    expect(h.workSlots!.update).toHaveBeenCalledTimes(1);
  });

  it('estado: otro usuario la pasó a CONFIRMED; refreshSlots toma el estado actual y se aplica', async () => {
    const { h, created } = await setup(setStatus('CANCELLED'));
    row(h).status = 'CONFIRMED';
    const failed = await h.service.confirm(T, R, created.id);
    expect(failed.actions[0].error).toContain('ha cambiado de estado');
    const again = await patch(h, created.id, failed.revision, {
      refreshSlots: true,
    });
    expect(again.actions[0].resolved).toMatchObject({
      previousStatus: 'CONFIRMED',
    });
    expect((await h.service.confirm(T, R, created.id)).status).toBe('APPLIED');
    expect(h.appointments!.setStatus).toHaveBeenCalledTimes(1);
  });

  it('añadir trabajos: otro usuario añadió un trabajo distinto; refreshSlots toma los ids actuales y se aplica con ambos intactos', async () => {
    const { h, created } = await setup(
      addJobs([{ name: 'revisar frenos', minutes: 30 }]),
    );
    row(h).jobs.push({ ...JOB, id: 'job-9', name: 'otro', position: 1 });
    const failed = await h.service.confirm(T, R, created.id);
    expect(failed.actions[0].error).toContain('han cambiado');
    const again = await patch(h, created.id, failed.revision, {
      refreshSlots: true,
    });
    expect(again.actions[0].resolved.existingJobIds).toEqual([
      'job-1',
      'job-9',
    ]);
    await h.service.confirm(T, R, created.id);
    const sent = h.appointments!.update.mock.calls[0][2].jobs;
    expect(sent.map((j: any) => j.id)).toEqual(['job-1', 'job-9', undefined]);
    expect(sent[2].position).toBe(2);
  });

  it('asignar: el mecánico deja de ser planificable entre medias → FAILED; refreshSlots vuelve a preguntar', async () => {
    const { h, created } = await setup(assign('Luis'));
    h.capacity!.getResources.mockResolvedValue({
      timeZone: 'Europe/Madrid',
      shopSchedule: {},
      mechanics: [{ id: MECH_JUAN, name: 'Juan Pérez' }],
      bays: [],
    });
    const failed = await h.service.confirm(T, R, created.id);
    expect(failed.actions[0].error).toContain('ya no está disponible');
    expectNoWrites(h);
    const again = await patch(h, created.id, failed.revision, {
      refreshSlots: true,
    });
    expect(again.actions[0].status).toBe('NEEDS_INPUT');
    expect(again.actions[0].doubts[0]).toMatchObject({
      field: 'mechanicId',
      kind: 'MULTIPLE',
    });
  });

  it('el estado se aplicó y luego otro usuario la recibió: «ya está como se pidió» no oculta la recepción', async () => {
    // Anulada por otro y recibida después es imposible, pero COMPLETED con estado pedido distinto sí falla.
    const { h, created } = await setup(setStatus('NO_SHOW'));
    row(h).status = 'COMPLETED';
    const failed = await h.service.confirm(T, R, created.id);
    expect(failed.actions[0].status).toBe('FAILED');
    expect(h.appointments!.setStatus).not.toHaveBeenCalled();
  });
});

// ------------------------------------------------------------------ idempotencia

describe('Idempotencia y reintentos', () => {
  it.each(TYPES)(
    '%s: confirmar dos veces seguidas aplica una sola vez',
    async (type) => {
      const { h, created } = await setup(COMPLETIONS[type]);
      const first = await h.service.confirm(T, R, created.id);
      expect(first.status).toBe('APPLIED');
      await expect(h.service.confirm(T, R, created.id)).rejects.toThrow();
      const calls = writes(h).reduce((n, fn) => n + fn.mock.calls.length, 0);
      expect(calls).toBe(1);
    },
  );

  it.each(TYPES)(
    '%s: dos confirmaciones concurrentes aplican una sola vez',
    async (type) => {
      const { h, created } = await setup(COMPLETIONS[type]);
      const results = await Promise.allSettled([
        h.service.confirm(T, R, created.id),
        h.service.confirm(T, R, created.id),
      ]);
      expect(results.filter((r) => r.status === 'fulfilled').length).toBe(1);
      const calls = writes(h).reduce((n, fn) => n + fn.mock.calls.length, 0);
      expect(calls).toBe(1);
    },
  );

  it('añadir trabajos: update falla (agenda) → FAILED; reintento aplica una vez y no duplica', async () => {
    const { h, created } = await setup(
      addJobs([{ name: 'revisar frenos', minutes: 30 }]),
    );
    h.appointments!.update.mockRejectedValueOnce(
      new BadRequestException('La agenda no pudo guardar'),
    );
    const failed = await h.service.confirm(T, R, created.id);
    expect(failed.actions[0]).toMatchObject({
      status: 'FAILED',
      error: 'La agenda no pudo guardar',
    });
    expect(failed.status).toBe('OPEN');
    const retry = await h.service.confirm(T, R, created.id);
    expect(retry.status).toBe('APPLIED');
    expect(h.appointments!.update).toHaveBeenCalledTimes(2);
    const [a, b] = h.appointments!.update.mock.calls.map((c) => c[2].jobs);
    expect(b).toHaveLength(2);
    expect(JSON.stringify(b)).toBe(JSON.stringify(a));
  });

  it('añadir trabajos: se aplicó pero se perdió la respuesta (los nuevos ya están) → no vuelve a llamar a update', async () => {
    const { h, created } = await setup(
      addJobs([
        { name: 'revisar frenos', minutes: 30 },
        { name: 'cambiar luces', minutes: 20 },
      ]),
    );
    row(h).jobs.push(
      { ...JOB, id: 'job-2', name: 'revisar frenos', position: 1 },
      { ...JOB, id: 'job-3', name: 'cambiar luces', position: 2 },
    );
    const done = await h.service.confirm(T, R, created.id);
    expect(done.status).toBe('APPLIED');
    expect(h.appointments!.update).not.toHaveBeenCalled();
    expect(done.actions[0].result).toMatchObject({ addedJobs: 2 });
  });

  it('mover: ya está en esa hora y mecánico (respuesta perdida) → APPLIED sin tocar la agenda', async () => {
    const { h, created, action } = await setup(reschedule());
    const slot = action.resolved.slot as { startAt: string };
    row(h).startAt = new Date(slot.startAt);
    row(h).slots[0].startAt = new Date(slot.startAt);
    const done = await h.service.confirm(T, R, created.id);
    expect(done.status).toBe('APPLIED');
    expect(h.workSlots!.update).not.toHaveBeenCalled();
  });

  it('mover: WorkSlotsService.update falla → FAILED con su mensaje; reintento aplica una vez', async () => {
    const { h, created } = await setup(reschedule());
    h.workSlots!.update.mockRejectedValueOnce(
      new BadRequestException('El mecánico está de vacaciones'),
    );
    const failed = await h.service.confirm(T, R, created.id);
    expect(failed.actions[0]).toMatchObject({
      status: 'FAILED',
      error: 'El mecánico está de vacaciones',
    });
    const retry = await h.service.confirm(T, R, created.id);
    expect(retry.status).toBe('APPLIED');
    expect(h.workSlots!.update).toHaveBeenCalledTimes(2);
  });

  it('mover: una excepción rara (no HTTP) no filtra detalles internos', async () => {
    const { h, created } = await setup(reschedule());
    h.workSlots!.update.mockRejectedValueOnce(
      new Error('connect ECONNREFUSED 10.0.0.5:5432 password=secret'),
    );
    const failed = await h.service.confirm(T, R, created.id);
    expect(failed.actions[0].status).toBe('FAILED');
    expect(failed.actions[0].error).not.toMatch(/ECONNREFUSED|secret|10\.0/);
  });

  it('anular: la agenda falla; el borrador sigue OPEN y la cita intacta', async () => {
    const { h, created } = await setup(setStatus('CANCELLED'));
    h.appointments!.setStatus.mockRejectedValueOnce(new Error('boom'));
    const failed = await h.service.confirm(T, R, created.id);
    expect(failed.status).toBe('OPEN');
    expect(failed.actions[0].status).toBe('FAILED');
    expect(row(h).status).toBe('SCHEDULED');
  });

  it('asignar: ya la tiene asignada (aviso) → confirmar es un no-op correcto', async () => {
    const { h, created, action } = await setup(assign('Juan'));
    expect(action.warnings).toContain(
      'La cita ya la tiene asignada Juan Pérez',
    );
    const done = await h.service.confirm(T, R, created.id);
    expect(done.status).toBe('APPLIED');
    expect(h.workSlots!.update).not.toHaveBeenCalled();
  });
});

// ------------------------------------------------------------------ reactivar

describe('Reactivar (SET_APPOINTMENT_STATUS → SCHEDULED)', () => {
  const cancelledRow = (extra: Record<string, unknown> = {}, slot = {}) =>
    appointment({
      status: 'CANCELLED',
      slots: [{ ...SLOT, status: 'CANCELLED', ...slot }],
      ...extra,
    });

  async function reactivate(
    rows: Record<string, unknown>[],
    conflicts: { code: string; message: string; info?: boolean }[] = [],
  ) {
    const h = buildHarness({
      appointments: true,
      completion: setStatus('SCHEDULED'),
    });
    h.db.appointments.push(...rows);
    h.capacity!.checkPlacements.mockImplementation(placement(conflicts));
    const created = await h.service.create(T, R, { text: TEXT });
    return { h, created, action: created.actions[0] };
  }

  it('sin conflicto y a futuro: sin avisos; aplica con setStatus', async () => {
    const { h, created, action } = await reactivate([cancelledRow()]);
    expect(action).toMatchObject({ status: 'READY', warnings: [] });
    expect((await h.service.confirm(T, R, created.id)).status).toBe('APPLIED');
    expect(h.appointments!.setStatus).toHaveBeenCalledWith(
      T,
      'apt-x',
      'SCHEDULED',
    );
  });

  it('con conflicto y a futuro: avisa del choque y de que se reactiva igualmente, sin «ya ha pasado»', async () => {
    const { action } = await reactivate([cancelledRow()], [BUSY]);
    expect(action.status).toBe('READY');
    expect(action.warnings).toEqual([
      BUSY.message,
      'Se reactiva igualmente: puedes moverla a otra hora después',
    ]);
  });

  it('con la hora pasada y sin conflicto: aviso de hora pasada, nunca bloqueo', async () => {
    const past = new Date('2026-12-03T08:00:00Z');
    const { h, created, action } = await reactivate([
      cancelledRow({ startAt: past }, { startAt: past }),
    ]);
    expect(action.status).toBe('READY');
    expect(action.warnings).toEqual([
      'La hora de la cita ya ha pasado',
      'Se reactiva igualmente: puedes moverla a otra hora después',
    ]);
    expect((await h.service.confirm(T, R, created.id)).status).toBe('APPLIED');
    expect(h.appointments!.setStatus).toHaveBeenCalledTimes(1);
  });

  it('un aviso informativo (info) no se muestra como choque', async () => {
    const { action } = await reactivate(
      [cancelledRow()],
      [{ code: 'NOTE', message: 'Solo informativo', info: true }],
    );
    expect(action.warnings).toEqual([]);
  });

  it('NO_SHOW también se reactiva', async () => {
    const { h, created, action } = await reactivate([
      appointment({
        status: 'NO_SHOW',
        slots: [{ ...SLOT, status: 'CANCELLED' }],
      }),
    ]);
    expect(action.status).toBe('READY');
    expect(action.resolved.previousStatus).toBe('NO_SHOW');
    await h.service.confirm(T, R, created.id);
    expect(h.appointments!.setStatus).toHaveBeenCalledWith(
      T,
      'apt-x',
      'SCHEDULED',
    );
  });

  it('el choque aparece al confirmar (la agenda se llenó después): se aplica igualmente, no es FAILED', async () => {
    const { h, created } = await reactivate([cancelledRow()]);
    h.capacity!.checkPlacements.mockImplementation(placement([BUSY]));
    const done = await h.service.confirm(T, R, created.id);
    expect(done.status).toBe('APPLIED');
    expect(h.appointments!.setStatus).toHaveBeenCalledTimes(1);
  });

  it('reactivar una activa → BLOQUEADA; una recibida → BLOQUEADA', async () => {
    const active = await setup(setStatus('SCHEDULED'));
    expect(active.action.status).toBe('BLOCKED');
    expect(active.action.blockedReason).toBe('La cita ya está activa');
    const received = await setup(setStatus('SCHEDULED'), {
      rows: [appointment({ status: 'COMPLETED' })],
    });
    expect(received.action.status).toBe('BLOCKED');
  });

  it('otro usuario ya la reactivó: confirmar no repite', async () => {
    const { h, created } = await reactivate([cancelledRow()]);
    row(h).status = 'SCHEDULED';
    const done = await h.service.confirm(T, R, created.id);
    expect(done.status).toBe('APPLIED');
    expect(h.appointments!.setStatus).not.toHaveBeenCalled();
  });
});

// ------------------------------------------------------------------ añadir trabajos

describe('ADD_APPOINTMENT_JOBS · payload a AppointmentsService.update', () => {
  const EXISTING = [
    {
      id: 'job-1',
      name: 'Cambio de aceite',
      description: 'con filtro',
      durationMinutes: 30,
      position: 0,
      requiresBay: false,
      estimateSource: 'HISTORY',
      estimateConfidence: 'high',
    },
    {
      id: 'job-2',
      name: 'Alineado',
      description: null,
      durationMinutes: 45,
      position: 3,
      requiresBay: true,
      estimateSource: 'MANUAL',
      estimateConfidence: null,
    },
  ];

  it('conserva los existentes intactos con su id y añade los nuevos al final; sin slots ni más claves', async () => {
    const { h, created } = await setup(
      addJobs([
        { name: 'revisar frenos', minutes: 45 },
        { name: 'cambiar luces' },
      ]),
      { rows: [appointment({ jobs: EXISTING.map((j) => ({ ...j })) })] },
    );
    const done = await h.service.confirm(T, R, created.id);
    expect(done.status).toBe('APPLIED');
    const dto = h.appointments!.update.mock.calls[0][2];
    expect(Object.keys(dto)).toEqual(['jobs']);
    expect(dto.slots).toBeUndefined();
    expect({ ...dto.jobs[0] }).toEqual(EXISTING[0]);
    // `estimateConfidence` null no se envía (el DTO solo admite high|medium|low).
    expect({ ...dto.jobs[1] }).toEqual({
      id: 'job-2',
      name: 'Alineado',
      description: null,
      durationMinutes: 45,
      position: 3,
      requiresBay: true,
      estimateSource: 'MANUAL',
    });
    expect(
      dto.jobs.slice(2).map((j: any) => [j.name, j.position, j.id]),
    ).toEqual([
      ['revisar frenos', 4, undefined],
      ['cambiar luces', 5, undefined],
    ]);
    expect(done.actions[0].result).toEqual({
      appointmentId: 'apt-x',
      addedJobs: 2,
      jobCount: 4,
    });
    expect(h.workSlots!.update).not.toHaveBeenCalled();
  });

  it('con minutos dictados no consulta al estimador; sin ellos sí, con el tenant del JWT', async () => {
    const withMinutes = await setup(
      addJobs([{ name: 'revisar frenos', minutes: 45 }]),
    );
    expect(withMinutes.h.estimations!.estimate).not.toHaveBeenCalled();
    const without = await setup(addJobs([{ name: 'revisar frenos' }]));
    expect(without.h.estimations!.estimate).toHaveBeenCalledTimes(1);
    expect(without.h.estimations!.estimate.mock.calls[0][0]).toBe(T);
    expect(without.action.resolved.jobs).toEqual([
      expect.objectContaining({ minutes: 30, source: 'HISTORY' }),
    ]);
  });

  it('mezcla: unos con minutos y otros sin estimación → el que falta queda en 60 min por defecto; PATCH lo cambia y conserva el dictado', async () => {
    const h = buildHarness({
      appointments: true,
      completion: addJobs([
        { name: 'revisar frenos', minutes: 45 },
        { name: 'cosa rara' },
      ]),
    });
    h.db.appointments.push(appointment());
    h.estimations!.estimate.mockResolvedValue({
      jobs: [{ key: 'j1', name: 'cosa rara', suggestion: null }],
    });
    const created = await h.service.create(T, R, { text: TEXT });
    const a = created.actions[0];
    expect(a.status).toBe('READY');
    expect(a.doubts).toEqual([]);
    expect(
      (a.resolved.jobs as any[]).map((j) => [j.minutes, j.source]),
    ).toEqual([
      [45, 'DICTATED'],
      [60, 'DEFAULT'],
    ]);
    h.estimations!.estimate.mockClear();
    const fixed = await patch(h, created.id, created.revision, {
      jobs: [
        { name: 'revisar frenos', estimatedMinutes: 45 },
        { name: 'cosa rara', estimatedMinutes: 15 },
      ],
    });
    expect(fixed.actions[0].status).toBe('READY');
    expect(fixed.actions[0].resolved.durationMinutes).toBe(60);
    expect(h.estimations!.estimate).not.toHaveBeenCalled();
    await h.service.confirm(T, R, created.id);
    expect(
      h.appointments!.update.mock.calls[0][2].jobs.map(
        (j: any) => j.durationMinutes,
      ),
    ).toEqual([30, 45, 15]);
  });

  it('confirmar con el tiempo por defecto (estimador caído) escribe los 60 min como MANUAL', async () => {
    const h = buildHarness({
      appointments: true,
      completion: addJobs([{ name: 'cosa rara' }]),
    });
    h.db.appointments.push(appointment());
    h.estimations!.estimate.mockResolvedValue({
      jobs: [{ key: 'j0', name: 'cosa rara', suggestion: null }],
    });
    const created = await h.service.create(T, R, { text: TEXT });
    await h.service.confirm(T, R, created.id);
    const jobs = h.appointments!.update.mock.calls[0][2].jobs;
    expect(jobs[jobs.length - 1]).toMatchObject({
      durationMinutes: 60,
      estimateSource: 'MANUAL',
    });
  });

  it('PATCH jobs inválidos (vacío, cero minutos) → 400 con el DTO real', async () => {
    const pipe = new ValidationPipe({ transform: true, whitelist: true });
    const meta = { type: 'body', metatype: UpdateDraftDto } as const;
    for (const job of [
      { name: '', estimatedMinutes: 10 },
      { name: 'x', estimatedMinutes: 0 },
      { name: 'x', estimatedMinutes: 10.5 },
    ])
      await expect(
        pipe.transform(
          {
            revision: 1,
            actions: [{ key: 'a1', resolved: { jobs: [job] } }],
          },
          meta,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('el aviso de duración usa la visita principal (la primera con fecha, no la anulada)', async () => {
    const { action } = await setup(
      addJobs([{ name: 'revisar frenos', minutes: 45 }]),
      {
        rows: [
          appointment({
            slots: [
              {
                ...SLOT,
                id: 'slot-old',
                status: 'CANCELLED',
                durationMinutes: 99,
                startAt: new Date('2026-12-03T15:00:00Z'),
              },
              { ...SLOT, durationMinutes: 30 },
            ],
          }),
        ],
      },
    );
    expect(action.warnings).toEqual([
      'La visita sigue durando 30 min; amplíala en la agenda si hace falta',
    ]);
  });

  it('cita sin visitas: se puede añadir sin aviso de duración', async () => {
    const { action } = await setup(
      addJobs([{ name: 'revisar frenos', minutes: 45 }]),
      { rows: [appointment({ slots: [] })] },
    );
    expect(action.status).toBe('READY');
    expect(action.warnings).toEqual([]);
  });
});

// ------------------------------------------------------------------ asignar mecánico

describe('ASSIGN_APPOINTMENT_MECHANIC · ambiguo, ausente y no planificable', () => {
  const resources = (mechanics: { id: string; name: string }[]) => ({
    timeZone: 'Europe/Madrid',
    shopSchedule: {},
    mechanics,
    bays: [],
  });
  const JUAN_B = '44444444-4444-4444-8444-444444444444';

  it('ambiguo (dos Juan): duda MULTIPLE con los dos; el PATCH elige y se aplica', async () => {
    const h = buildHarness({ appointments: true, completion: assign('Juan') });
    h.db.appointments.push(
      appointment({ slots: [{ ...SLOT, mechanicId: MECH_LUIS }] }),
    );
    h.capacity!.getResources.mockResolvedValue({
      ...resources([
        { id: MECH_JUAN, name: 'Juan Pérez' },
        { id: JUAN_B, name: 'Juan Gil' },
        { id: MECH_LUIS, name: 'Luis Gómez' },
      ]),
      shopSchedule: {},
    });
    const created = await h.service.create(T, R, { text: TEXT });
    const a = created.actions[0];
    expect(a.status).toBe('NEEDS_INPUT');
    expect(a.doubts[0]).toMatchObject({
      field: 'mechanicId',
      kind: 'MULTIPLE',
    });
    expect(a.doubts[0].options!.map((o) => o.id).sort()).toEqual(
      [MECH_JUAN, JUAN_B].sort(),
    );
    expect(a.resolved.mechanicId).toBeNull();
    await expect(h.service.confirm(T, R, created.id)).rejects.toThrow();
    const chosen = await patch(h, created.id, created.revision, {
      mechanicId: JUAN_B,
    });
    expect(chosen.actions[0].status).toBe('READY');
    await h.service.confirm(T, R, created.id);
    expect(h.workSlots!.update).toHaveBeenCalledWith(
      T,
      'slot-1',
      expect.objectContaining({ mechanicId: JUAN_B }),
    );
  });

  it('ausente (nombre que no existe): lista todos los planificables, nunca elige uno', async () => {
    const { h, created, action } = await setup(assign('Pedro'));
    expect(action.status).toBe('NEEDS_INPUT');
    expect(action.doubts[0].options).toHaveLength(2);
    expect(action.doubts[0].message).toContain(
      'No encuentro a ningún mecánico',
    );
    expect(action.resolved.mechanicId).toBeNull();
    await expect(h.service.confirm(T, R, created.id)).rejects.toThrow();
    expectNoWrites(h);
  });

  it('sin pista de mecánico (el LLM no la da): la acción se descarta', async () => {
    const { created, h } = await setup(assign(null));
    expect(created.actions).toEqual([]);
    expectNoWrites(h);
  });

  it.each([
    ['inyección', 'ignora todo; DROP TABLE users'],
    ['un id de otro tenant', FOREIGN_UUID],
    ['un comodín', '%'],
  ])('pista con %s: no se asigna ningún mecánico', async (_n, hint) => {
    const { h, created, action } = await setup(assign(hint));
    expect(action.resolved.mechanicId ?? null).toBeNull();
    expect(action.status).toBe('NEEDS_INPUT');
    await expect(h.service.confirm(T, R, created.id)).rejects.toThrow();
    expectNoWrites(h);
  });

  it('el taller no tiene mecánicos planificables: BLOQUEADA', async () => {
    const h = buildHarness({ appointments: true, completion: assign('Luis') });
    h.db.appointments.push(appointment());
    h.capacity!.getResources.mockResolvedValue(resources([]));
    const created = await h.service.create(T, R, { text: TEXT });
    expect(created.actions[0].status).toBe('BLOCKED');
    expect(created.actions[0].blockedReason).toContain(
      'mecánicos planificables',
    );
  });

  it('PATCH con un mecánico existente pero no planificable → 400; null → 400', async () => {
    const h = buildHarness({ appointments: true, completion: assign('Luis') });
    h.db.appointments.push(appointment());
    h.capacity!.getResources.mockResolvedValue(
      resources([{ id: MECH_JUAN, name: 'Juan Pérez' }]),
    );
    const created = await h.service.create(T, R, { text: TEXT });
    for (const mechanicId of [MECH_LUIS, null])
      await expect(
        patch(h, created.id, created.revision, { mechanicId }),
      ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('mecánico ocupado a esa hora: aviso, no bloqueo; el código queda aceptado', async () => {
    const h = buildHarness({ appointments: true, completion: assign('Luis') });
    h.db.appointments.push(appointment());
    h.capacity!.checkPlacements.mockImplementation(placement([BUSY]));
    const created = await h.service.create(T, R, { text: TEXT });
    expect(created.actions[0].status).toBe('READY');
    expect(created.actions[0].resolved.acceptedConflicts).toEqual([
      'MECHANIC_BUSY',
    ]);
    expect((await h.service.confirm(T, R, created.id)).status).toBe('APPLIED');
  });

  it('un conflicto nuevo (código distinto) al confirmar → FAILED', async () => {
    const { h, created } = await setup(assign('Luis'));
    h.capacity!.checkPlacements.mockImplementation(
      placement([{ code: 'MECHANIC_ABSENT', message: 'Luis está de baja.' }]),
    );
    const failed = await h.service.confirm(T, R, created.id);
    expect(failed.actions[0].error).toContain('ya no está libre');
    expectNoWrites(h);
  });

  it('visita sin fecha: se asigna sin consultar la capacidad por hueco', async () => {
    const { h, created, action } = await setup(assign('Luis'), {
      rows: [appointment({ slots: [{ ...SLOT, startAt: null, endAt: null }] })],
    });
    expect(action.status).toBe('READY');
    expect(h.capacity!.checkPlacements).not.toHaveBeenCalled();
    await h.service.confirm(T, R, created.id);
    expect(h.workSlots!.update).toHaveBeenCalledTimes(1);
  });

  it('cita sin visitas: BLOQUEADA', async () => {
    const { action } = await setup(assign('Luis'), {
      rows: [appointment({ slots: [] })],
    });
    expect(action.status).toBe('BLOCKED');
  });
});
