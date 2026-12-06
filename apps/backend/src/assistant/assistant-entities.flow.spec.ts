/**
 * QA de T-0027a (datos extraídos con posición): de punta a punta con el LLM simulado
 * (intérprete → resolutor → borrador → `toResponse`), sin Prisma real (FakeAssistantPrisma, como el
 * resto de los specs de frases). Reloj fijo: jueves 3-dic-2026, 10:00 en Madrid.
 *
 * Lo unitario (localizadores, `locateSpans`, `buildEntities`) está en `lib/*.spec.ts`; aquí:
 * catálogo por acción, dos acciones, contrato de la respuesta, `quote`, `PATCH` por dato
 * (label nuevo + acción aplicada con el dato editado), borradores antiguos y no abiertos.
 */
import { ValidationPipe } from '@nestjs/common';
import { Role } from '@prisma/client';
import { UpdateDraftDto } from './dto/assistant.dto';
import * as entitiesModule from './lib/assistant-entities';
import {
  MECH_JUAN,
  MECH_LUIS,
  T,
  buildHarness,
  llmJson,
} from './testing/harness';

const NOW = new Date('2026-12-03T09:00:00Z');
type Actor = { userId: string; role: Role };
const R: Actor = { userId: 'u-r', role: Role.RECEPTIONIST };
const A: Actor = { userId: 'u-a', role: Role.ADMIN };
const M: Actor = { userId: 'u-m', role: Role.MECHANIC };
const P1 = '[MATRICULA_1]';

beforeAll(() => {
  jest.useFakeTimers({
    now: NOW,
    doNotFake: [
      'nextTick',
      'setImmediate',
      'clearImmediate',
      'setInterval',
      'clearInterval',
      'setTimeout',
      'clearTimeout',
      'queueMicrotask',
      'hrtime',
      'performance',
    ],
  });
});
afterAll(() => jest.useRealTimers());

type H = ReturnType<typeof buildHarness>;
type Entity = {
  id: string;
  kind: string;
  field: string | null;
  start: number | null;
  end: number | null;
  source: 'SAID' | 'INFERRED';
  label: string | null;
  status: string;
  edited: boolean;
};
type Draft = Awaited<ReturnType<H['service']['create']>>;
const entitiesOf = (draft: Draft, index = 0): Entity[] =>
  (draft.actions[index] as unknown as { entities: Entity[] }).entities;
const slice = (text: string, e: Entity) =>
  e.start === null ? null : text.slice(e.start, e.end!);
const find = (list: Entity[], kind: string) =>
  list.find((e) => e.kind === kind);

// ------------------------------------------------------------------ escenario

const JOB = {
  id: 'job-1',
  name: 'Cambio de aceite',
  description: null,
  durationMinutes: 30,
  position: 0,
  requiresBay: false,
  estimateSource: 'HISTORY',
  estimateConfidence: 'high',
};
const SLOT = {
  id: 'slot-1',
  label: 'Cambio de aceite',
  startAt: new Date('2026-12-04T08:00:00Z'), // viernes 09:00 Madrid
  endAt: new Date('2026-12-04T08:30:00Z'),
  durationMinutes: 30,
  mechanicId: MECH_JUAN,
  bayId: null,
  requiresBay: false,
  status: 'PLANNED',
};
const appointment = (id = 'apt-1', extra: Record<string, unknown> = {}) => ({
  id,
  tenantId: T,
  startAt: SLOT.startAt,
  endAt: SLOT.endAt,
  status: 'SCHEDULED',
  title: 'Cambio de aceite',
  vehiclePlateText: null,
  vehicleId: 'veh-1',
  workOrderId: null,
  vehicle: { plate: '1234 BCD' },
  jobs: [{ ...JOB }],
  slots: [{ ...SLOT }],
  ...extra,
});

/** Taller con lo justo para corregir: otra OT, otro trabajo, otro material y una cita. */
function shop(completion?: string): H {
  const h = buildHarness({ appointments: true, completion });
  h.db.workOrders.push({
    id: 'wo-2',
    tenantId: T,
    internalNumber: 'OT-2',
    title: null,
    status: 'IN_PROGRESS',
    createdAt: new Date('2026-12-02T10:00:00Z'),
    vehiclePlateText: null,
    invoicedAt: null,
    vehicleId: 'veh-2',
    vehicle: { plate: '5678FGH' },
  });
  h.db.services.push({
    id: 's-3',
    tenantId: T,
    workOrderId: 'wo-2',
    name: 'Dirección',
    status: 'DRAFT',
    position: 0,
    createdAt: new Date(),
    labors: [],
  });
  h.db.materials.push({
    id: 'm-2',
    tenantId: T,
    name: 'Líquido de frenos',
    nameNormalized: 'liquido de frenos',
    brand: null,
    unit: 'L',
    sku: null,
    ean: null,
    manufacturerRef: null,
    isActive: true,
    inventoryItem: { id: 'inv-m-2' },
  });
  h.db.inventoryItems.push({
    id: 'inv-m-2',
    tenantId: T,
    material: {
      id: 'm-2',
      name: 'Líquido de frenos',
      brand: null,
      unit: 'L',
      sku: null,
      ean: null,
      manufacturerRef: null,
      isActive: true,
    },
  });
  // La línea del seed no trae `isActive`, que sí lee la corrección de material.
  const seeded = h.db.inventoryItems.find((i) => i.id === 'inv-m-1')!;
  seeded.material = {
    id: 'm-1',
    name: 'Aceite Castrol 5W30',
    brand: null,
    unit: 'L',
    sku: null,
    ean: null,
    manufacturerRef: null,
    isActive: true,
  };
  h.db.appointments.push(appointment());
  return h;
}

/** Segundo trabajo en la OT 1: con él, fichar o cargar material pregunta a cuál (duda). */
const addFrenos = (h: H) =>
  h.db.services.push({
    id: 's-2',
    tenantId: T,
    workOrderId: 'wo-1',
    name: 'Frenos',
    status: 'DRAFT',
    position: 1,
    createdAt: new Date(),
    labors: [],
  });

const patch = (
  h: H,
  draft: { id: string; revision: number },
  resolved: Record<string, unknown>,
  actor = R,
  key = 'a1',
) =>
  h.service.update(T, actor, draft.id, {
    revision: draft.revision,
    actions: [{ key, resolved }],
  } as never);

const labor = (extra: Record<string, unknown> = {}) => ({
  type: 'ADD_LABOR',
  jobHint: 'embrague',
  minutes: 30,
  note: null,
  ...extra,
});
const material = (extra: Record<string, unknown> = {}) => ({
  type: 'ADD_MATERIAL',
  query: 'aceite',
  quantity: 2,
  unit: 'L',
  jobHint: null,
  ...extra,
});
const when = (
  mode: string,
  day: Record<string, unknown> | null,
  time: string | null,
  partOfDay = 'ANY',
) => ({ mode, day, time, partOfDay });
const createAppt = (extra: Record<string, unknown> = {}) => ({
  type: 'CREATE_APPOINTMENT',
  jobs: [{ name: 'cambio de aceite', minutes: 30 }],
  when: when('EXACT', { kind: 'WEEKDAY', weekday: 1 }, '09:00', 'AM'),
  contact: null,
  mechanicHint: null,
  note: null,
  ...extra,
});
const existing = (type: string, extra: Record<string, unknown> = {}) => ({
  type,
  target: null,
  ...extra,
});
const MONDAY_9 = when('EXACT', { kind: 'WEEKDAY', weekday: 1 }, '09:00');

