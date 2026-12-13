import { BadRequestException } from '@nestjs/common';
import { Role } from '@prisma/client';
import {
  ActorContext,
  AssistantResolverService,
} from './assistant-resolver.service';
import { AssistantActionV1 } from './lib/assistant.types';
import { FakeAssistantPrisma } from './testing/fake-prisma';

const T1 = 'tenant-1';
const T2 = 'tenant-2';
const M: ActorContext = { userId: 'user-m', role: Role.MECHANIC };
const A: ActorContext = { userId: 'user-a', role: Role.ADMIN };

const wo = (id: string, tenantId: string, plate: string, extra = {}) => ({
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
  ...extra,
});
const svc = (
  id: string,
  tenantId: string,
  workOrderId: string,
  name: string,
  isDefault = false,
) => ({
  id,
  tenantId,
  workOrderId,
  name,
  isDefault,
  status: 'DRAFT',
  position: 0,
  createdAt: new Date(),
  labors: [],
});
const mat = (
  id: string,
  tenantId: string,
  name: string,
  extra: Record<string, unknown> = {},
  withInventory = true,
) => ({
  id,
  tenantId,
  name,
  nameNormalized: name.toLowerCase(),
  brand: null,
  unit: 'ud',
  sku: null,
  ean: null,
  manufacturerRef: null,
  isActive: true,
  inventoryItem: withInventory ? { id: `inv-${id}` } : null,
  ...extra,
});

function build() {
  const db = new FakeAssistantPrisma();
  db.workOrders.push(
    wo('wo-1', T1, '1234BCD'),
    wo('wo-2', T1, '5678FGH'),
    wo('wo-x', T2, '1234BCD'),
  );
  const resolver = new AssistantResolverService(db as any);
  return { db, resolver };
}

const labor = (input: Record<string, unknown>) => ({
  plateHint: '1234BCD',
  ...input,
});

