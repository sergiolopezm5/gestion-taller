import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { Role } from '@prisma/client';
import { AssistantApplierRegistry } from './assistant-applier.registry';
import { AssistantDraftsService } from './assistant-drafts.service';
import { AssistantInterpreterService } from './assistant-interpreter.service';
import { AssistantRateLimiterService } from './assistant-rate-limiter.service';
import { AssistantResolverService } from './assistant-resolver.service';
import { AssistantActionV1 } from './lib/assistant.types';
import { draftRow, FakeAssistantPrisma } from './testing/fake-prisma';

const T = 'tenant-1';
const M = { userId: 'user-m', role: Role.MECHANIC };
const R = { userId: 'user-r', role: Role.RECEPTIONIST };
const A = { userId: 'user-a', role: Role.ADMIN };
const A2 = { userId: 'user-a2', role: Role.ADMIN };

const CONFIG = { provider: 'OPENAI_COMPATIBLE', apiKey: 'k', model: 'm' };

function build(opts: { voiceAi?: boolean; completion?: string } = {}) {
  const db = new FakeAssistantPrisma();
  db.workOrders.push({
    id: 'wo-1',
    tenantId: T,
    internalNumber: 'OT-1',
    title: null,
    status: 'IN_PROGRESS',
    createdAt: new Date('2026-12-01T10:00:00Z'),
    vehiclePlateText: null,
    invoicedAt: null,
    vehicleId: 'veh-1',
    vehicle: { plate: '1234BCD' },
  });
  db.services.push({
    id: 's-1',
    tenantId: T,
    workOrderId: 'wo-1',
    name: 'Embrague',
    status: 'DRAFT',
    position: 0,
    createdAt: new Date(),
    labors: [],
  });
  db.vehicles.push({
    id: 'veh-1',
    tenantId: T,
    plate: '1234 BCD',
    brand: null,
    model: null,
    customerId: 'cust-1',
  });
  const timeEntries = {
    startOwn: jest.fn().mockResolvedValue({ id: 'te-1' }),
    stopEntry: jest.fn(),
  };
  const workOrderServices = {
    createService: jest.fn().mockResolvedValue({ id: 's-new' }),
    createLabor: jest.fn().mockResolvedValue({ id: 'lab-1' }),
    deleteService: jest.fn(),
  };
  const workOrderParts = {
    create: jest.fn().mockResolvedValue({ id: 'part-1' }),
  };
  const workOrders = { create: jest.fn().mockResolvedValue({ id: 'wo-new' }) };
  const registry = new AssistantApplierRegistry(
    db as any,
    timeEntries as any,
    workOrderServices as any,
    workOrderParts as any,
    workOrders as any,
  );
  const resolver = new AssistantResolverService(db as any);
  const settings = {
    isEnabled: jest.fn().mockResolvedValue(true),
    isVoiceAiAllowed: jest.fn().mockResolvedValue(opts.voiceAi ?? true),
  };
  const completeJson = jest.fn().mockResolvedValue(
    opts.completion ??
      JSON.stringify({
        plate: '[MATRICULA_1]',
        actions: [
          { type: 'ADD_LABOR', jobHint: 'embrague', minutes: 90, note: null },
        ],
      }),
  );
  const aiSettings = {
    resolve: jest.fn().mockResolvedValue(CONFIG),
    llmFor: jest.fn().mockReturnValue({ name: 'fake', completeJson }),
  };
  const interpreter = new AssistantInterpreterService(
    settings as any,
    aiSettings as any,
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
  return {
    db,
    service,
    settings,
    timeEntries,
    workOrderServices,
    workOrderParts,
    workOrders,
    completeJson,
  };
}

const act = (
  partial: Partial<AssistantActionV1> & Pick<AssistantActionV1, 'type'>,
): AssistantActionV1 => ({
  key: 'a1',
  status: 'READY',
  blockedReason: null,
  input: {},
  resolved: {},
  doubts: [],
  warnings: [],
  result: null,
  error: null,
  ...partial,
});

const laborAction = (partial: Partial<AssistantActionV1> = {}) =>
  act({
    type: 'ADD_LABOR',
    input: { plateHint: '1234BCD', jobHint: 'embrague', minutes: 30 },
    resolved: {
      workOrderId: 'wo-1',
      serviceId: 's-1',
      name: 'embrague',
      minutes: 30,
      mechanicId: M.userId,
    },
    ...partial,
  });

const seed = (db: FakeAssistantPrisma, overrides = {}) => {
  const row = draftRow({ tenantId: T, ...overrides });
  db.drafts.push(row);
  return row;
};

const TEXT = 'hora y media de mano de obra a la 1234 BCD por el embrague';

describe('flujo completo de mano de obra con IA', () => {
  it('MECHANIC dicta, confirma (queda pendiente, no crea nada) y otro ADMIN aprueba (se aplica con su identidad)', async () => {
    const { service, db, workOrderServices, completeJson } = build();
    const created = await service.create(T, M, { text: TEXT });
    expect(created).toMatchObject({
      usedAi: true,
      notice: null,
      notUnderstood: [],
      status: 'OPEN',
    });
    expect(created.actions).toHaveLength(1);
    expect(created.actions[0]).toMatchObject({
      type: 'ADD_LABOR',
      status: 'READY',
      resolved: {
        workOrderId: 'wo-1',
        serviceId: 's-1',
        minutes: 90,
        mechanicId: M.userId,
      },
    });
    // el LLM no vio la matrícula
    expect(
      (completeJson.mock.calls[0][0] as { user: string }).user,
    ).not.toMatch(/1234\s?BCD/);

    const confirmed = await service.confirm(T, M, created.id);
    expect(confirmed.status).toBe('PENDING_APPROVAL');
    expect(confirmed.actions[0].status).toBe('PENDING_APPROVAL');
    expect(workOrderServices.createLabor).not.toHaveBeenCalled();

    await expect(service.approve(T, M, created.id)).rejects.toBeInstanceOf(
      ForbiddenException,
    );

    const approved = await service.approve(T, A2, created.id);
    expect(approved).toMatchObject({
      status: 'APPLIED',
      approvedByUserId: A2.userId,
      authorUserId: M.userId,
    });
    expect(approved.actions[0]).toMatchObject({
      status: 'APPLIED',
      result: { workOrderServiceId: 's-1', workOrderServiceLaborId: 'lab-1' },
    });
    expect(workOrderServices.createLabor).toHaveBeenCalledTimes(1);
    expect(workOrderServices.createLabor.mock.calls[0][3]).toMatchObject({
      billedMinutes: 90,
      mechanicId: M.userId,
    });
    expect(db.drafts[0].approvedAt).toBeInstanceOf(Date);
  });

  it('un ADMIN lo aplica al confirmar, sin bandeja', async () => {
    const { service, workOrderServices } = build();
    const created = await service.create(T, A, { text: TEXT });
    const confirmed = await service.confirm(T, A, created.id);
    expect(confirmed.status).toBe('APPLIED');
    expect(workOrderServices.createLabor).toHaveBeenCalledTimes(1);
  });

  it('un pendiente se aprueba aunque el taller haya perdido la feature (aplicar no llama a la IA)', async () => {
    const { service, settings, completeJson } = build();
    const created = await service.create(T, M, { text: TEXT });
    await service.confirm(T, M, created.id);
    settings.isVoiceAiAllowed.mockResolvedValue(false);
    completeJson.mockClear();
    const approved = await service.approve(T, A, created.id);
    expect(approved.status).toBe('APPLIED');
    expect(completeJson).not.toHaveBeenCalled();
  });

  it('crear OT: RECEPTIONIST la aplica al confirmar; MECHANIC la ve bloqueada', async () => {
    const completion = JSON.stringify({
      plate: '[MATRICULA_1]',
      actions: [
        {
          type: 'CREATE_WORK_ORDER',
          jobs: [{ name: 'cambio de pastillas delanteras', minutes: 60 }],
          note: null,
        },
      ],
    });
    const ctx = build({ completion });
    const text = 'abre una OT a la 1234 BCD, cambio de pastillas delanteras';
    const blocked = await ctx.service.create(T, M, { text });
    expect(blocked.actions[0]).toMatchObject({
      status: 'BLOCKED',
      blockedReason: expect.any(String),
    });
    await expect(ctx.service.confirm(T, M, blocked.id)).rejects.toBeInstanceOf(
      BadRequestException,
    );

    const created = await ctx.service.create(T, R, { text });
    expect(created.actions[0]).toMatchObject({
      type: 'CREATE_WORK_ORDER',
      status: 'READY',
      resolved: { vehicleId: 'veh-1', customerId: 'cust-1' },
    });
    const done = await ctx.service.confirm(T, R, created.id);
    expect(done.status).toBe('APPLIED');
    expect(ctx.workOrders.create.mock.calls[0][2]).toBe(R.userId);
    expect(done.actions[0].result).toEqual({ workOrderId: 'wo-new' });
  });

  it('sin la feature: borrador sin acciones con el aviso guardado', async () => {
    const { service, db, completeJson } = build({ voiceAi: false });
    const created = await service.create(T, M, { text: TEXT });
    expect(created.actions).toEqual([]);
    expect(created.usedAi).toBe(false);
    expect(created.notice).toMatch(/no está incluido en el plan/);
    expect(created.notUnderstood).toEqual([TEXT]);
    expect(completeJson).not.toHaveBeenCalled();
    expect(db.drafts[0].notice).toBe(created.notice);
  });

  it('un borrador antiguo sin aviso guardado lo deriva del texto (compatibilidad)', async () => {
    const { service, db } = build();
    seed(db, {
      id: 'old',
      authorUserId: M.userId,
      transcript: 'buenos días',
      actions: [],
    });
    const got = await service.get(T, M, 'old');
    expect(got.notice).toMatch(/solo entiende fichajes/);
    expect(got.notUnderstood).toEqual(['buenos días']);
  });
});

describe('estados de un borrador mixto (decisión 1)', () => {
  const mixed = () => [
    act({
      key: 'a1',
      type: 'CLOCK_START',
      resolved: { workOrderId: 'wo-1', workOrderServiceId: 's-1' },
    }),
    laborAction({ key: 'a2' }),
  ];

  it('si falla lo que aplica el autor, lo que iba a aprobación queda READY y el borrador OPEN', async () => {
    const { service, db, timeEntries } = build();
    seed(db, { authorUserId: M.userId, actions: mixed() });
    timeEntries.startOwn.mockRejectedValueOnce(new Error('boom'));

    const first = await service.confirm(T, M, 'draft-1');
    expect(first.status).toBe('OPEN');
    expect(first.actions.map((a) => a.status)).toEqual(['FAILED', 'READY']);
    expect(first.actions.some((a) => a.status === 'PENDING_APPROVAL')).toBe(
      false,
    );

    // se reintenta y ahora sí: el fichaje se aplica y la MO pasa a la bandeja
    const second = await service.confirm(T, M, 'draft-1');
    expect(second.status).toBe('PENDING_APPROVAL');
    expect(second.actions.map((a) => a.status)).toEqual([
      'APPLIED',
      'PENDING_APPROVAL',
    ]);
    expect(timeEntries.startOwn).toHaveBeenCalledTimes(2);
  });

  it('approve aplica solo las acciones que requieren aprobación, nunca un fichaje', async () => {
    const { service, db, timeEntries, workOrderServices } = build();
    seed(db, {
      status: 'PENDING_APPROVAL',
      authorUserId: M.userId,
      actions: [
        act({ key: 'a1', type: 'CLOCK_START', status: 'FAILED', error: 'x' }),
        laborAction({ key: 'a2', status: 'PENDING_APPROVAL' }),
      ],
    });
    const out = await service.approve(T, A, 'draft-1');
    expect(workOrderServices.createLabor).toHaveBeenCalledTimes(1);
    expect(timeEntries.startOwn).not.toHaveBeenCalled();
    // el fichaje fallido sigue sin aplicar: el borrador no se da por aplicado
    expect(out.status).toBe('PENDING_APPROVAL');
    expect(out.actions.map((a) => a.status)).toEqual(['FAILED', 'APPLIED']);
  });

  it('si falla al aprobar, sigue pendiente y se puede reintentar sin duplicar lo aplicado', async () => {
    const { service, db, workOrderServices, workOrderParts } = build();
    seed(db, {
      status: 'PENDING_APPROVAL',
      authorUserId: M.userId,
      actions: [
        laborAction({ key: 'a1', status: 'PENDING_APPROVAL' }),
        act({
          key: 'a2',
          type: 'ADD_MATERIAL',
          status: 'PENDING_APPROVAL',
          resolved: {
            workOrderId: 'wo-1',
            isPlaceholder: true,
            placeholderLabel: 'x',
            quantity: '1',
          },
        }),
      ],
    });
    workOrderParts.create.mockRejectedValueOnce(
      Object.assign(new Error('x'), {}),
    );
    const first = await service.approve(T, A, 'draft-1');
    expect(first.status).toBe('PENDING_APPROVAL');
    expect(first.actions.map((a) => a.status)).toEqual(['APPLIED', 'FAILED']);

    const second = await service.approve(T, A2, 'draft-1');
    expect(second.status).toBe('APPLIED');
    expect(workOrderServices.createLabor).toHaveBeenCalledTimes(1);
    expect(workOrderParts.create).toHaveBeenCalledTimes(2);
  });

  it('approve con una acción con dudas → 400 y no aplica nada', async () => {
    const { service, db, workOrderServices } = build();
    seed(db, {
      status: 'PENDING_APPROVAL',
      authorUserId: M.userId,
      actions: [
        laborAction({ key: 'a1', status: 'PENDING_APPROVAL' }),
        laborAction({ key: 'a2', status: 'NEEDS_INPUT' }),
      ],
    });
    await expect(service.approve(T, A, 'draft-1')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(workOrderServices.createLabor).not.toHaveBeenCalled();
  });
});

describe('un ADMIN corrige un borrador pendiente', () => {
  it('las acciones vivas quedan PENDING_APPROVAL (no READY) y approve las aplica con lo corregido', async () => {
    const { service, db, workOrderServices } = build();
    seed(db, {
      status: 'PENDING_APPROVAL',
      authorUserId: M.userId,
      actions: [laborAction({ status: 'PENDING_APPROVAL' })],
    });
    const updated = await service.update(T, A, 'draft-1', {
      revision: 0,
      actions: [{ key: 'a1', resolved: { minutes: 60 } }],
    });
    expect(updated.actions[0].status).toBe('PENDING_APPROVAL');
    expect(updated.actions[0].resolved).toMatchObject({
      minutes: 60,
      mechanicId: M.userId,
    });

    const approved = await service.approve(T, A, 'draft-1');
    expect(approved.status).toBe('APPLIED');
    expect(workOrderServices.createLabor.mock.calls[0][3]).toMatchObject({
      billedMinutes: 60,
      mechanicId: M.userId,
    });
  });

  it('si la corrección deja dudas, queda NEEDS_INPUT y no se puede aprobar hasta resolverla', async () => {
    const { service, db } = build();
    db.services.push({
      id: 's-2',
      tenantId: T,
      workOrderId: 'wo-1',
      name: 'Frenos',
      status: 'DRAFT',
      position: 1,
      createdAt: new Date(),
      labors: [],
    });
    seed(db, {
      status: 'PENDING_APPROVAL',
      authorUserId: M.userId,
      actions: [
        laborAction({
          status: 'PENDING_APPROVAL',
          input: { plateHint: '1234BCD', jobHint: null, minutes: 30 },
          resolved: { workOrderId: 'wo-1', name: 'Mano de obra', minutes: 30 },
        }),
      ],
    });
    // quitar el trabajo elegido (se pide uno nuevo con nombre vacío no es posible); se fuerza la duda
    const updated = await service.update(T, A, 'draft-1', {
      revision: 0,
      actions: [{ key: 'a1', resolved: { workOrderId: 'wo-1' } }],
    });
    expect(updated.actions[0].status).toBe('NEEDS_INPUT');
    await expect(service.approve(T, A, 'draft-1')).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('un id de otra OT o de otro taller en el PATCH → 400 y no se guarda', async () => {
    const { service, db } = build();
    db.services.push({
      id: 's-x',
      tenantId: 'tenant-2',
      workOrderId: 'wo-x',
      name: 'Ajeno',
      status: 'DRAFT',
    });
    seed(db, {
      status: 'PENDING_APPROVAL',
      authorUserId: M.userId,
      actions: [laborAction({ status: 'PENDING_APPROVAL' })],
    });
    await expect(
      service.update(T, A, 'draft-1', {
        revision: 0,
        actions: [{ key: 'a1', resolved: { serviceId: 's-x' } }],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(db.drafts[0].revision).toBe(0);
  });
});

describe('un borrador = una OT (D-098)', () => {
  const addSecondOrder = (db: FakeAssistantPrisma) => {
    db.workOrders.push({
      id: 'wo-2',
      tenantId: T,
      internalNumber: 'OT-2',
      title: null,
      status: 'IN_PROGRESS',
      createdAt: new Date('2026-12-01T11:00:00Z'),
      vehiclePlateText: null,
      invoicedAt: null,
      vehicleId: 'veh-1',
      vehicle: { plate: '1234BCD' },
    });
    db.services.push({
      id: 's-2',
      tenantId: T,
      workOrderId: 'wo-2',
      name: 'Frenos',
      status: 'DRAFT',
      position: 0,
      createdAt: new Date(),
      labors: [],
    });
  };

  it('PATCH que mueve una acción a otra OT mientras otra sigue en la primera → 400 y no se guarda', async () => {
    const { service, db } = build();
    addSecondOrder(db);
    seed(db, {
      authorUserId: A.userId,
      actions: [
        laborAction({ key: 'a1' }),
        laborAction({ key: 'a2', status: 'READY' }),
      ],
    });
    await expect(
      service.update(T, A, 'draft-1', {
        revision: 0,
        actions: [{ key: 'a1', resolved: { workOrderId: 'wo-2' } }],
      }),
    ).rejects.toThrow('Un borrador se refiere a una sola OT');
    expect(db.drafts[0].revision).toBe(0);
  });

  it('con una sola acción sí se puede cambiar de OT y workOrderId del borrador sigue coherente', async () => {
    const { service, db } = build();
    addSecondOrder(db);
    seed(db, {
      authorUserId: A.userId,
      actions: [laborAction({ key: 'a1' })],
    });
    await service.update(T, A, 'draft-1', {
      revision: 0,
      actions: [{ key: 'a1', resolved: { workOrderId: 'wo-2' } }],
    });
    expect(db.drafts[0].workOrderId).toBe('wo-2');
  });

  it('al confirmar, una acción con OT distinta a la del borrador queda FAILED con motivo y no se aplica', async () => {
    const { service, db, workOrderServices } = build();
    seed(db, {
      authorUserId: A.userId,
      actions: [
        laborAction({ key: 'a1' }),
        laborAction({
          key: 'a2',
          resolved: {
            workOrderId: 'wo-2',
            serviceId: 's-2',
            name: 'x',
            minutes: 30,
            mechanicId: A.userId,
          },
        }),
      ],
    });
    const out = await service.confirm(T, A, 'draft-1');
    expect(out.actions[0].status).toBe('APPLIED');
    expect(out.actions[1]).toMatchObject({
      status: 'FAILED',
      error: 'Un borrador se refiere a una sola OT',
    });
    expect(workOrderServices.createLabor).toHaveBeenCalledTimes(1);
  });
});
