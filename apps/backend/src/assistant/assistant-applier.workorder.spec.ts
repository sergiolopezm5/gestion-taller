import { Role } from '@prisma/client';
import {
  ApplyContext,
  AssistantApplierRegistry,
} from './assistant-applier.registry';
import { AssistantActionV1 } from './lib/assistant.types';
import { FakeAssistantPrisma } from './testing/fake-prisma';

const T1 = 'tenant-1';
const T2 = 'tenant-2';
const ADMIN_CTX: ApplyContext = {
  tenantId: T1,
  userId: 'user-admin',
  role: Role.ADMIN,
  draftId: 'draft-1',
};

function build() {
  const db = new FakeAssistantPrisma();
  db.workOrders.push(
    { id: 'wo-1', tenantId: T1, status: 'IN_PROGRESS', invoicedAt: null },
    {
      id: 'wo-inv',
      tenantId: T1,
      status: 'IN_PROGRESS',
      invoicedAt: new Date(),
    },
    { id: 'wo-done', tenantId: T1, status: 'DELIVERED', invoicedAt: null },
    { id: 'wo-cancel', tenantId: T1, status: 'CANCELLED', invoicedAt: null },
    { id: 'wo-x', tenantId: T2, status: 'IN_PROGRESS', invoicedAt: null },
  );
  db.services.push(
    {
      id: 's-1',
      tenantId: T1,
      workOrderId: 'wo-1',
      status: 'DRAFT',
      name: 'Embrague',
    },
    {
      id: 's-done',
      tenantId: T1,
      workOrderId: 'wo-1',
      status: 'DONE',
      name: 'Cerrado',
    },
    {
      id: 's-2',
      tenantId: T1,
      workOrderId: 'wo-inv',
      status: 'DRAFT',
      name: 'Otro',
    },
  );
  const workOrderServices = {
    createService: jest.fn().mockResolvedValue({ id: 's-new' }),
    createLabor: jest.fn().mockResolvedValue({ id: 'lab-new' }),
    deleteService: jest.fn().mockResolvedValue({ success: true }),
  };
  const workOrderParts = {
    create: jest.fn().mockResolvedValue({ id: 'part-new' }),
  };
  const workOrders = { create: jest.fn().mockResolvedValue({ id: 'wo-new' }) };
  const registry = new AssistantApplierRegistry(
    db as any,
    { startOwn: jest.fn(), stopEntry: jest.fn() } as any,
    workOrderServices as any,
    workOrderParts as any,
    workOrders as any,
  );
  return { db, registry, workOrderServices, workOrderParts, workOrders };
}

const action = (
  type: AssistantActionV1['type'],
  resolved: Record<string, unknown>,
): AssistantActionV1 => ({
  key: 'a1',
  type,
  status: 'READY',
  blockedReason: null,
  input: {},
  resolved,
  doubts: [],
  warnings: [],
  result: null,
  error: null,
});

describe('registro de appliers', () => {
  it('registra fichajes, MO, material y crear OT (única fuente de las acciones implementadas)', () => {
    const { registry } = build();
    expect([...registry.implementedTypes()].sort()).toEqual([
      'ADD_LABOR',
      'ADD_MATERIAL',
      'CLOCK_START',
      'CLOCK_STOP',
      'CREATE_WORK_ORDER',
    ]);
  });
});