describe('resolveAddLabor', () => {
  it('un trabajo claro de la OT → serviceId; el mecánico autor queda asignado (D-103)', async () => {
    const { db, resolver } = build();
    db.services.push(
      svc('s-1', T1, 'wo-1', 'Cambio de embrague'),
      svc('s-2', T1, 'wo-1', 'Frenos delanteros'),
    );
    const out = await resolver.resolveAddLabor(
      T1,
      M,
      labor({ jobHint: 'embrague', minutes: 90 }),
      { mechanicId: M.userId },
    );
    expect(out).toMatchObject({ status: 'READY', doubts: [] });
    expect(out.resolved).toMatchObject({
      workOrderId: 'wo-1',
      serviceId: 's-1',
      name: 'embrague',
      minutes: 90,
      mechanicId: 'user-m',
    });
    expect(out.resolved.newServiceName).toBeUndefined();
    db.expectAllScopedTo(T1);
  });

  it('varios trabajos empatados → duda MULTIPLE', async () => {
    const { db, resolver } = build();
    db.services.push(
      svc('s-1', T1, 'wo-1', 'Frenos delanteros'),
      svc('s-2', T1, 'wo-1', 'Frenos traseros'),
    );
    const out = await resolver.resolveAddLabor(
      T1,
      A,
      labor({ jobHint: 'frenos', minutes: 30 }),
    );
    expect(out.status).toBe('NEEDS_INPUT');
    expect(out.doubts).toEqual([
      {
        field: 'serviceId',
        kind: 'MULTIPLE',
        options: [
          { id: 's-1', label: 'Frenos delanteros' },
          { id: 's-2', label: 'Frenos traseros' },
        ],
      },
    ]);
  });

  it('ningún trabajo encaja → trabajo nuevo con la plantilla no archivada del mismo nombre', async () => {
    const { db, resolver } = build();
    db.services.push(svc('s-1', T1, 'wo-1', 'Frenos delanteros'));
    db.serviceTemplates.push(
      {
        id: 'tpl-old',
        tenantId: T1,
        name: 'Embrague',
        isArchived: true,
        labors: [],
      },
      {
        id: 'tpl-1',
        tenantId: T1,
        name: 'Embrague',
        isArchived: false,
        labors: [],
      },
      {
        id: 'tpl-x',
        tenantId: T2,
        name: 'Embrague',
        isArchived: false,
        labors: [],
      },
    );
    const out = await resolver.resolveAddLabor(
      T1,
      A,
      labor({ jobHint: 'embrague', minutes: 90 }),
    );
    expect(out.status).toBe('READY');
    expect(out.resolved).toMatchObject({
      newServiceName: 'embrague',
      serviceTemplateId: 'tpl-1',
      name: 'embrague',
      minutes: 90,
    });
    expect(out.resolved.serviceId).toBeUndefined();
    db.expectAllScopedTo(T1);
  });

  it('sin plantilla: trabajo nuevo sin plantilla', async () => {
    const { resolver } = build();
    const out = await resolver.resolveAddLabor(
      T1,
      A,
      labor({ jobHint: 'embrague', minutes: 90 }),
    );
    expect(out.resolved.newServiceName).toBe('embrague');
    expect(out.resolved.serviceTemplateId).toBeUndefined();
  });

  it('sin pista: el servicio principal, sin duda ni nombre inventado (T-0054)', async () => {
    const one = build();
    one.db.services.push(svc('s-1', T1, 'wo-1', 'Revisión', true));
    const ok = await one.resolver.resolveAddLabor(
      T1,
      A,
      labor({ minutes: 60 }),
    );
    expect(ok.status).toBe('READY');
    expect(ok.resolved).toMatchObject({ serviceId: 's-1', name: '' });
    expect(ok.resolved.newServiceName).toBeUndefined();

    const many = build();
    many.db.services.push(
      svc('s-1', T1, 'wo-1', 'Revisión'),
      svc('s-2', T1, 'wo-1', '', true),
    );
    const principal = await many.resolver.resolveAddLabor(
      T1,
      A,
      labor({ minutes: 60 }),
    );
    expect(principal.status).toBe('READY');
    expect(principal.resolved).toMatchObject({ serviceId: 's-2', name: '' });
  });

  it('sin pista y sin principal marcado (datos antiguos): duda MISSING', async () => {
    const many = build();
    many.db.services.push(
      svc('s-1', T1, 'wo-1', 'Revisión'),
      svc('s-2', T1, 'wo-1', 'Frenos'),
    );
    const doubt = await many.resolver.resolveAddLabor(
      T1,
      A,
      labor({ minutes: 60 }),
    );
    expect(doubt.status).toBe('NEEDS_INPUT');
    expect(doubt.doubts[0]).toMatchObject({
      field: 'serviceId',
      kind: 'MISSING',
    });
  });

  it('faltan los minutos → duda MISSING', async () => {
    const { db, resolver } = build();
    db.services.push(svc('s-1', T1, 'wo-1', 'Revisión'));
    const out = await resolver.resolveAddLabor(T1, A, labor({ minutes: null }));
    expect(out.status).toBe('NEEDS_INPUT');
    expect(out.doubts).toEqual([{ field: 'minutes', kind: 'MISSING' }]);
  });

  it('un trabajo terminado sí cuenta (con aviso); el de otra OT no', async () => {
    const { db, resolver } = build();
    db.services.push(
      { ...svc('s-1', T1, 'wo-1', 'Embrague'), status: 'DONE' },
      svc('s-2', T1, 'wo-2', 'Embrague'),
    );
    const out = await resolver.resolveAddLabor(
      T1,
      A,
      labor({ jobHint: 'embrague', minutes: 10 }),
    );
    expect(out.resolved.serviceId).toBe('s-1');
    expect(out.warnings).toEqual(['El trabajo «Embrague» está terminado']);
  });

  it('sin trabajos en la OT de otro taller: trabajo nuevo', async () => {
    const { db, resolver } = build();
    db.services.push(svc('s-2', T1, 'wo-2', 'Embrague'));
    const out = await resolver.resolveAddLabor(
      T1,
      A,
      labor({ jobHint: 'embrague', minutes: 10 }),
    );
    expect(out.resolved.serviceId).toBeUndefined();
    expect(out.resolved.newServiceName).toBe('embrague');
  });

  it('matrícula sin OT abierta (y la OT de otro taller no cuenta) → BLOCKED', async () => {
    const { db, resolver } = build();
    db.workOrders = db.workOrders.filter((w) => w.id !== 'wo-1');
    const out = await resolver.resolveAddLabor(
      T1,
      A,
      labor({ jobHint: 'embrague', minutes: 10 }),
    );
    expect(out.status).toBe('BLOCKED');
    expect(out.blockedReason).toMatch(/no tiene OT abierta/);
  });

  describe('corrección', () => {
    const action = (
      resolved: Record<string, unknown> = {},
    ): AssistantActionV1 => ({
      key: 'a1',
      type: 'ADD_LABOR',
      status: 'NEEDS_INPUT',
      blockedReason: null,
      input: labor({ jobHint: 'frenos', minutes: 30 }),
      resolved: { workOrderId: 'wo-1', mechanicId: 'user-m', ...resolved },
      doubts: [],
      warnings: [],
      result: null,
      error: null,
    });

    it('elegir un trabajo de la OT resuelve la duda y conserva al mecánico', async () => {
      const { db, resolver } = build();
      db.services.push(
        svc('s-1', T1, 'wo-1', 'Frenos delanteros'),
        svc('s-2', T1, 'wo-1', 'Frenos traseros'),
      );
      const out = await resolver.applyCorrection(T1, A, null, action(), {
        serviceId: 's-2',
      });
      expect(out.status).toBe('READY');
      expect(out.resolved).toMatchObject({
        serviceId: 's-2',
        mechanicId: 'user-m',
        minutes: 30,
      });
    });

    it('un trabajo de otra OT o de otro taller → 400', async () => {
      const { db, resolver } = build();
      db.services.push(
        svc('s-other-wo', T1, 'wo-2', 'Frenos'),
        svc('s-other-tenant', T2, 'wo-x', 'Frenos'),
      );
      for (const serviceId of ['s-other-wo', 's-other-tenant', 'no-existe'])
        await expect(
          resolver.applyCorrection(T1, A, null, action(), { serviceId }),
        ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('una OT de otro taller → 400', async () => {
      const { resolver } = build();
      await expect(
        resolver.applyCorrection(T1, A, null, action(), {
          workOrderId: 'wo-x',
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('un campo de otra acción → 400', async () => {
      const { resolver } = build();
      await expect(
        resolver.applyCorrection(T1, A, null, action(), { vehicleId: 'v' }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('newServiceName y minutos', async () => {
      const { db, resolver } = build();
      db.serviceTemplates.push({
        id: 'tpl-1',
        tenantId: T1,
        name: 'Cambio de pastillas',
        isArchived: false,
        labors: [],
      });
      const out = await resolver.applyCorrection(
        T1,
        A,
        null,
        action({ serviceId: 's-1' }),
        { newServiceName: 'Pastillas', minutes: 45 },
      );
      expect(out.resolved).toMatchObject({
        newServiceName: 'Pastillas',
        serviceTemplateId: 'tpl-1',
        minutes: 45,
      });
      expect(out.resolved.serviceId).toBeUndefined();
    });
  });
});

describe('resolveAddMaterial', () => {
  const material = (input: Record<string, unknown>) => ({
    plateHint: '1234BCD',
    quantity: 4,
    unit: 'L',
    ...input,
  });

  it('una coincidencia clara con inventario → inventoryItemId, cantidad como decimal', async () => {
    const { db, resolver } = build();
    db.materials.push(
      mat('m-1', T1, 'Aceite Castrol 5W30 5L', { unit: 'L', sku: '15669E' }),
      mat('m-2', T1, 'Filtro de aceite'),
      mat('m-x', T2, 'Aceite Castrol 5W30 5L', { unit: 'L' }),
    );
    const out = await resolver.resolveAddMaterial(
      T1,
      A,
      material({ query: 'aceite 5W30' }),
    );
    expect(out.status).toBe('READY');
    expect(out.resolved).toMatchObject({
      workOrderId: 'wo-1',
      inventoryItemId: 'inv-m-1',
      isPlaceholder: false,
      quantity: '4',
      unit: 'L',
    });
    db.expectAllScopedTo(T1);
  });

  it('varias coincidencias → duda MULTIPLE con los 5 mejores y etiqueta "nombre · ref."', async () => {
    const { db, resolver } = build();
    for (let i = 1; i <= 7; i++)
      db.materials.push(
        mat(`m-${i}`, T1, `Aceite marca${i} 5W30`, { sku: `REF${i}` }),
      );
    const out = await resolver.resolveAddMaterial(
      T1,
      A,
      material({ query: 'aceite 5W30' }),
    );
    expect(out.status).toBe('NEEDS_INPUT');
    const doubt = out.doubts.find((d) => d.field === 'inventoryItemId')!;
    expect(doubt.kind).toBe('MULTIPLE');
    expect(doubt.options).toHaveLength(5);
    expect(doubt.options![0].label).toMatch(
      /^Aceite marca\d 5W30 · ref\. REF\d$/,
    );
  });

  it('un código exacto (sku) gana aunque el nombre no coincida', async () => {
    const { db, resolver } = build();
    db.materials.push(
      mat('m-1', T1, 'Pastillas delanteras', { sku: 'BP-123' }),
      mat('m-2', T1, 'Pastillas traseras', { sku: 'BP-124' }),
    );
    const out = await resolver.resolveAddMaterial(
      T1,
      A,
      material({ query: 'bp-123', unit: null, quantity: 1 }),
    );
    expect(out.resolved.inventoryItemId).toBe('inv-m-1');
  });

  it('ninguna coincidencia → placeholder con la pista', async () => {
    const { db, resolver } = build();
    db.materials.push(mat('m-1', T1, 'Neumático 205/55'));
    const out = await resolver.resolveAddMaterial(
      T1,
      A,
      material({ query: 'líquido de frenos dot4' }),
    );
    expect(out.status).toBe('READY');
    expect(out.resolved).toMatchObject({
      isPlaceholder: true,
      placeholderLabel: 'líquido de frenos dot4',
    });
    expect(out.resolved.inventoryItemId).toBeUndefined();
  });

  it('material sin línea de inventario → placeholder con su nombre', async () => {
    const { db, resolver } = build();
    db.materials.push(
      mat('m-1', T1, 'Aceite Castrol 5W30', { unit: 'L' }, false),
    );
    const out = await resolver.resolveAddMaterial(
      T1,
      A,
      material({ query: 'aceite 5W30' }),
    );
    expect(out.resolved).toMatchObject({
      isPlaceholder: true,
      placeholderLabel: 'Aceite Castrol 5W30',
    });
  });

  it('un material inactivo o de otro taller no se propone', async () => {
    const { db, resolver } = build();
    db.materials.push(
      mat('m-1', T1, 'Aceite 5W30', { isActive: false }),
      mat('m-x', T2, 'Aceite 5W30'),
    );
    const out = await resolver.resolveAddMaterial(
      T1,
      A,
      material({ query: 'aceite 5W30' }),
    );
    expect(out.resolved.isPlaceholder).toBe(true);
  });

  it('unidad dicha de otra magnitud → BLOQUEADA con motivo (ya no hay duda de unidad); compatible no', async () => {
    const { db, resolver } = build();
    db.materials.push(mat('m-1', T1, 'Aceite 5W30', { unit: 'ud' }));
    const bad = await resolver.resolveAddMaterial(
      T1,
      A,
      material({ query: 'aceite 5W30', unit: 'L' }),
    );
    expect(bad.status).toBe('BLOCKED');
    expect(bad.doubts).toEqual([]);
    expect(bad.blockedReason).toBe(
      'Este material se cuenta en ud: no se puede pasar 4 L. Díctalo en ud.',
    );

    db.materials[0].unit = 'litros';
    const ok = await resolver.resolveAddMaterial(
      T1,
      A,
      material({ query: 'aceite 5W30', unit: 'L' }),
    );
    expect(ok.status).toBe('READY');
  });

  it('falta la cantidad → duda MISSING; sin unidad dicha se usa la del material', async () => {
    const { db, resolver } = build();
    db.materials.push(mat('m-1', T1, 'Aceite 5W30', { unit: 'L' }));
    const out = await resolver.resolveAddMaterial(
      T1,
      A,
      material({ query: 'aceite 5W30', quantity: null, unit: null }),
    );
    expect(out.doubts).toEqual([{ field: 'quantity', kind: 'MISSING' }]);
    expect(out.resolved.unit).toBe('L');
  });

  it('la pista de trabajo asigna el material a un trabajo si encaja claro; si no, pregunta', async () => {
    const { db, resolver } = build();
    db.services.push(
      svc('s-1', T1, 'wo-1', 'Cambio de embrague'),
      svc('s-2', T1, 'wo-1', 'Frenos'),
    );
    db.materials.push(mat('m-1', T1, 'Kit embrague'));
    const withJob = await resolver.resolveAddMaterial(
      T1,
      A,
      material({ query: 'kit embrague', jobHint: 'embrague', unit: null }),
    );
    expect(withJob.resolved.serviceId).toBe('s-1');
    // Una pista que no encaja con ningún trabajo equivale a no darla: con varios, se pregunta.
    const noJob = await resolver.resolveAddMaterial(
      T1,
      A,
      material({ query: 'kit embrague', jobHint: 'carrocería', unit: null }),
    );
    expect(noJob.resolved.serviceId).toBeUndefined();
    expect(noJob.doubts.map((d) => `${d.field}:${d.kind}`)).toEqual([
      'serviceId:MISSING',
    ]);
  });

  describe('corrección', () => {
    const action = (
      resolved: Record<string, unknown> = {},
    ): AssistantActionV1 => ({
      key: 'a1',
      type: 'ADD_MATERIAL',
      status: 'NEEDS_INPUT',
      blockedReason: null,
      input: material({ query: 'aceite 5W30' }),
      resolved: { workOrderId: 'wo-1', ...resolved },
      doubts: [],
      warnings: [],
      result: null,
      error: null,
    });

    it('elegir el material de la duda', async () => {
      const { db, resolver } = build();
      db.inventoryItems.push({
        id: 'inv-m-2',
        tenantId: T1,
        material: mat('m-2', T1, 'Aceite Motul 5W30', { unit: 'L', sku: 'M2' }),
      });
      const out = await resolver.applyCorrection(T1, A, null, action(), {
        inventoryItemId: 'inv-m-2',
      });
      expect(out.status).toBe('READY');
      expect(out.resolved).toMatchObject({
        inventoryItemId: 'inv-m-2',
        materialLabel: 'Aceite Motul 5W30 · ref. M2',
        quantity: '4',
      });
    });

    it('una línea de inventario de otro taller o inexistente → 400', async () => {
      const { db, resolver } = build();
      db.inventoryItems.push({
        id: 'inv-x',
        tenantId: T2,
        material: mat('m-x', T2, 'Aceite', {}),
      });
      for (const inventoryItemId of ['inv-x', 'inv-no'])
        await expect(
          resolver.applyCorrection(T1, A, null, action(), { inventoryItemId }),
        ).rejects.toBeInstanceOf(BadRequestException);
      db.expectAllScopedTo(T1);
    });

    it('un trabajo de otra OT → 400', async () => {
      const { db, resolver } = build();
      db.services.push(svc('s-2', T1, 'wo-2', 'Frenos'));
      await expect(
        resolver.applyCorrection(T1, A, null, action(), { serviceId: 's-2' }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('pasar a placeholder exige etiqueta; cantidad y unidad se corrigen', async () => {
      const { resolver } = build();
      const out = await resolver.applyCorrection(
        T1,
        A,
        null,
        action({ quantity: '4' }),
        {
          isPlaceholder: true,
          placeholderLabel: 'Aceite raro',
          quantity: 2.5,
          unit: 'L',
        },
      );
      expect(out.resolved).toMatchObject({
        isPlaceholder: true,
        placeholderLabel: 'Aceite raro',
        quantity: '2.5',
        unit: 'L',
        unitConfirmed: true,
      });
    });
  });
});

describe('resolveCreateWorkOrder', () => {
  const create = (input: Record<string, unknown>) => ({
    plateHint: '1234BCD',
    jobs: [{ name: 'cambio de pastillas delanteras', minutes: 60 }],
    ...input,
  });
  const vehicle = (
    id: string,
    tenantId: string,
    plate: string,
    customerId = 'cust-1',
  ) => ({ id, tenantId, plate, brand: 'Seat', model: 'Ibiza', customerId });

  it('vehículo del taller y minutos dictados → READY con customerId del vehículo', async () => {
    const { db, resolver } = build();
    db.vehicles.push(
      vehicle('veh-1', T1, '1234 BCD', 'cust-7'),
      vehicle('veh-x', T2, '1234 BCD', 'cust-x'),
    );
    const out = await resolver.resolveCreateWorkOrder(
      T1,
      A,
      create({ note: 'ruido' }),
    );
    expect(out.status).toBe('READY');
    expect(out.resolved).toMatchObject({
      vehicleId: 'veh-1',
      customerId: 'cust-7',
      notes: 'ruido',
      services: [
        { name: 'cambio de pastillas delanteras', estimatedMinutes: 60 },
      ],
    });
    db.expectAllScopedTo(T1);
  });

  it('sin vehículo (o solo de otro taller) → READY con matrícula temporal y aviso (D-139)', async () => {
    const { db, resolver } = build();
    db.vehicles.push(vehicle('veh-x', T2, '1234 BCD'));
    const out = await resolver.resolveCreateWorkOrder(T1, A, create({}));
    expect(out.status).toBe('READY');
    expect(out.blockedReason).toBeNull();
    expect(out.resolved.vehiclePlateText).toBe('1234 BCD');
    expect(out.resolved.vehicleId).toBeUndefined();
    expect(out.warnings).toContain(
      'La matrícula 1234 BCD no está dada de alta: la OT se creará con matrícula temporal',
    );
  });

  it('la matrícula se compara normalizando los dos lados', async () => {
    const { db, resolver } = build();
    db.vehicles.push(vehicle('veh-1', T1, '1234-bcd'));
    const out = await resolver.resolveCreateWorkOrder(T1, A, create({}));
    expect(out.resolved.vehicleId).toBe('veh-1');
  });

  it('con una OT abierta del vehículo → aviso, no bloqueo', async () => {
    const { db, resolver } = build();
    db.vehicles.push(vehicle('veh-1', T1, '1234 BCD'));
    db.workOrders[0].vehicleId = 'veh-1';
    const out = await resolver.resolveCreateWorkOrder(T1, A, create({}));
    expect(out.status).toBe('READY');
    expect(out.warnings).toEqual([
      'La 1234 BCD ya tiene una OT abierta (OT WO-1)',
    ]);
  });

  it('sin minutos: de la plantilla que encaje (suma de sus labores); si no, duda MISSING', async () => {
    const { db, resolver } = build();
    db.vehicles.push(vehicle('veh-1', T1, '1234 BCD'));
    db.serviceTemplates.push({
      id: 'tpl-1',
      tenantId: T1,
      name: 'Cambio de pastillas delanteras',
      isArchived: false,
      labors: [
        { estimatedMinutes: 30 },
        { estimatedMinutes: 15 },
        { estimatedMinutes: null },
      ],
    });
    const out = await resolver.resolveCreateWorkOrder(
      T1,
      A,
      create({
        jobs: [
          { name: 'pastillas delanteras', minutes: null },
          { name: 'ruido raro', minutes: null },
        ],
      }),
    );
    expect(out.status).toBe('NEEDS_INPUT');
    expect(out.resolved.services).toEqual([
      {
        name: 'pastillas delanteras',
        estimatedMinutes: 45,
        serviceTemplateId: 'tpl-1',
      },
      { name: 'ruido raro', estimatedMinutes: null },
    ]);
    expect(out.doubts).toEqual([
      { field: 'jobs[1].estimatedMinutes', kind: 'MISSING' },
    ]);
  });

  it('una plantilla sin minutos no sirve; sin trabajos es válido (sin duda)', async () => {
    const { db, resolver } = build();
    db.vehicles.push(vehicle('veh-1', T1, '1234 BCD'));
    db.serviceTemplates.push({
      id: 'tpl-1',
      tenantId: T1,
      name: 'Revisión',
      isArchived: false,
      labors: [{ estimatedMinutes: null }],
    });
    const noMinutes = await resolver.resolveCreateWorkOrder(
      T1,
      A,
      create({ jobs: [{ name: 'revisión', minutes: null }] }),
    );
    expect(noMinutes.doubts[0].field).toBe('jobs[0].estimatedMinutes');
    const noJobs = await resolver.resolveCreateWorkOrder(
      T1,
      A,
      create({ jobs: [] }),
    );
    expect(noJobs.doubts).toEqual([]);
    expect(noJobs.status).toBe('READY');
    expect(noJobs.resolved.services).toEqual([]);
  });

  it('sin matrícula → duda MISSING de vehicleId', async () => {
    const { resolver } = build();
    const out = await resolver.resolveCreateWorkOrder(
      T1,
      A,
      create({ plateHint: null }),
    );
    expect(out.doubts).toEqual([{ field: 'vehicleId', kind: 'MISSING' }]);
  });

  describe('corrección', () => {
    const action = (
      resolved: Record<string, unknown> = {},
    ): AssistantActionV1 => ({
      key: 'a1',
      type: 'CREATE_WORK_ORDER',
      status: 'NEEDS_INPUT',
      blockedReason: null,
      input: create({ jobs: [{ name: 'pastillas', minutes: null }] }),
      resolved: { vehicleId: 'veh-1', ...resolved },
      doubts: [],
      warnings: [],
      result: null,
      error: null,
    });

    it('jobs con minutos resuelve la duda y se conserva en la siguiente corrección', async () => {
      const { db, resolver } = build();
      db.vehicles.push(vehicle('veh-1', T1, '1234 BCD'));
      const first = await resolver.applyCorrection(T1, A, null, action(), {
        jobs: [{ name: 'Pastillas delanteras', estimatedMinutes: 50 }],
      });
      expect(first.status).toBe('READY');
      expect(first.resolved.services).toEqual([
        { name: 'Pastillas delanteras', estimatedMinutes: 50 },
      ]);
      const second = await resolver.applyCorrection(
        T1,
        A,
        null,
        { ...action(), resolved: first.resolved },
        { vehicleId: 'veh-1' },
      );
      expect(second.resolved.services).toEqual(first.resolved.services);
    });

    it('un vehículo de otro taller → 400', async () => {
      const { db, resolver } = build();
      db.vehicles.push(vehicle('veh-x', T2, '1234 BCD'));
      await expect(
        resolver.applyCorrection(T1, A, null, action(), { vehicleId: 'veh-x' }),
      ).rejects.toBeInstanceOf(BadRequestException);
      db.expectAllScopedTo(T1);
    });
  });
});