// ------------------------------------------------------------------ catálogo

interface CatalogCase {
  name: string;
  text: string;
  llm: Record<string, unknown> | null;
  actor: Actor;
  type: string;
  /** Datos dichos, en orden de posición: `kind|campo|trozo de la frase`. */
  said: string[];
  /** Datos deducidos (sin posición): `kind|campo`, sin orden. */
  inferred: string[];
  /** Cualquier tipo de dato que NO debe salir. */
  absent?: string[];
  prepare?: (h: H) => void;
}

const CATALOG: CatalogCase[] = [
  {
    name: 'CLOCK_START',
    text: 'empieza fichaje en la 1234 BCD',
    llm: null,
    actor: M,
    type: 'CLOCK_START',
    said: ['PLATE|workOrderId|1234 BCD'],
    inferred: ['JOB|workOrderServiceId'],
    absent: ['NOTE'],
  },
  {
    name: 'CLOCK_STOP',
    text: 'para fichaje',
    llm: null,
    actor: M,
    type: 'CLOCK_STOP',
    said: [],
    inferred: ['WORK_ORDER|null'],
    absent: ['NOTE', 'PLATE'],
    prepare: (h) =>
      h.db.timeEntries.push({
        id: 'te-1',
        tenantId: T,
        userId: M.userId,
        finishedAt: null,
        startedAt: new Date('2026-12-03T08:00:00Z'),
        workOrderId: 'wo-1',
        workOrder: {
          internalNumber: 'OT-1',
          vehiclePlateText: null,
          vehicle: { plate: '1234 BCD' },
        },
      }),
  },
  {
    name: 'ADD_LABOR',
    text: 'media hora de embrague a la 1234 BCD con nota revisar juego',
    llm: {
      plate: P1,
      actions: [
        labor({ note: 'revisar juego', quotes: { note: 'revisar juego' } }),
      ],
    },
    actor: A,
    type: 'ADD_LABOR',
    said: [
      'DURATION|minutes|media hora',
      'JOB|serviceId|embrague',
      'PLATE|workOrderId|1234 BCD',
      'NOTE|note|revisar juego',
    ],
    inferred: [],
  },
  {
    name: 'ADD_MATERIAL',
    text: 'dos litros de aceite en la 1234 BCD',
    llm: { plate: P1, actions: [material()] },
    actor: A,
    type: 'ADD_MATERIAL',
    said: [
      'QUANTITY|quantity|dos litros',
      'MATERIAL|inventoryItemId|aceite',
      'PLATE|workOrderId|1234 BCD',
    ],
    inferred: ['JOB|serviceId'],
  },
  {
    name: 'CREATE_WORK_ORDER',
    text: 'abre una OT al vehículo 7777 AA, a nombre de Luis García, teléfono 600 123 456, cambio de aceite',
    llm: {
      plate: P1,
      actions: [
        {
          type: 'CREATE_WORK_ORDER',
          jobs: [{ name: 'cambio de aceite', minutes: 30 }],
          contact: { name: '[NOMBRE_1]', phone: '[TELEFONO_1]' },
          note: null,
        },
      ],
    },
    actor: A,
    type: 'CREATE_WORK_ORDER',
    said: [
      'PLATE|vehiclePlateText|7777 AA',
      'PERSON|customerContactName|Luis García',
      'PHONE|customerContactPhone|600 123 456',
      'JOB|jobs|cambio de aceite',
    ],
    inferred: [],
  },
  {
    name: 'CREATE_APPOINTMENT',
    text: 'cita para la 1234 BCD el lunes a las 9 de la mañana, cambio de aceite media hora, que lo haga Luis, nota traer llaves',
    llm: {
      plate: P1,
      actions: [
        createAppt({
          jobs: [
            {
              name: 'cambio de aceite',
              minutes: 30,
              quote: 'cambio de aceite',
            },
          ],
          mechanicHint: 'Luis',
          note: 'traer llaves',
          quotes: { note: 'traer llaves' },
        }),
      ],
    },
    actor: R,
    type: 'CREATE_APPOINTMENT',
    said: [
      'PLATE|vehicleId|1234 BCD',
      'DAY|slotId|lunes',
      'TIME|slotId|a las 9 de la mañana',
      'JOB|jobs|cambio de aceite',
      'DURATION|jobs|media hora',
      'MECHANIC|mechanicId|Luis',
      'NOTE|notes|traer llaves',
    ],
    inferred: [],
  },
  {
    name: 'RESCHEDULE_APPOINTMENT',
    text: 'mueve la cita de la 1234 BCD al lunes a las 9',
    llm: {
      plate: P1,
      actions: [
        existing('RESCHEDULE_APPOINTMENT', {
          when: MONDAY_9,
          mechanicHint: null,
        }),
      ],
    },
    actor: R,
    type: 'RESCHEDULE_APPOINTMENT',
    said: [
      'APPOINTMENT|appointmentId|1234 BCD',
      'DAY|slotId|lunes',
      'TIME|slotId|a las 9',
    ],
    inferred: [],
  },
  {
    name: 'SET_APPOINTMENT_STATUS',
    text: 'anula la cita de la 1234 BCD',
    llm: {
      plate: P1,
      actions: [existing('SET_APPOINTMENT_STATUS', { status: 'CANCELLED' })],
    },
    actor: R,
    type: 'SET_APPOINTMENT_STATUS',
    said: ['STATUS|newStatus|anula', 'APPOINTMENT|appointmentId|1234 BCD'],
    inferred: [],
  },
  {
    name: 'ADD_APPOINTMENT_JOBS',
    text: 'a la cita de la 1234 BCD añade revisar frenos, 45 minutos',
    llm: {
      plate: P1,
      actions: [
        existing('ADD_APPOINTMENT_JOBS', {
          jobs: [{ name: 'revisar frenos', minutes: 45 }],
        }),
      ],
    },
    actor: R,
    type: 'ADD_APPOINTMENT_JOBS',
    said: [
      'APPOINTMENT|appointmentId|1234 BCD',
      'JOB|jobs|revisar frenos',
      'DURATION|jobs|45 minutos',
    ],
    inferred: [],
  },
  {
    name: 'ASSIGN_APPOINTMENT_MECHANIC',
    text: 'asigna a Luis la cita de la 1234 BCD',
    llm: {
      plate: P1,
      actions: [
        existing('ASSIGN_APPOINTMENT_MECHANIC', { mechanicHint: 'Luis' }),
      ],
    },
    actor: R,
    type: 'ASSIGN_APPOINTMENT_MECHANIC',
    said: ['MECHANIC|mechanicId|Luis', 'APPOINTMENT|appointmentId|1234 BCD'],
    inferred: [],
  },
];

