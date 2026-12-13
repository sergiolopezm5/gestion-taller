/**
 * T-0054: el asistente usa el servicio principal (D-312) cuando no hay pista de trabajo, no inventa
 * el nombre «Mano de obra» y, si crea un trabajo sobre un principal vacío, sabe deshacerlo.
 */
import { Role } from '@prisma/client';
import {
  ApplyContext,
  AssistantApplierRegistry,
} from './assistant-applier.registry';
import {
  ActorContext,
  AssistantResolverService,
} from './assistant-resolver.service';
import { AssistantActionV1 } from './lib/assistant.types';
import { FakeAssistantPrisma } from './testing/fake-prisma';

const T1 = 'tenant-1';
const T2 = 'tenant-2';
const A: ActorContext = { userId: 'user-a', role: Role.ADMIN };
const M: ActorContext = { userId: 'user-m', role: Role.MECHANIC };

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
  tenantId: string,
  workOrderId: string,
  name: string,
  isDefault = false,
  extra: Record<string, unknown> = {},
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
  ...extra,
});

function build() {
  const db = new FakeAssistantPrisma();
  db.workOrders.push(wo('wo-1', T1, '1234BCD'), wo('wo-x', T2, '1234BCD'));
  return { db, resolver: new AssistantResolverService(db as any) };
}