describe('applier ADD_LABOR', () => {
  const apply = (
    registry: AssistantApplierRegistry,
    resolved: Record<string, unknown>,
    ctx = ADMIN_CTX,
  ) => registry.get('ADD_LABOR')!.apply(ctx, action('ADD_LABOR', resolved));

  it('trabajo nuevo con plantilla: lo crea con los minutos estimados y enlaza la plantilla (decisión 3)', async () => {
    const { db, registry, workOrderServices } = build();
    db.serviceTemplates.push({ id: 'tpl-1', tenantId: T1, isArchived: false });
    const result = await apply(registry, {
      workOrderId: 'wo-1',
      newServiceName: 'Embrague',
      serviceTemplateId: 'tpl-1',
      name: 'embrague',
      minutes: 90,
      mechanicId: 'user-m',
    });
    expect(workOrderServices.createService).toHaveBeenCalledWith(
      T1,
      'wo-1',
      expect.objectContaining({ name: 'Embrague', estimatedMinutes: 90 }),
      { serviceTemplateId: 'tpl-1' },
    );
    expect(workOrderServices.createLabor).toHaveBeenCalledWith(
      T1,
      'wo-1',
      's-new',
      expect.objectContaining({
        name: 'embrague',
        billedMinutes: 90,
        estimatedMinutes: 90,
        mechanicId: 'user-m',
      }),
    );
    expect(result).toEqual({
      workOrderServiceId: 's-new',
      workOrderServiceLaborId: 'lab-new',
      createdService: true,
    });
  });

  it('trabajo existente: billedMinutes sí, estimatedMinutes no (decisión 2) y no crea trabajo', async () => {
    const { registry, workOrderServices } = build();
    const result = await apply(registry, {
      workOrderId: 'wo-1',
      serviceId: 's-1',
      name: 'Mano de obra',
      minutes: 45,
    });
    expect(workOrderServices.createService).not.toHaveBeenCalled();
    const dto = workOrderServices.createLabor.mock.calls[0][3];
    expect(dto).toMatchObject({ billedMinutes: 45, name: 'Mano de obra' });
    expect(dto.estimatedMinutes).toBeUndefined();
    expect(dto.mechanicId).toBeUndefined();
    expect(result).toEqual({
      workOrderServiceId: 's-1',
      workOrderServiceLaborId: 'lab-new',
    });
  });

  it('una plantilla archivada o de otro taller no se enlaza', async () => {
    const { db, registry, workOrderServices } = build();
    db.serviceTemplates.push(
      { id: 'tpl-old', tenantId: T1, isArchived: true },
      { id: 'tpl-x', tenantId: T2, isArchived: false },
    );
    for (const serviceTemplateId of ['tpl-old', 'tpl-x']) {
      workOrderServices.createService.mockClear();
      await apply(registry, {
        workOrderId: 'wo-1',
        newServiceName: 'Embrague',
        serviceTemplateId,
        name: 'x',
        minutes: 10,
      });
      expect(workOrderServices.createService.mock.calls[0][3]).toEqual({});
    }
  });

  it('si la línea falla tras crear el trabajo, lo quita para que el reintento no lo duplique', async () => {
    const { registry, workOrderServices } = build();
    workOrderServices.createLabor.mockRejectedValueOnce(
      new Error('Mechanic not found'),
    );
    await expect(
      apply(registry, {
        workOrderId: 'wo-1',
        newServiceName: 'Embrague',
        name: 'x',
        minutes: 10,
      }),
    ).rejects.toThrow('Mechanic not found');
    expect(workOrderServices.deleteService).toHaveBeenCalledWith(
      T1,
      'wo-1',
      's-new',
    );
  });

  it.each([
    ['OT facturada', { workOrderId: 'wo-inv', serviceId: 's-2' }],
    ['OT cancelada', { workOrderId: 'wo-cancel', serviceId: 's-1' }],
    ['OT de otro taller', { workOrderId: 'wo-x', serviceId: 's-1' }],
    ['OT inexistente', { workOrderId: 'wo-no', serviceId: 's-1' }],
    ['trabajo de otra OT', { workOrderId: 'wo-1', serviceId: 's-2' }],
  ])(
    'revalida al aplicar: %s → falla y no escribe nada',
    async (_n, resolved) => {
      const { registry, workOrderServices } = build();
      await expect(
        apply(registry, { name: 'x', minutes: 10, ...resolved }),
      ).rejects.toBeDefined();
      expect(workOrderServices.createService).not.toHaveBeenCalled();
      expect(workOrderServices.createLabor).not.toHaveBeenCalled();
    },
  );

  it('una OT entregada o un trabajo terminado son destinos válidos (con aviso en el dictado)', async () => {
    const { db, registry, workOrderServices } = build();
    db.services.push({
      id: 's-delivered',
      tenantId: T1,
      workOrderId: 'wo-done',
      status: 'IN_PROGRESS',
      name: 'Entregado',
    });
    await apply(registry, {
      workOrderId: 'wo-done',
      serviceId: 's-delivered',
      name: 'x',
      minutes: 10,
    });
    await apply(registry, {
      workOrderId: 'wo-1',
      serviceId: 's-done',
      name: 'x',
      minutes: 10,
    });
    expect(workOrderServices.createLabor).toHaveBeenCalledTimes(2);
  });

  it('sin minutos o sin trabajo ni nombre → falla', async () => {
    const { registry, workOrderServices } = build();
    await expect(
      apply(registry, { workOrderId: 'wo-1', serviceId: 's-1', name: 'x' }),
    ).rejects.toBeDefined();
    await expect(
      apply(registry, { workOrderId: 'wo-1', name: 'x', minutes: 10 }),
    ).rejects.toBeDefined();
    expect(workOrderServices.createLabor).not.toHaveBeenCalled();
  });

  it('todas las consultas llevan el tenant del contexto (JWT)', async () => {
    const { db, registry } = build();
    await apply(registry, {
      workOrderId: 'wo-1',
      serviceId: 's-1',
      name: 'x',
      minutes: 10,
    });
    db.expectAllScopedTo(T1);
  });
});