describe('Catálogo de datos por tipo de acción (LLM simulado, de punta a punta)', () => {
  it('cubre los diez tipos de acción', () => {
    expect(new Set(CATALOG.map((c) => c.type)).size).toBe(10);
  });

  it.each(CATALOG.map((c) => [c.name, c] as const))('%s', async (_n, c) => {
    const h = shop(c.llm ? llmJson(c.llm) : undefined);
    c.prepare?.(h);
    const draft = await h.service.create(T, c.actor, { text: c.text });
    expect(draft.actions).toHaveLength(1);
    expect(draft.actions[0].type).toBe(c.type);
    expect(draft.actions[0].status).toBe('READY');
    const list = entitiesOf(draft);

    const said = list.filter((e) => e.source === 'SAID');
    expect(said.map((e) => `${e.kind}|${e.field}|${slice(c.text, e)}`)).toEqual(
      c.said,
    );
    const inferred = list.filter((e) => e.source === 'INFERRED');
    expect(inferred.map((e) => `${e.kind}|${e.field}`).sort()).toEqual(
      [...c.inferred].sort(),
    );
    for (const kind of c.absent ?? [])
      expect(list.map((e) => e.kind)).not.toContain(kind);
    // Lo dicho nunca lleva `null` en la posición; lo deducido nunca la lleva.
    for (const e of said) {
      expect(e.start).toEqual(expect.any(Number));
      expect(e.end).toBeGreaterThan(e.start!);
    }
    for (const e of inferred) expect([e.start, e.end]).toEqual([null, null]);
    for (const e of list) expect(e.id.startsWith('a1.')).toBe(true);
  });

  it('un número suelto que no se asigna a ningún campo no se inventa como dato', async () => {
    const text = 'media hora de embrague a la 1234 BCD y el 77';
    const h = shop(llmJson({ plate: P1, actions: [labor()] }));
    const draft = await h.service.create(T, A, { text });
    const list = entitiesOf(draft);
    for (const e of list) expect(slice(text, e) ?? '').not.toContain('77');
  });

  it('la tarifa deducida sale INFERRED al editarla (RATE → rateSnapshot) y el minuto por defecto no se dice', async () => {
    const text = 'embrague a la 1234 BCD';
    const h = shop(llmJson({ plate: P1, actions: [labor({ minutes: null })] }));
    const draft = await h.service.create(T, A, { text });
    const duration = find(entitiesOf(draft), 'DURATION');
    expect(duration).toMatchObject({ source: 'INFERRED', start: null });
  });
});

describe('Frase con dos acciones (MO y material, D-098)', () => {
  const text = 'media hora de embrague y dos litros de aceite a la 1234 BCD';
  const llm = {
    plate: P1,
    actions: [labor(), material()],
  };

  it('cada acción lleva los suyos y la matrícula sale en las dos', async () => {
    const h = shop(llmJson(llm));
    const draft = await h.service.create(T, A, { text });
    expect(draft.actions.map((a) => a.type)).toEqual([
      'ADD_LABOR',
      'ADD_MATERIAL',
    ]);
    const [first, second] = [entitiesOf(draft, 0), entitiesOf(draft, 1)];
    const said = (list: Entity[]) =>
      list
        .filter((e) => e.source === 'SAID')
        .map((e) => `${e.kind}|${slice(text, e)}`);
    expect(said(first)).toEqual([
      'DURATION|media hora',
      'JOB|embrague',
      'PLATE|1234 BCD',
    ]);
    expect(said(second)).toEqual([
      'QUANTITY|dos litros',
      'MATERIAL|aceite',
      'PLATE|1234 BCD',
    ]);
    // La mano de obra no se queda con la cantidad del material ni al revés.
    expect(first.map((e) => e.kind)).not.toContain('QUANTITY');
    expect(second.map((e) => e.kind)).not.toContain('DURATION');
    expect(first.every((e) => e.id.startsWith('a1.'))).toBe(true);
    expect(second.every((e) => e.id.startsWith('a2.'))).toBe(true);
    // Un mismo trozo, la misma posición, en las dos.
    expect(find(first, 'PLATE')!.start).toBe(find(second, 'PLATE')!.start);
  });

  it('editar un dato de una acción no cambia las entities de la otra', async () => {
    const h = shop(llmJson(llm));
    const draft = await h.service.create(T, A, { text });
    const before = entitiesOf(draft, 1);
    const edited = await patch(h, draft, { minutes: 45 }, A, 'a1');
    expect(find(entitiesOf(edited, 0), 'DURATION')).toMatchObject({
      label: '45 min',
      edited: true,
    });
    expect(entitiesOf(edited, 1)).toEqual(before);
  });
});

// ------------------------------------------------------------------ contrato