describe('asistente: resolver sin pista de trabajo (T-0054)', () => {
  describe('ADD_LABOR', () => {
    const input = { plateHint: '1234BCD', minutes: 60 };

    it('sin pista -> principal, nombre vacio, sin servicio nuevo ni dudas', async () => {
      const { db, resolver } = build();
      db.services.push(
        svc('s-main', T1, 'wo-1', '', true),
        svc('s-2', T1, 'wo-1', 'Frenos'),
      );
      const out = await resolver.resolveAddLabor(T1, A, input);
      expect(out).toMatchObject({ status: 'READY', doubts: [] });
      expect(out.resolved).toMatchObject({ serviceId: 's-main', name: '' });
      expect(out.resolved.newServiceName).toBeUndefined();
      expect(JSON.stringify(out)).not.toContain('Mano de obra');
      db.expectAllScopedTo(T1);
    });

    it('con pista sin coincidencia -> servicio nuevo con la pista (no el principal)', async () => {
      const { db, resolver } = build();
      db.services.push(
        svc('s-main', T1, 'wo-1', 'Revision', true),
        svc('s-2', T1, 'wo-1', 'Frenos'),
      );
      const out = await resolver.resolveAddLabor(T1, A, {
        ...input,
        jobHint: 'embrague',
      });
      expect(out.status).toBe('READY');
      expect(out.resolved).toMatchObject({
        newServiceName: 'embrague',
        name: 'embrague',
      });
      expect(out.resolved.serviceId).toBeUndefined();
    });

    it('con un nombre de M.O. dictado y sin pista de trabajo, ese nombre se conserva', async () => {
      const { db, resolver } = build();
      db.services.push(svc('s-main', T1, 'wo-1', '', true));
      const out = await resolver.resolveAddLabor(T1, A, input, {
        mechanicId: A.userId,
      });
      expect(out.resolved.name).toBe('');
      expect(out.resolved.mechanicId).toBe(A.userId);
    });

    it('un servicio principal de otro taller no se usa como destino', async () => {
      const { db, resolver } = build();
      db.services.push(svc('s-foreign', T2, 'wo-x', '', true));
      const out = await resolver.resolveAddLabor(T1, A, input);
      expect(out.resolved.serviceId).toBeUndefined();
      expect(out.doubts.map((d) => d.field)).toContain('serviceId');
      db.expectAllScopedTo(T1);
    });
  });

  describe('ADD_MATERIAL', () => {
    const material = (extra: Record<string, unknown> = {}) => ({
      plateHint: '1234BCD',
      query: 'grasa rara',
      quantity: 1,
      ...extra,
    });

    it('sin pista y con varios servicios -> principal, sin duda de serviceId', async () => {
      const { db, resolver } = build();
      db.services.push(
        svc('s-main', T1, 'wo-1', '', true),
        svc('s-2', T1, 'wo-1', 'Frenos'),
      );
      const out = await resolver.resolveAddMaterial(T1, A, material());
      expect(out.resolved.serviceId).toBe('s-main');
      expect(out.doubts.map((d) => d.field)).not.toContain('serviceId');
      db.expectAllScopedTo(T1);
    });

    it('con pista que no encaja con ninguno tambien va al principal', async () => {
      const { db, resolver } = build();
      db.services.push(
        svc('s-main', T1, 'wo-1', 'Revision', true),
        svc('s-2', T1, 'wo-1', 'Frenos'),
      );
      const out = await resolver.resolveAddMaterial(
        T1,
        A,
        material({ jobHint: 'carroceria' }),
      );
      expect(out.resolved.serviceId).toBe('s-main');
    });

    it('con pista que encaja con otro servicio gana la pista', async () => {
      const { db, resolver } = build();
      db.services.push(
        svc('s-main', T1, 'wo-1', 'Revision', true),
        svc('s-2', T1, 'wo-1', 'Frenos delanteros'),
      );
      const out = await resolver.resolveAddMaterial(
        T1,
        A,
        material({ jobHint: 'frenos' }),
      );
      expect(out.resolved.serviceId).toBe('s-2');
    });
  });

  describe('CLOCK_START', () => {
    const labor = (id: string, mechanicId: string | null) => ({
      id,
      name: id,
      status: 'PENDING',
      mechanicId,
    });

    it('sin pista y sin M.O. propia unica -> principal', async () => {
      const { db, resolver } = build();
      db.services.push(
        svc('s-main', T1, 'wo-1', '', true),
        svc('s-2', T1, 'wo-1', 'Frenos'),
      );
      const out = await resolver.resolveClockStart(T1, A, {
        plateHint: '1234BCD',
      });
      expect(out.resolved).toMatchObject({ workOrderServiceId: 's-main' });
      expect(out.doubts).toEqual([]);
      db.expectAllScopedTo(T1);
    });

    it('un mecanico con una unica M.O. propia en otro servicio ficha ahi (sin cambiar)', async () => {
      const { db, resolver } = build();
      db.services.push(
        svc('s-main', T1, 'wo-1', '', true),
        svc('s-2', T1, 'wo-1', 'Frenos', false, {
          labors: [labor('l-1', M.userId)],
        }),
      );
      const out = await resolver.resolveClockStart(T1, M, {
        plateHint: '1234BCD',
      });
      expect(out.resolved).toMatchObject({
        workOrderServiceId: 's-2',
        workOrderServiceLaborId: 'l-1',
      });
    });

    it('con pista que no encaja y varios servicios sigue preguntando (no se salta al principal)', async () => {
      const { db, resolver } = build();
      db.services.push(
        svc('s-main', T1, 'wo-1', 'Revision', true),
        svc('s-2', T1, 'wo-1', 'Frenos'),
      );
      const out = await resolver.resolveClockStart(T1, A, {
        plateHint: '1234BCD',
        jobHint: 'carroceria',
      });
      expect(out.doubts.map((d) => d.field)).toEqual(['workOrderServiceId']);
    });

    // Las opciones nombran al principal sin nombre como «Servicio principal».
    it('las opciones de una duda no llevan etiqueta vacia aunque el principal no tenga nombre', async () => {
      const { db, resolver } = build();
      db.services.push(
        svc('s-main', T1, 'wo-1', '', true),
        svc('s-2', T1, 'wo-1', 'Frenos'),
      );
      const out = await resolver.resolveClockStart(T1, A, {
        plateHint: '1234BCD',
        jobHint: 'carroceria',
      });
      const options = (out.doubts[0] as any).options as { label: string }[];
      expect(options.every((o) => o.label.trim() !== '')).toBe(true);
      expect(options.map((o) => o.label)).toContain('Servicio principal');
    });
  });
});

