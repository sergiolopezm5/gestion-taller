import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { Test } from '@nestjs/testing';
import { AiSettingsService } from '../ai/ai-settings.service';
import { PrismaService } from '../prisma/prisma.service';
import { TimeEntriesService } from '../time-entries/time-entries.service';
import { WorkOrderPartsService } from '../work-order-parts/work-order-parts.service';
import { WorkOrderServicesService } from '../work-order-services/work-order-services.service';
import { WorkOrdersService } from '../work-orders/work-orders.service';
import { AssistantApplierRegistry } from './assistant-applier.registry';
import { AssistantDraftsService } from './assistant-drafts.service';
import { AssistantInterpreterService } from './assistant-interpreter.service';
import { AssistantRateLimiterService } from './assistant-rate-limiter.service';
import { AssistantResolverService } from './assistant-resolver.service';
import { CreateDraftDto, RedictateDraftDto } from './dto/assistant.dto';
import { AssistantSettingsService } from './assistant-settings.service';
import { AssistantTranscriberService } from './assistant-transcriber.service';

const TENANT = 'tenant-1';
const MECHANIC = { userId: 'user-1', role: 'MECHANIC' as const };
const WO = 'wo-1';
const SERVICE = 'srv-1';

describe('AssistantDraftsService (cableado)', () => {
  let service: AssistantDraftsService;
  let row: Record<string, any>;

  const prismaMock = {
    assistantDraft: {
      create: jest.fn(),
      findFirst: jest.fn(),
      updateMany: jest.fn(),
    },
    timeEntry: { findFirst: jest.fn() },
  };
  const resolverMock = {
    assertWorkOrderInTenant: jest.fn(),
    resolveClockStart: jest.fn(),
    resolveClockStop: jest.fn(),
    applyCorrection: jest.fn(),
  };
  const settingsMock = { isEnabled: jest.fn(), isVoiceAiAllowed: jest.fn() };
  const timeEntriesMock = { startOwn: jest.fn(), stopEntry: jest.fn() };

  beforeEach(async () => {
    jest.clearAllMocks();
    settingsMock.isEnabled.mockResolvedValue(true);
    settingsMock.isVoiceAiAllowed.mockResolvedValue(false);
    prismaMock.assistantDraft.create.mockImplementation(async ({ data }) => {
      row = {
        id: 'draft-1',
        revision: 0,
        applyingAt: null,
        confirmedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        ...data,
      };
      return row;
    });
    prismaMock.assistantDraft.findFirst.mockImplementation(async () => row);
    prismaMock.assistantDraft.updateMany.mockImplementation(
      async ({ data }) => {
        const { revision, ...rest } = data;
        Object.assign(row, rest);
        if (revision?.increment) row.revision += revision.increment;
        return { count: 1 };
      },
    );

    const module = await Test.createTestingModule({
      providers: [
        AssistantDraftsService,
        AssistantApplierRegistry,
        AssistantInterpreterService,
        { provide: AiSettingsService, useValue: { resolve: jest.fn() } },
        { provide: WorkOrderServicesService, useValue: {} },
        { provide: WorkOrderPartsService, useValue: {} },
        { provide: WorkOrdersService, useValue: {} },
        { provide: PrismaService, useValue: prismaMock },
        { provide: AssistantResolverService, useValue: resolverMock },
        AssistantRateLimiterService,
        { provide: AssistantTranscriberService, useValue: {} },
        { provide: AssistantSettingsService, useValue: settingsMock },
        { provide: TimeEntriesService, useValue: timeEntriesMock },
      ],
    }).compile();
    service = module.get(AssistantDraftsService);
  });

  it('crea el borrador de un fichaje y al confirmar inicia el fichaje con la identidad del JWT', async () => {
    resolverMock.resolveClockStart.mockResolvedValue({
      status: 'READY',
      blockedReason: null,
      resolved: { workOrderId: WO, workOrderServiceId: SERVICE },
      doubts: [],
      warnings: [],
    });
    timeEntriesMock.startOwn.mockResolvedValue({ id: 'entry-1' });

    const created = await service.create(TENANT, MECHANIC, {
      text: 'Empieza fichaje en la 1234 BCD',
    });
    expect(created.status).toBe('OPEN');
    expect(created.actions).toHaveLength(1);
    expect(created.actions[0]).toMatchObject({
      type: 'CLOCK_START',
      status: 'READY',
    });
    expect(created.actions[0].input).toMatchObject({ plateHint: '1234BCD' });
    expect(created.notUnderstood).toEqual([]);
    expect(row.workOrderId).toBe(WO);
    expect(row.tenantId).toBe(TENANT);
    expect(row.expiresAt.getTime()).toBeGreaterThan(
      Date.now() + 29 * 86_400_000,
    );

    const confirmed = await service.confirm(TENANT, MECHANIC, 'draft-1');
    expect(timeEntriesMock.startOwn).toHaveBeenCalledWith(
      TENANT,
      MECHANIC.userId,
      expect.objectContaining({ workOrderId: WO, workOrderServiceId: SERVICE }),
      'MECHANIC',
    );
    expect(confirmed.status).toBe('APPLIED');
    expect(confirmed.actions[0]).toMatchObject({
      status: 'APPLIED',
      result: { timeEntryId: 'entry-1' },
    });
    // El reclamo se libera y toda escritura va acotada al taller.
    expect(row.applyingAt).toBeNull();
    for (const [arg] of prismaMock.assistantDraft.updateMany.mock.calls)
      expect(arg.where.tenantId).toBe(TENANT);
  });

  it('un texto que no es fichaje devuelve el borrador con la tarjeta informativa, no un error', async () => {
    const created = await service.create(TENANT, MECHANIC, {
      text: 'apunta hora y media de mano de obra',
    });
    expect(created.actions).toEqual([]);
    expect(created.notUnderstood).toEqual([
      'apunta hora y media de mano de obra',
    ]);
    expect(created.notice).toEqual(
      expect.stringContaining('no está incluido en el plan'),
    );
    expect(resolverMock.resolveClockStart).not.toHaveBeenCalled();
  });

  it('texto dictado en el navegador: source VOICE_BROWSER y sttProvider BROWSER; sin source, TEXT', async () => {
    await service.create(TENANT, MECHANIC, {
      text: 'apunta hora y media de mano de obra',
      source: 'VOICE_BROWSER',
    });
    expect(row).toMatchObject({
      source: 'VOICE_BROWSER',
      sttProvider: 'BROWSER',
    });
    await service.create(TENANT, MECHANIC, {
      text: 'apunta hora y media de mano de obra',
    });
    expect(row).toMatchObject({ source: 'TEXT', sttProvider: null });
  });
});

describe('CreateDraftDto.source', () => {
  const check = (body: object) =>
    validateSync(plainToInstance(CreateDraftDto, body), {
      whitelist: true,
    });
  it('acepta TEXT y VOICE_BROWSER, o nada; rechaza el resto (VOICE_CLOUD no lo fija el cliente)', () => {
    expect(check({ text: 'a', source: 'VOICE_BROWSER' })).toHaveLength(0);
    expect(check({ text: 'a', source: 'TEXT' })).toHaveLength(0);
    expect(check({ text: 'a' })).toHaveLength(0);
    expect(check({ text: 'a', source: 'VOICE_CLOUD' })).toHaveLength(1);
  });
  it('Redictate también', () => {
    const bad = validateSync(
      plainToInstance(RedictateDraftDto, { revision: 0, source: 'x' }),
    );
    expect(bad).toHaveLength(1);
  });
});
