import { zonedToUtc } from '../../common/time/zoned-time';
import { AssistantApplierRegistry } from '../assistant-applier.registry';
import { AssistantAppointmentApplier } from '../assistant-appointment.applier';
import { AssistantExistingAppointmentApplier } from '../assistant-existing-appointment.applier';
import { AssistantAppointmentResolver } from '../assistant-appointment.resolver';
import { AssistantDraftsService } from '../assistant-drafts.service';
import { AssistantInterpreterService } from '../assistant-interpreter.service';
import { AssistantRateLimiterService } from '../assistant-rate-limiter.service';
import { AssistantResolverService } from '../assistant-resolver.service';
import { FakeAssistantPrisma } from './fake-prisma';

export const T = 'tenant-1';
export const T2 = 'tenant-2';
const CONFIG = { provider: 'OPENAI_COMPATIBLE', apiKey: 'k', model: 'm' };

/** Escenario de taller: OT abierta con un trabajo, vehículo con cliente y una línea de inventario. */
export function seedWorkshop(db: FakeAssistantPrisma) {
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
  db.vehicles.push(
    {
      id: 'veh-1',
      tenantId: T,
      plate: '1234 BCD',
      brand: null,
      model: null,
      customerId: 'cust-1',
    },
    {
      id: 'veh-2',
      tenantId: T,
      plate: '5678 FGH',
      brand: null,
      model: null,
      customerId: 'cust-2',
    },
  );
  db.materials.push({
    id: 'm-1',
    tenantId: T,
    name: 'Aceite Castrol 5W30',
    nameNormalized: 'aceite castrol 5w30',
    brand: null,
    unit: 'L',
    sku: null,
    ean: null,
    manufacturerRef: null,
    isActive: true,
    inventoryItem: { id: 'inv-m-1' },
  });
  db.inventoryItems.push({
    id: 'inv-m-1',
    tenantId: T,
    material: { id: 'm-1', unit: 'L' },
  });
}

export const MECH_JUAN = '11111111-1111-4111-8111-111111111111';
export const MECH_LUIS = '22222222-2222-4222-8222-222222222222';
export const BAY_1 = '33333333-3333-4333-8333-333333333333';

/** Horario de lunes a viernes 08:00-14:00 y 15:00-18:00; sábado y domingo cerrado. */
export const SHOP_SCHEDULE: Record<string, { start: string; end: string }[]> =
  Object.fromEntries(
    ['1', '2', '3', '4', '5', '6', '7'].map((d) => [
      d,
      Number(d) <= 5
        ? [
            { start: '08:00', end: '14:00' },
            { start: '15:00', end: '18:00' },
          ]
        : [],
    ]),
  );

/**
 * Capacidad, estimador y citas simulados (solo con `appointments: true`): lo justo para
 * resolver y aplicar `CREATE_APPOINTMENT` sin base de datos de agenda.
 */
