/**
 * T-0022 (punto de control A): paridad del asistente con el modo manual. Cada bloque cubre un
 * bug de datos: unidades, tarifa de la mano de obra, datos dictados que se perdían y material
 * sin trabajo.
 */
import { BadRequestException } from '@nestjs/common';
import { Role } from '@prisma/client';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ResolvedPatchDto } from './dto/assistant.dto';
import { AssistantApplierRegistry } from './assistant-applier.registry';
import {
  ActorContext,
  AssistantResolverService,
} from './assistant-resolver.service';
import { AssistantActionV1 } from './lib/assistant.types';
import { FakeAssistantPrisma } from './testing/fake-prisma';
import { buildHarness, llmJson, T as HT } from './testing/harness';

const T1 = 'tenant-1';
const T2 = 'tenant-2';
const A: ActorContext = { userId: 'user-a', role: Role.ADMIN };

const wo = (id: string, tenantId: string, plate: string) => ({
  id,
  tenantId,
  internalNumber: id.toUpperCase(),
  title: null,
  status: 'IN_PROGRESS',
  createdAt: new Date('2026-12-01T10:00:00Z'),
  vehiclePlateText: null,
  invoicedAt: null,
  vehicleId: `veh-${id}`,
  vehicle: { plate },
});
const svc = (
  id: string,
  name: string,
  extra: Record<string, unknown> = {},
) => ({
  id,
  tenantId: T1,
  workOrderId: 'wo-1',
  name,
  status: 'DRAFT',
  position: 0,
  createdAt: new Date(),
  labors: [],
  ...extra,
});
const mat = (id: string, name: string, unit: string) => ({
  id,
  tenantId: T1,
  name,
  nameNormalized: name.toLowerCase(),
  brand: null,
  unit,
  sku: null,
  ean: null,
  manufacturerRef: null,
  isActive: true,
  inventoryItem: { id: `inv-${id}` },
});

/** Material del catálogo con su línea de inventario (como la que resuelve el asistente). */
function addMaterial(db: FakeAssistantPrisma, name: string, unit: string) {
  const material = mat('m-1', name, unit);
  db.materials.push(material);
  db.inventoryItems.push({ id: 'inv-m-1', tenantId: T1, material });
}

function build() {
  const db = new FakeAssistantPrisma();
  db.workOrders.push(wo('wo-1', T1, '1234BCD'));
  return { db, resolver: new AssistantResolverService(db as any) };
}

const action = (
  type: AssistantActionV1['type'],
  input: Record<string, unknown>,
  resolved: Record<string, unknown> = {},
): AssistantActionV1 => ({
  key: 'a1',
  type,
  status: 'NEEDS_INPUT',
  blockedReason: null,
  input,
  resolved: { workOrderId: 'wo-1', ...resolved },
  doubts: [],
  warnings: [],
  result: null,
  error: null,
});