describe('Contrato de la respuesta', () => {
  const rich = {
    text: 'cita para la 1234 BCD el lunes a las 9 de la mañana, cambio de aceite media hora, que lo haga Luis, nota traer llaves',
    llm: CATALOG.find((c) => c.name === 'CREATE_APPOINTMENT')!.llm!,
  };

  const check = (draft: Draft) => {
    for (const action of draft.actions) {
      expect(action).not.toHaveProperty('spans');
      expect(action).not.toHaveProperty('patched');
      const list = (action as unknown as { entities: Entity[] }).entities;
      expect(list.length).toBeLessThanOrEqual(20);
      const ids = list.map((e) => e.id);
      expect(new Set(ids).size).toBe(ids.length);
      const placed = list.filter((e) => e.start !== null);
      // Ordenadas por posición, lo deducido al final, sin solapes.
      expect(list.slice(0, placed.length)).toEqual(placed);
      for (let i = 1; i < placed.length; i++)
        expect(placed[i].start!).toBeGreaterThanOrEqual(placed[i - 1].end!);
      for (const e of list) {
        expect(e.source === 'SAID').toBe(e.start !== null);
        expect(e.start === null).toBe(e.end === null);
        if (e.start !== null) {
          expect(e.start).toBeGreaterThanOrEqual(0);
          expect(e.end).toBeLessThanOrEqual(draft.transcript.length);
        }
        expect(['OK', 'DOUBT', 'WARNING']).toContain(e.status);
        expect(typeof e.edited).toBe('boolean');
      }
    }
  };

  it('create, get, list, update y redictate: entities siempre, spans y patched nunca', async () => {
    const h = shop(llmJson(rich.llm));
    const created = await h.service.create(T, R, { text: rich.text });
    check(created);
    check(await h.service.get(T, R, created.id));
    const listed = await h.service.list(T, R, { scope: 'mine' } as never);
    for (const item of listed.items) check(item as unknown as Draft);
    expect(listed.items.length).toBeGreaterThan(0);
    const patched = await patch(h, created, { notes: 'otra nota' });
    check(patched);
    const again = await h.service.redictate(T, R, patched.id, {
      revision: patched.revision,
      text: rich.text,
    } as never);
    check(again);
    // Lo que se guarda sí lleva las posiciones, pero solo números.
    const stored = h.db.drafts[0].actions[0];
    expect(Object.values(stored.spans).every((s) => Array.isArray(s))).toBe(
      true,
    );
  });

  it('nada del texto de un quote ni su clave se guarda en el borrador', async () => {
    const text =
      'cita el lunes a las 9 de la mañana para la 1234 BCD, lubricación de motor media hora';
    const h = shop(
      llmJson({
        plate: P1,
        actions: [
          createAppt({
            jobs: [
              {
                name: 'Cambio de aceite',
                minutes: 30,
                quote: 'lubricación de motor',
              },
            ],
            quotes: { note: 'frase literal del quote' },
          }),
        ],
      }),
    );
    const draft = await h.service.create(T, R, { text });
    expect(slice(text, find(entitiesOf(draft), 'JOB')!)).toBe(
      'lubricación de motor',
    );
    const stored = JSON.stringify(h.db.drafts[0].actions);
    expect(stored).not.toMatch(/quote/i);
    expect(stored).not.toContain('frase literal');
  });

  it('el quote no vuelve al LLM en las pistas de «volver a hablar»', async () => {
    const text =
      'cita el lunes a las 9 de la mañana para la 1234 BCD, lubricación de motor media hora';
    const h = shop(
      llmJson({
        plate: P1,
        actions: [
          createAppt({
            jobs: [
              {
                name: 'Cambio de aceite',
                minutes: 30,
                quote: 'lubricación de motor',
              },
            ],
          }),
        ],
      }),
    );
    const draft = await h.service.create(T, R, { text });
    await h.service.redictate(T, R, draft.id, {
      revision: draft.revision,
      text,
    } as never);
    const second = h.completeJson.mock.calls[1][0] as {
      system: string;
      user: string;
    };
    const prompt = `${second.system}\n${second.user}`;
    const hints = prompt.slice(
      prompt.indexOf('Borrador actual'),
      prompt.indexOf('Texto del usuario'),
    );
    // Las pistas llevan el nombre del trabajo del LLM, no su cita ni claves nuevas.
    expect(hints).toContain('Cambio de aceite');
    expect(hints).not.toContain('lubricación');
    expect(hints).not.toMatch(/quote/i);
  });

  it('el DTO del PATCH descarta entities, spans y patched (whitelist del ValidationPipe)', async () => {
    const pipe = new ValidationPipe({ transform: true, whitelist: true });
    const body = {
      revision: 0,
      entities: [{ id: 'a1.plate', start: 0, end: 3 }],
      spans: { plate: [0, 3] },
      actions: [
        {
          key: 'a1',
          resolved: { minutes: 45, entities: [], spans: { plate: [0, 1] } },
          entities: [],
          spans: { plate: [0, 1] },
          patched: ['workOrderId'],
        },
      ],
    };
    const out = (await pipe.transform(body, {
      type: 'body',
      metatype: UpdateDraftDto,
    })) as unknown as Record<string, any>;
    expect(out).not.toHaveProperty('entities');
    expect(out).not.toHaveProperty('spans');
    expect(out.actions[0]).not.toHaveProperty('entities');
    expect(out.actions[0]).not.toHaveProperty('spans');
    expect(out.actions[0]).not.toHaveProperty('patched');
    expect(out.actions[0].resolved).toEqual({ minutes: 45 });
  });

  it('un cliente que cuela spans en el PATCH (saltándose el DTO) no mueve las posiciones', async () => {
    const h = shop(llmJson(rich.llm));
    const created = await h.service.create(T, R, { text: rich.text });
    const before = JSON.stringify(h.db.drafts[0].actions[0].spans);
    await h.service.update(T, R, created.id, {
      revision: created.revision,
      actions: [
        {
          key: 'a1',
          resolved: { notes: 'x' },
          spans: { plate: [0, 2] },
          entities: [{ id: 'a1.plate', start: 0, end: 2 }],
        },
      ],
    } as never);
    expect(JSON.stringify(h.db.drafts[0].actions[0].spans)).toBe(before);
  });
});

// ------------------------------------------------------------------ quote

describe('quote del LLM (D-225)', () => {
  const run = async (text: string, jobs: Record<string, unknown>[]) => {
    const h = shop(
      llmJson({
        plate: P1,
        actions: [
          {
            type: 'CREATE_WORK_ORDER',
            jobs,
            contact: null,
            note: null,
          },
        ],
      }),
    );
    const draft = await h.service.create(T, A, { text });
    return {
      h,
      draft,
      jobs: entitiesOf(draft).filter((e) => e.kind === 'JOB'),
    };
  };

  it('encontrado con tildes y mayúsculas distintas: posición en la frase original', async () => {
    const text =
      'Abre OT a la 1234 BCD: REVISIÓN  del Sistema de Frenos, urgente';
    const { jobs } = await run(text, [
      {
        name: 'Inspección del circuito',
        minutes: 30,
        quote: 'revision del sistema de frenos',
      },
    ]);
    expect(jobs).toHaveLength(1);
    expect(jobs[0].source).toBe('SAID');
    expect(slice(text, jobs[0])).toBe('REVISIÓN  del Sistema de Frenos');
  });

  it('no encontrado: INFERRED y sin posición', async () => {
    const { jobs } = await run('abre OT a la 1234 BCD, algo de frenos', [
      { name: 'Embrague', minutes: 30, quote: 'cambiar el embrague' },
    ]);
    expect(jobs[0]).toMatchObject({
      source: 'INFERRED',
      start: null,
      end: null,
    });
  });

  it('duplicado: la primera aparición no usada', async () => {
    const text = 'abre OT a la 1234 BCD, frenos delanteros y frenos traseros';
    const { jobs } = await run(text, [
      { name: 'Revisión delantera', minutes: 30, quote: 'frenos' },
      { name: 'Revisión trasera', minutes: 30, quote: 'frenos' },
    ]);
    expect(jobs.map((j) => [j.start, slice(text, j)])).toEqual([
      [text.indexOf('frenos'), 'frenos'],
      [text.lastIndexOf('frenos'), 'frenos'],
    ]);
  });

  it('tres trabajos con el mismo quote y solo dos apariciones: el tercero queda INFERRED', async () => {
    const text = 'abre OT a la 1234 BCD, frenos delanteros y frenos traseros';
    const { jobs } = await run(text, [
      { name: 'Uno', minutes: 30, quote: 'frenos' },
      { name: 'Dos', minutes: 30, quote: 'frenos' },
      { name: 'Tres', minutes: 30, quote: 'frenos' },
    ]);
    expect(jobs.map((j) => j.source)).toEqual(['SAID', 'SAID', 'INFERRED']);
  });

  it.each([
    ['con un marcador', 'cambio [MATRICULA_1]'],
    ['con HTML', '<script>alert(1)</script> cambio de aceite'],
    ['enorme', 'cambio de aceite '.repeat(200)],
    ['con un teléfono', 'cambio de aceite 600 123 456'],
    ['con una matrícula', 'cambio de aceite 1234 BCD'],
  ])(
    'malicioso (%s): se ignora, el trabajo se conserva y queda INFERRED',
    async (_n, quote) => {
      const text =
        'abre OT a la 1234 BCD, cambio de aceite 600 123 456 cambio de aceite';
      const { draft, jobs } = await run(text, [
        { name: 'Cambio de lubricante', minutes: 30, quote },
      ]);
      expect(draft.actions[0].status).toBe('READY');
      expect(jobs).toHaveLength(1);
      expect(jobs[0]).toMatchObject({
        source: 'INFERRED',
        label: 'Cambio de lubricante',
      });
    },
  );

  it('un quote no puede señalar la matrícula ni el teléfono de la frase', async () => {
    const text =
      'abre OT al vehículo 7777 AA, teléfono 600 123 456, revisión general';
    const { draft } = await run(text, [
      { name: 'Inspección', minutes: 30, quote: '7777 AA' },
    ]);
    const list = entitiesOf(draft);
    const job = find(list, 'JOB')!;
    expect(job.source).toBe('INFERRED');
    expect(slice(text, find(list, 'PLATE')!)).toBe('7777 AA');
  });
});

// ------------------------------------------------------------------ PATCH por dato

