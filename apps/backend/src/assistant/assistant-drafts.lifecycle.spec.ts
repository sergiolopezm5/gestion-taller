import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { AssistantApplierRegistry } from './assistant-applier.registry';
import { AssistantDraftsService } from './assistant-drafts.service';
import { AssistantInterpreterService } from './assistant-interpreter.service';
import { AssistantRateLimiterService } from './assistant-rate-limiter.service';
import { AssistantActionV1 } from './lib/assistant.types';
import { draftRow, FakeAssistantPrisma } from './testing/fake-prisma';

const TENANT = 'tenant-1';
const OTHER_TENANT = 'tenant-2';
const M = { userId: 'user-m', role: Role.MECHANIC };
const R = { userId: 'user-r', role: Role.RECEPTIONIST };
const AD = { userId: 'user-ad', role: Role.ADMINISTRATION };
const A = { userId: 'user-a', role: Role.ADMIN };
const SA = { userId: 'user-sa', role: Role.SUPERADMIN };
const ALL = [
  ['MECHANIC', M],
  ['RECEPTIONIST', R],
  ['ADMINISTRATION', AD],
  ['ADMIN', A],
  ['SUPERADMIN', SA],
] as const;

const WO = 'wo-1';
const SERVICE = 'srv-1';

function action(partial: Partial<AssistantActionV1> = {}): AssistantActionV1 {
  return {
    key: 'a1',
    type: 'CLOCK_START',
    status: 'READY',
    blockedReason: null,
    input: {},
    resolved: { workOrderId: WO, workOrderServiceId: SERVICE },
    doubts: [],
    warnings: [],
    result: null,
    error: null,
    ...partial,
  };
}

function build() {
  const db = new FakeAssistantPrisma();
  const timeEntries = { startOwn: jest.fn(), stopEntry: jest.fn() };
  const registry = new AssistantApplierRegistry(
    db as any,
    timeEntries as any,
    {} as any,
    {} as any,
    {} as any,
  );
  const resolver = {
    assertWorkOrderInTenant: jest.fn(),
    resolveClockStart: jest.fn().mockResolvedValue({
      status: 'READY',
      blockedReason: null,
      resolved: { workOrderId: WO, workOrderServiceId: SERVICE },
      doubts: [],
      warnings: [],
    }),
    resolveClockStop: jest.fn().mockResolvedValue({
      status: 'READY',
      blockedReason: null,
      resolved: { timeEntryId: 'te-1', workOrderId: WO },
      doubts: [],
      warnings: [],
    }),
    applyCorrection: jest.fn(),
  };
  const settings = { isEnabled: jest.fn().mockResolvedValue(true) };
  const interpreter = new AssistantInterpreterService(
    { isVoiceAiAllowed: jest.fn().mockResolvedValue(false) } as any,
    { resolve: jest.fn().mockResolvedValue(null) } as any,
  );
  const service = new AssistantDraftsService(
    db as any,
    resolver as any,
    settings as any,
    registry,
    interpreter,
    new AssistantRateLimiterService(),
    { resolveCloud: jest.fn(), transcribe: jest.fn() } as any,
  );
  timeEntries.startOwn.mockResolvedValue({ id: 'te-new' });
  timeEntries.stopEntry.mockResolvedValue({ id: 'te-1' });
  return { db, timeEntries, registry, resolver, settings, service };
}

const seed = (db: FakeAssistantPrisma, overrides = {}) => {
  const row = draftRow({ tenantId: TENANT, ...overrides });
  db.drafts.push(row);
  return row;
};