describe('applier ADD_MATERIAL', () => {
  const apply = (
    registry: AssistantApplierRegistry,
    resolved: Record<string, unknown>,
  ) =>
    registry
      .get('ADD_MATERIAL')!
      .apply(ADMIN_CTX, action('ADD_MATERIAL', resolved));

  it('línea de inventario: cantidad decimal en texto, trabajo y la OT del tenant', async () => {
    const { db, registry, workOrderParts } = build();
    db.inventoryItems.push({
      id: 'inv-1',
      tenantId: T1,
      material: { unit: 'L' },
    });
    const result = await apply(registry, {
      workOrderId: 'wo-1',
      serviceId: 's-1',
      inventoryItemId: 'inv-1',
      isPlaceholder: false,
      quantity: '4',
      unit: 'L',
    });
    expect(workOrderParts.create).toHaveBeenCalledWith(
      T1,
      'wo-1',
      expect.objectContaining({
        quantity: '4',
        serviceId: 's-1',
        inventoryItemId: 'inv-1',
      }),
    );
    expect(result).toEqual({ workOrderPartId: 'part-new' });
  });

  it('si la unidad del material cambió desde el dictado → 400 y no aplica la cantidad convertida', async () => {
    const { db, registry, workOrderParts } = build();
    db.inventoryItems.push({
      id: 'inv-1',
      tenantId: T1,
      material: { unit: 'ml' },
    });
    // Se resolvió en litros (0,5 L) y el catálogo pasó a ml: aplicarlo guardaría 0,5 ml.
    await expect(
      apply(registry, {
        workOrderId: 'wo-1',
        inventoryItemId: 'inv-1',
        isPlaceholder: false,
        quantity: '0.5',
        unit: 'L',
      }),
    ).rejects.toThrow(
      'La unidad del material cambió desde el dictado; vuelve a dictarlo',
    );
    expect(workOrderParts.create).not.toHaveBeenCalled();
  });

  it('placeholder con su etiqueta y unidad', async () => {
    const { registry, workOrderParts } = build();
    await apply(registry, {
      workOrderId: 'wo-1',
      isPlaceholder: true,
      placeholderLabel: 'Aceite raro',
      quantity: '2.5',
      unit: 'L',
    });
    const dto = workOrderParts.create.mock.calls[0][2];
    expect(dto).toMatchObject({
      isPlaceholder: true,
      placeholderLabel: 'Aceite raro',
      quantity: '2.5',
      unit: 'L',
    });
    expect(dto.inventoryItemId).toBeUndefined();
  });

  it.each([
    [
      'línea de inventario de otro taller',
      { inventoryItemId: 'inv-x', quantity: '1' },
    ],
    ['sin cantidad', { isPlaceholder: true, placeholderLabel: 'x' }],
    [
      'cantidad inválida',
      { isPlaceholder: true, placeholderLabel: 'x', quantity: '0' },
    ],
    ['sin material ni placeholder', { quantity: '1' }],
    [
      'trabajo de otra OT',
      {
        isPlaceholder: true,
        placeholderLabel: 'x',
        quantity: '1',
        serviceId: 's-2',
      },
    ],
  ])('%s → falla y no crea nada', async (_n, resolved) => {
    const { db, registry, workOrderParts } = build();
    db.inventoryItems.push({ id: 'inv-x', tenantId: T2 });
    await expect(
      apply(registry, { workOrderId: 'wo-1', ...resolved }),
    ).rejects.toBeDefined();
    expect(workOrderParts.create).not.toHaveBeenCalled();
  });

  it('OT facturada → falla', async () => {
    const { registry, workOrderParts } = build();
    await expect(
      apply(registry, {
        workOrderId: 'wo-inv',
        isPlaceholder: true,
        placeholderLabel: 'x',
        quantity: '1',
      }),
    ).rejects.toBeDefined();
    expect(workOrderParts.create).not.toHaveBeenCalled();
  });
});

