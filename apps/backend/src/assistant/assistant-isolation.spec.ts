import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Role } from '@prisma/client';
import { AssistantApplierRegistry } from './assistant-applier.registry';
import { AssistantDraftsService } from './assistant-drafts.service';
import { AssistantInterpreterService } from './assistant-interpreter.service';
import { AssistantRateLimiterService } from './assistant-rate-limiter.service';
import { AssistantResolverService } from './assistant-resolver.service';
import { AssistantActionV1 } from './lib/assistant.types';
import { draftRow, FakeAssistantPrisma } from './testing/fake-prisma';

/**
 * Aislamiento entre talleres, con el resolver REAL y un Prisma en memoria que sí filtra por
 * `where` (si una consulta olvidara el `tenantId`, devolvería datos del otro taller).
 */
const T1 = 'tenant-1';
const T2 = 'tenant-2';
const M = { userId: 'user-m', role: Role.MECHANIC };
const A = { userId: 'user-a', role: Role.ADMIN };

const wo = (id: string, tenantId: string, plate: string, extra = {}) => ({
  id,
  tenantId,
  internalNumber: `OT-${id}`,
  title: null,
  status: 'IN_PROGRESS',
  invoicedAt: null,
  createdAt: new Date('2026-11-01T10:00:00Z'),
  vehiclePlateText: plate,
  vehicle: null,
  ...extra,
});

const svc = (
  id: string,
  tenantId: string,
  workOrderId: string,
  labors: { id: string; mechanicId: string | null }[] = [],
) => ({
  id,
  tenantId,
  workOrderId,
  name: `Trabajo ${id}`,
  status: 'IN_PROGRESS',
  position: 0,
  createdAt: new Date(),
  labors: labors.map((l) => ({
    ...l,
    name: `Labor ${l.id}`,
    status: 'PENDING',
  })),
});

function startAction(partial: Partial<AssistantActionV1> = {}) {
  return {
    key: 'a1',
    type: 'CLOCK_START',
    status: 'READY',
    blockedReason: null,
    input: {},
    resolved: {
      workOrderId: 'wo-1',
      workOrderServiceId: 'srv-1',
      workOrderServiceLaborId: 'lab-1',
    },
    doubts: [],
    warnings: [],
    result: null,
    error: null,
    ...partial,
  };
}

function build() {
  const db = new FakeAssistantPrisma();
  db.workOrders.push(
    wo('wo-1', T1, '1234BCD'),
    wo('wo-2', T1, '5678FGH'),
    wo('wo-x', T2, '1234BCD'),
  );
  db.services.push(
    svc('srv-1', T1, 'wo-1', [{ id: 'lab-1', mechanicId: M.userId }]),
    svc('srv-1b', T1, 'wo-1', [{ id: 'lab-other', mechanicId: 'user-z' }]),
    svc('srv-2', T1, 'wo-2', [{ id: 'lab-2', mechanicId: M.userId }]),
    svc('srv-x', T2, 'wo-x', [{ id: 'lab-x', mechanicId: M.userId }]),
  );
  const timeEntries = { startOwn: jest.fn(), stopEntry: jest.fn() };
  const registry = new AssistantApplierRegistry(
    db as any,
    timeEntries as any,
    {} as any,
    {} as any,
    {} as any,
  );
  const resolver = new AssistantResolverService(db as any);
  const settings = { isEnabled: jest.fn().mockResolvedValue(true) };
  const interpreter = new AssistantInterpreterService(
    { isVoiceAiAllowed: jest.fn().mockResolvedValue(false) } as any,
    { resolve: jest.fn().mockResolvedValue(null) } as any,
  );
  const service = new AssistantDraftsService(
    db as any,
    resolver,
    settings as any,
    registry,
    interpreter,
    new AssistantRateLimiterService(),
    { resolveCloud: jest.fn(), transcribe: jest.fn() } as any,
  );
  return { db, service, resolver, timeEntries };
}

const seedDraft = (db: FakeAssistantPrisma, overrides = {}) => {
  const row = draftRow({
    tenantId: T1,
    authorUserId: M.userId,
    actions: [startAction()],
    ...overrides,
  });
  db.drafts.push(row);
  return row;
};