export function appointmentMocks() {
  const capacity = {
    getResources: jest.fn().mockResolvedValue({
      timeZone: 'Europe/Madrid',
      shopSchedule: SHOP_SCHEDULE,
      mechanics: [
        { id: MECH_JUAN, name: 'Juan Pérez' },
        { id: MECH_LUIS, name: 'Luis Gómez' },
      ],
      bays: [{ id: BAY_1, name: 'Elevador 1' }],
    }),
    getTimeZone: jest.fn().mockResolvedValue('Europe/Madrid'),
    // Día sin hora: sin avisos salvo que el test los programe.
    checkDayOnly: jest.fn(async (_t: string, items: any[]) => ({
      items: items.map((i) => ({ key: i.key, conflicts: [] })),
    })),
    checkPlacements: jest.fn(async (_t: string, items: any[]) => ({
      items: items.map((i) => ({
        key: i.key,
        startAt: i.startAt,
        endAt: new Date(i.startAt.getTime() + i.durationMinutes * 60_000),
        conflicts: [],
      })),
    })),
    // Huecos cada hora desde las 09:00 del día pedido (hora del taller), sin pasar de `notBefore`.
    suggest: jest.fn(async (_t: string, o: any) => ({
      suggestions: [0, 1, 2, 3, 4, 5]
        .map((i) => {
          const startAt = zonedToUtc(
            o.fromDate,
            9 * 60 + i * 60,
            'Europe/Madrid',
          );
          return {
            date: o.fromDate,
            startAt,
            endAt: new Date(startAt.getTime() + o.durationMinutes * 60_000),
            mechanicId: o.mechanicId ?? null,
            bayId: null,
          };
        })
        .filter((s) => !o.notBefore || s.startAt > o.notBefore)
        .slice(0, o.limit ?? 6),
      reason: null,
    })),
  };
  const estimations = {
    estimate: jest.fn(async (_t: string, dto: any) => ({
      jobs: dto.jobs.map((j: any) => ({
        key: j.key,
        name: j.name,
        suggestion: {
          minutes: 30,
          source: 'HISTORY',
          confidence: 'high',
          requiresBay: false,
          requiresBaySource: 'RULE',
          estimateId: `est-${j.key}`,
        },
      })),
    })),
  };
  const appointments = {
    create: jest.fn().mockResolvedValue({ id: 'apt-1' }),
    update: jest.fn().mockResolvedValue({ id: 'apt-1' }),
    setStatus: jest.fn().mockResolvedValue({ id: 'apt-1' }),
  };
  const workSlots = { update: jest.fn().mockResolvedValue({ id: 'slot-1' }) };
  return { capacity, estimations, appointments, workSlots };
}

export function buildHarness(
  opts: {
    voiceAi?: boolean;
    completion?: string;
    seed?: boolean;
    appointments?: boolean;
  } = {},
) {
  const db = new FakeAssistantPrisma();
  if (opts.seed !== false) seedWorkshop(db);
  const timeEntries = {
    startOwn: jest.fn().mockResolvedValue({ id: 'te-1' }),
    stopEntry: jest.fn(),
  };
  const workOrderServices = {
    createService: jest.fn().mockResolvedValue({ id: 's-new' }),
    createLabor: jest.fn().mockResolvedValue({ id: 'lab-1' }),
    deleteService: jest.fn(),
  };
  const workOrderParts = { create: jest.fn().mockResolvedValue({ id: 'p-1' }) };
  const workOrders = { create: jest.fn().mockResolvedValue({ id: 'wo-new' }) };
  const registry = new AssistantApplierRegistry(
    db as any,
    timeEntries as any,
    workOrderServices as any,
    workOrderParts as any,
    workOrders as any,
  );
  const resolver = new AssistantResolverService(db as any);
  const appointmentMocks_ = opts.appointments ? appointmentMocks() : null;
  if (appointmentMocks_) {
    new AssistantAppointmentResolver(
      db as any,
      appointmentMocks_.capacity as any,
      appointmentMocks_.estimations as any,
      resolver,
    );
    new AssistantAppointmentApplier(
      registry,
      db as any,
      appointmentMocks_.appointments as any,
      appointmentMocks_.capacity as any,
    );
    new AssistantExistingAppointmentApplier(
      registry,
      db as any,
      appointmentMocks_.appointments as any,
      appointmentMocks_.workSlots as any,
      appointmentMocks_.capacity as any,
    );
  }
  const settings = {
    isEnabled: jest.fn().mockResolvedValue(true),
    isVoiceAiAllowed: jest.fn().mockResolvedValue(opts.voiceAi ?? true),
  };
  const completeJson = jest
    .fn()
    .mockResolvedValue(opts.completion ?? '{"actions":[]}');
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
    interpreter,
    settings,
    timeEntries,
    workOrderServices,
    workOrderParts,
    workOrders,
    completeJson,
    resolver,
    registry,
    ...(appointmentMocks_ ?? {
      capacity: undefined,
      estimations: undefined,
      appointments: undefined,
      workSlots: undefined,
    }),
  };
}

export const llmJson = (value: unknown) => JSON.stringify(value);