describe('PATCH por tipo de dato: label nuevo, edited, posición conservada y acción aplicada con lo editado', () => {
  const POSITION_KEPT = (before: Entity | undefined, after: Entity) => {
    expect(before).toBeDefined();
    expect([after.start, after.end]).toEqual([before!.start, before!.end]);
    expect(after.source).toBe(before!.source);
    expect(after.edited).toBe(true);
    expect(after.label).not.toBe(before!.label);
  };

  describe('mano de obra', () => {
    const text = 'media hora de embrague a la 1234 BCD con nota revisar juego';
    const llm = llmJson({
      plate: P1,
      actions: [
        labor({ note: 'revisar juego', quotes: { note: 'revisar juego' } }),
      ],
    });

    it('minutos', async () => {
      const h = shop(llm);
      const draft = await h.service.create(T, A, { text });
      const before = find(entitiesOf(draft), 'DURATION');
      const edited = await patch(h, draft, { minutes: 45 }, A);
      const after = find(entitiesOf(edited), 'DURATION')!;
      POSITION_KEPT(before, after);
      expect(after.label).toBe('45 min');
      await h.service.confirm(T, A, edited.id);
      expect(h.workOrderServices.createLabor).toHaveBeenCalledWith(
        T,
        'wo-1',
        's-1',
        expect.objectContaining({ billedMinutes: 45 }),
      );
    });

    it('trabajo (serviceId)', async () => {
      const h = shop(llm);
      addFrenos(h);
      const draft = await h.service.create(T, A, { text });
      const before = find(entitiesOf(draft), 'JOB');
      const edited = await patch(h, draft, { serviceId: 's-2' }, A);
      const after = find(entitiesOf(edited), 'JOB')!;
      POSITION_KEPT(before, after);
      expect(after.label).toBe('Frenos');
      await h.service.confirm(T, A, edited.id);
      expect(h.workOrderServices.createLabor.mock.calls[0][2]).toBe('s-2');
    });

    it('nota', async () => {
      const h = shop(llm);
      const draft = await h.service.create(T, A, { text });
      const before = find(entitiesOf(draft), 'NOTE');
      const edited = await patch(h, draft, { note: 'cambiar disco' }, A);
      const after = find(entitiesOf(edited), 'NOTE')!;
      POSITION_KEPT(before, after);
      expect(after.label).toBe('cambiar disco');
      await h.service.confirm(T, A, edited.id);
      expect(
        JSON.stringify(h.workOrderServices.createLabor.mock.calls[0]),
      ).toContain('cambiar disco');
    });

    it('tarifa', async () => {
      const h = shop(llm);
      const draft = await h.service.create(T, A, { text });
      const edited = await patch(h, draft, { rateSnapshot: '55.00' }, A);
      const rate = find(entitiesOf(edited), 'RATE')!;
      expect(rate).toMatchObject({
        field: 'rateSnapshot',
        source: 'INFERRED',
        edited: true,
        start: null,
      });
      expect(rate.label).toContain('55');
      await h.service.confirm(T, A, edited.id);
      expect(
        JSON.stringify(h.workOrderServices.createLabor.mock.calls[0]),
      ).toContain('55');
    });

    it('OT: cambia la matrícula señalada y la acción va a la otra OT', async () => {
      const h = shop(
        llmJson({ plate: P1, actions: [labor({ jobHint: 'dirección' })] }),
      );
      const draft = await h.service.create(T, A, { text });
      const before = find(entitiesOf(draft), 'PLATE');
      const edited = await patch(h, draft, { workOrderId: 'wo-2' }, A);
      const after = find(entitiesOf(edited), 'PLATE')!;
      POSITION_KEPT(before, after);
      expect(after.label).toContain('OT-2');
      await h.service.confirm(T, A, edited.id);
      expect(h.workOrderServices.createLabor.mock.calls[0][1]).toBe('wo-2');
    });
  });

  describe('material', () => {
    const text = 'dos litros de aceite en la 1234 BCD';
    const llm = llmJson({ plate: P1, actions: [material()] });

    it('cantidad', async () => {
      const h = shop(llm);
      const draft = await h.service.create(T, A, { text });
      const before = find(entitiesOf(draft), 'QUANTITY');
      const edited = await patch(h, draft, { quantity: 3 }, A);
      const after = find(entitiesOf(edited), 'QUANTITY')!;
      POSITION_KEPT(before, after);
      expect(after.label).toBe('3 L');
      await h.service.confirm(T, A, edited.id);
      expect(JSON.stringify(h.workOrderParts.create.mock.calls[0])).toMatch(
        /"quantity":3\b|"quantity":"3"/,
      );
    });

    it('material (inventoryItemId)', async () => {
      const h = shop(llm);
      const draft = await h.service.create(T, A, { text });
      const before = find(entitiesOf(draft), 'MATERIAL');
      const edited = await patch(h, draft, { inventoryItemId: 'inv-m-2' }, A);
      const after = find(entitiesOf(edited), 'MATERIAL')!;
      POSITION_KEPT(before, after);
      expect(after.label).toBe('Líquido de frenos');
      await h.service.confirm(T, A, edited.id);
      expect(JSON.stringify(h.workOrderParts.create.mock.calls[0])).toContain(
        'inv-m-2',
      );
    });

    it('trabajo al que se carga (serviceId, deducido) pasa a editado', async () => {
      const h = shop(llm);
      const draft = await h.service.create(T, A, { text });
      addFrenos(h);
      const edited = await patch(h, draft, { serviceId: 's-2' }, A);
      expect(find(entitiesOf(edited), 'JOB')).toMatchObject({
        label: 'Frenos',
        edited: true,
      });
    });
  });

  describe('fichaje', () => {
    it('OT del fichaje (matrícula señalada): label nuevo y el fichaje arranca en la otra OT', async () => {
      const h = shop();
      const text = 'empieza fichaje en la 1234 BCD';
      const draft = await h.service.create(T, M, { text });
      const before = find(entitiesOf(draft), 'PLATE');
      const edited = await patch(h, draft, { workOrderId: 'wo-2' }, M);
      const after = find(entitiesOf(edited), 'PLATE')!;
      POSITION_KEPT(before, after);
      await h.service.confirm(T, M, edited.id);
      expect(JSON.stringify(h.timeEntries.startOwn.mock.calls[0])).toContain(
        'wo-2',
      );
    });

    it('nota del fichaje (notes): sale como NOTE editada y se aplica', async () => {
      const h = shop();
      const draft = await h.service.create(T, M, {
        text: 'empieza fichaje en la 1234 BCD',
      });
      const edited = await patch(h, draft, { notes: 'revisar frenos' }, M);
      expect(find(entitiesOf(edited), 'NOTE')).toMatchObject({
        field: 'notes',
        label: 'revisar frenos',
        edited: true,
        source: 'INFERRED',
      });
      await h.service.confirm(T, M, edited.id);
      expect(JSON.stringify(h.timeEntries.startOwn.mock.calls[0])).toContain(
        'revisar frenos',
      );
    });
  });

  describe('crear OT', () => {
    const text =
      'abre una OT al vehículo 7777 AA, a nombre de Luis García, teléfono 600 123 456, cambio de aceite';
    const llm = llmJson({
      plate: P1,
      actions: [
        {
          type: 'CREATE_WORK_ORDER',
          jobs: [{ name: 'cambio de aceite', minutes: 30 }],
          contact: { name: '[NOMBRE_1]', phone: '[TELEFONO_1]' },
          note: null,
        },
      ],
    });

    it.each([
      ['PLATE', { vehiclePlateText: '8888 BB' }, '8888 BB'],
      ['PERSON', { customerContactName: 'Ana Ruiz' }, 'Ana Ruiz'],
      ['PHONE', { customerContactPhone: '611 222 333' }, '611 222 333'],
      ['JOB', { jobs: [{ name: 'frenos', estimatedMinutes: 90 }] }, 'frenos'],
    ])('%s', async (kind, resolved, label) => {
      const h = shop(llm);
      const draft = await h.service.create(T, A, { text });
      const before = find(entitiesOf(draft), kind);
      const edited = await patch(h, draft, resolved, A);
      const after = find(entitiesOf(edited), kind)!;
      POSITION_KEPT(before, after);
      expect(after.label).toBe(label);
      await h.service.confirm(T, A, edited.id);
      expect(JSON.stringify(h.workOrders.create.mock.calls[0])).toContain(
        label,
      );
    });

    it('vehículo del taller (vehicleId): la matrícula pasa a su etiqueta', async () => {
      const h = shop(llm);
      const draft = await h.service.create(T, A, { text });
      const edited = await patch(h, draft, { vehicleId: 'veh-2' }, A);
      const plate = find(entitiesOf(edited), 'PLATE')!;
      expect(plate).toMatchObject({
        field: 'vehicleId',
        edited: true,
        start: find(entitiesOf(draft), 'PLATE')!.start,
      });
      expect(plate.label).toContain('5678');
      await h.service.confirm(T, A, edited.id);
      expect(JSON.stringify(h.workOrders.create.mock.calls[0])).toContain(
        'veh-2',
      );
    });
  });

  describe('crear cita', () => {
    const text =
      'cita para la 1234 BCD el lunes a las 9 de la mañana, cambio de aceite media hora, que lo haga Luis';
    const llm = llmJson({
      plate: P1,
      actions: [createAppt({ mechanicHint: 'Luis' })],
    });
    const created = async () => {
      const h = shop(llm);
      const draft = await h.service.create(T, R, { text });
      return { h, draft };
    };

    it('día y hora (otra hora: startAt): DAY y TIME con etiqueta nueva y misma posición', async () => {
      const { h, draft } = await created();
      const day = find(entitiesOf(draft), 'DAY');
      const time = find(entitiesOf(draft), 'TIME');
      const edited = await patch(h, draft, {
        startAt: '2026-12-08T10:30:00.000Z', // martes 11:30 Madrid
      });
      const [d, t] = [
        find(entitiesOf(edited), 'DAY')!,
        find(entitiesOf(edited), 'TIME')!,
      ];
      POSITION_KEPT(day, d);
      POSITION_KEPT(time, t);
      expect(d.label).toMatch(/martes/i);
      expect(t.label).toContain('11:30');
      await h.service.confirm(T, R, edited.id);
      expect(JSON.stringify(h.appointments!.create.mock.calls[0])).toContain(
        '2026-12-08T10:30:00.000Z',
      );
    });

    it('mecánico', async () => {
      const { h, draft } = await created();
      const before = find(entitiesOf(draft), 'MECHANIC');
      expect(before!.label).toBe('Luis Gómez');
      const edited = await patch(h, draft, { mechanicId: MECH_JUAN });
      const after = find(entitiesOf(edited), 'MECHANIC')!;
      POSITION_KEPT(before, after);
      expect(after.label).toBe('Juan Pérez');
      await h.service.confirm(T, R, edited.id);
      expect(JSON.stringify(h.appointments!.create.mock.calls[0])).toContain(
        MECH_JUAN,
      );
    });

    it('trabajos (nombre y minutos)', async () => {
      const { h, draft } = await created();
      const job = find(entitiesOf(draft), 'JOB');
      const duration = find(entitiesOf(draft), 'DURATION');
      const edited = await patch(h, draft, {
        jobs: [{ name: 'revisión de frenos', estimatedMinutes: 45 }],
      });
      const [j, d] = [
        find(entitiesOf(edited), 'JOB')!,
        find(entitiesOf(edited), 'DURATION')!,
      ];
      POSITION_KEPT(job, j);
      POSITION_KEPT(duration, d);
      expect(j.label).toBe('revisión de frenos');
      expect(d.label).toBe('45 min');
      await h.service.confirm(T, R, edited.id);
      expect(JSON.stringify(h.appointments!.create.mock.calls[0])).toContain(
        '45',
      );
    });

    it('un cambio que invalida otro dato (mecánico y hueco) lo refleja el status sin trabajo extra', async () => {
      const { h, draft } = await created();
      h.capacity!.checkPlacements.mockImplementation(
        async (_t: string, items: any[]) => ({
          items: items.map((i) => ({
            key: i.key,
            startAt: i.startAt,
            endAt: new Date(i.startAt.getTime() + i.durationMinutes * 60_000),
            conflicts: [
              {
                code: 'MECHANIC_BUSY',
                message: 'Juan ya tiene OT-4 a esa hora.',
              },
            ],
          })),
        }),
      );
      const edited = await patch(h, draft, { mechanicId: MECH_JUAN });
      expect(edited.actions[0].warnings).toEqual([
        'Juan ya tiene OT-4 a esa hora.',
      ]);
      // El aviso del hueco marca el día y la hora, no la matrícula ni el trabajo.
      const status = (kind: string) => find(entitiesOf(edited), kind)!.status;
      expect([status('DAY'), status('TIME')]).toContain('WARNING');
      expect(status('PLATE')).toBe('OK');
      expect(status('JOB')).toBe('OK');
    });
  });

  describe('citas existentes', () => {
    it('cita elegida (appointmentId): APPOINTMENT con etiqueta nueva y se aplica sobre ella', async () => {
      const h = shop(
        llmJson({
          plate: P1,
          actions: [
            existing('SET_APPOINTMENT_STATUS', { status: 'CANCELLED' }),
          ],
        }),
      );
      // Dos citas de la misma matrícula: el asistente pregunta cuál.
      h.db.appointments.push(
        appointment('apt-2', {
          startAt: new Date('2026-12-07T08:00:00Z'),
          endAt: new Date('2026-12-07T08:30:00Z'),
          slots: [
            {
              ...SLOT,
              id: 'slot-2',
              startAt: new Date('2026-12-07T08:00:00Z'),
              endAt: new Date('2026-12-07T08:30:00Z'),
            },
          ],
        }),
      );
      const text = 'anula la cita de la 1234 BCD';
      const draft = await h.service.create(T, R, { text });
      const before = find(entitiesOf(draft), 'APPOINTMENT')!;
      expect(draft.actions[0].status).toBe('NEEDS_INPUT');
      expect(before).toMatchObject({ status: 'DOUBT', label: null });
      const edited = await patch(h, draft, { appointmentId: 'apt-2' });
      const after = find(entitiesOf(edited), 'APPOINTMENT')!;
      expect([after.start, after.end]).toEqual([before.start, before.end]);
      expect(after).toMatchObject({ edited: true, status: 'OK' });
      expect(after.label).toMatch(/lunes 7/i);
      await h.service.confirm(T, R, edited.id);
      expect(h.appointments!.setStatus.mock.calls[0][1]).toBe('apt-2');
    });

    it('estado (newStatus)', async () => {
      const h = shop(
        llmJson({
          plate: P1,
          actions: [
            existing('SET_APPOINTMENT_STATUS', { status: 'CANCELLED' }),
          ],
        }),
      );
      const text = 'anula la cita de la 1234 BCD';
      const draft = await h.service.create(T, R, { text });
      const before = find(entitiesOf(draft), 'STATUS');
      expect(before!.label).toBe('Anular');
      const edited = await patch(h, draft, { newStatus: 'NO_SHOW' });
      const after = find(entitiesOf(edited), 'STATUS')!;
      POSITION_KEPT(before, after);
      expect(after.label).toBe('No se presentó');
      await h.service.confirm(T, R, edited.id);
      expect(h.appointments!.setStatus.mock.calls[0][2]).toBe('NO_SHOW');
    });

    it('mecánico de la cita (mechanicId)', async () => {
      const h = shop(
        llmJson({
          plate: P1,
          actions: [
            existing('ASSIGN_APPOINTMENT_MECHANIC', { mechanicHint: 'Juan' }),
          ],
        }),
      );
      const text = 'asigna a Juan la cita de la 1234 BCD';
      const draft = await h.service.create(T, R, { text });
      const before = find(entitiesOf(draft), 'MECHANIC');
      expect(before!.label).toBe('Juan Pérez');
      const edited = await patch(h, draft, { mechanicId: MECH_LUIS });
      const after = find(entitiesOf(edited), 'MECHANIC')!;
      POSITION_KEPT(before, after);
      expect(after.label).toBe('Luis Gómez');
      await h.service.confirm(T, R, edited.id);
      expect(JSON.stringify(h.workSlots!.update.mock.calls[0])).toContain(
        MECH_LUIS,
      );
    });

    it('día y hora nuevos al mover (startAt)', async () => {
      const h = shop(
        llmJson({
          plate: P1,
          actions: [
            existing('RESCHEDULE_APPOINTMENT', {
              when: MONDAY_9,
              mechanicHint: null,
            }),
          ],
        }),
      );
      const text = 'mueve la cita de la 1234 BCD al lunes a las 9';
      const draft = await h.service.create(T, R, { text });
      const [day, time] = [
        find(entitiesOf(draft), 'DAY'),
        find(entitiesOf(draft), 'TIME'),
      ];
      const edited = await patch(h, draft, {
        startAt: '2026-12-08T10:30:00.000Z',
      });
      const [d, t] = [
        find(entitiesOf(edited), 'DAY')!,
        find(entitiesOf(edited), 'TIME')!,
      ];
      POSITION_KEPT(day, d);
      POSITION_KEPT(time, t);
      expect(d.label).toMatch(/martes/i);
      expect(t.label).toContain('11:30');
      await h.service.confirm(T, R, edited.id);
      expect(JSON.stringify(h.workSlots!.update.mock.calls[0])).toContain(
        '2026-12-08T10:30:00.000Z',
      );
    });

    it('trabajos añadidos (jobs)', async () => {
      const h = shop(
        llmJson({
          plate: P1,
          actions: [
            existing('ADD_APPOINTMENT_JOBS', {
              jobs: [{ name: 'revisar frenos', minutes: 45 }],
            }),
          ],
        }),
      );
      const text = 'a la cita de la 1234 BCD añade revisar frenos, 45 minutos';
      const draft = await h.service.create(T, R, { text });
      const [job, dur] = [
        find(entitiesOf(draft), 'JOB'),
        find(entitiesOf(draft), 'DURATION'),
      ];
      const edited = await patch(h, draft, {
        jobs: [{ name: 'cambio de luces', estimatedMinutes: 20 }],
      });
      const [j, d] = [
        find(entitiesOf(edited), 'JOB')!,
        find(entitiesOf(edited), 'DURATION')!,
      ];
      POSITION_KEPT(job, j);
      POSITION_KEPT(dur, d);
      expect(j.label).toBe('cambio de luces');
      expect(d.label).toBe('20 min');
      await h.service.confirm(T, R, edited.id);
      expect(JSON.stringify(h.appointments!.update.mock.calls[0])).toContain(
        'cambio de luces',
      );
    });
  });
});

