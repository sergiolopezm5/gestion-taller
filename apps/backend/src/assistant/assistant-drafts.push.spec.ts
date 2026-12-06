import { BadRequestException } from '@nestjs/common';
import { Role } from '@prisma/client';
import { AssistantApplierRegistry } from './assistant-applier.registry';
import { AssistantDraftsService } from './assistant-drafts.service';
import { AssistantInterpreterService } from './assistant-interpreter.service';
import { AssistantRateLimiterService } from './assistant-rate-limiter.service';
import { AssistantActionV1 } from './lib/assistant.types';
import { draftRow, FakeAssistantPrisma } from './testing/fake-prisma';
import {
  runAsRequest,
  seedPushShop,
  sentNotifications,
} from '../push/testing/push-http';
import { settle } from '../push/testing/push-harness';

const T = 'tenant-1';
const M = { userId: 'mec', role: Role.MECHANIC };
const A = { userId: 'admin', role: Role.ADMIN };
const SA = { userId: 'sa', role: Role.SUPERADMIN };
const WO = 'wo-1';

const action = (p: Partial<AssistantActionV1> = {}): AssistantActionV1 => ({
  key: 'a1',
  type: 'ADD_LABOR',
  status: 'READY',
  blockedReason: null,
  input: {},
  resolved: { workOrderId: WO },
  doubts: [],
  warnings: [],
  result: null,
  error: null,
  ...p,
});

/** Servicio del asistente con avisos reales (Prisma en memoria) y un taller con un usuario por rol. */
function build() {
  const shop = seedPushShop(T);
  const db = new FakeAssistantPrisma();
  (db as any).user = {
    findMany: jest.fn(async ({ where }: any) =>
      [
        { id: 'admin', role: 'ADMIN' },
        { id: 'sa', role: 'SUPERADMIN' },
        { id: 'rec', role: 'RECEPTIONIST' },
        { id: 'mec', role: 'MECHANIC' },
      ].filter((u) => where.role.in.includes(u.role)),
    ),
  };
  const registry = new AssistantApplierRegistry(
    db as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
  );
  const service = new AssistantDraftsService(
    db as any,
    { assertWorkOrderInTenant: jest.fn() } as any,
    { isEnabled: jest.fn().mockResolvedValue(true) } as any,
    registry,
    new AssistantInterpreterService(
      { isVoiceAiAllowed: jest.fn().mockResolvedValue(false) } as any,
      { resolve: jest.fn().mockResolvedValue(null) } as any,
    ),
    new AssistantRateLimiterService(),
    {} as any,
    shop.push,
  );
  const seed = (overrides = {}) => {
    const row = draftRow({ tenantId: T, ...overrides });
    db.drafts.push(row);
    return row;
  };
  const as = <R>(who: { userId: string }, fn: () => Promise<R>) =>
    runAsRequest(shop.push, { tenantId: T, userId: who.userId }, fn);
  return { shop, db, registry, service, seed, as };
}

const pending = (extra = {}) => ({
  status: 'PENDING_APPROVAL',
  authorUserId: M.userId,
  authorRole: 'MECHANIC',
  actions: [action({ status: 'PENDING_APPROVAL' })],
  ...extra,
});

