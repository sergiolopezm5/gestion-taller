/**
 * T-0022 (puntos de control B y C): criterio único de OT abierta, matrículas sin 4 dígitos,
 * buscadores del asistente, labores por rol, trabajos en cualquier estado y crear OT sin trabas.
 */
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { Role } from '@prisma/client';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { AssistantLookupService } from './assistant-lookup.service';
import {
  ActorContext,
  AssistantResolverService,
} from './assistant-resolver.service';
import { LookupQueryDto, ResolvedPatchDto } from './dto/assistant.dto';
import { AssistantActionV1 } from './lib/assistant.types';
import { FakeAssistantPrisma } from './testing/fake-prisma';
import { buildHarness, llmJson, T as HT } from './testing/harness';

const T1 = 'tenant-1';
const T2 = 'tenant-2';
const A: ActorContext = { userId: 'user-a', role: Role.ADMIN };
const SA: ActorContext = { userId: 'user-sa', role: Role.SUPERADMIN };
const M: ActorContext = { userId: 'user-m', role: Role.MECHANIC };

const wo = (
  id: string,
  tenantId: string,
  plate: string | null,
  extra: Record<string, unknown> = {},
) => ({
  id,
  tenantId,
  internalNumber: id.toUpperCase(),
  title: null,
  status: 'IN_PROGRESS',
  createdAt: new Date('2026-12-01T10:00:00Z'),
  vehiclePlateText: null,
  invoicedAt: null,
  vehicleId: plate ? `veh-${id}` : null,
  vehicle: plate ? { plate } : null,
  customer: null,
  customerContactName: null,
  ...extra,
});
const svc = (
  id: string,
  name: string,
  extra: Record<string, unknown> = {},
  workOrderId = 'wo-1',
) => ({
  id,
  tenantId: T1,
  workOrderId,
  name,
  status: 'DRAFT',
  position: 0,
  createdAt: new Date(),
  labors: [],
  ...extra,
});
const vehicle = (
  id: string,
  tenantId: string,
  plate: string,
  extra: Record<string, unknown> = {},
) => ({
  id,
  tenantId,
  plate,
  brand: null,
  model: null,
  customerId: `cust-${id}`,
  customer: { name: 'Cliente' },
  ...extra,
});

function build() {
  const db = new FakeAssistantPrisma();
  return { db, resolver: new AssistantResolverService(db as any) };
}

// ------------------------------------------------------------------ 1. OT abierta

