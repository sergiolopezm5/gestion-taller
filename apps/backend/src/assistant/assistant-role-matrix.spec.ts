import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { Role } from '@prisma/client';
import { AssistantActionV1 } from './lib/assistant.types';
import { buildHarness, llmJson, T, T2 } from './testing/harness';
import { draftRow } from './testing/fake-prisma';

const ACTORS: Record<Role, { userId: string; role: Role }> = {
  MECHANIC: { userId: 'u-m', role: 'MECHANIC' },
  RECEPTIONIST: { userId: 'u-r', role: 'RECEPTIONIST' },
  ADMINISTRATION: { userId: 'u-ad', role: 'ADMINISTRATION' },
  ADMIN: { userId: 'u-a', role: 'ADMIN' },
  SUPERADMIN: { userId: 'u-sa', role: 'SUPERADMIN' },
} as any;
const ROLES = Object.keys(ACTORS) as Role[];
const A2 = { userId: 'u-a2', role: 'ADMIN' as Role };

const COMPLETIONS = {
  ADD_LABOR: llmJson({
    plate: '[MATRICULA_1]',
    actions: [{ type: 'ADD_LABOR', jobHint: 'embrague', minutes: 90 }],
  }),
  ADD_MATERIAL: llmJson({
    plate: '[MATRICULA_1]',
    actions: [
      { type: 'ADD_MATERIAL', query: 'aceite 5W30', quantity: 4, unit: 'L' },
    ],
  }),
  CREATE_WORK_ORDER: llmJson({
    plate: '[MATRICULA_1]',
    actions: [
      {
        type: 'CREATE_WORK_ORDER',
        jobs: [{ name: 'cambio de pastillas', minutes: 60 }],
      },
    ],
  }),
} as const;
type Type = keyof typeof COMPLETIONS;
const TEXTS: Record<Type, string> = {
  ADD_LABOR: 'hora y media de mano de obra a la 1234 BCD por el embrague',
  ADD_MATERIAL: '4 litros de aceite 5W30 a la 1234 BCD',
  CREATE_WORK_ORDER: 'abre una OT a la 1234 BCD, cambio de pastillas',
};
const WRITER: Record<Type, string> = {
  ADD_LABOR: 'workOrderServices',
  ADD_MATERIAL: 'workOrderParts',
  CREATE_WORK_ORDER: 'workOrders',
};
const WRITE_FN: Record<Type, string> = {
  ADD_LABOR: 'createLabor',
  ADD_MATERIAL: 'create',
  CREATE_WORK_ORDER: 'create',
};

type Mode = 'APPROVAL' | 'TAP' | 'BLOCKED';
const EXPECTED: Record<Type, Record<string, Mode>> = {
  ADD_LABOR: {
    MECHANIC: 'APPROVAL',
    RECEPTIONIST: 'APPROVAL',
    ADMINISTRATION: 'APPROVAL',
    ADMIN: 'TAP',
    SUPERADMIN: 'TAP',
  },
  ADD_MATERIAL: {
    MECHANIC: 'APPROVAL',
    RECEPTIONIST: 'APPROVAL',
    ADMINISTRATION: 'APPROVAL',
    ADMIN: 'TAP',
    SUPERADMIN: 'TAP',
  },
  CREATE_WORK_ORDER: {
    MECHANIC: 'BLOCKED',
    RECEPTIONIST: 'TAP',
    ADMINISTRATION: 'BLOCKED',
    ADMIN: 'TAP',
    SUPERADMIN: 'TAP',
  },
};

const cases = (Object.keys(COMPLETIONS) as Type[]).flatMap((type) =>
  ROLES.map((role) => [type, role, EXPECTED[type][role]] as const),
);

const writes = (h: ReturnType<typeof buildHarness>, type: Type) =>
  ((h as any)[WRITER[type]][WRITE_FN[type]] as jest.Mock).mock.calls;