describe('applier CREATE_WORK_ORDER', () => {
  const apply = (
    registry: AssistantApplierRegistry,
    resolved: Record<string, unknown>,
  ) =>
    registry
      .get('CREATE_WORK_ORDER')!
      .apply(
        { ...ADMIN_CTX, userId: 'user-r', role: Role.RECEPTIONIST },
        action('CREATE_WORK_ORDER', resolved),
      );

  it('crea la OT con la identidad del autor y el cliente que tiene el vehículo ahora', async () => {
    const { db, registry, workOrders } = build();
    db.vehicles.push({ id: 'veh-1', tenantId: T1, customerId: 'cust-actual' });
    db.serviceTemplates.push({ id: 'tpl-1', tenantId: T1, isArchived: false });
    const result = await apply(registry, {
      vehicleId: 'veh-1',
      customerId: 'cust-viejo',
      services: [
        { name: 'Pastillas', estimatedMinutes: 60, serviceTemplateId: 'tpl-1' },
      ],
      notes: 'ruido',
    });
    expect(workOrders.create).toHaveBeenCalledWith(
      T1,
      expect.objectContaining({
        vehicleId: 'veh-1',
        customerId: 'cust-actual',
        services: [{ name: 'Pastillas', estimatedMinutes: 60 }],
        notes: 'ruido',
      }),
      'user-r',
      { serviceTemplateIds: ['tpl-1'] },
    );
    expect(result).toEqual({ workOrderId: 'wo-new' });
  });

  it('sin trabajos: no manda services (el backend crea el «Servicio» de 0 minutos) ni plantillas', async () => {
    const { db, registry, workOrders } = build();
    db.vehicles.push({ id: 'veh-1', tenantId: T1, customerId: 'c' });
    await apply(registry, { vehicleId: 'veh-1', services: [] });
    const dto = workOrders.create.mock.calls[0][1];
    expect(dto.services).toBeUndefined();
    expect(workOrders.create.mock.calls[0][3]).toEqual({
      serviceTemplateIds: [],
    });
  });

  it('matrícula temporal: manda vehiclePlateText y el contacto, sin vehículo ni cliente', async () => {
    const { db, registry, workOrders } = build();
    const result = await apply(registry, {
      vehiclePlateText: '1234 XYZ',
      customerContactName: ' Ana ',
      customerContactPhone: '600111222',
      services: [{ name: 'Revisión', estimatedMinutes: 30 }],
    });
    const dto = workOrders.create.mock.calls[0][1];
    expect(dto).toMatchObject({
      vehiclePlateText: '1234 XYZ',
      customerContactName: 'Ana',
      customerContactPhone: '600111222',
    });
    expect(dto.vehicleId).toBeUndefined();
    expect(dto.customerId).toBeUndefined();
    expect(dto.notes).toBe(
      'Creada por voz: matrícula y contacto por confirmar.',
    );
    expect(result).toEqual({ workOrderId: 'wo-new' });
    expect(db.wheres).toEqual([]); // sin ids del cliente que verificar: no consulta nada
  });

  it('matrícula temporal con marca y modelo: los manda; con vehículo registrado, no', async () => {
    const { db, registry, workOrders } = build();
    await apply(registry, {
      vehiclePlateText: '1234 XYZ',
      vehicleBrandText: ' Seat ',
      vehicleModelText: 'Ibiza',
    });
    expect(workOrders.create.mock.calls[0][1]).toMatchObject({
      vehiclePlateText: '1234 XYZ',
      vehicleBrandText: 'Seat',
      vehicleModelText: 'Ibiza',
    });
    db.vehicles.push({ id: 'veh-1', tenantId: T1, customerId: 'c' });
    await apply(registry, {
      vehicleId: 'veh-1',
      vehicleBrandText: 'Seat',
      vehicleModelText: 'Ibiza',
    });
    const dto = workOrders.create.mock.calls[1][1];
    expect(dto.vehicleBrandText).toBeUndefined();
    expect(dto.vehicleModelText).toBeUndefined();
  });

  it('matrícula temporal sin contacto: el aviso solo habla de la matrícula y conserva las notas dictadas', async () => {
    const { registry, workOrders } = build();
    await apply(registry, { vehiclePlateText: '1234 XYZ', notes: 'ruido' });
    expect(workOrders.create.mock.calls[0][1].notes).toBe(
      'Creada por voz: matrícula por confirmar.\nruido',
    );
  });

  it('con vehículo no añade aviso a las notas', async () => {
    const { db, registry, workOrders } = build();
    db.vehicles.push({ id: 'veh-1', tenantId: T1, customerId: 'c' });
    await apply(registry, { vehicleId: 'veh-1', notes: 'ruido' });
    expect(workOrders.create.mock.calls[0][1].notes).toBe('ruido');
  });

  it('con vehículo ignora la matrícula y el contacto temporales guardados', async () => {
    const { db, registry, workOrders } = build();
    db.vehicles.push({ id: 'veh-1', tenantId: T1, customerId: 'c' });
    await apply(registry, {
      vehicleId: 'veh-1',
      vehiclePlateText: 'ZZ',
      customerContactName: 'Ana',
    });
    const dto = workOrders.create.mock.calls[0][1];
    expect(dto.vehiclePlateText).toBeUndefined();
    expect(dto.customerContactName).toBeUndefined();
  });

  it.each([
    [
      'vehículo de otro taller',
      { vehicleId: 'veh-x', services: [{ name: 'a', estimatedMinutes: 10 }] },
    ],
    ['sin vehículo ni matrícula', { services: [] }],
    ['matrícula temporal de un solo carácter', { vehiclePlateText: 'A' }],
    [
      'trabajo sin minutos',
      { vehicleId: 'veh-1', services: [{ name: 'a', estimatedMinutes: null }] },
    ],
    [
      'minutos cero',
      { vehicleId: 'veh-1', services: [{ name: 'a', estimatedMinutes: 0 }] },
    ],
  ])('%s → falla y no crea la OT', async (_n, resolved) => {
    const { db, registry, workOrders } = build();
    db.vehicles.push(
      { id: 'veh-1', tenantId: T1, customerId: 'c' },
      { id: 'veh-x', tenantId: T2, customerId: 'c' },
    );
    await expect(apply(registry, resolved)).rejects.toBeDefined();
    expect(workOrders.create).not.toHaveBeenCalled();
  });
});