describe('asistente: applier ADD_LABOR con el principal (T-0054)', () => {
  const CTX: ApplyContext = {
    tenantId: T1,
    userId: 'user-admin',
    role: Role.ADMIN,
    draftId: 'draft-1',
  };
  const action = (resolved: Record<string, unknown>): AssistantActionV1 => ({
    key: 'a1',
    type: 'ADD_LABOR',
    status: 'READY',
    blockedReason: null,
    input: {},
    resolved,
    doubts: [],
    warnings: [],
    result: null,
    error: null,
  });

  function setup() {
    const db = new FakeAssistantPrisma();
    db.workOrders.push(
      { id: 'wo-1', tenantId: T1, status: 'IN_PROGRESS', invoicedAt: null },
      { id: 'wo-x', tenantId: T2, status: 'IN_PROGRESS', invoicedAt: null },
    );
    db.services.push(
      {
        id: 's-main',
        tenantId: T1,
        workOrderId: 'wo-1',
        isDefault: true,
        status: 'DRAFT',
        name: '',
        description: null,
        note: null,
        tags: [],
        serviceTemplateId: null,
        estimatedMinutes: 0,
      },
      {
        id: 's-main-x',
        tenantId: T2,
        workOrderId: 'wo-x',
        isDefault: true,
        status: 'DRAFT',
        name: '',
      },
    );
    const workOrderServices = {
      createService: jest.fn().mockResolvedValue({ id: 's-main' }),
      createLabor: jest.fn().mockResolvedValue({ id: 'lab-new' }),
      deleteService: jest.fn().mockResolvedValue({ success: true }),
      restoreDefaultService: jest.fn().mockResolvedValue(undefined),
    };
    const registry = new AssistantApplierRegistry(
      db as any,
      { startOwn: jest.fn(), stopEntry: jest.fn() } as any,
      workOrderServices as any,
      { create: jest.fn() } as any,
      { create: jest.fn() } as any,
    );
    const apply = (resolved: Record<string, unknown>) =>
      registry.get('ADD_LABOR')!.apply(CTX, action(resolved));
    return { db, workOrderServices, apply };
  }

  it('M.O. sin nombre sobre el principal: no manda nombre (el backend guarda vacio) ni crea servicio', async () => {
    const { workOrderServices, apply } = setup();
    await apply({
      workOrderId: 'wo-1',
      serviceId: 's-main',
      name: '',
      minutes: 30,
    });
    expect(workOrderServices.createService).not.toHaveBeenCalled();
    const [, , serviceId, dto] = workOrderServices.createLabor.mock.calls[0];
    expect(serviceId).toBe('s-main');
    expect(dto.name).toBeUndefined();
    expect(dto.name).not.toBe('Mano de obra');
  });

  it('servicio nuevo sobre el principal vacio: createService lo rellena y la M.O. cuelga de el', async () => {
    const { db, workOrderServices, apply } = setup();
    const result = await apply({
      workOrderId: 'wo-1',
      newServiceName: 'Embrague',
      name: '',
      minutes: 90,
    });
    expect(workOrderServices.createService).toHaveBeenCalledTimes(1);
    expect(workOrderServices.createLabor.mock.calls[0][2]).toBe('s-main');
    expect(result).toMatchObject({
      workOrderServiceId: 's-main',
      workOrderServiceLaborId: 'lab-new',
    });
    // El snapshot del principal se lee con el tenant del contexto.
    const snapshotRead = db.wheres.find(
      (w) => w.op === 'workOrderService.findFirst' && w.where.isDefault,
    );
    expect(snapshotRead?.where).toMatchObject({
      tenantId: T1,
      workOrderId: 'wo-1',
    });
  });

  it('si createLabor falla tras rellenar el principal -> restoreDefaultService con su estado previo y sin borrarlo', async () => {
    const { workOrderServices, apply } = setup();
    workOrderServices.createLabor.mockRejectedValueOnce(new Error('boom'));
    await expect(
      apply({
        workOrderId: 'wo-1',
        newServiceName: 'Embrague',
        name: '',
        minutes: 90,
      }),
    ).rejects.toThrow('boom');
    expect(workOrderServices.deleteService).not.toHaveBeenCalled();
    expect(workOrderServices.restoreDefaultService).toHaveBeenCalledWith(
      T1,
      'wo-1',
      expect.objectContaining({
        id: 's-main',
        name: '',
        description: null,
        note: null,
        serviceTemplateId: null,
        estimatedMinutes: 0,
      }),
    );
  });

  it('si el servicio creado es distinto del principal y falla la M.O. -> se borra (como antes)', async () => {
    const { workOrderServices, apply } = setup();
    workOrderServices.createService.mockResolvedValue({ id: 's-new' });
    workOrderServices.createLabor.mockRejectedValueOnce(new Error('boom'));
    await expect(
      apply({
        workOrderId: 'wo-1',
        newServiceName: 'Embrague',
        name: '',
        minutes: 90,
      }),
    ).rejects.toThrow('boom');
    expect(workOrderServices.restoreDefaultService).not.toHaveBeenCalled();
    expect(workOrderServices.deleteService).toHaveBeenCalledWith(
      T1,
      'wo-1',
      's-new',
    );
  });

  it('una OT de otro taller no se toca: ni snapshot ni createService', async () => {
    const { workOrderServices, apply } = setup();
    await expect(
      apply({
        workOrderId: 'wo-x',
        newServiceName: 'Embrague',
        name: '',
        minutes: 90,
      }),
    ).rejects.toBeDefined();
    expect(workOrderServices.createService).not.toHaveBeenCalled();
    expect(workOrderServices.restoreDefaultService).not.toHaveBeenCalled();
  });
});