describe('unidades del material', () => {
  const material = (quantity: number, unit: string | null) => ({
    plateHint: '1234BCD',
    query: 'aceite 5W30',
    quantity,
    unit,
  });

  const table: [
    string,
    number,
    string,
    string,
    { quantity: string; unit: string; spoken?: [string, string] } | string,
  ][] = [
    [
      '500 ml sobre L',
      500,
      'ml',
      'L',
      { quantity: '0.5', unit: 'L', spoken: ['500', 'ml'] },
    ],
    [
      '2 kg sobre g',
      2,
      'kg',
      'g',
      { quantity: '2000', unit: 'g', spoken: ['2', 'kg'] },
    ],
    [
      '25 cl sobre L',
      25,
      'cl',
      'L',
      { quantity: '0.25', unit: 'L', spoken: ['25', 'cl'] },
    ],
    [
      '1 ml sobre L',
      1,
      'ml',
      'L',
      { quantity: '0.001', unit: 'L', spoken: ['1', 'ml'] },
    ],
    ['misma unidad', 4, 'L', 'L', { quantity: '4', unit: 'L' }],
    [
      'unidad del catálogo escrita en largo',
      500,
      'ml',
      'litros',
      { quantity: '0.5', unit: 'L', spoken: ['500', 'ml'] },
    ],
    [
      '1 L sobre ud',
      1,
      'L',
      'ud',
      'Este material se cuenta en ud: no se puede pasar 1 L. Díctalo en ud.',
    ],
    ['0,5 g sobre kg', 0.5, 'g', 'kg', 'no se puede pasar'],
    ['20 L sobre ml pasa del máximo', 20, 'L', 'ml', 'pasa de 9.999 ml'],
    [
      'catálogo en unidad no reconocible',
      2,
      'L',
      'caja',
      'Este material se cuenta en caja',
    ],
  ];

  it.each(table)('%s', async (_name, quantity, dictated, catalog, expected) => {
    const { db, resolver } = build();
    addMaterial(db, 'Aceite 5W30', catalog);
    const out = await resolver.resolveAddMaterial(
      T1,
      A,
      material(quantity, dictated),
    );
    if (typeof expected === 'string') {
      expect(out.status).toBe('BLOCKED');
      expect(out.blockedReason).toContain(expected);
      expect(out.doubts).toEqual([]);
      return;
    }
    expect(out.status).toBe('READY');
    expect(out.doubts.map((d) => d.field)).not.toContain('unit');
    expect(out.resolved).toMatchObject({
      quantity: expected.quantity,
      unit: expected.unit,
    });
    if (expected.spoken) {
      expect(out.resolved.spokenQuantity).toBe(expected.spoken[0]);
      expect(out.resolved.spokenUnit).toBe(expected.spoken[1]);
    } else {
      expect(out.resolved.spokenQuantity).toBeUndefined();
      expect(out.resolved.spokenUnit).toBeUndefined();
    }
  });

  it('sin unidad dictada se usa la del catálogo y no se convierte', async () => {
    const { db, resolver } = build();
    addMaterial(db, 'Aceite 5W30', 'L');
    const out = await resolver.resolveAddMaterial(T1, A, material(3, null));
    expect(out.resolved).toMatchObject({ quantity: '3', unit: 'L' });
    expect(out.resolved.spokenUnit).toBeUndefined();
  });

  it('PATCH: la cantidad se interpreta en la unidad del catálogo y unit no se admite en inventario', async () => {
    const { db, resolver } = build();
    addMaterial(db, 'Aceite 5W30', 'L');
    const first = await resolver.resolveAddMaterial(T1, A, material(500, 'ml'));
    const current = action('ADD_MATERIAL', material(500, 'ml'), first.resolved);
    const fixed = await resolver.applyCorrection(T1, A, null, current, {
      quantity: 2,
    });
    expect(fixed.resolved).toMatchObject({ quantity: '2', unit: 'L' });
    expect(fixed.resolved.spokenQuantity).toBeUndefined();
    await expect(
      resolver.applyCorrection(T1, A, null, current, { unit: 'ml' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('PATCH: en un placeholder la unidad sí se corrige', async () => {
    const { resolver } = build();
    const out = await resolver.applyCorrection(
      T1,
      A,
      null,
      action('ADD_MATERIAL', { plateHint: '1234BCD', query: 'x' }),
      {
        isPlaceholder: true,
        placeholderLabel: 'Aceite raro',
        quantity: 2,
        unit: 'ml',
      },
    );
    expect(out.resolved).toMatchObject({ unit: 'ml', quantity: '2' });
  });

  it('bug P1 de extremo a extremo: "500 mililitros" sobre un material en L llega a la OT como 0.5 L', async () => {
    const h = buildHarness({
      completion: llmJson({
        plate: '[MATRICULA_1]',
        actions: [
          {
            type: 'ADD_MATERIAL',
            query: 'aceite 5W30',
            quantity: 500,
            unit: 'ml',
            jobHint: null,
          },
        ],
      }),
    });
    const actor = { userId: 'u-a', role: Role.ADMIN };
    const created = await h.service.create(HT, actor, {
      text: 'ponle 500 mililitros de aceite 5W30 a la 1234 BCD',
    });
    expect(created.actions[0]).toMatchObject({
      status: 'READY',
      resolved: { quantity: '0.5', unit: 'L' },
    });
    await h.service.confirm(HT, actor, created.id);
    expect(h.workOrderParts.create).toHaveBeenCalledTimes(1);
    expect(h.workOrderParts.create.mock.calls[0][2]).toMatchObject({
      quantity: '0.5',
      unit: 'L',
      inventoryItemId: 'inv-m-1',
    });
  });
});

describe('tarifa de la mano de obra', () => {
  const labor = (extra: Record<string, unknown> = {}) => ({
    plateHint: '1234BCD',
    jobHint: 'embrague',
    minutes: 60,
    ...extra,
  });
  const template = (labors: Record<string, unknown>[], tenantId = T1) => ({
    id: 'tpl-1',
    tenantId,
    name: 'Embrague',
    isArchived: false,
    labors,
  });

  it('trabajo existente enlazado a plantilla: primera labor con tarifa → TEMPLATE', async () => {
    const { db, resolver } = build();
    db.services.push(svc('s-1', 'Embrague', { serviceTemplateId: 'tpl-1' }));
    db.serviceTemplates.push(
      template([
        { rateSnapshot: null, estimatedMinutes: 10, createdAt: new Date(1) },
        { rateSnapshot: '42.5', estimatedMinutes: 20, createdAt: new Date(2) },
        { rateSnapshot: '60', estimatedMinutes: 30, createdAt: new Date(3) },
      ]),
    );
    const out = await resolver.resolveAddLabor(T1, A, labor());
    expect(out.resolved).toMatchObject({
      serviceId: 's-1',
      rateSnapshot: '42.50',
      rateSource: 'TEMPLATE',
    });
    db.expectAllScopedTo(T1);
  });

  it('trabajo nuevo emparejado con una plantilla por nombre → TEMPLATE', async () => {
    const { db, resolver } = build();
    db.serviceTemplates.push(
      template([
        { rateSnapshot: '38', estimatedMinutes: 20, createdAt: new Date(1) },
      ]),
    );
    const out = await resolver.resolveAddLabor(T1, A, labor());
    expect(out.resolved).toMatchObject({
      serviceTemplateId: 'tpl-1',
      rateSnapshot: '38.00',
      rateSource: 'TEMPLATE',
    });
  });

  it('sin tarifa en la plantilla → la del taller (y solo la de este taller)', async () => {
    const { db, resolver } = build();
    db.services.push(svc('s-1', 'Embrague', { serviceTemplateId: 'tpl-1' }));
    db.serviceTemplates.push(
      template([
        { rateSnapshot: null, estimatedMinutes: 10, createdAt: new Date(1) },
      ]),
    );
    db.tenantSettingsRows.push(
      { tenantId: T1, defaultLaborRate: '30' },
      { tenantId: T2, defaultLaborRate: '99' },
    );
    const out = await resolver.resolveAddLabor(T1, A, labor());
    expect(out.resolved).toMatchObject({
      rateSnapshot: '30.00',
      rateSource: 'TENANT',
    });
    db.expectAllScopedTo(T1);
  });

  it('sin plantilla: tarifa del taller; sin nada: null', async () => {
    const withRate = build();
    withRate.db.services.push(svc('s-1', 'Embrague'));
    withRate.db.tenantSettingsRows.push({
      tenantId: T1,
      defaultLaborRate: '28.5',
    });
    const a = await withRate.resolver.resolveAddLabor(T1, A, labor());
    expect(a.resolved).toMatchObject({
      rateSnapshot: '28.50',
      rateSource: 'TENANT',
    });

    const none = build();
    none.db.services.push(svc('s-1', 'Embrague'));
    none.db.tenantSettingsRows.push({ tenantId: T1, defaultLaborRate: null });
    const b = await none.resolver.resolveAddLabor(T1, A, labor());
    expect(b.resolved.rateSnapshot).toBeNull();
    expect(b.resolved.rateSource).toBeNull();
    expect(b.status).toBe('READY');
  });

  describe('corrección manual', () => {
    const setup = async () => {
      const { db, resolver } = build();
      db.services.push(svc('s-1', 'Embrague'));
      db.tenantSettingsRows.push({ tenantId: T1, defaultLaborRate: '30' });
      const first = await resolver.resolveAddLabor(T1, A, labor());
      return {
        resolver,
        current: action('ADD_LABOR', labor(), first.resolved),
      };
    };

    it('PATCH rateSnapshot → MANUAL y se conserva al corregir otra cosa', async () => {
      const { resolver, current } = await setup();
      const manual = await resolver.applyCorrection(T1, A, null, current, {
        rateSnapshot: '55',
      });
      expect(manual.resolved).toMatchObject({
        rateSnapshot: '55.00',
        rateSource: 'MANUAL',
      });
      const again = await resolver.applyCorrection(
        T1,
        A,
        null,
        { ...current, resolved: manual.resolved },
        { minutes: 90 },
      );
      expect(again.resolved).toMatchObject({
        minutes: 90,
        rateSnapshot: '55.00',
        rateSource: 'MANUAL',
      });
    });

    it('PATCH rateSnapshot null → sin tarifa elegida a mano, también se conserva', async () => {
      const { resolver, current } = await setup();
      const manual = await resolver.applyCorrection(T1, A, null, current, {
        rateSnapshot: null,
      });
      expect(manual.resolved).toMatchObject({
        rateSnapshot: null,
        rateSource: 'MANUAL',
      });
      const again = await resolver.applyCorrection(
        T1,
        A,
        null,
        { ...current, resolved: manual.resolved },
        { minutes: 90 },
      );
      expect(again.resolved).toMatchObject({
        rateSnapshot: null,
        rateSource: 'MANUAL',
      });
    });

    it('sin PATCH de tarifa, una tarifa automática se recalcula', async () => {
      const { resolver, current } = await setup();
      const out = await resolver.applyCorrection(T1, A, null, current, {
        minutes: 15,
      });
      expect(out.resolved).toMatchObject({
        rateSnapshot: '30.00',
        rateSource: 'TENANT',
      });
    });

    it.each(['-1', '10.123', 'abc', '10000'])(
      'tarifa inválida %s → 400',
      async (rateSnapshot) => {
        const { resolver, current } = await setup();
        await expect(
          resolver.applyCorrection(T1, A, null, current, { rateSnapshot }),
        ).rejects.toBeInstanceOf(BadRequestException);
      },
    );
  });
});

describe('datos dictados que se perdían', () => {
  it('la nota de la MO llega a resolved.note; el PATCH la corrige o la borra', async () => {
    const { db, resolver } = build();
    db.services.push(svc('s-1', 'Embrague'));
    const input = {
      plateHint: '1234BCD',
      jobHint: 'embrague',
      minutes: 30,
      note: 'cambiado el disco',
    };
    const out = await resolver.resolveAddLabor(T1, A, input);
    expect(out.resolved.note).toBe('cambiado el disco');
    const current = action('ADD_LABOR', input, out.resolved);
    const edited = await resolver.applyCorrection(T1, A, null, current, {
      note: 'solo el prensa',
    });
    expect(edited.resolved.note).toBe('solo el prensa');
    const cleared = await resolver.applyCorrection(T1, A, null, current, {
      note: '',
    });
    expect(cleared.resolved.note).toBe('');
    const kept = await resolver.applyCorrection(
      T1,
      A,
      null,
      { ...current, resolved: cleared.resolved },
      { minutes: 45 },
    );
    expect(kept.resolved.note).toBe('');
  });

  it('las notas del fichaje se guardan en resolved.notes y se conservan al corregir', async () => {
    const { db, resolver } = build();
    db.services.push(svc('s-1', 'Embrague'));
    const input = { plateHint: '1234BCD' };
    const first = await resolver.resolveClockStart(T1, A, input);
    expect(first.resolved.notes).toBeUndefined();
    const withNotes = await resolver.applyCorrection(
      T1,
      A,
      null,
      action('CLOCK_START', input, first.resolved),
      { notes: 'revisando ruido' },
    );
    expect(withNotes.resolved.notes).toBe('revisando ruido');
    const again = await resolver.applyCorrection(
      T1,
      A,
      null,
      action('CLOCK_START', input, withNotes.resolved),
      { workOrderServiceId: 's-1' },
    );
    expect(again.resolved.notes).toBe('revisando ruido');
  });
});

describe('material sin trabajo', () => {
  const material = (extra: Record<string, unknown> = {}) => ({
    plateHint: '1234BCD',
    query: 'kit embrague',
    quantity: 1,
    unit: null,
    ...extra,
  });
  const NONE = { id: 'none', label: 'Sin trabajo concreto' };
  const setup = () => {
    const ctx = build();
    addMaterial(ctx.db, 'Kit embrague', 'ud');
    return ctx;
  };

  it('un único trabajo y sin pista → se elige solo', async () => {
    const { db, resolver } = setup();
    db.services.push(svc('s-1', 'Embrague'));
    const out = await resolver.resolveAddMaterial(T1, A, material());
    expect(out.status).toBe('READY');
    expect(out.resolved).toMatchObject({
      serviceId: 's-1',
      serviceName: 'Embrague',
    });
  });

  it('varios trabajos y sin pista → duda MISSING con "Sin trabajo concreto"', async () => {
    const { db, resolver } = setup();
    db.services.push(svc('s-1', 'Embrague'), svc('s-2', 'Frenos'));
    const out = await resolver.resolveAddMaterial(T1, A, material());
    expect(out.status).toBe('NEEDS_INPUT');
    expect(out.doubts).toEqual([
      {
        field: 'serviceId',
        kind: 'MISSING',
        options: [
          { id: 's-1', label: 'Embrague' },
          { id: 's-2', label: 'Frenos' },
          NONE,
        ],
      },
    ]);
  });

  it('pista con empate → duda MULTIPLE; pista clara → ese trabajo', async () => {
    const { db, resolver } = setup();
    db.services.push(
      svc('s-1', 'Frenos delanteros'),
      svc('s-2', 'Frenos traseros'),
      svc('s-3', 'Embrague'),
    );
    const tie = await resolver.resolveAddMaterial(
      T1,
      A,
      material({ jobHint: 'frenos' }),
    );
    expect(tie.doubts).toEqual([
      {
        field: 'serviceId',
        kind: 'MULTIPLE',
        options: [
          { id: 's-1', label: 'Frenos delanteros' },
          { id: 's-2', label: 'Frenos traseros' },
          NONE,
        ],
      },
    ]);
    const clear = await resolver.resolveAddMaterial(
      T1,
      A,
      material({ jobHint: 'embrague' }),
    );
    expect(clear.status).toBe('READY');
    expect(clear.resolved.serviceId).toBe('s-3');
  });

  it('OT sin trabajos → sin duda de trabajo', async () => {
    const { resolver } = setup();
    const out = await resolver.resolveAddMaterial(T1, A, material());
    expect(out.status).toBe('READY');
    expect(out.resolved.serviceId).toBeUndefined();
  });

  it("PATCH serviceId 'none' → sin trabajo, y se conserva; un trabajo se puede elegir luego", async () => {
    const { db, resolver } = setup();
    db.services.push(svc('s-1', 'Embrague'), svc('s-2', 'Frenos'));
    const first = await resolver.resolveAddMaterial(T1, A, material());
    const current = action('ADD_MATERIAL', material(), first.resolved);
    const none = await resolver.applyCorrection(T1, A, null, current, {
      serviceId: 'none',
    });
    expect(none.status).toBe('READY');
    expect(none.resolved.serviceId).toBeUndefined();
    const again = await resolver.applyCorrection(
      T1,
      A,
      null,
      { ...current, resolved: none.resolved },
      { quantity: 2 },
    );
    expect(again.status).toBe('READY');
    expect(again.resolved.serviceId).toBeUndefined();
    const picked = await resolver.applyCorrection(
      T1,
      A,
      null,
      { ...current, resolved: none.resolved },
      { serviceId: 's-2' },
    );
    expect(picked.resolved.serviceId).toBe('s-2');
  });

  it('un trabajo de otra OT sigue dando 400', async () => {
    const { db, resolver } = setup();
    db.services.push(svc('s-9', 'Otro', { workOrderId: 'wo-2' }));
    await expect(
      resolver.applyCorrection(
        T1,
        A,
        null,
        action('ADD_MATERIAL', material()),
        { serviceId: 's-9' },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('applier: lo resuelto llega a los servicios', () => {
  const CTX = {
    tenantId: T1,
    userId: 'user-a',
    role: Role.ADMIN,
    draftId: 'd1',
  };
  function applierBuild() {
    const db = new FakeAssistantPrisma();
    db.workOrders.push({
      id: 'wo-1',
      tenantId: T1,
      status: 'IN_PROGRESS',
      invoicedAt: null,
    });
    db.services.push({
      id: 's-1',
      tenantId: T1,
      workOrderId: 'wo-1',
      status: 'DRAFT',
      name: 'Embrague',
    });
    db.vehicles.push({ id: 'veh-1', tenantId: T1, customerId: 'cust-1' });
    db.inventoryItems.push({
      id: 'inv-1',
      tenantId: T1,
      material: { unit: 'L' },
    });
    const timeEntries = {
      startOwn: jest.fn().mockResolvedValue({ id: 'te-1' }),
      stopEntry: jest.fn(),
    };
    const workOrderServices = {
      createService: jest.fn().mockResolvedValue({ id: 's-new' }),
      createLabor: jest.fn().mockResolvedValue({ id: 'lab-new' }),
      deleteService: jest.fn(),
    };
    const workOrderParts = {
      create: jest.fn().mockResolvedValue({ id: 'part-new' }),
    };
    const workOrders = {
      create: jest.fn().mockResolvedValue({ id: 'wo-new' }),
    };
    const registry = new AssistantApplierRegistry(
      db as any,
      timeEntries as any,
      workOrderServices as any,
      workOrderParts as any,
      workOrders as any,
    );
    return {
      db,
      registry,
      timeEntries,
      workOrderServices,
      workOrderParts,
      workOrders,
    };
  }
  const run = (
    registry: AssistantApplierRegistry,
    type: AssistantActionV1['type'],
    resolved: Record<string, unknown>,
  ) => registry.get(type)!.apply(CTX, action(type, {}, resolved));

  it('ADD_LABOR manda rateSnapshot y la nota como descripción', async () => {
    const { registry, workOrderServices } = applierBuild();
    await run(registry, 'ADD_LABOR', {
      serviceId: 's-1',
      name: 'embrague',
      minutes: 60,
      rateSnapshot: '45.00',
      rateSource: 'TEMPLATE',
      note: 'cambiado el disco',
    });
    expect(workOrderServices.createLabor.mock.calls[0][3]).toMatchObject({
      billedMinutes: 60,
      rateSnapshot: '45.00',
      description: 'cambiado el disco',
    });
  });

  it('ADD_LABOR sin tarifa no manda rateSnapshot; una tarifa inválida falla', async () => {
    const { registry, workOrderServices } = applierBuild();
    await run(registry, 'ADD_LABOR', {
      serviceId: 's-1',
      minutes: 60,
      rateSnapshot: null,
    });
    expect(
      workOrderServices.createLabor.mock.calls[0][3].rateSnapshot,
    ).toBeUndefined();
    await expect(
      run(registry, 'ADD_LABOR', {
        serviceId: 's-1',
        minutes: 60,
        rateSnapshot: '-3',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('ADD_MATERIAL de inventario manda la unidad resuelta junto a la cantidad ya convertida', async () => {
    const { registry, workOrderParts } = applierBuild();
    await run(registry, 'ADD_MATERIAL', {
      inventoryItemId: 'inv-1',
      isPlaceholder: false,
      quantity: '0.5',
      unit: 'L',
      spokenQuantity: '500',
      spokenUnit: 'ml',
    });
    expect(workOrderParts.create.mock.calls[0][2]).toMatchObject({
      inventoryItemId: 'inv-1',
      quantity: '0.5',
      unit: 'L',
    });
  });

  it('CLOCK_START manda las notas al fichaje', async () => {
    const { registry, timeEntries } = applierBuild();
    await run(registry, 'CLOCK_START', {
      workOrderId: 'wo-1',
      workOrderServiceId: 's-1',
      notes: 'ruido al frenar',
    });
    expect(timeEntries.startOwn.mock.calls[0][2]).toMatchObject({
      notes: 'ruido al frenar',
    });
  });

  it('CREATE_WORK_ORDER pasa la plantilla de cada trabajo si sigue activa en el taller', async () => {
    const { db, registry, workOrders } = applierBuild();
    db.serviceTemplates.push(
      { id: 'tpl-1', tenantId: T1, isArchived: false },
      { id: 'tpl-old', tenantId: T1, isArchived: true },
      { id: 'tpl-x', tenantId: T2, isArchived: false },
    );
    await run(registry, 'CREATE_WORK_ORDER', {
      vehicleId: 'veh-1',
      services: [
        { name: 'Embrague', estimatedMinutes: 60, serviceTemplateId: 'tpl-1' },
        { name: 'Frenos', estimatedMinutes: 30, serviceTemplateId: 'tpl-old' },
        { name: 'Aceite', estimatedMinutes: 20, serviceTemplateId: 'tpl-x' },
        { name: 'Revisión', estimatedMinutes: 20 },
      ],
    });
    expect(workOrders.create).toHaveBeenCalledTimes(1);
    const [tenant, dto, , options] = workOrders.create.mock.calls[0];
    expect(tenant).toBe(T1);
    expect(dto.services).toHaveLength(4);
    expect(options).toEqual({
      serviceTemplateIds: ['tpl-1', null, null, null],
    });
    db.expectAllScopedTo(T1);
  });
});

describe('ResolvedPatchDto (campos nuevos)', () => {
  const check = async (patch: Record<string, unknown>) =>
    validate(plainToInstance(ResolvedPatchDto, patch));

  it.each([
    ['rateSnapshot', '45'],
    ['rateSnapshot', '45.5'],
    ['rateSnapshot', '9999.99'],
    ['rateSnapshot', null],
    ['note', 'cambiado el disco'],
    ['note', ''],
    ['notes', 'ruido al frenar'],
    ['serviceId', 'none'],
    ['serviceId', '0b6c1a6e-9d2c-4a53-8f0e-3f7d6c2f1a10'],
  ])('acepta %s = %p', async (field, value) => {
    expect(await check({ [field]: value })).toHaveLength(0);
  });

  it.each([
    ['rateSnapshot', '-1'],
    ['rateSnapshot', '10000'],
    ['rateSnapshot', '10.123'],
    ['rateSnapshot', '45,5'],
    ['rateSnapshot', 45],
    ['note', 'x'.repeat(121)],
    ['note', 'dos\nlíneas'],
    ['notes', 'x'.repeat(301)],
    ['serviceId', 'nada'],
    ['serviceId', 'None'],
  ])('rechaza %s = %p', async (field, value) => {
    const errors = await check({ [field]: value });
    expect(errors.map((e) => e.property)).toEqual([field]);
  });
});