describe('AssistantDraftsService · avisos push (T-0037)', () => {
  it('un mecánico confirma un borrador que requiere aprobación: avisa a ADMIN y SA, no a R ni a M', async () => {
    const { shop, registry, service, seed, as } = build();
    registry.register('ADD_LABOR', { apply: jest.fn() });
    seed({
      authorUserId: M.userId,
      authorRole: 'MECHANIC',
      actions: [action()],
    });
    const enqueue = jest.spyOn(shop.push, 'enqueue');

    const out = await as(M, () => service.confirm(T, M, 'draft-1'));
    expect(out.status).toBe('PENDING_APPROVAL');
    expect(enqueue).toHaveBeenCalledTimes(1);
    expect(enqueue.mock.calls[0][0]).toMatchObject({
      tenantId: T,
      kind: 'ASSISTANT_APPROVAL_PENDING',
    });
    expect([...enqueue.mock.calls[0][0].recipientUserIds].sort()).toEqual([
      'admin',
      'sa',
    ]);
    await settle(shop.sender);
    const sent = sentNotifications(shop.client);
    expect(sent.map((s) => s.userId).sort()).toEqual(['admin', 'sa']);
    expect(sent[0].payload.kind).toBe('ASSISTANT_APPROVAL_PENDING');
  });

  it('un borrador que se aplica entero al confirmar no avisa a nadie', async () => {
    const { shop, registry, service, seed, as } = build();
    registry.register('ADD_LABOR', {
      apply: jest.fn().mockResolvedValue({}),
    });
    seed({ authorUserId: A.userId, authorRole: 'ADMIN', actions: [action()] });
    const enqueue = jest.spyOn(shop.push, 'enqueue');
    const out = await as(A, () => service.confirm(T, A, 'draft-1'));
    expect(out.status).toBe('APPLIED');
    expect(enqueue).not.toHaveBeenCalled();
  });

  it('aprobar avisa al autor (APPROVED) y el aprobador no recibe nada', async () => {
    const { shop, registry, service, seed, as } = build();
    registry.register('ADD_LABOR', {
      apply: jest.fn().mockResolvedValue({}),
    });
    seed(pending());
    const out = await as(A, () => service.approve(T, A, 'draft-1'));
    expect(out.status).toBe('APPLIED');
    await settle(shop.sender);
    const sent = sentNotifications(shop.client);
    expect(sent.map((s) => s.userId)).toEqual(['mec']);
    expect(sent[0].payload).toMatchObject({
      kind: 'ASSISTANT_RESULT',
      url: '/asistente',
    });
  });

  it('rechazar avisa al autor (REJECTED)', async () => {
    const { shop, service, seed, as } = build();
    seed(pending());
    const enqueue = jest.spyOn(shop.push, 'enqueue');
    await as(SA, () => service.reject(T, SA, 'draft-1', 'Falta el parte'));
    expect(enqueue).toHaveBeenCalledWith({
      tenantId: T,
      kind: 'ASSISTANT_RESULT',
      recipientUserIds: ['mec'],
      target: { outcome: 'REJECTED' },
    });
    await settle(shop.sender);
    expect(sentNotifications(shop.client).map((s) => s.userId)).toEqual([
      'mec',
    ]);
  });

  it('reject que pierde la carrera (409) no avisa', async () => {
    const { shop, db, service, seed, as } = build();
    seed(pending());
    db.assistantDraft.updateMany.mockResolvedValueOnce({ count: 0 });
    const enqueue = jest.spyOn(shop.push, 'enqueue');
    await expect(
      as(A, () => service.reject(T, A, 'draft-1')),
    ).rejects.toThrow();
    expect(enqueue).not.toHaveBeenCalled();
  });

  it('aprobación parcial con fallo: el borrador sigue pendiente y no se avisa al autor', async () => {
    const { shop, registry, service, seed, as } = build();
    registry.register('ADD_LABOR', {
      apply: jest.fn().mockRejectedValue(new BadRequestException('x')),
    });
    seed(pending());
    const enqueue = jest.spyOn(shop.push, 'enqueue');
    const out = await as(A, () => service.approve(T, A, 'draft-1'));
    expect(out.status).toBe('PENDING_APPROVAL');
    expect(enqueue).not.toHaveBeenCalled();
    await settle(shop.sender);
    expect(sentNotifications(shop.client)).toEqual([]);
  });

  it('una acción que encola y luego falla: discardSince la quita del buffer', async () => {
    const { shop, registry, service, seed, as } = build();
    registry.register('ADD_LABOR', {
      apply: jest.fn(async () => {
        shop.push.enqueue({
          tenantId: T,
          kind: 'MECHANIC_ASSIGNMENT' as any,
          recipientUserIds: ['mec2'],
          target: { workOrderId: WO },
        });
        throw new BadRequestException('falla tras encolar');
      }),
    });
    seed({ authorUserId: A.userId, authorRole: 'ADMIN', actions: [action()] });
    const out = await as(A, () => service.confirm(T, A, 'draft-1'));
    expect(out.status).toBe('OPEN');
    await settle(shop.sender);
    expect(sentNotifications(shop.client)).toEqual([]);
  });

  it('una acción que encola y se aplica bien sí avisa', async () => {
    const { shop, registry, service, seed, as } = build();
    registry.register('ADD_LABOR', {
      apply: jest.fn(async () => {
        shop.push.enqueue({
          tenantId: T,
          kind: 'MECHANIC_ASSIGNMENT' as any,
          recipientUserIds: ['mec2'],
          target: { workOrderId: WO },
        });
        return {};
      }),
    });
    seed({ authorUserId: A.userId, authorRole: 'ADMIN', actions: [action()] });
    await as(A, () => service.confirm(T, A, 'draft-1'));
    await settle(shop.sender);
    expect(sentNotifications(shop.client).map((s) => s.userId)).toEqual([
      'mec2',
    ]);
  });
});