// ------------------------------------------------------------------ borradores antiguos, texto y estados

describe('Borradores antiguos, cambio de texto, volver a hablar y no abiertos', () => {
  const text = 'media hora de embrague a la 1234 BCD';
  const llm = llmJson({ plate: P1, actions: [labor()] });

  it('sin spans guardados (borrador antiguo): entities vacías en get y en la lista, y se puede corregir', async () => {
    const h = shop(llm);
    const draft = await h.service.create(T, A, { text });
    for (const a of h.db.drafts[0].actions) delete a.spans;
    expect(entitiesOf(await h.service.get(T, A, draft.id))).toEqual([]);
    const listed = await h.service.list(T, A, { scope: 'mine' } as never);
    expect(
      (listed.items[0].actions[0] as unknown as { entities: Entity[] })
        .entities,
    ).toEqual([]);
    const edited = await patch(h, draft, { minutes: 45 }, A);
    expect(edited.actions[0].resolved.minutes).toBe(45);
    expect(entitiesOf(edited)).toEqual(expect.any(Array));
    await expect(h.service.confirm(T, A, edited.id)).resolves.toMatchObject({
      status: 'APPLIED',
    });
  });

  it('un borrador con acciones sin la clave patched ni spans tampoco falla al confirmar', async () => {
    const h = shop(llm);
    const draft = await h.service.create(T, A, { text });
    for (const a of h.db.drafts[0].actions) {
      delete a.spans;
      delete a.patched;
    }
    await expect(h.service.confirm(T, A, draft.id)).resolves.toMatchObject({
      status: 'APPLIED',
    });
  });

  it('PATCH que cambia el transcript: todo INFERRED y sin posiciones', async () => {
    const h = shop(llm);
    const draft = await h.service.create(T, A, { text });
    expect(entitiesOf(draft).some((e) => e.source === 'SAID')).toBe(true);
    const updated = await h.service.update(T, A, draft.id, {
      revision: draft.revision,
      transcript: 'otra frase distinta a la 1234 BCD',
    } as never);
    const list = entitiesOf(updated);
    expect(list.length).toBeGreaterThan(0);
    for (const e of list)
      expect(e).toMatchObject({ source: 'INFERRED', start: null, end: null });
    // Los valores siguen siendo los de la acción.
    expect(find(list, 'DURATION')!.label).toBe('30 min');
  });

  it('volver a hablar recalcula las posiciones sobre el texto nuevo', async () => {
    const h = shop(llm);
    const draft = await h.service.create(T, A, { text });
    const newText = 'oye, ponle media hora de embrague a la 1234 BCD por favor';
    const again = await h.service.redictate(T, A, draft.id, {
      revision: draft.revision,
      text: newText,
    } as never);
    expect(again.transcript).toBe(newText);
    const said = entitiesOf(again).filter((e) => e.source === 'SAID');
    expect(said.map((e) => slice(newText, e))).toEqual([
      'media hora',
      'embrague',
      '1234 BCD',
    ]);
    expect(entitiesOf(again).every((e) => !e.edited)).toBe(true);
  });

  it('volver a hablar tras editar: lo elegido se conserva, pero ya no se señala en una frase que dice otra cosa', async () => {
    const h = shop(llm);
    const draft = await h.service.create(T, A, { text });
    const edited = await patch(h, draft, { minutes: 45 }, A);
    expect(find(entitiesOf(edited), 'DURATION')!.edited).toBe(true);
    const again = await h.service.redictate(T, A, edited.id, {
      revision: edited.revision,
      text: 'tres horas de embrague a la 1234 BCD',
    } as never);
    const duration = find(entitiesOf(again), 'DURATION')!;
    // «Volver a hablar» conserva lo que el usuario eligió (carryChoices): sigue valiendo 45 min,
    // que ya no coincide con lo dicho («tres horas»), así que no se señala en la frase.
    expect(duration.label).toBe('45 min');
    expect(duration).toMatchObject({ source: 'INFERRED', start: null });
  });

  it('borrador aplicado: sigue devolviendo entities (solo lectura)', async () => {
    const h = shop(llm);
    const draft = await h.service.create(T, A, { text });
    const done = await h.service.confirm(T, A, draft.id);
    expect(done.status).toBe('APPLIED');
    const read = await h.service.get(T, A, draft.id);
    expect(read.status).toBe('APPLIED');
    const list = entitiesOf(read);
    expect(
      list.filter((e) => e.source === 'SAID').map((e) => slice(text, e)),
    ).toEqual(['media hora', 'embrague', '1234 BCD']);
    expect(read.actions[0]).not.toHaveProperty('spans');
    await expect(patch(h, read, { minutes: 5 }, A)).rejects.toThrow();
  });

  it('borrador descartado: sigue devolviendo entities (solo lectura)', async () => {
    const h = shop(llm);
    const draft = await h.service.create(T, A, { text });
    const done = await h.service.discard(T, A, draft.id);
    expect(done.status).toBe('DISCARDED');
    const read = await h.service.get(T, A, draft.id);
    expect(
      entitiesOf(read)
        .filter((e) => e.source === 'SAID')
        .map((e) => slice(text, e)),
    ).toEqual(['media hora', 'embrague', '1234 BCD']);
  });

  it('pendiente de aprobación y rechazado: el administrador sigue viendo las entities del autor', async () => {
    const t = 'media hora de embrague a la 1234 BCD';
    const h = shop(llm);
    const mine = await h.service.create(T, R, { text: t });
    const done = await h.service.confirm(T, R, mine.id);
    expect(done.status).toBe('PENDING_APPROVAL');
    const seen = (d: Draft) =>
      entitiesOf(d)
        .filter((e) => e.source === 'SAID')
        .map((e) => slice(t, e));
    expect(seen(await h.service.get(T, A, mine.id))).toEqual([
      'media hora',
      'embrague',
      '1234 BCD',
    ]);
    const rejected = await h.service.reject(T, A, mine.id, 'no');
    expect(rejected.status).toBe('REJECTED');
    expect(seen(await h.service.get(T, A, mine.id))).toContain('1234 BCD');
  });
});