describe('Matriz de roles del servicio × ADD_LABOR / ADD_MATERIAL / CREATE_WORK_ORDER', () => {
  it.each(cases)('%s · %s → %s', async (type, role, mode) => {
    const h = buildHarness({ completion: COMPLETIONS[type] });
    const actor = ACTORS[role];
    const created = await h.service.create(T, actor, { text: TEXTS[type] });
    const action = created.actions[0];
    expect(action.type).toBe(type);
    expect(action.status).toBe(mode === 'BLOCKED' ? 'BLOCKED' : 'READY');
    if (mode === 'BLOCKED')
      expect(action.blockedReason).toEqual(expect.any(String));

    if (mode === 'BLOCKED') {
      await expect(
        h.service.confirm(T, actor, created.id),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(writes(h, type)).toHaveLength(0);
      return;
    }
    const confirmed = await h.service.confirm(T, actor, created.id);
    if (mode === 'APPROVAL') {
      expect(confirmed.status).toBe('PENDING_APPROVAL');
      expect(confirmed.actions[0].status).toBe('PENDING_APPROVAL');
      // ningún servicio de escritura se llama hasta que un ADMIN aprueba
      for (const w of ['workOrderServices', 'workOrderParts', 'workOrders'])
        for (const fn of Object.values((h as any)[w]) as jest.Mock[])
          expect(fn).not.toHaveBeenCalled();
      expect(h.db.drafts[0].approvedByUserId).toBeNull();
    } else {
      expect(confirmed.status).toBe('APPLIED');
      expect(confirmed.actions[0].status).toBe('APPLIED');
      expect(writes(h, type)).toHaveLength(1);
    }
  });

  it.each(
    (Object.keys(COMPLETIONS) as Type[]).flatMap((type) =>
      (['MECHANIC', 'RECEPTIONIST', 'ADMINISTRATION'] as Role[])
        .filter((r) => EXPECTED[type][r] === 'APPROVAL')
        .map((r) => [type, r] as const),
    ),
  )(
    '%s de %s: approve lo aplica con la identidad del ADMIN que aprueba, distinto del autor',
    async (type, role) => {
      const h = buildHarness({ completion: COMPLETIONS[type] });
      const author = ACTORS[role];
      const created = await h.service.create(T, author, { text: TEXTS[type] });
      await h.service.confirm(T, author, created.id);

      // el autor y cualquier no-ADMIN reciben 403 en el servicio (D-112) y no se aplica nada
      for (const r of ['MECHANIC', 'RECEPTIONIST', 'ADMINISTRATION'] as Role[])
        await expect(
          h.service.approve(T, ACTORS[r], created.id),
        ).rejects.toBeInstanceOf(ForbiddenException);
      expect(writes(h, type)).toHaveLength(0);

      const out = await h.service.approve(T, A2, created.id);
      expect(out).toMatchObject({
        status: 'APPLIED',
        approvedByUserId: A2.userId,
        authorUserId: author.userId,
      });
      expect(writes(h, type)).toHaveLength(1);
      const call = writes(h, type)[0];
      // el tenant sale del JWT del aprobador; el autor solo influye como mecánico de la línea
      expect(call[0]).toBe(T);
      expect(h.db.drafts[0].approvedAt).toBeInstanceOf(Date);
    },
  );

  it('SUPERADMIN aprueba como ADMIN y queda como aprobador', async () => {
    const h = buildHarness({ completion: COMPLETIONS.ADD_MATERIAL });
    const m = ACTORS.MECHANIC;
    const created = await h.service.create(T, m, { text: TEXTS.ADD_MATERIAL });
    await h.service.confirm(T, m, created.id);
    const out = await h.service.approve(T, ACTORS.SUPERADMIN, created.id);
    expect(out).toMatchObject({
      status: 'APPLIED',
      approvedByUserId: ACTORS.SUPERADMIN.userId,
    });
  });

  it('un ADMIN de otro taller no aprueba (404) y no se aplica nada', async () => {
    const h = buildHarness({ completion: COMPLETIONS.ADD_LABOR });
    const m = ACTORS.MECHANIC;
    const created = await h.service.create(T, m, { text: TEXTS.ADD_LABOR });
    await h.service.confirm(T, m, created.id);
    await expect(h.service.approve(T2, A2, created.id)).rejects.toThrow();
    expect(h.workOrderServices.createLabor).not.toHaveBeenCalled();
    expect(h.db.drafts[0].status).toBe('PENDING_APPROVAL');
  });
});

describe('Minutos y mecánico de la mano de obra (decisión 2 / D-103)', () => {
  const approve = async (completion: string, author = ACTORS.MECHANIC) => {
    const h = buildHarness({ completion });
    const created = await h.service.create(T, author, {
      text: TEXTS.ADD_LABOR,
    });
    await h.service.confirm(T, author, created.id);
    await h.service.approve(T, A2, created.id);
    return h;
  };

  it('trabajo existente: billedMinutes sí, estimatedMinutes no, y mechanicId = autor MECHANIC', async () => {
    const h = await approve(COMPLETIONS.ADD_LABOR);
    expect(h.workOrderServices.createService).not.toHaveBeenCalled();
    const dto = h.workOrderServices.createLabor.mock.calls[0][3];
    expect(dto).toMatchObject({ billedMinutes: 90, mechanicId: 'u-m' });
    expect(dto.estimatedMinutes).toBeUndefined();
  });

  it('trabajo nuevo: crea el trabajo con estimatedMinutes y la línea con billedMinutes', async () => {
    const completion = llmJson({
      plate: '[MATRICULA_1]',
      actions: [
        { type: 'ADD_LABOR', jobHint: 'cambio de pastillas', minutes: 45 },
      ],
    });
    const h = await approve(completion);
    expect(h.workOrderServices.createService).toHaveBeenCalledTimes(1);
    const labor = h.workOrderServices.createLabor.mock.calls[0][3];
    expect(labor).toMatchObject({ billedMinutes: 45, mechanicId: 'u-m' });
    expect(
      JSON.stringify(h.workOrderServices.createService.mock.calls[0]),
    ).toContain('45');
  });

  it.each(['RECEPTIONIST', 'ADMINISTRATION'] as Role[])(
    'si la autora es %s no se asigna mecánico',
    async (role) => {
      const h = await approve(COMPLETIONS.ADD_LABOR, ACTORS[role]);
      const dto = h.workOrderServices.createLabor.mock.calls[0][3];
      expect(dto.mechanicId ?? null).toBeNull();
      expect(dto.billedMinutes).toBe(90);
    },
  );
});

describe('Decisión 1: un fallo del autor no deja acciones PENDING_APPROVAL', () => {
  const act = (p: Partial<AssistantActionV1>): AssistantActionV1 => ({
    key: 'a1',
    type: 'CLOCK_START',
    status: 'READY',
    blockedReason: null,
    input: {},
    resolved: {},
    doubts: [],
    warnings: [],
    result: null,
    error: null,
    ...p,
  });

  it('fichaje que falla + MO: OPEN sin PENDING_APPROVAL; al corregir y reconfirmar pasa a PENDING_APPROVAL', async () => {
    const h = buildHarness();
    h.db.drafts.push(
      draftRow({
        tenantId: T,
        authorUserId: 'u-m',
        actions: [
          act({
            key: 'a1',
            resolved: { workOrderId: 'wo-1', workOrderServiceId: 's-1' },
          }),
          act({
            key: 'a2',
            type: 'ADD_LABOR',
            resolved: {
              workOrderId: 'wo-1',
              serviceId: 's-1',
              name: 'x',
              minutes: 30,
              mechanicId: 'u-m',
            },
          }),
        ],
      }),
    );
    h.timeEntries.startOwn.mockRejectedValueOnce(new Error('ya hay fichaje'));
    const first = await h.service.confirm(T, ACTORS.MECHANIC, 'draft-1');
    expect(first.status).toBe('OPEN');
    expect(first.actions.map((a) => a.status)).toEqual(['FAILED', 'READY']);
    expect(first.actions[0].error).toEqual(expect.any(String));
    expect(first.actions[0].error).not.toMatch(/ya hay fichaje/);
    // el ADMIN no puede aprobar un borrador que sigue OPEN
    await expect(h.service.approve(T, A2, 'draft-1')).rejects.toThrow();
    expect(h.workOrderServices.createLabor).not.toHaveBeenCalled();

    const second = await h.service.confirm(T, ACTORS.MECHANIC, 'draft-1');
    expect(second.status).toBe('PENDING_APPROVAL');
  });

  it('doble approve concurrente: una sola aplicación (claim) y el otro 409', async () => {
    const h = buildHarness({ completion: COMPLETIONS.ADD_LABOR });
    const created = await h.service.create(T, ACTORS.MECHANIC, {
      text: TEXTS.ADD_LABOR,
    });
    await h.service.confirm(T, ACTORS.MECHANIC, created.id);
    const results = await Promise.allSettled([
      h.service.approve(T, A2, created.id),
      h.service.approve(T, ACTORS.ADMIN, created.id),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const rejected = results.find(
      (r) => r.status === 'rejected',
    ) as PromiseRejectedResult;
    expect((rejected.reason as { status?: number }).status).toBe(409);
    expect(h.workOrderServices.createLabor).toHaveBeenCalledTimes(1);
  });
});

describe('Revalidación al aplicar (el resto sigue)', () => {
  it('OT facturada tras confirmar: la MO queda FAILED con motivo en español y el fichaje se aplica', async () => {
    const h = buildHarness();
    h.db.drafts.push(
      draftRow({
        tenantId: T,
        authorUserId: 'u-a',
        authorRole: 'ADMIN',
        actions: [
          {
            key: 'a1',
            type: 'ADD_LABOR',
            status: 'READY',
            blockedReason: null,
            input: {},
            doubts: [],
            warnings: [],
            result: null,
            error: null,
            resolved: {
              workOrderId: 'wo-1',
              serviceId: 's-1',
              name: 'x',
              minutes: 30,
            },
          },
          {
            key: 'a2',
            type: 'CLOCK_START',
            status: 'READY',
            blockedReason: null,
            input: {},
            doubts: [],
            warnings: [],
            result: null,
            error: null,
            resolved: { workOrderId: 'wo-1', workOrderServiceId: 's-1' },
          },
        ],
      }),
    );
    h.db.workOrders[0].invoicedAt = new Date();
    h.db.workOrders[0].status = 'INVOICED';
    const out = await h.service.confirm(T, ACTORS.ADMIN, 'draft-1');
    expect(out.status).toBe('OPEN');
    expect(out.actions.map((a) => a.status)).toEqual(['FAILED', 'APPLIED']);
    expect(out.actions[0].error).toMatch(/[a-záéíóú]{3,}/i);
    expect(out.actions[0].error).not.toMatch(/prisma|undefined|Error:/i);
    expect(h.workOrderServices.createLabor).not.toHaveBeenCalled();
    expect(h.workOrderServices.createService).not.toHaveBeenCalled();
  });

  it('trabajo borrado tras confirmar: FAILED y no se escribe', async () => {
    const h = buildHarness({ completion: COMPLETIONS.ADD_LABOR });
    const created = await h.service.create(T, ACTORS.ADMIN, {
      text: TEXTS.ADD_LABOR,
    });
    h.db.services.length = 0;
    const out = await h.service.confirm(T, ACTORS.ADMIN, created.id);
    expect(out.actions[0].status).toBe('FAILED');
    expect(h.workOrderServices.createLabor).not.toHaveBeenCalled();
  });
});

describe('Aislamiento del PATCH (servicio completo, nada se guarda)', () => {
  const seedExtra = (h: ReturnType<typeof buildHarness>) => {
    h.db.workOrders.push(
      {
        id: 'wo-2',
        tenantId: T,
        internalNumber: 'OT-2',
        title: null,
        status: 'IN_PROGRESS',
        createdAt: new Date(),
        vehiclePlateText: null,
        invoicedAt: null,
        vehicleId: 'veh-2',
        vehicle: { plate: '5678FGH' },
      },
      {
        id: 'wo-x',
        tenantId: T2,
        internalNumber: 'OT-9',
        title: null,
        status: 'IN_PROGRESS',
        createdAt: new Date(),
        vehiclePlateText: null,
        invoicedAt: null,
        vehicleId: 'veh-x',
        vehicle: { plate: '9999ZZZ' },
      },
    );
    h.db.services.push(
      {
        id: 's-2',
        tenantId: T,
        workOrderId: 'wo-2',
        name: 'Frenos',
        status: 'DRAFT',
        position: 0,
        createdAt: new Date(),
        labors: [],
      },
      {
        id: 's-x',
        tenantId: T2,
        workOrderId: 'wo-x',
        name: 'Ajeno',
        status: 'DRAFT',
        position: 0,
        createdAt: new Date(),
        labors: [],
      },
    );
    h.db.vehicles.push({
      id: 'veh-x',
      tenantId: T2,
      plate: '9999 ZZZ',
      brand: null,
      model: null,
      customerId: 'c-x',
    });
    h.db.materials.push({
      id: 'm-x',
      tenantId: T2,
      name: 'Aceite ajeno',
      nameNormalized: 'aceite ajeno',
      brand: null,
      unit: 'L',
      sku: null,
      ean: null,
      manufacturerRef: null,
      isActive: true,
      inventoryItem: { id: 'inv-m-x' },
    });
    h.db.inventoryItems.push({
      id: 'inv-m-x',
      tenantId: T2,
      material: { id: 'm-x' },
    });
  };

  it.each([
    [
      'ADD_LABOR',
      'serviceId de otra OT del mismo taller',
      { serviceId: 's-2' },
    ],
    ['ADD_LABOR', 'serviceId de otro taller', { serviceId: 's-x' }],
    ['ADD_LABOR', 'workOrderId de otro taller', { workOrderId: 'wo-x' }],
    [
      'ADD_MATERIAL',
      'inventoryItemId de otro taller',
      { inventoryItemId: 'inv-m-x' },
    ],
    ['ADD_MATERIAL', 'workOrderId de otro taller', { workOrderId: 'wo-x' }],
    ['ADD_MATERIAL', 'serviceId de otro taller', { serviceId: 's-x' }],
    ['CREATE_WORK_ORDER', 'vehicleId de otro taller', { vehicleId: 'veh-x' }],
  ])(
    '%s con %s: 400/404 y el borrador no cambia',
    async (type, _n, resolved) => {
      const h = buildHarness({ completion: COMPLETIONS[type as Type] });
      seedExtra(h);
      const created = await h.service.create(T, ACTORS.ADMIN, {
        text: TEXTS[type as Type],
      });
      const before = JSON.stringify(h.db.drafts[0].actions);
      const err = await h.service
        .update(T, ACTORS.ADMIN, created.id, {
          revision: created.revision,
          actions: [{ key: created.actions[0].key, resolved }],
        } as any)
        .catch((e) => e);
      expect([400, 404]).toContain(err.status);
      expect(JSON.stringify(h.db.drafts[0].actions)).toBe(before);
      expect(h.db.drafts[0].revision).toBe(created.revision);
      for (const w of ['workOrderServices', 'workOrderParts', 'workOrders'])
        for (const fn of Object.values((h as any)[w]) as jest.Mock[])
          expect(fn).not.toHaveBeenCalled();
    },
  );
});
