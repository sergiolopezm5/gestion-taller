import { AssistantApplierRegistry } from '../assistant-applier.registry';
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

export function buildHarness(
  opts: { voiceAi?: boolean; completion?: string; seed?: boolean } = {},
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
    new AssistantResolverService(db as any),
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
  };
}

export const llmJson = (value: unknown) => JSON.stringify(value);