describe('Robustez (arreglos de la revisión de security)', () => {
  const text = 'media hora de embrague a la 1234 BCD';
  const llm = llmJson({ plate: P1, actions: [labor()] });
  afterEach(() => jest.restoreAllMocks());

  it('si locateSpans lanza, la acción se crea igual con spans vacíos y todo INFERRED', async () => {
    jest.spyOn(entitiesModule, 'locateSpans').mockImplementation(() => {
      throw new Error('boom');
    });
    const h = shop(llm);
    const interpreted = await h.interpreter.interpret(T, text);
    expect(interpreted.actions[0].type).toBe('ADD_LABOR');
    expect(interpreted.actions[0].spans).toEqual({});
    const draft = await h.service.create(T, A, { text });
    expect(draft.actions[0].status).toBe('READY');
    const list = entitiesOf(draft);
    expect(list.length).toBeGreaterThan(0);
    for (const e of list)
      expect(e).toMatchObject({ source: 'INFERRED', start: null, end: null });
  });

  it('si locateSpans lanza en el camino de fichajes sin IA, el fichaje se crea igual', async () => {
    jest.spyOn(entitiesModule, 'locateSpans').mockImplementation(() => {
      throw new Error('boom');
    });
    const h = shop();
    const interpreted = await h.interpreter.interpret(
      T,
      'empieza fichaje en la 1234 BCD',
    );
    expect(interpreted.actions[0]).toMatchObject({
      type: 'CLOCK_START',
      spans: {},
    });
  });

  it('si buildEntities lanza, la respuesta sale con entities vacías y no falla', async () => {
    const h = shop(llm);
    const draft = await h.service.create(T, A, { text });
    jest.spyOn(entitiesModule, 'buildEntities').mockImplementation(() => {
      throw new Error('boom');
    });
    const read = await h.service.get(T, A, draft.id);
    expect(entitiesOf(read)).toEqual([]);
    expect(read.actions[0].resolved.minutes).toBe(30);
    const listed = await h.service.list(T, A, { scope: 'mine' } as never);
    expect(listed.items).toHaveLength(1);
  });

  it.each([
    ['patched no es un array', { patched: 'minutes' }],
    ['patched es un objeto', { patched: { minutes: true } }],
    ['doubts con null', { doubts: [null] }],
    ['doubts no es un array', { doubts: null }],
    ['warnings con null', { warnings: [null, 5] }],
    ['spans con basura', { spans: { plate: 'x', minutes: [5] } }],
  ])('acción guardada corrupta (%s): get no falla', async (_n, corrupt) => {
    const h = shop(llm);
    const draft = await h.service.create(T, A, { text });
    Object.assign(h.db.drafts[0].actions[0], corrupt);
    const read = await h.service.get(T, A, draft.id);
    expect(read.actions[0]).not.toHaveProperty('patched');
    expect(entitiesOf(read)).toEqual(expect.any(Array));
  });
});