describe('AssistantDraftsService · matriz de roles por acción', () => {
  it.each(ALL)('%s: "empieza fichaje" según el rol', async (name, actor) => {
    const { service, resolver } = build();
    const created = await service.create(TENANT, actor, {
      text: 'empieza fichaje en la 1234 BCD',
    });
    const canClock = ['MECHANIC', 'ADMIN', 'SUPERADMIN'].includes(name);
    if (canClock) {
      expect(created.actions[0].status).toBe('READY');
      expect(resolver.resolveClockStart).toHaveBeenCalledTimes(1);
    } else {
      expect(created.actions[0]).toMatchObject({
        status: 'BLOCKED',
        blockedReason: 'Tu rol no ficha',
      });
      expect(resolver.resolveClockStart).not.toHaveBeenCalled();
    }
  });

  it.each(ALL)('%s: "para fichaje" siempre se resuelve', async (_n, actor) => {
    const { service, resolver } = build();
    const created = await service.create(TENANT, actor, {
      text: 'para fichaje',
    });
    expect(created.actions[0]).toMatchObject({
      type: 'CLOCK_STOP',
      status: 'READY',
    });
    expect(resolver.resolveClockStop).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['RECEPTIONIST', R],
    ['ADMINISTRATION', AD],
  ] as const)(
    '%s: confirmar un CLOCK_STOP lo aplica con su propia identidad',
    async (_n, actor) => {
      const { service, db, timeEntries } = build();
      db.timeEntries.push({
        id: 'te-1',
        tenantId: TENANT,
        userId: actor.userId,
        finishedAt: null,
      });
      seed(db, {
        authorUserId: actor.userId,
        authorRole: actor.role,
        actions: [
          action({
            type: 'CLOCK_STOP',
            resolved: { timeEntryId: 'te-1', workOrderId: WO },
          }),
        ],
      });
      const out = await service.confirm(TENANT, actor, 'draft-1');
      expect(out.status).toBe('APPLIED');
      expect(timeEntries.stopEntry).toHaveBeenCalledWith(
        TENANT,
        'te-1',
        actor.userId,
        actor.role,
      );
      expect(timeEntries.startOwn).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['RECEPTIONIST', R],
    ['ADMINISTRATION', AD],
  ] as const)(
    '%s: un CLOCK_START guardado nunca se aplica al confirmar',
    async (_n, actor) => {
      const { service, db, timeEntries } = build();
      seed(db, {
        authorUserId: actor.userId,
        authorRole: actor.role,
        actions: [action()],
      });
      await expect(
        service.confirm(TENANT, actor, 'draft-1'),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(timeEntries.startOwn).not.toHaveBeenCalled();
    },
  );

  it('M solo ve sus borradores en list y get; los ajenos dan 404', async () => {
    const { service, db } = build();
    seed(db, { id: 'mine', authorUserId: M.userId });
    seed(db, { id: 'theirs', authorUserId: R.userId });
    const list = await service.list(TENANT, M, {});
    expect(list.items.map((i) => i.id)).toEqual(['mine']);
    expect(list.total).toBe(1);
    await expect(service.get(TENANT, M, 'theirs')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(service.get(TENANT, M, 'mine')).resolves.toMatchObject({
      id: 'mine',
    });
  });

  it('A y SA ven el borrador ajeno con get, pero list "mine" solo trae los suyos', async () => {
    const { service, db } = build();
    seed(db, { id: 'theirs', authorUserId: M.userId });
    for (const admin of [A, SA]) {
      await expect(service.get(TENANT, admin, 'theirs')).resolves.toMatchObject(
        { id: 'theirs' },
      );
      expect((await service.list(TENANT, admin, {})).items).toEqual([]);
    }
  });

  it.each([
    ['MECHANIC', M],
    ['RECEPTIONIST', R],
    ['ADMINISTRATION', AD],
  ] as const)('%s: scope=approval da 403', async (_n, actor) => {
    const { service, db } = build();
    await expect(
      service.list(TENANT, actor, { scope: 'approval' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(db.assistantDraft.findMany).not.toHaveBeenCalled();
  });

  it.each([
    ['ADMIN', A],
    ['SUPERADMIN', SA],
  ] as const)(
    '%s: scope=approval lista solo PENDING_APPROVAL vivos del taller',
    async (_n, actor) => {
      const { service, db } = build();
      seed(db, { id: 'p1', status: 'PENDING_APPROVAL' });
      seed(db, { id: 'open', status: 'OPEN' });
      seed(db, {
        id: 'expired',
        status: 'PENDING_APPROVAL',
        expiresAt: new Date(Date.now() - 1000),
      });
      seed(db, {
        id: 'other-tenant',
        tenantId: OTHER_TENANT,
        status: 'PENDING_APPROVAL',
      });
      const out = await service.list(TENANT, actor, { scope: 'approval' });
      expect(out.items.map((i) => i.id)).toEqual(['p1']);
    },
  );

  it('list y get devuelven authorName (displayName, o el email si no hay) para la bandeja', async () => {
    const { service, db } = build();
    seed(db, {
      id: 'p1',
      status: 'PENDING_APPROVAL',
      authorUserId: M.userId,
      author: { displayName: 'Paco Mecánico', email: 'paco@taller.test' },
    });
    seed(db, {
      id: 'p2',
      status: 'PENDING_APPROVAL',
      authorUserId: R.userId,
      author: { displayName: '  ', email: 'recepcion@taller.test' },
    });
    const out = await service.list(TENANT, A, { scope: 'approval' });
    expect(
      Object.fromEntries(out.items.map((i) => [i.id, i.authorName])),
    ).toEqual({ p1: 'Paco Mecánico', p2: 'recepcion@taller.test' });
    expect(db.assistantDraft.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        include: { author: { select: { displayName: true, email: true } } },
      }),
    );
    await expect(service.get(TENANT, A, 'p1')).resolves.toMatchObject({
      authorName: 'Paco Mecánico',
    });
    expect(db.assistantDraft.findFirst).toHaveBeenLastCalledWith(
      expect.objectContaining({ include: expect.anything() }),
    );
  });

  it('las respuestas de crear, corregir o confirmar no inventan authorName (null)', async () => {
    const { service, db } = build();
    seed(db, { authorUserId: M.userId, actions: [action()] });
    const confirmed = await service.confirm(TENANT, M, 'draft-1');
    expect(confirmed.authorName).toBeNull();
  });

  it('A y SA no pueden confirmar ni descartar el borrador ajeno (404)', async () => {
    const { service, db } = build();
    seed(db, { authorUserId: M.userId, actions: [action()] });
    for (const admin of [A, SA]) {
      await expect(
        service.confirm(TENANT, admin, 'draft-1'),
      ).rejects.toBeInstanceOf(NotFoundException);
      await expect(
        service.discard(TENANT, admin, 'draft-1'),
      ).rejects.toBeInstanceOf(NotFoundException);
    }
    expect(db.drafts[0].status).toBe('OPEN');
  });

  it('con el asistente desactivado create da 403 y no guarda nada', async () => {
    const { service, settings, db } = build();
    settings.isEnabled.mockResolvedValue(false);
    await expect(
      service.create(TENANT, M, { text: 'para fichaje' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(db.drafts).toHaveLength(0);
  });

  it('un texto vacío o solo espacios da 400', async () => {
    const { service } = build();
    await expect(
      service.create(TENANT, M, { text: '   ' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('AssistantDraftsService · política con el rol del JWT y aplicación', () => {
  it('borrador creado por M y confirmado con JWT de recepción: no inicia fichaje', async () => {
    const { service, db, timeEntries } = build();
    seed(db, {
      authorUserId: 'user-x',
      authorRole: 'MECHANIC',
      actions: [action()],
    });
    const asReceptionist = { userId: 'user-x', role: Role.RECEPTIONIST };
    await expect(
      service.confirm(TENANT, asReceptionist, 'draft-1'),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(timeEntries.startOwn).not.toHaveBeenCalled();
    expect(db.drafts[0].status).toBe('OPEN');
    expect(db.drafts[0].applyingAt).toBeNull();
  });

  it('confirma con userId y rol del JWT, no con authorRole guardado', async () => {
    const { service, db, timeEntries } = build();
    seed(db, {
      authorUserId: 'user-x',
      authorRole: 'MECHANIC',
      actions: [action()],
    });
    await service.confirm(
      TENANT,
      { userId: 'user-x', role: Role.ADMIN },
      'draft-1',
    );
    expect(timeEntries.startOwn).toHaveBeenCalledWith(
      TENANT,
      'user-x',
      expect.objectContaining({ workOrderId: WO }),
      'ADMIN',
    );
  });

  it('CLOCK_STOP sobre el fichaje de otra persona no se aplica y queda FAILED', async () => {
    const { service, db, timeEntries } = build();
    db.timeEntries.push({
      id: 'te-1',
      tenantId: TENANT,
      userId: 'otro-usuario',
      finishedAt: null,
    });
    seed(db, {
      actions: [
        action({
          type: 'CLOCK_STOP',
          resolved: { timeEntryId: 'te-1', workOrderId: WO },
        }),
      ],
    });
    const out = await service.confirm(TENANT, M, 'draft-1');
    expect(timeEntries.stopEntry).not.toHaveBeenCalled();
    expect(out.status).toBe('OPEN');
    expect(out.actions[0]).toMatchObject({
      status: 'FAILED',
      error: 'El fichaje ya no existe',
    });
  });

  it('CLOCK_STOP del propio fichaje en otro tenant tampoco se aplica', async () => {
    const { service, db, timeEntries } = build();
    db.timeEntries.push({
      id: 'te-1',
      tenantId: OTHER_TENANT,
      userId: M.userId,
      finishedAt: null,
    });
    seed(db, {
      actions: [
        action({ type: 'CLOCK_STOP', resolved: { timeEntryId: 'te-1' } }),
      ],
    });
    const out = await service.confirm(TENANT, M, 'draft-1');
    expect(timeEntries.stopEntry).not.toHaveBeenCalled();
    expect(out.actions[0].status).toBe('FAILED');
  });

  it('confirmar con un NEEDS_INPUT da 400 y no reclama ni aplica nada', async () => {
    const { service, db, timeEntries } = build();
    seed(db, {
      actions: [action({ status: 'NEEDS_INPUT', resolved: {} })],
    });
    await expect(service.confirm(TENANT, M, 'draft-1')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(timeEntries.startOwn).not.toHaveBeenCalled();
    expect(db.assistantDraft.updateMany).not.toHaveBeenCalled();
  });

  it('una acción de aprobación (applier ficticio) pasa a PENDING_APPROVAL para M y se aplica directa para A', async () => {
    const { service, db, registry } = build();
    const apply = jest.fn().mockResolvedValue({ laborId: 'l-1' });
    registry.register('ADD_LABOR', { apply });
    seed(db, {
      id: 'by-m',
      actions: [action({ type: 'ADD_LABOR', resolved: { workOrderId: WO } })],
    });
    seed(db, {
      id: 'by-a',
      authorUserId: A.userId,
      authorRole: 'ADMIN',
      actions: [action({ type: 'ADD_LABOR', resolved: { workOrderId: WO } })],
    });
    const pending = await service.confirm(TENANT, M, 'by-m');
    expect(pending.status).toBe('PENDING_APPROVAL');
    expect(pending.actions[0].status).toBe('PENDING_APPROVAL');
    expect(apply).not.toHaveBeenCalled();

    const direct = await service.confirm(TENANT, A, 'by-a');
    expect(direct.status).toBe('APPLIED');
    expect(apply).toHaveBeenCalledTimes(1);
  });
});

describe('AssistantDraftsService · concurrencia y reintentos', () => {
  it('dos confirm simultáneos: uno aplica, el otro 409 y startOwn se llama una vez', async () => {
    const { service, db, timeEntries } = build();
    timeEntries.startOwn.mockImplementation(async () => {
      await new Promise((r) => setTimeout(r, 20));
      return { id: 'te-new' };
    });
    seed(db, { actions: [action()] });

    const results = await Promise.allSettled([
      service.confirm(TENANT, M, 'draft-1'),
      service.confirm(TENANT, M, 'draft-1'),
    ]);
    const ok = results.filter((r) => r.status === 'fulfilled');
    const ko = results.filter(
      (r): r is PromiseRejectedResult => r.status === 'rejected',
    );
    expect(ok).toHaveLength(1);
    expect(ko).toHaveLength(1);
    expect(ko[0].reason).toBeInstanceOf(ConflictException);
    expect(ko[0].reason.message).toBe(
      'Otra persona está aplicando este borrador',
    );
    expect(timeEntries.startOwn).toHaveBeenCalledTimes(1);
    expect(db.drafts[0]).toMatchObject({ status: 'APPLIED', applyingAt: null });
  });

  it('un reclamo vigente de otra petición da 409; uno abandonado (>2 min) se retoma', async () => {
    const { service, db, timeEntries } = build();
    seed(db, { actions: [action()], applyingAt: new Date() });
    await expect(service.confirm(TENANT, M, 'draft-1')).rejects.toThrow(
      'Otra persona está aplicando este borrador',
    );
    expect(timeEntries.startOwn).not.toHaveBeenCalled();

    db.drafts[0].applyingAt = new Date(Date.now() - 3 * 60_000);
    const out = await service.confirm(TENANT, M, 'draft-1');
    expect(out.status).toBe('APPLIED');
    expect(timeEntries.startOwn).toHaveBeenCalledTimes(1);
  });

  it('dos approve simultáneos: uno aplica y el otro 409', async () => {
    const { service, db, registry } = build();
    const apply = jest.fn(async () => {
      await new Promise((r) => setTimeout(r, 20));
      return {};
    });
    registry.register('ADD_LABOR', { apply });
    seed(db, {
      status: 'PENDING_APPROVAL',
      actions: [action({ type: 'ADD_LABOR', status: 'PENDING_APPROVAL' })],
    });
    const results = await Promise.allSettled([
      service.approve(TENANT, A, 'draft-1'),
      service.approve(TENANT, SA, 'draft-1'),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(apply).toHaveBeenCalledTimes(1);
  });

  it('al reintentar, las acciones APPLIED se saltan', async () => {
    const { service, db, timeEntries } = build();
    db.timeEntries.push({
      id: 'te-1',
      tenantId: TENANT,
      userId: M.userId,
      finishedAt: null,
    });
    seed(db, {
      actions: [
        action({
          key: 'a1',
          status: 'APPLIED',
          result: { timeEntryId: 'te-prev' },
        }),
        action({
          key: 'a2',
          type: 'CLOCK_STOP',
          resolved: { timeEntryId: 'te-1' },
        }),
      ],
    });
    const out = await service.confirm(TENANT, M, 'draft-1');
    expect(timeEntries.startOwn).not.toHaveBeenCalled();
    expect(timeEntries.stopEntry).toHaveBeenCalledTimes(1);
    expect(out.status).toBe('APPLIED');
    expect(out.actions[0].result).toEqual({ timeEntryId: 'te-prev' });
  });
});

describe('AssistantDraftsService · FAILED parcial', () => {
  it('el servicio de fichajes lanza: acción FAILED en español, borrador OPEN y el resto se aplica', async () => {
    const { service, db, timeEntries } = build();
    db.timeEntries.push({
      id: 'te-1',
      tenantId: TENANT,
      userId: M.userId,
      finishedAt: null,
    });
    timeEntries.startOwn.mockRejectedValueOnce(
      new ForbiddenException('Mechanic may only start an assigned labor'),
    );
    seed(db, {
      actions: [
        action({ key: 'a1' }),
        action({
          key: 'a2',
          type: 'CLOCK_STOP',
          resolved: { timeEntryId: 'te-1' },
        }),
      ],
    });
    const out = await service.confirm(TENANT, M, 'draft-1');
    expect(out.status).toBe('OPEN');
    expect(out.actions[0]).toMatchObject({
      status: 'FAILED',
      error: 'Solo puedes fichar en una labor asignada a ti',
    });
    expect(out.actions[1].status).toBe('APPLIED');
    expect(db.drafts[0].applyingAt).toBeNull();
    expect(db.drafts[0].appliedAt).toBeNull();

    // Reintento: solo la fallida se vuelve a aplicar y el borrador se cierra.
    const retry = await service.confirm(TENANT, M, 'draft-1');
    expect(timeEntries.startOwn).toHaveBeenCalledTimes(2);
    expect(timeEntries.stopEntry).toHaveBeenCalledTimes(1);
    expect(retry.status).toBe('APPLIED');
  });

  it('un error desconocido da el motivo genérico, sin el mensaje original', async () => {
    const { service, db, timeEntries } = build();
    timeEntries.startOwn.mockRejectedValueOnce(
      new Error('connection refused to 10.0.0.5'),
    );
    seed(db, { actions: [action()] });
    const out = await service.confirm(TENANT, M, 'draft-1');
    expect(out.actions[0]).toMatchObject({
      status: 'FAILED',
      error: 'No se pudo aplicar la acción',
    });
  });

  it('un tipo sin applier registrado queda bloqueado (política) y no se aplica', async () => {
    const { service, db, registry } = build();
    registry.register('ADD_LABOR', { apply: jest.fn() });
    seed(db, {
      authorUserId: A.userId,
      actions: [action({ type: 'ADD_LABOR' })],
    });
    registry.unregister('ADD_LABOR');
    // Sin applier la política lo bloquea antes de aplicar: no hay acción que confirmar.
    await expect(service.confirm(TENANT, A, 'draft-1')).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
});

describe('AssistantDraftsService · aprobar y rechazar', () => {
  const pendingRow = (db: FakeAssistantPrisma, extra = {}) =>
    seed(db, {
      status: 'PENDING_APPROVAL',
      authorUserId: M.userId,
      authorRole: 'MECHANIC',
      actions: [
        action({ type: 'ADD_LABOR', status: 'PENDING_APPROVAL' }),
        action({ key: 'a2', status: 'APPLIED', result: { x: 1 } }),
      ],
      ...extra,
    });

  it.each([
    ['ADMIN', A],
    ['SUPERADMIN', SA],
  ] as const)(
    '%s aprueba: aplica con su identidad y guarda approvedBy/At',
    async (_n, approver) => {
      const { service, db, registry } = build();
      const apply = jest.fn().mockResolvedValue({ laborId: 'l-9' });
      registry.register('ADD_LABOR', { apply });
      pendingRow(db);
      const out = await service.approve(TENANT, approver, 'draft-1');
      expect(apply).toHaveBeenCalledTimes(1);
      expect(apply.mock.calls[0][0]).toEqual({
        tenantId: TENANT,
        userId: approver.userId,
        role: approver.role,
        draftId: 'draft-1',
      });
      expect(out.status).toBe('APPLIED');
      expect(out.approvedByUserId).toBe(approver.userId);
      expect(out.approvedAt).toBeInstanceOf(Date);
      expect(out.appliedAt).toBeInstanceOf(Date);
      expect(out.actions[0]).toMatchObject({
        status: 'APPLIED',
        result: { laborId: 'l-9' },
      });
      expect(out.actions[1].result).toEqual({ x: 1 });
      expect(db.drafts[0].applyingAt).toBeNull();
    },
  );

  it('si el applier falla al aprobar: acción FAILED, borrador sigue pendiente y se puede reintentar', async () => {
    const { service, db, registry } = build();
    const apply = jest
      .fn()
      .mockRejectedValueOnce(new BadRequestException('Order is invoiced'))
      .mockResolvedValueOnce({});
    registry.register('ADD_LABOR', { apply });
    pendingRow(db);
    const first = await service.approve(TENANT, A, 'draft-1');
    expect(first.status).toBe('PENDING_APPROVAL');
    expect(first.actions[0]).toMatchObject({
      status: 'FAILED',
      error: 'La OT está facturada y no se puede modificar',
    });
    expect(first.approvedByUserId).toBe(A.userId);

    const second = await service.approve(TENANT, A, 'draft-1');
    expect(second.status).toBe('APPLIED');
    expect(apply).toHaveBeenCalledTimes(2);
  });

  it('reject guarda motivo, rejectedBy/At, marca REJECTED y no aplica nada', async () => {
    const { service, db, registry } = build();
    const apply = jest.fn();
    registry.register('ADD_LABOR', { apply });
    pendingRow(db);
    const out = await service.reject(
      TENANT,
      A,
      'draft-1',
      '  Falta el parte  ',
    );
    expect(apply).not.toHaveBeenCalled();
    expect(out).toMatchObject({
      status: 'REJECTED',
      rejectedByUserId: A.userId,
      rejectReason: 'Falta el parte',
    });
    expect(out.rejectedAt).toBeInstanceOf(Date);
    expect(out.actions[0].status).toBe('REJECTED');
    expect(out.actions[1].status).toBe('APPLIED');
  });

  it('reject sin motivo (o en blanco) guarda null', async () => {
    const { service, db } = build();
    pendingRow(db);
    const out = await service.reject(TENANT, SA, 'draft-1', '   ');
    expect(out.rejectReason).toBeNull();
  });

  it.each(['OPEN', 'APPLIED', 'REJECTED', 'DISCARDED'] as const)(
    'approve y reject sobre un borrador %s dan 409',
    async (status) => {
      const { service, db, registry } = build();
      const apply = jest.fn();
      registry.register('ADD_LABOR', { apply });
      seed(db, { status, actions: [action({ type: 'ADD_LABOR' })] });
      await expect(
        service.approve(TENANT, A, 'draft-1'),
      ).rejects.toBeInstanceOf(ConflictException);
      await expect(service.reject(TENANT, A, 'draft-1')).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(apply).not.toHaveBeenCalled();
    },
  );

  it('approve y reject de un borrador de otro taller o caducado dan 404', async () => {
    const { service, db } = build();
    pendingRow(db, { id: 'foreign', tenantId: OTHER_TENANT });
    pendingRow(db, { id: 'old', expiresAt: new Date(Date.now() - 1) });
    for (const id of ['foreign', 'old']) {
      await expect(service.approve(TENANT, A, id)).rejects.toBeInstanceOf(
        NotFoundException,
      );
      await expect(service.reject(TENANT, A, id)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    }
  });

  it('descartar: autor en OPEN o PENDING_APPROVAL; en APPLIED da 409', async () => {
    const { service, db } = build();
    seed(db, { id: 'o', status: 'OPEN' });
    seed(db, { id: 'p', status: 'PENDING_APPROVAL' });
    seed(db, { id: 'x', status: 'APPLIED' });
    await expect(service.discard(TENANT, M, 'o')).resolves.toMatchObject({
      status: 'DISCARDED',
    });
    await expect(service.discard(TENANT, M, 'p')).resolves.toMatchObject({
      status: 'DISCARDED',
    });
    await expect(service.discard(TENANT, M, 'x')).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  /**
   * Hueco de defensa en profundidad (no es fallo del contrato): `approve` y `reject` del servicio
   * no comprueban el rol; lo único que impide que R/M aprueben es el `@Roles('ADMIN')` del
   * controller. Este test documenta el comportamiento actual.
   */
  it('el servicio también exige ADMIN en approve y reject (defensa en profundidad): 403 y no aplica', async () => {
    const { service, db, registry } = build();
    const apply = jest.fn().mockResolvedValue({});
    registry.register('ADD_LABOR', { apply });
    pendingRow(db);
    await expect(service.approve(TENANT, R, 'draft-1')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await expect(
      service.reject(TENANT, R, 'draft-1', 'no'),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(apply).not.toHaveBeenCalled();
  });
});

describe('AssistantDraftsService · corregir (reglas de estado)', () => {
  it('revision distinta: 409; mismo revision: guarda y sube la revisión', async () => {
    const { service, db } = build();
    seed(db, { revision: 3 });
    await expect(
      service.update(TENANT, M, 'draft-1', { revision: 2 }),
    ).rejects.toBeInstanceOf(ConflictException);
    const out = await service.update(TENANT, M, 'draft-1', {
      revision: 3,
      transcript: '  nuevo texto  ',
    });
    expect(out.transcript).toBe('nuevo texto');
    expect(out.revision).toBe(4);
  });

  it('reclamo vigente: 409', async () => {
    const { service, db } = build();
    seed(db, { applyingAt: new Date() });
    await expect(
      service.update(TENANT, M, 'draft-1', { revision: 0 }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it.each(['APPLIED', 'REJECTED', 'DISCARDED'] as const)(
    'borrador %s: 409',
    async (status) => {
      const { service, db } = build();
      seed(db, { status });
      await expect(
        service.update(TENANT, M, 'draft-1', { revision: 0 }),
      ).rejects.toBeInstanceOf(ConflictException);
    },
  );

  it('A que corrige un OPEN ajeno: 403; M ajeno: 404', async () => {
    const { service, db } = build();
    seed(db, { authorUserId: R.userId });
    await expect(
      service.update(TENANT, A, 'draft-1', { revision: 0 }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      service.update(TENANT, M, 'draft-1', { revision: 0 }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('A corrige un PENDING_APPROVAL ajeno; M autor no puede (403)', async () => {
    const { service, db } = build();
    seed(db, { status: 'PENDING_APPROVAL' });
    await expect(
      service.update(TENANT, M, 'draft-1', { revision: 0 }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      service.update(TENANT, A, 'draft-1', { revision: 0, transcript: 'x' }),
    ).resolves.toMatchObject({ revision: 1 });
  });

  it('una acción inexistente da 400 y no guarda nada', async () => {
    const { service, db } = build();
    seed(db, { actions: [action()] });
    await expect(
      service.update(TENANT, M, 'draft-1', {
        revision: 0,
        actions: [{ key: 'zz', resolved: {} }],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(db.drafts[0].revision).toBe(0);
  });

  it('si el resolver rechaza el id (400), no se guarda ninguna corrección', async () => {
    const { service, db, resolver } = build();
    seed(db, { actions: [action()] });
    resolver.applyCorrection.mockRejectedValue(
      new BadRequestException('La OT indicada no existe o ya no está abierta'),
    );
    await expect(
      service.update(TENANT, M, 'draft-1', {
        revision: 0,
        actions: [{ key: 'a1', resolved: { workOrderId: 'x' } }],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(db.assistantDraft.updateMany).not.toHaveBeenCalled();
    expect(db.drafts[0].revision).toBe(0);
  });
});

describe('AssistantDraftsService · el texto del usuario no se filtra', () => {
  const SECRET = 'MATRICULA-SECRETA-ZXQ-777';
  let spies: jest.SpyInstance[];

  beforeEach(() => {
    spies = [
      ...(['log', 'warn', 'error', 'debug', 'verbose'] as const).map((m) =>
        jest.spyOn(Logger.prototype, m).mockImplementation(),
      ),
      ...(['log', 'warn', 'error', 'info', 'debug'] as const).map((m) =>
        jest.spyOn(console, m).mockImplementation(),
      ),
    ];
  });
  afterEach(() => spies.forEach((s) => s.mockRestore()));

  const logged = () =>
    JSON.stringify(spies.flatMap((s) => s.mock.calls.map((c) => String(c))));

  it('ni logs ni motivos de fallo ni excepciones contienen el texto', async () => {
    const { service, db, timeEntries } = build();
    timeEntries.startOwn.mockRejectedValue(
      new Error(`fallo con el texto ${SECRET}`),
    );
    const created = await service.create(TENANT, M, {
      text: `empieza fichaje ${SECRET}`,
    });
    const id = (db.drafts[0] as any).id as string;
    const confirmed = await service.confirm(TENANT, M, id);
    expect(confirmed.actions[0].status).toBe('FAILED');
    expect(JSON.stringify(confirmed.actions)).not.toContain(SECRET);
    expect(JSON.stringify(created.actions)).not.toContain(SECRET);

    const messages: string[] = [];
    const capture = async (p: Promise<unknown>) => {
      try {
        await p;
      } catch (e) {
        messages.push(
          e instanceof HttpException
            ? JSON.stringify(e.getResponse())
            : String(e),
        );
      }
    };
    await capture(service.get(TENANT, R, id));
    await capture(service.update(TENANT, M, id, { revision: 99 }));
    await capture(service.update(TENANT, A, id, { revision: 0 }));
    await capture(service.approve(TENANT, A, id));
    await capture(service.discard(TENANT, R, id));
    await capture(service.confirm(TENANT, R, id));
    expect(messages.length).toBeGreaterThanOrEqual(5);
    expect(messages.join('\n')).not.toContain(SECRET);
    expect(logged()).not.toContain(SECRET);
    expect(logged()).not.toContain('10.0.0');
  });
});