describe('criterio único de OT abierta (fichaje, MO, material y crear OT)', () => {
  const table: [string, Record<string, unknown>, 'excluida' | string | null][] =
    [
      ['facturada', { invoicedAt: new Date() }, 'excluida'],
      [
        'facturada y entregada',
        { status: 'DELIVERED', invoicedAt: new Date() },
        'excluida',
      ],
      ['cancelada', { status: 'CANCELLED' }, 'excluida'],
      ['entregada', { status: 'DELIVERED' }, 'La OT WO-1 está entregada'],
      ['terminada', { status: 'DONE' }, 'La OT WO-1 está terminada'],
      ['en curso', { status: 'IN_PROGRESS' }, null],
    ];

  const calls: [
    string,
    (
      r: AssistantResolverService,
    ) => ReturnType<AssistantResolverService['resolveClockStart']>,
  ][] = [
    [
      'CLOCK_START',
      (r) => r.resolveClockStart(T1, A, { plateHint: '1234BCD' }),
    ],
    [
      'ADD_LABOR',
      (r) => r.resolveAddLabor(T1, A, { plateHint: '1234BCD', minutes: 30 }),
    ],
    [
      'ADD_MATERIAL',
      (r) =>
        r.resolveAddMaterial(T1, A, {
          plateHint: '1234BCD',
          query: 'grasa rara',
          quantity: 1,
        }),
    ],
  ];

  describe.each(calls)('%s', (_type, run) => {
    it.each(table)('OT %s', async (_n, extra, expected) => {
      const { db, resolver } = build();
      db.workOrders.push(wo('wo-1', T1, '1234BCD', extra));
      db.services.push(svc('s-1', 'Embrague'));
      const out = await run(resolver);
      if (expected === 'excluida') {
        expect(out.status).toBe('BLOCKED');
        expect(out.blockedReason).toBe('La 1234 BCD no tiene OT abierta');
        return;
      }
      expect(out.resolved.workOrderId).toBe('wo-1');
      expect(out.status).not.toBe('BLOCKED');
      if (expected) expect(out.warnings).toContain(expected);
      else expect(out.warnings.filter((w) => /^La OT/.test(w))).toEqual([]);
    });
  });

  it('la OT elegida con PATCH o fijada por contexto sigue el mismo criterio', async () => {
    const { db, resolver } = build();
    db.workOrders.push(
      wo('wo-c', T1, '1111AAA', { status: 'CANCELLED' }),
      wo('wo-i', T1, '2222BBB', { invoicedAt: new Date() }),
      wo('wo-d', T1, '3333CCC', { status: 'DELIVERED' }),
    );
    for (const id of ['wo-c', 'wo-i', 'wo-x'])
      await expect(
        resolver.resolveAddMaterial(
          T1,
          A,
          { query: 'x', quantity: 1 },
          { overrides: { workOrderId: id } },
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    const ctx = await resolver.resolveAddMaterial(
      T1,
      A,
      { query: 'x', quantity: 1 },
      { contextWorkOrderId: 'wo-c' },
    );
    expect(ctx.blockedReason).toBe('La OT fijada ya no está abierta');
    const delivered = await resolver.resolveAddMaterial(
      T1,
      A,
      { query: 'x', quantity: 1 },
      { overrides: { workOrderId: 'wo-d' } },
    );
    expect(delivered.warnings).toContain('La OT WO-D está entregada');
  });

  it('la OT de otro taller no es destino ni con PATCH', async () => {
    const { db, resolver } = build();
    db.workOrders.push(wo('wo-t2', T2, '1234BCD'));
    await expect(
      resolver.resolveAddLabor(
        T1,
        A,
        { minutes: 10 },
        { overrides: { workOrderId: 'wo-t2' } },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    db.expectAllScopedTo(T1);
  });
});

// ------------------------------------------------------------------ 2. matrículas

describe('matrícula sin 4 dígitos (extranjeras, ciclomotores, históricas)', () => {
  // [guardada en el taller, dictada normalizada]
  const plates: [string, string, string][] = [
    ['francesa con guiones', 'AB-123-CD', 'AB123CD'],
    ['francesa con espacios', 'AB 123 CD', 'AB123CD'],
    ['ciclomotor', 'C1234 BCD', 'C1234BCD'],
    ['histórica con guion', 'M-001234', 'M001234'],
    ['alemana con espacio en las letras', 'B MW 123', 'BMW123'],
    ['moderna con guion en minúsculas', '1234-bcd', '1234BCD'],
    ['antigua', 'M 1234 AB', 'M1234AB'],
    ['con pocos dígitos', 'AB 12', 'AB12'],
    ['italiana', 'AB 123 CD', 'AB 123 CD'],
  ];

  it.each(plates)(
    '%s: guardada "%s", dictada "%s"',
    async (_n, stored, said) => {
      const { db, resolver } = build();
      db.vehicles.push(
        vehicle('v-1', T1, stored),
        vehicle('v-decoy', T1, 'ZZ 999 YY'),
        vehicle('v-t2', T2, stored),
      );
      const out = await resolver.resolveCreateWorkOrder(T1, A, {
        plateHint: said,
      });
      expect(out.resolved.vehicleId).toBe('v-1');
      expect(out.resolved.vehiclePlateText).toBeUndefined();
      expect(out.warnings).toEqual([]);
      db.expectAllScopedTo(T1);
    },
  );

  it('busca en BD por los tramos de la matrícula, no por "4 dígitos"', async () => {
    const { db, resolver } = build();
    await resolver.resolveCreateWorkOrder(T1, A, { plateHint: 'AB123CD' });
    expect(db.vehicle.findMany.mock.calls[0][0]).toMatchObject({
      where: {
        tenantId: T1,
        OR: [{ plate: { contains: '123', mode: 'insensitive' } }],
      },
      take: 200,
    });
  });

  it('una coincidencia solo parcial en BD no basta: se compara normalizando los dos lados', async () => {
    const { db, resolver } = build();
    db.vehicles.push(vehicle('v-1', T1, 'XX 123 YY'));
    const out = await resolver.resolveCreateWorkOrder(T1, A, {
      plateHint: 'AB123CD',
    });
    expect(out.resolved.vehicleId).toBeUndefined();
    expect(out.resolved.vehiclePlateText).toBe('AB123CD');
  });

  it('con solo dígitos sigue la búsqueda parcial por los 4 dígitos', async () => {
    const { db, resolver } = build();
    db.vehicles.push(
      vehicle('v-1', T1, '1234 BCD'),
      vehicle('v-2', T1, '5678 FGH'),
    );
    const out = await resolver.resolveCreateWorkOrder(T1, A, {
      digitsHint: '1234',
    });
    expect(out.resolved).toMatchObject({
      vehicleId: 'v-1',
      partialMatch: true,
    });
    expect(db.vehicle.findMany.mock.calls[0][0].where).toMatchObject({
      plate: { contains: '1234', mode: 'insensitive' },
    });
  });

  it('solo dígitos y ningún vehículo: no se inventa una matrícula, duda sin opciones', async () => {
    const { resolver } = build();
    const out = await resolver.resolveCreateWorkOrder(T1, A, {
      digitsHint: '1234',
    });
    expect(out.doubts).toEqual([{ field: 'vehicleId', kind: 'MISSING' }]);
    expect(out.resolved.vehiclePlateText).toBeUndefined();
  });

  it('las OT con matrícula extranjera también se encuentran (guardada con guiones)', async () => {
    const { db, resolver } = build();
    db.workOrders.push(
      wo('wo-1', T1, null, { vehiclePlateText: 'AB-123-CD' }),
      wo('wo-2', T1, 'XX-999-YY'),
    );
    db.services.push(svc('s-1', 'Embrague'));
    const out = await resolver.resolveClockStart(T1, A, {
      plateHint: 'AB123CD',
    });
    expect(out.resolved.workOrderId).toBe('wo-1');
  });
});

// ------------------------------------------------------------------ 3. buscadores

describe('buscadores del asistente (lookup)', () => {
  function buildLookup(enabled = true) {
    const db = new FakeAssistantPrisma();
    const settings = { isEnabled: jest.fn().mockResolvedValue(enabled) };
    const lookup = new AssistantLookupService(db as any, settings as any);
    return { db, lookup };
  }
  const day = (n: number) => new Date(Date.UTC(2026, 10, n, 10));

  it('devuelve solo {id, label}, las más recientes primero, con total y por defecto 10', async () => {
    const { db, lookup } = buildLookup();
    for (let i = 1; i <= 25; i++)
      db.workOrders.push(
        wo(`wo-${i}`, T1, '1234BCD', {
          createdAt: day(i),
          internalNumber: `${i}`,
        }),
      );
    const out = await lookup.workOrders(T1, {});
    expect(out.total).toBe(25);
    expect(out.items).toHaveLength(10);
    expect(out.items[0]).toEqual({
      id: 'wo-25',
      label: 'OT 25 · 1234 BCD · 25/11/2026',
    });
    expect(Object.keys(out.items[0]).sort()).toEqual(['id', 'label']);
    expect(out.items[9].id).toBe('wo-16');
  });

  it('paginación y tope de página', async () => {
    const { db, lookup } = buildLookup();
    for (let i = 1; i <= 25; i++)
      db.workOrders.push(wo(`wo-${i}`, T1, '1234BCD', { createdAt: day(i) }));
    const p2 = await lookup.workOrders(T1, { page: 2, pageSize: 5 });
    expect(p2.items.map((i) => i.id)).toEqual([
      'wo-20',
      'wo-19',
      'wo-18',
      'wo-17',
      'wo-16',
    ]);
    const last = await lookup.workOrders(T1, { page: 2, pageSize: 20 });
    expect(last.items).toHaveLength(5);
    expect(last.total).toBe(25);
  });

  it.each([
    [{ page: 0 }, false],
    [{ page: '2' }, true],
    [{ pageSize: 0 }, false],
    [{ pageSize: 21 }, false],
    [{ pageSize: 20 }, true],
    [{ q: 'a'.repeat(81) }, false],
    [{ q: 'a'.repeat(80) }, true],
    [{ page: 1.5 }, false],
    [{ pageSize: 'x' }, false],
  ])('DTO de consulta %j → válido=%s', async (query, ok) => {
    const dto = plainToInstance(LookupQueryDto, query);
    expect((await validate(dto, { whitelist: true })).length === 0).toBe(ok);
  });

  it('criterio de OT abierta: facturada y cancelada fuera; entregada y terminada dentro', async () => {
    const { db, lookup } = buildLookup();
    db.workOrders.push(
      wo('wo-ok', T1, '1111AAA'),
      wo('wo-inv', T1, '2222BBB', { invoicedAt: new Date() }),
      wo('wo-can', T1, '3333CCC', { status: 'CANCELLED' }),
      wo('wo-del', T1, '4444DDD', { status: 'DELIVERED' }),
      wo('wo-done', T1, '5555EEE', { status: 'DONE' }),
    );
    const out = await lookup.workOrders(T1, {});
    expect(out.items.map((i) => i.id).sort()).toEqual([
      'wo-del',
      'wo-done',
      'wo-ok',
    ]);
    expect(out.total).toBe(3);
  });

  it('aislamiento: nunca devuelve OT de otro taller y toda consulta lleva el tenant', async () => {
    const { db, lookup } = buildLookup();
    db.workOrders.push(wo('wo-1', T1, '1234BCD'), wo('wo-t2', T2, '1234BCD'));
    const out = await lookup.workOrders(T1, { q: '1234' });
    expect(out.items.map((i) => i.id)).toEqual(['wo-1']);
    expect(out.total).toBe(1);
    db.expectAllScopedTo(T1);
    const other = await lookup.workOrders(T2, {});
    expect(other.items.map((i) => i.id)).toEqual(['wo-t2']);
  });

  describe('qué busca en las OT', () => {
    const find = async (rows: ReturnType<typeof wo>[], q: string) => {
      const { db, lookup } = buildLookup();
      db.workOrders.push(...rows);
      return (await lookup.workOrders(T1, { q })).items.map((i) => i.id);
    };

    it('matrícula del vehículo, también escrita sin espacios ni guiones y en minúsculas', async () => {
      const rows = [wo('wo-1', T1, '1234 BCD'), wo('wo-2', T1, '5678FGH')];
      expect(await find(rows, '1234')).toEqual(['wo-1']);
      expect(await find(rows, '1234bcd')).toEqual(['wo-1']);
      expect(await find(rows, '1234-bcd')).toEqual(['wo-1']);
    });

    it('matrícula temporal, también extranjera con guiones', async () => {
      const rows = [
        wo('wo-1', T1, null, { vehiclePlateText: 'AB-123-CD' }),
        wo('wo-2', T1, '5678FGH'),
      ];
      expect(await find(rows, 'ab123cd')).toEqual(['wo-1']);
    });

    it('número interno solo si lo escrito es numérico', async () => {
      const rows = [
        wo('wo-1', T1, '1111AAA', { internalNumber: '2026-0042' }),
        wo('wo-2', T1, '2222BBB', { internalNumber: '2026-0043' }),
      ];
      expect(await find(rows, '0042')).toEqual(['wo-1']);
      expect(await find(rows, 'ot-0042')).toEqual([]);
    });

    it('título, nombre del cliente, empresa y contacto temporal', async () => {
      const rows = [
        wo('wo-1', T1, '1111AAA', { title: 'Cambio de embrague' }),
        wo('wo-2', T1, '2222BBB', {
          customer: { name: 'Pedro Gómez', companyName: null },
        }),
        wo('wo-3', T1, '3333CCC', {
          customer: { name: 'Ana', companyName: 'Talleres Sur' },
        }),
        wo('wo-4', T1, null, {
          vehiclePlateText: 'XX',
          customerContactName: 'Lucía Pérez',
        }),
      ];
      expect(await find(rows, 'embrague')).toEqual(['wo-1']);
      expect(await find(rows, 'gómez')).toEqual(['wo-2']);
      expect(await find(rows, 'talleres')).toEqual(['wo-3']);
      expect(await find(rows, 'lucía')).toEqual(['wo-4']);
    });
  });

  it('el asistente desactivado → 403 en las dos búsquedas', async () => {
    const { lookup } = buildLookup(false);
    await expect(lookup.workOrders(T1, {})).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await expect(lookup.vehicles(T1, {})).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  describe('vehículos', () => {
    it('etiqueta «matrícula · marca modelo · cliente», solo {id, label}, con total', async () => {
      const { db, lookup } = buildLookup();
      db.vehicles.push(
        vehicle('v-1', T1, '1234BCD', {
          brand: 'Seat',
          model: 'Ibiza',
          customer: { name: 'Pedro' },
        }),
        vehicle('v-2', T1, 'AB-123-CD', { customer: { name: 'Ana' } }),
      );
      const out = await lookup.vehicles(T1, { q: '1234' });
      expect(out.total).toBe(1);
      expect(out.items).toEqual([
        { id: 'v-1', label: '1234 BCD · Seat Ibiza · Pedro' },
      ]);
      expect((await lookup.vehicles(T1, { q: 'ab123' })).items).toEqual([
        { id: 'v-2', label: 'AB123CD · Ana' },
      ]);
    });

    it('busca por matrícula normalizada, marca y modelo', async () => {
      const { db, lookup } = buildLookup();
      db.vehicles.push(
        vehicle('v-1', T1, '1234 BCD', { brand: 'Seat', model: 'Ibiza' }),
        vehicle('v-2', T1, 'AB-123-CD', { brand: 'Renault', model: 'Clio' }),
      );
      const ids = async (q: string) =>
        (await lookup.vehicles(T1, { q })).items.map((i) => i.id);
      expect(await ids('1234bcd')).toEqual(['v-1']);
      expect(await ids('ab123cd')).toEqual(['v-2']);
      expect(await ids('renault')).toEqual(['v-2']);
      expect(await ids('ibiza')).toEqual(['v-1']);
      expect(await ids('nada')).toEqual([]);
    });

    it('paginación, tope y aislamiento por taller', async () => {
      const { db, lookup } = buildLookup();
      for (let i = 10; i < 35; i++)
        db.vehicles.push(vehicle(`v-${i}`, T1, `${i}00 BCD`));
      db.vehicles.push(vehicle('v-t2', T2, '9999 ZZZ'));
      const p1 = await lookup.vehicles(T1, { q: 'BCD', pageSize: 20 });
      expect(p1.items).toHaveLength(20);
      expect(p1.total).toBe(25);
      const p2 = await lookup.vehicles(T1, { q: 'BCD', pageSize: 20, page: 2 });
      expect(p2.items).toHaveLength(5);
      expect((await lookup.vehicles(T1, { q: '9999' })).items).toEqual([]);
      db.expectAllScopedTo(T1);
    });

    it('q vacío o de 1 carácter → lista vacía sin consultar la BD (SEC-28)', async () => {
      const { db, lookup } = buildLookup();
      db.vehicles.push(vehicle('v-1', T1, '1234 BCD'));
      for (const q of [undefined, '', ' ', ' a ', '1'])
        expect(await lookup.vehicles(T1, { q })).toEqual({
          items: [],
          total: 0,
        });
      expect((await lookup.vehicles(T1, { q: '12' })).items).toHaveLength(1);
    });
  });
});

// ------------------------------------------------------------------ 4. labores por rol

describe('labores del fichaje según el rol', () => {
  function withLabors() {
    const { db, resolver } = build();
    db.workOrders.push(wo('wo-1', T1, '1234BCD'));
    db.services.push(
      svc('s-1', 'Embrague', {
        labors: [
          {
            id: 'l-1',
            name: 'Desmontar',
            status: 'PENDING',
            mechanicId: 'user-m',
          },
          {
            id: 'l-2',
            name: 'Montar',
            status: 'PENDING',
            mechanicId: 'user-x',
          },
          { id: 'l-3', name: 'Probar', status: 'PENDING', mechanicId: null },
        ],
      }),
    );
    return { db, resolver };
  }
  const hint = { plateHint: '1234BCD' };

  it.each([
    ['ADMIN', A],
    ['SUPERADMIN', SA],
  ])(
    '%s ve todas las labores del trabajo, no solo las suyas',
    async (_n, actor) => {
      const { resolver } = withLabors();
      const out = await resolver.resolveClockStart(T1, actor, hint);
      expect(out.status).toBe('NEEDS_INPUT');
      expect(out.doubts).toEqual([
        {
          field: 'workOrderServiceLaborId',
          kind: 'MULTIPLE',
          options: [
            { id: 'l-1', label: 'Desmontar' },
            { id: 'l-2', label: 'Montar' },
            { id: 'l-3', label: 'Probar' },
          ],
        },
      ]);
    },
  );

  it('ADMIN con una sola labor (de otro mecánico) la elige sin preguntar', async () => {
    const { db, resolver } = withLabors();
    db.services[0].labors = [db.services[0].labors[1]];
    const out = await resolver.resolveClockStart(T1, A, hint);
    expect(out.resolved.workOrderServiceLaborId).toBe('l-2');
  });

  it('MECHANIC solo ve las asignadas a él (como startOwn)', async () => {
    const { resolver } = withLabors();
    const out = await resolver.resolveClockStart(T1, M, hint);
    expect(out.status).toBe('READY');
    expect(out.resolved.workOrderServiceLaborId).toBe('l-1');
  });

  it('MECHANIC sin labores asignadas: ficha en el trabajo sin labor (no ve las ajenas ni las libres)', async () => {
    const { resolver } = withLabors();
    const out = await resolver.resolveClockStart(
      T1,
      { userId: 'user-otro', role: Role.MECHANIC },
      hint,
    );
    expect(out.resolved.workOrderServiceId).toBe('s-1');
    expect(out.resolved.workOrderServiceLaborId).toBeUndefined();
    expect(out.doubts).toEqual([]);
  });

  it('elegir una labor no asignada con PATCH: ADMIN sí, MECHANIC 400', async () => {
    const { resolver } = withLabors();
    const overrides = {
      workOrderId: 'wo-1',
      workOrderServiceLaborId: 'l-2',
    };
    const ok = await resolver.resolveClockStart(T1, A, hint, { overrides });
    expect(ok.resolved.workOrderServiceLaborId).toBe('l-2');
    await expect(
      resolver.resolveClockStart(T1, M, hint, { overrides }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});

// ------------------------------------------------------------------ 5. trabajos en cualquier estado

describe('trabajos en cualquier estado como destino de MO y material', () => {
  function withJobs(...jobs: [string, string, string][]) {
    const { db, resolver } = build();
    db.workOrders.push(wo('wo-1', T1, '1234BCD'));
    jobs.forEach(([id, name, status], i) =>
      db.services.push(svc(id, name, { status, position: i })),
    );
    return { db, resolver };
  }
  const material = { plateHint: '1234BCD', query: 'grasa rara', quantity: 1 };

  it.each([
    ['DONE', 'terminado'],
    ['CANCELLED', 'cancelado'],
  ])(
    'material en un trabajo %s: se elige solo y avisa',
    async (status, word) => {
      const { resolver } = withJobs(['s-1', 'Frenos', status]);
      const out = await resolver.resolveAddMaterial(T1, A, material);
      expect(out.status).toBe('READY');
      expect(out.resolved.serviceId).toBe('s-1');
      expect(out.warnings).toEqual([`El trabajo «Frenos» está ${word}`]);
    },
  );

  it('con un trabajo activo y otro cerrado y sin pista, elige el activo sin aviso', async () => {
    const { resolver } = withJobs(
      ['s-1', 'Frenos', 'DONE'],
      ['s-2', 'Embrague', 'IN_PROGRESS'],
    );
    const out = await resolver.resolveAddMaterial(T1, A, material);
    expect(out.resolved.serviceId).toBe('s-2');
    expect(out.warnings).toEqual([]);
  });

  it('varios activos: duda con todos (los cerrados al final) y «Sin trabajo concreto»', async () => {
    const { resolver } = withJobs(
      ['s-1', 'Frenos', 'DONE'],
      ['s-2', 'Embrague', 'DRAFT'],
      ['s-3', 'Aceite', 'IN_PROGRESS'],
    );
    const out = await resolver.resolveAddMaterial(T1, A, material);
    expect(out.doubts[0].options).toEqual([
      { id: 's-2', label: 'Embrague' },
      { id: 's-3', label: 'Aceite' },
      { id: 's-1', label: 'Frenos' },
      { id: 'none', label: 'Sin trabajo concreto' },
    ]);
  });

  it('elegir con PATCH un trabajo terminado vale (con aviso) para material y MO', async () => {
    const { resolver } = withJobs(
      ['s-1', 'Frenos', 'DONE'],
      ['s-2', 'Embrague', 'DRAFT'],
    );
    const m = await resolver.resolveAddMaterial(T1, A, material, {
      overrides: { serviceId: 's-1' },
    });
    expect(m.warnings).toContain('El trabajo «Frenos» está terminado');
    const l = await resolver.resolveAddLabor(
      T1,
      A,
      { plateHint: '1234BCD', minutes: 10 },
      { overrides: { serviceId: 's-1' } },
    );
    expect(l.warnings).toContain('El trabajo «Frenos» está terminado');
    expect(l.resolved.serviceId).toBe('s-1');
  });

  it('un trabajo de otra OT sigue dando 400', async () => {
    const { db, resolver } = withJobs(['s-1', 'Frenos', 'DRAFT']);
    db.services.push(svc('s-other', 'Otro', {}, 'wo-2'));
    await expect(
      resolver.resolveAddMaterial(T1, A, material, {
        overrides: { serviceId: 's-other' },
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('el fichaje mantiene su regla: solo trabajos pendientes o en curso', async () => {
    const { resolver } = withJobs(['s-1', 'Frenos', 'DONE']);
    const out = await resolver.resolveClockStart(T1, A, {
      plateHint: '1234BCD',
    });
    expect(out.status).toBe('BLOCKED');
    expect(out.blockedReason).toBe(
      'La OT no tiene trabajos pendientes para fichar',
    );
  });
});

// ------------------------------------------------------------------ 6. crear OT sin trabas

describe('crear OT sin trabas (D-139)', () => {
  const create = (input: Record<string, unknown> = {}) => ({
    plateHint: '1234XYZ',
    jobs: [{ name: 'revisión', minutes: 30 }],
    ...input,
  });
  const action = (
    resolved: Record<string, unknown>,
    input: Record<string, unknown> = create(),
  ): AssistantActionV1 => ({
    key: 'a1',
    type: 'CREATE_WORK_ORDER',
    status: 'NEEDS_INPUT',
    blockedReason: null,
    input,
    resolved,
    doubts: [],
    warnings: [],
    result: null,
    error: null,
  });

  it('matrícula que existe: vehículo y cliente heredado, sin aviso de matrícula temporal', async () => {
    const { db, resolver } = build();
    db.vehicles.push(vehicle('v-1', T1, '1234 XYZ'));
    const out = await resolver.resolveCreateWorkOrder(T1, A, create());
    expect(out.status).toBe('READY');
    expect(out.resolved).toMatchObject({
      vehicleId: 'v-1',
      customerId: 'cust-v-1',
    });
    expect(out.resolved.vehiclePlateText).toBeUndefined();
    expect(out.warnings).toEqual([]);
  });

  it('matrícula que no existe: READY con matrícula temporal formateada y aviso exacto', async () => {
    const { resolver } = build();
    const out = await resolver.resolveCreateWorkOrder(T1, A, create());
    expect(out.status).toBe('READY');
    expect(out.blockedReason).toBeNull();
    expect(out.resolved.vehiclePlateText).toBe('1234 XYZ');
    expect(out.warnings).toEqual([
      'La matrícula 1234 XYZ no está dada de alta: la OT se creará con matrícula temporal',
    ]);
  });

  describe('marca y modelo del vehículo temporal (T-0029)', () => {
    it('matrícula temporal con marca y modelo dictados: los rellena', async () => {
      const { resolver } = build();
      const out = await resolver.resolveCreateWorkOrder(
        T1,
        A,
        create({ vehicle: { brand: 'Seat', model: 'Ibiza' } }),
      );
      expect(out.resolved).toMatchObject({
        vehiclePlateText: '1234 XYZ',
        vehicleBrandText: 'Seat',
        vehicleModelText: 'Ibiza',
      });
    });

    it('solo marca: guarda lo dicho; sin nada: quedan sin informar', async () => {
      const { resolver } = build();
      const onlyBrand = await resolver.resolveCreateWorkOrder(
        T1,
        A,
        create({ vehicle: { brand: 'Seat', model: null } }),
      );
      expect(onlyBrand.resolved.vehicleBrandText).toBe('Seat');
      expect(onlyBrand.resolved.vehicleModelText).toBeUndefined();
      const none = await resolver.resolveCreateWorkOrder(T1, A, create());
      expect(none.resolved.vehicleBrandText).toBeUndefined();
      expect(none.resolved.vehicleModelText).toBeUndefined();
    });

    it('matrícula de un vehículo registrado: se ignoran marca y modelo dictados', async () => {
      const { db, resolver } = build();
      db.vehicles.push(vehicle('v-1', T1, '1234 XYZ'));
      const out = await resolver.resolveCreateWorkOrder(
        T1,
        A,
        create({ vehicle: { brand: 'Seat', model: 'Ibiza' } }),
      );
      expect(out.resolved.vehicleId).toBe('v-1');
      expect(out.resolved.vehicleBrandText).toBeUndefined();
      expect(out.resolved.vehicleModelText).toBeUndefined();
    });

    it('un vehículo registrado de otro taller no cuenta: sigue siendo temporal con marca y modelo', async () => {
      const { db, resolver } = build();
      db.vehicles.push(vehicle('v-t2', T2, '1234 XYZ'));
      const out = await resolver.resolveCreateWorkOrder(
        T1,
        A,
        create({ vehicle: { brand: 'Seat', model: 'Ibiza' } }),
      );
      expect(out.resolved.vehicleId).toBeUndefined();
      expect(out.resolved.vehicleBrandText).toBe('Seat');
    });

    it('PATCH: corrige marca y modelo, vacío los borra y se conservan en las siguientes correcciones', async () => {
      const { resolver } = build();
      const input = create({ vehicle: { brand: 'Seat', model: 'Ibiza' } });
      const base = await resolver.resolveCreateWorkOrder(T1, A, input);
      const edited = await resolver.applyCorrection(
        T1,
        A,
        null,
        action(base.resolved, input),
        { vehicleBrandText: ' Renault ', vehicleModelText: '' } as any,
      );
      expect(edited.resolved).toMatchObject({
        vehicleBrandText: 'Renault',
        vehicleEdited: true,
      });
      expect(edited.resolved.vehicleModelText).toBeUndefined();
      const next = await resolver.applyCorrection(
        T1,
        A,
        null,
        action(edited.resolved, input),
        { customerContactName: 'Ana' } as any,
      );
      expect(next.resolved).toMatchObject({ vehicleBrandText: 'Renault' });
      // El modelo borrado a mano no vuelve del dictado.
      expect(next.resolved.vehicleModelText).toBeUndefined();
    });

    it('PATCH: vehicleId junto con marca o modelo → 400; elegir vehículo borra los tres', async () => {
      const { db, resolver } = build();
      db.vehicles.push(vehicle('v-9', T1, '9999 AAA'));
      const input = create({ vehicle: { brand: 'Seat', model: 'Ibiza' } });
      const base = await resolver.resolveCreateWorkOrder(T1, A, input);
      await expect(
        resolver.applyCorrection(T1, A, null, action(base.resolved, input), {
          vehicleId: 'v-9',
          vehicleModelText: 'Ibiza',
        } as any),
      ).rejects.toBeInstanceOf(BadRequestException);
      const out = await resolver.applyCorrection(
        T1,
        A,
        null,
        action(base.resolved, input),
        { vehicleId: 'v-9' } as any,
      );
      expect(out.resolved.vehicleId).toBe('v-9');
      expect(out.resolved.vehiclePlateText).toBeUndefined();
      expect(out.resolved.vehicleBrandText).toBeUndefined();
      expect(out.resolved.vehicleModelText).toBeUndefined();
    });
  });

  it('varias coincidencias: duda vehicleId MULTIPLE con opciones', async () => {
    const { db, resolver } = build();
    db.vehicles.push(
      vehicle('v-1', T1, '1234 XYZ'),
      vehicle('v-2', T1, '1234-XYZ'),
    );
    const out = await resolver.resolveCreateWorkOrder(T1, A, create());
    expect(out.status).toBe('NEEDS_INPUT');
    expect(out.doubts).toEqual([
      {
        field: 'vehicleId',
        kind: 'MULTIPLE',
        options: [
          { id: 'v-1', label: '1234 XYZ' },
          { id: 'v-2', label: '1234 XYZ' },
        ],
      },
    ]);
    expect(out.resolved.vehiclePlateText).toBeUndefined();
  });

  it('sin matrícula dictada: duda vehicleId MISSING sin opciones', async () => {
    const { resolver } = build();
    const out = await resolver.resolveCreateWorkOrder(T1, A, {
      plateHint: null,
      jobs: [],
    });
    expect(out.doubts).toEqual([{ field: 'vehicleId', kind: 'MISSING' }]);
    expect(out.status).toBe('NEEDS_INPUT');
  });

  it('sin trabajos: READY, services vacío y sin duda de trabajos', async () => {
    const { resolver } = build();
    const out = await resolver.resolveCreateWorkOrder(
      T1,
      A,
      create({ jobs: [] }),
    );
    expect(out.status).toBe('READY');
    expect(out.resolved.services).toEqual([]);
    expect(out.doubts).toEqual([]);
  });

  it('avisa de la OT abierta del vehículo con el criterio único (entregada sí; facturada y cancelada no)', async () => {
    const { db, resolver } = build();
    db.vehicles.push(vehicle('v-1', T1, '1234 XYZ'));
    db.workOrders.push(
      wo('wo-inv', T1, '1234XYZ', { vehicleId: 'v-1', invoicedAt: new Date() }),
      wo('wo-can', T1, '1234XYZ', { vehicleId: 'v-1', status: 'CANCELLED' }),
    );
    expect(
      (await resolver.resolveCreateWorkOrder(T1, A, create())).warnings,
    ).toEqual([]);
    db.workOrders.push(
      wo('wo-del', T1, '1234XYZ', { vehicleId: 'v-1', status: 'DELIVERED' }),
    );
    expect(
      (await resolver.resolveCreateWorkOrder(T1, A, create())).warnings,
    ).toEqual(['La 1234 XYZ ya tiene una OT abierta (OT WO-DEL)']);
  });

  it('con matrícula temporal avisa si ya hay una OT abierta con ese texto (no la cancelada ni la de otro taller)', async () => {
    const { db, resolver } = build();
    db.workOrders.push(
      wo('wo-can', T1, null, {
        vehiclePlateText: '1234 XYZ',
        status: 'CANCELLED',
      }),
      wo('wo-t2', T2, null, { vehiclePlateText: '1234 XYZ' }),
    );
    expect(
      (await resolver.resolveCreateWorkOrder(T1, A, create())).warnings,
    ).toHaveLength(1);
    db.workOrders.push(wo('wo-op', T1, null, { vehiclePlateText: '1234-xyz' }));
    const out = await resolver.resolveCreateWorkOrder(T1, A, create());
    expect(out.warnings).toEqual([
      'La matrícula 1234 XYZ no está dada de alta: la OT se creará con matrícula temporal',
      'La 1234 XYZ ya tiene una OT abierta (OT WO-OP)',
    ]);
  });

  describe('PATCH', () => {
    const patch = (
      r: AssistantResolverService,
      resolved: Record<string, unknown>,
      p: Record<string, unknown>,
      input?: Record<string, unknown>,
    ) => r.applyCorrection(T1, A, null, action(resolved, input), p as any);

    it('vehicleId del taller: usa el vehículo y quita la matrícula temporal', async () => {
      const { db, resolver } = build();
      db.vehicles.push(vehicle('v-9', T1, '9999 AAA'));
      const out = await patch(
        resolver,
        { vehiclePlateText: '1234 XYZ' },
        { vehicleId: 'v-9' },
      );
      expect(out.resolved).toMatchObject({
        vehicleId: 'v-9',
        customerId: 'cust-v-9',
      });
      expect(out.resolved.vehiclePlateText).toBeUndefined();
    });

    it('vehiclePlateText: se normaliza, quita el vehículo y avisa', async () => {
      const { db, resolver } = build();
      db.vehicles.push(vehicle('v-1', T1, '1234 XYZ'));
      const out = await patch(
        resolver,
        { vehicleId: 'v-1' },
        { vehiclePlateText: '  ab-123   cd ' },
        { plateHint: null, jobs: [] },
      );
      expect(out.resolved.vehiclePlateText).toBe('AB-123 CD');
      expect(out.resolved.vehicleId).toBeUndefined();
      expect(out.warnings[0]).toMatch(/AB-123 CD no está dada de alta/);
      expect(out.status).toBe('READY');
    });

    it('una matrícula tecleada que existe en el taller usa el vehículo', async () => {
      const { db, resolver } = build();
      db.vehicles.push(vehicle('v-1', T1, '1234 XYZ'));
      const out = await patch(
        resolver,
        {},
        { vehiclePlateText: '1234xyz' },
        { plateHint: null, jobs: [] },
      );
      expect(out.resolved).toMatchObject({ vehicleId: 'v-1' });
      expect(out.resolved.vehiclePlateText).toBeUndefined();
    });

    it('la matrícula temporal elegida a mano se conserva en las correcciones siguientes', async () => {
      const { resolver } = build();
      const first = await patch(
        resolver,
        {},
        { vehiclePlateText: 'ab 123 cd' },
        { plateHint: null, jobs: [] },
      );
      const second = await resolver.applyCorrection(
        T1,
        A,
        null,
        action(first.resolved, { plateHint: null, jobs: [] }),
        { customerContactName: 'Ana' },
      );
      expect(second.resolved).toMatchObject({
        vehiclePlateText: 'AB 123 CD',
        customerContactName: 'Ana',
      });
    });

    it.each([
      ['de un solo carácter', { vehiclePlateText: 'A' }],
      ['solo símbolos', { vehiclePlateText: '--' }],
      ['de más de 20 caracteres', { vehiclePlateText: 'A'.repeat(21) }],
      [
        'vehículo y matrícula a la vez',
        { vehicleId: 'v-1', vehiclePlateText: 'AB12' },
      ],
    ])('matrícula temporal %s → 400', async (_n, p) => {
      const { db, resolver } = build();
      db.vehicles.push(vehicle('v-1', T1, '1234 XYZ'));
      await expect(
        patch(resolver, {}, p, { plateHint: null, jobs: [] }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('contacto temporal: solo sin vehículo; vacío lo borra; se recorta', async () => {
      const { db, resolver } = build();
      db.vehicles.push(vehicle('v-1', T1, '1234 XYZ'));
      const temp = await patch(
        resolver,
        {},
        { customerContactName: ' Ana ', customerContactPhone: '600 111 222' },
        { plateHint: null, jobs: [] },
      );
      // sin matrícula ni vehículo el contacto se conserva (duda de vehículo pendiente)
      expect(temp.resolved).toMatchObject({
        customerContactName: 'Ana',
        customerContactPhone: '600 111 222',
      });
      const cleared = await patch(
        resolver,
        temp.resolved,
        { customerContactName: '' },
        { plateHint: null, jobs: [] },
      );
      expect(cleared.resolved.customerContactName).toBeUndefined();
      expect(cleared.resolved.customerContactPhone).toBe('600 111 222');
      const withVehicle = await patch(
        resolver,
        { ...temp.resolved },
        { vehicleId: 'v-1' },
        { plateHint: null, jobs: [] },
      );
      expect(withVehicle.resolved.customerContactName).toBeUndefined();
      expect(withVehicle.resolved.customerContactPhone).toBeUndefined();
    });

    it('vehicleId de otro taller o inexistente → 400', async () => {
      const { db, resolver } = build();
      db.vehicles.push(vehicle('v-t2', T2, '1234 XYZ'));
      for (const id of ['v-t2', 'v-no'])
        await expect(
          patch(resolver, {}, { vehicleId: id }),
        ).rejects.toBeInstanceOf(BadRequestException);
      db.expectAllScopedTo(T1);
    });

    it('workOrderId o serviceId en crear OT → 400 (campo de otra acción)', async () => {
      const { resolver } = build();
      for (const p of [{ workOrderId: 'wo-1' }, { serviceId: 's-1' }])
        await expect(patch(resolver, {}, p)).rejects.toBeInstanceOf(
          BadRequestException,
        );
    });

    it('quitar todos los trabajos con jobs: [] se conserva en las correcciones siguientes', async () => {
      const { resolver } = build();
      const first = await patch(resolver, {}, { jobs: [] });
      expect(first.resolved).toMatchObject({ services: [], jobsEdited: true });
      const second = await resolver.applyCorrection(
        T1,
        A,
        null,
        action(first.resolved),
        { vehiclePlateText: 'AB12' },
      );
      expect(second.resolved.services).toEqual([]);
    });
  });

  describe('ids de otro taller en MO, material y fichaje', () => {
    const act = (
      type: AssistantActionV1['type'],
      resolved: Record<string, unknown>,
    ): AssistantActionV1 => ({ ...action(resolved), type });

    it.each([
      ['ADD_LABOR', { workOrderId: 'wo-t2' }],
      ['ADD_LABOR', { serviceId: 's-t2' }],
      ['ADD_MATERIAL', { workOrderId: 'wo-t2' }],
      ['ADD_MATERIAL', { serviceId: 's-t2' }],
      ['CLOCK_START', { workOrderId: 'wo-t2' }],
    ] as const)('%s con %j de otro taller → 400', async (type, p) => {
      const { db, resolver } = build();
      db.workOrders.push(wo('wo-1', T1, '1234BCD'), wo('wo-t2', T2, '1234BCD'));
      db.services.push(svc('s-1', 'Embrague'), {
        ...svc('s-t2', 'Ajeno', {}, 'wo-t2'),
        tenantId: T2,
      });
      await expect(
        resolver.applyCorrection(
          T1,
          A,
          null,
          act(type, { workOrderId: 'wo-1' }),
          p as any,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });
});

describe('crear OT temporal y sin trabajos con la matriz de roles', () => {
  const COMPLETION = llmJson({
    plate: '[MATRICULA_1]',
    actions: [{ type: 'CREATE_WORK_ORDER', jobs: [], note: null }],
  });
  const TEXT = 'abre una OT a la 1234 XYZ';
  const actors: [Role, string][] = [
    ['MECHANIC', 'u-m'],
    ['RECEPTIONIST', 'u-r'],
    ['ADMINISTRATION', 'u-ad'],
    ['ADMIN', 'u-a'],
    ['SUPERADMIN', 'u-sa'],
  ];

  it.each(actors.filter(([r]) => !['MECHANIC', 'ADMINISTRATION'].includes(r)))(
    '%s la crea al confirmar, con matrícula temporal y sin services',
    async (role, userId) => {
      const h = buildHarness({ completion: COMPLETION });
      const actor = { userId, role };
      const created = await h.service.create(HT, actor, { text: TEXT });
      expect(created.actions[0].status).toBe('READY');
      expect(created.actions[0].resolved).toMatchObject({
        vehiclePlateText: '1234 XYZ',
        services: [],
      });
      const done = await h.service.confirm(HT, actor, created.id);
      expect(done.status).toBe('APPLIED');
      expect(h.workOrders.create).toHaveBeenCalledTimes(1);
      const [tenant, dto, by, opts] = h.workOrders.create.mock.calls[0];
      expect(tenant).toBe(HT);
      expect(dto.vehiclePlateText).toBe('1234 XYZ');
      expect(dto.vehicleId).toBeUndefined();
      expect(dto.services).toBeUndefined();
      expect(by).toBe(userId);
      expect(opts).toEqual({ serviceTemplateIds: [] });
    },
  );

  it.each(actors.filter(([r]) => ['MECHANIC', 'ADMINISTRATION'].includes(r)))(
    '%s sigue bloqueado (D-093) y no se crea nada',
    async (role, userId) => {
      const h = buildHarness({ completion: COMPLETION });
      const actor = { userId, role };
      const created = await h.service.create(HT, actor, { text: TEXT });
      expect(created.actions[0].status).toBe('BLOCKED');
      await expect(
        h.service.confirm(HT, actor, created.id),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(h.workOrders.create).not.toHaveBeenCalled();
    },
  );

  it('RECEPTIONIST resuelve el vehículo con el servicio del asistente (Prisma del tenant)', async () => {
    const h = buildHarness({
      completion: llmJson({
        plate: '[MATRICULA_1]',
        actions: [{ type: 'CREATE_WORK_ORDER', jobs: [], note: null }],
      }),
    });
    const created = await h.service.create(
      HT,
      { userId: 'u-r', role: 'RECEPTIONIST' },
      { text: 'abre una OT a la 1234 BCD' },
    );
    expect(created.actions[0].resolved).toMatchObject({ vehicleId: 'veh-1' });
    expect(h.db.vehicle.findMany).toHaveBeenCalled();
  });

  it('el PATCH del borrador con un vehículo de otro taller → 400 y no se guarda', async () => {
    const h = buildHarness({ completion: COMPLETION });
    h.db.vehicles.push({
      id: 'veh-t2',
      tenantId: 'tenant-2',
      plate: '8888 ZZZ',
      brand: null,
      model: null,
      customerId: 'c2',
    });
    const actor = { userId: 'u-r', role: 'RECEPTIONIST' as Role };
    const created = await h.service.create(HT, actor, { text: TEXT });
    await expect(
      h.service.update(HT, actor, created.id, {
        revision: created.revision,
        actions: [
          { key: created.actions[0].key, resolved: { vehicleId: 'veh-t2' } },
        ],
      } as any),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(h.db.drafts[0].actions[0].resolved.vehicleId).toBeUndefined();
  });
});

describe('ResolvedPatchDto (campos de crear OT)', () => {
  const ok = async (body: Record<string, unknown>) =>
    (
      await validate(plainToInstance(ResolvedPatchDto, body), {
        whitelist: true,
      })
    ).length === 0;

  it.each([
    [{ vehiclePlateText: 'AB 123 CD' }, true],
    [{ vehiclePlateText: 'A' }, false],
    [{ vehiclePlateText: 'A'.repeat(21) }, false],
    [{ vehiclePlateText: 'AB\n12' }, false],
    [{ customerContactName: 'Ana' }, true],
    [{ customerContactName: '' }, true],
    [{ customerContactName: 'a'.repeat(121) }, false],
    [{ customerContactPhone: '600111222' }, true],
    [{ customerContactPhone: '6'.repeat(31) }, false],
    [{ jobs: [] }, true],
    [{ jobs: [{ name: 'a', estimatedMinutes: 10 }] }, true],
  ])('%j → %s', async (body, expected) => {
    expect(await ok(body)).toBe(expected);
  });
});