describe('Sin falsos positivos de matrícula en la respuesta (D-178, SEC-31)', () => {
  it.each([
    ['neumáticos 205 55 R16 y 4 litros de aceite 5W30', true],
    // Preexistente (no de T-0027): 4 cifras sueltas siguen siendo `digitsHint` y bloquean la acción.
    ['dos litros de aceite 10W40 para el Peugeot 308 de 2015', false],
  ])(
    '«%s»: ningún dato PLATE ni trozo de la frase pisado',
    async (text, ok) => {
      const h = shop(llmJson({ plate: null, actions: [material()] }));
      const draft = await h.service.create(T, A, {
        text,
        contextWorkOrderId: 'wo-1',
      });
      const list = entitiesOf(draft);
      expect(list.map((e) => e.kind)).not.toContain('PLATE');
      if (ok)
        expect(find(list, 'WORK_ORDER')).toMatchObject({ source: 'INFERRED' });
      for (const e of list)
        expect(slice(text, e) ?? '').not.toMatch(/205|R16|308|2015/);
    },
  );
});

describe('Límite de salida del LLM', () => {
  it('pide como mucho 1536 tokens de salida', async () => {
    const h = shop(llmJson({ plate: P1, actions: [labor()] }));
    await h.interpreter.interpret(T, 'media hora de embrague a la 1234 BCD');
    expect(h.completeJson.mock.calls[0][0]).toMatchObject({
      maxOutputTokens: 1536,
    });
  });
});