describe('Aislamiento · contextWorkOrderId', () => {
  it('una OT de otro taller da 404 y no se guarda ni se resuelve nada', async () => {
    const { service, db } = build();
    await expect(
      service.create(T1, M, {
        text: 'empieza fichaje en la 1234 BCD',
        contextWorkOrderId: 'wo-x',
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(db.drafts).toHaveLength(0);
    expect(db.workOrder.findMany).not.toHaveBeenCalled();
    expect(db.workOrderService.findMany).not.toHaveBeenCalled();
  });

  it('una OT propia pasa y la resolución solo ve OT del taller', async () => {
    const { service, db } = build();
    const out = await service.create(T1, M, {
      text: 'empieza fichaje en la 1234 BCD',
      contextWorkOrderId: 'wo-1',
    });
    expect(out.actions[0].resolved).toMatchObject({ workOrderId: 'wo-1' });
    expect(out.contextWorkOrderId).toBe('wo-1');
    db.expectAllScopedTo(T1);
  });

  it('la misma matrícula en otro taller no se mezcla en la resolución', async () => {
    const { service } = build();
    const out = await service.create(T1, M, {
      text: 'empieza fichaje en la 1234 BCD',
    });
    // Solo hay una OT 1234BCD en T1: no hay duda ni se cuela la de T2.
    expect(out.actions[0].status).toBe('READY');
    expect(out.actions[0].resolved.workOrderId).toBe('wo-1');
  });
});

describe('Aislamiento · PATCH de resolved', () => {
  const patch = (service: AssistantDraftsService, resolved: object, who = M) =>
    service.update(T1, who, 'draft-1', {
      revision: 0,
      actions: [{ key: 'a1', resolved }],
    });

  it.each([
    ['workOrderId de otro tenant', { workOrderId: 'wo-x' }],
    ['workOrderServiceId de otro tenant', { workOrderServiceId: 'srv-x' }],
    [
      'workOrderServiceLaborId de otro tenant',
      { workOrderServiceLaborId: 'lab-x' },
    ],
    [
      'workOrderServiceId de otra OT del taller',
      { workOrderServiceId: 'srv-2' },
    ],
    [
      'workOrderServiceLaborId de otra OT del taller',
      { workOrderServiceLaborId: 'lab-2' },
    ],
    [
      'labor que no pertenece al trabajo elegido',
      { workOrderServiceId: 'srv-1', workOrderServiceLaborId: 'lab-other' },
    ],
    [
      'labor asignada a otro mecánico',
      { workOrderServiceLaborId: 'lab-other' },
    ],
    ['timeEntryId en un CLOCK_START', { timeEntryId: 'te-1' }],
    [
      'OT nueva con trabajo de la OT anterior',
      { workOrderId: 'wo-2', workOrderServiceId: 'srv-1' },
    ],
  ])('%s: 400 y no se guarda', async (_name, resolved) => {
    const { service, db } = build();
    seedDraft(db);
    await expect(patch(service, resolved)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(db.assistantDraft.updateMany).not.toHaveBeenCalled();
    expect(db.drafts[0].revision).toBe(0);
    expect(db.drafts[0].actions).toEqual([startAction()]);
    db.expectAllScopedTo(T1);
  });

  it('cambiar a otra OT del propio taller se acepta y re-resuelve sus trabajos', async () => {
    const { service, db } = build();
    seedDraft(db);
    const out = await patch(service, { workOrderId: 'wo-2' });
    expect(out.revision).toBe(1);
    expect(out.actions[0].resolved).toMatchObject({
      workOrderId: 'wo-2',
      workOrderServiceId: 'srv-2',
    });
    expect(out.workOrderId).toBe('wo-2');
    db.expectAllScopedTo(T1);
  });

  it('CLOCK_STOP: timeEntryId de otro tenant o de otro usuario da 400 y no se guarda', async () => {
    const { service, db } = build();
    db.timeEntries.push(
      {
        id: 'te-t2',
        tenantId: T2,
        userId: M.userId,
        finishedAt: null,
        workOrderId: 'wo-x',
        workOrder: {
          internalNumber: 'X',
          vehiclePlateText: null,
          vehicle: null,
        },
      },
      {
        id: 'te-other-user',
        tenantId: T1,
        userId: 'user-z',
        finishedAt: null,
        workOrderId: 'wo-1',
        workOrder: {
          internalNumber: 'X',
          vehiclePlateText: null,
          vehicle: null,
        },
      },
    );
    seedDraft(db, {
      actions: [
        startAction({ type: 'CLOCK_STOP', resolved: { timeEntryId: 'te-0' } }),
      ],
    });
    for (const timeEntryId of ['te-t2', 'te-other-user']) {
      await expect(patch(service, { timeEntryId })).rejects.toBeInstanceOf(
        BadRequestException,
      );
    }
    expect(db.assistantDraft.updateMany).not.toHaveBeenCalled();
  });
});

describe('Aislamiento · :id y consultas', () => {
  it('un :id de otro tenant da 404 en get, update, confirm, discard, approve y reject', async () => {
    const { service, db, timeEntries } = build();
    seedDraft(db, {
      tenantId: T2,
      status: 'PENDING_APPROVAL',
      authorUserId: M.userId,
    });
    const calls = [
      service.get(T1, M, 'draft-1'),
      service.get(T1, A, 'draft-1'),
      service.update(T1, A, 'draft-1', { revision: 0 }),
      service.confirm(T1, M, 'draft-1'),
      service.discard(T1, M, 'draft-1'),
      service.approve(T1, A, 'draft-1'),
      service.reject(T1, A, 'draft-1', 'no'),
    ];
    for (const call of calls)
      await expect(call).rejects.toBeInstanceOf(NotFoundException);
    expect(timeEntries.startOwn).not.toHaveBeenCalled();
    expect(db.assistantDraft.updateMany).not.toHaveBeenCalled();
    expect(db.drafts[0]).toMatchObject({ tenantId: T2, revision: 0 });
    db.expectAllScopedTo(T1);
  });

  it('list nunca devuelve borradores de otro taller, ni como autor igual ni como A', async () => {
    const { service, db } = build();
    seedDraft(db, { id: 'mine' });
    seedDraft(db, { id: 'foreign', tenantId: T2, status: 'PENDING_APPROVAL' });
    expect((await service.list(T1, M, {})).items.map((i) => i.id)).toEqual([
      'mine',
    ]);
    expect(
      (await service.list(T1, A, { scope: 'approval' })).items,
    ).toHaveLength(0);
    db.expectAllScopedTo(T1);
  });

  it('un flujo completo (crear, corregir, confirmar) solo emite consultas con el tenantId del argumento', async () => {
    const { service, db, timeEntries } = build();
    timeEntries.startOwn.mockResolvedValue({ id: 'te-new' });
    const created = await service.create(T1, M, {
      text: 'empieza fichaje en la 1234 BCD',
    });
    const id = db.drafts[0].id as string;
    await service.update(T1, M, id, { revision: 0, transcript: 'otra' });
    await service.confirm(T1, M, id);
    await service.get(T1, M, id);
    await service.list(T1, M, { status: 'APPLIED' as any });
    expect(created.status).toBe('OPEN');
    expect(db.drafts[0].tenantId).toBe(T1);
    db.expectAllScopedTo(T1);
    for (const [arg] of db.assistantDraft.create.mock.calls)
      expect(arg.data.tenantId).toBe(T1);
  });
});

describe('Caducidad', () => {
  const expired = () => new Date(Date.now() - 60_000);

  it('el borrador vencido no aparece en list, get, update, confirm, discard, approve ni reject', async () => {
    const { service, db, timeEntries } = build();
    seedDraft(db, { id: 'old', expiresAt: expired() });
    seedDraft(db, {
      id: 'old-p',
      expiresAt: expired(),
      status: 'PENDING_APPROVAL',
    });
    expect((await service.list(T1, M, {})).items).toEqual([]);
    expect((await service.list(T1, M, {})).total).toBe(0);
    expect((await service.list(T1, A, { scope: 'approval' })).items).toEqual(
      [],
    );
    for (const call of [
      service.get(T1, M, 'old'),
      service.update(T1, M, 'old', { revision: 0 }),
      service.confirm(T1, M, 'old'),
      service.discard(T1, M, 'old'),
      service.approve(T1, A, 'old-p'),
      service.reject(T1, A, 'old-p'),
    ])
      await expect(call).rejects.toBeInstanceOf(NotFoundException);
    expect(timeEntries.startOwn).not.toHaveBeenCalled();
  });

  it('toda lectura de borradores filtra expiresAt > ahora', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-01T12:00:00Z'));
    try {
      const { service, db } = build();
      seedDraft(db, { expiresAt: new Date('2026-12-02T00:00:00Z') });
      await service.get(T1, M, 'draft-1');
      await service.list(T1, M, {});
      const reads = db.wheres.filter((w) =>
        /draft\.(findFirst|findMany|count)/.test(w.op),
      );
      expect(reads.length).toBeGreaterThanOrEqual(3);
      for (const { where } of reads)
        expect(where.expiresAt).toEqual({
          gt: new Date('2026-12-01T12:00:00Z'),
        });
    } finally {
      jest.useRealTimers();
    }
  });

  it('un borrador que vence justo ahora (expiresAt == now) ya no es visible', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-01T12:00:00Z'));
    try {
      const { service, db } = build();
      seedDraft(db, { expiresAt: new Date('2026-12-01T12:00:00Z') });
      await expect(service.get(T1, M, 'draft-1')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    } finally {
      jest.useRealTimers();
    }
  });

  it('create fija expiresAt a 30 días', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-01T12:00:00Z'));
    try {
      const { service } = build();
      const out = await service.create(T1, M, { text: 'para fichaje' });
      expect(out.expiresAt.toISOString()).toBe('2026-12-31T12:00:00.000Z');
    } finally {
      jest.useRealTimers();
    }
  });
});
