import { EstimationsService } from './estimations.service';
import { AiProviderError } from './providers/ai-estimator.provider';

describe('EstimationsService', () => {
  const prismaMock = {
    vehicle: { findFirst: jest.fn() },
    serviceTemplate: { findMany: jest.fn() },
    workOrderService: { findMany: jest.fn() },
    jobEstimate: { findMany: jest.fn(), create: jest.fn() },
  };
  const provider = { name: 'GEMINI', estimate: jest.fn() };
  const aiSettingsMock = {
    resolve: jest.fn(),
    providerFor: jest.fn(() => provider),
  };
  let service: EstimationsService;
  let createdIds = 0;

  const history = (name: string, minutes: number[]) =>
    minutes.map((workedMinutes) => ({
      name,
      serviceTemplateId: null,
      workedMinutes,
      workOrder: {
        vehicle: { brand: 'Seat', model: 'León', engineType: '1.6 TDI' },
      },
    }));

  beforeEach(() => {
    jest.clearAllMocks();
    createdIds = 0;
    prismaMock.vehicle.findFirst.mockResolvedValue({
      brand: 'Seat',
      model: 'León',
      year: 2018,
      engineType: '1.6 TDI',
      fuelType: 'DIESEL',
      currentKm: 120000,
    });
    prismaMock.serviceTemplate.findMany.mockResolvedValue([
      {
        id: 'tpl-1',
        name: 'Diagnosis electrónica',
        labors: [{ estimatedMinutes: 30 }],
      },
    ]);
    prismaMock.workOrderService.findMany.mockResolvedValue(
      history('Cambio de aceite y filtro', [40, 45, 50, 42, 48]),
    );
    prismaMock.jobEstimate.findMany.mockResolvedValue([]);
    prismaMock.jobEstimate.create.mockImplementation(() =>
      Promise.resolve({ id: `est-${++createdIds}` }),
    );
    aiSettingsMock.resolve.mockResolvedValue({
      provider: 'GEMINI',
      apiKey: 'k',
      model: 'gemini-flash-latest',
    });
    service = new EstimationsService(prismaMock as any, aiSettingsMock as any);
  });

  const request = {
    vehicleId: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
    jobs: [
      { key: 'a', name: 'Cambio de aceite y filtro' },
      {
        key: 'b',
        name: 'Cambiar embrague 1234 BCD',
        description: 'Cliente: llamar al 612345678',
      },
    ],
  };

  it('prefers own history and asks the AI only for uncovered jobs, without personal data', async () => {
    provider.estimate.mockResolvedValue([
      {
        id: 'j1',
        minutes: 300,
        confidence: 'medium',
        requiresBay: true,
        assumptions: 'kit completo',
      },
    ]);

    const result = await service.estimate('tenant-1', request);

    expect(result.aiStatus).toBe('OK');
    const [oil, clutch] = result.jobs;
    expect(oil.suggestion).toMatchObject({
      source: 'HISTORY',
      minutes: 45,
      confidence: 'medium',
    });
    expect(clutch.suggestion).toMatchObject({
      source: 'AI',
      minutes: 300,
      requiresBay: true,
      requiresBaySource: 'AI',
    });

    const sent = provider.estimate.mock.calls[0][0];
    expect(sent.jobs).toHaveLength(1);
    expect(JSON.stringify(sent)).not.toMatch(/1234|612345678/);
    expect(sent.references[0]).toMatchObject({ medianMinutes: 45, cases: 5 });
  });

  it('passes aiBudgetMs to the provider config and keeps the default config otherwise', async () => {
    provider.estimate.mockResolvedValue([
      {
        id: 'j1',
        minutes: 300,
        confidence: 'medium',
        requiresBay: true,
        assumptions: '',
      },
    ]);

    await service.estimate('tenant-1', request, { aiBudgetMs: 12_000 });
    expect(provider.estimate.mock.calls[0][1]).toMatchObject({
      apiKey: 'k',
      budgetMs: 12_000,
    });

    provider.estimate.mockClear();
    await service.estimate('tenant-1', request);
    expect(provider.estimate.mock.calls[0][1].budgetMs).toBeUndefined();
  });

  it('reuses cached AI answers instead of calling the provider again', async () => {
    prismaMock.jobEstimate.findMany.mockImplementation(({ where }: any) =>
      Promise.resolve(
        where.fingerprint.in.map((fingerprint: string) => ({
          fingerprint,
          minutes: 280,
          confidence: 'medium',
          requiresBay: true,
          assumptions: null,
        })),
      ),
    );

    const result = await service.estimate('tenant-1', request);

    expect(provider.estimate).not.toHaveBeenCalled();
    expect(result.aiStatus).toBe('CACHED');
    expect(result.jobs[1].suggestion).toMatchObject({
      source: 'AI',
      minutes: 280,
    });
  });

  it('falls back to history, template or rules when the AI fails', async () => {
    provider.estimate.mockRejectedValue(
      new AiProviderError('Cuota gratuita de la IA agotada por ahora', 'QUOTA'),
    );

    const result = await service.estimate('tenant-1', {
      ...request,
      jobs: [...request.jobs, { key: 'c', name: 'Diagnosis electrónica' }],
    });

    expect(result.aiStatus).toBe('ERROR');
    expect(result.aiMessage).toContain('Cuota');
    expect(result.jobs[0].suggestion?.source).toBe('HISTORY');
    expect(result.jobs[1].suggestion).toBeNull();
    expect(result.jobs[2].suggestion).toMatchObject({
      source: 'TEMPLATE',
      minutes: 30,
    });
  });

  it('works without any AI configured', async () => {
    aiSettingsMock.resolve.mockResolvedValue(null);
    const result = await service.estimate('tenant-1', request);
    expect(result.aiStatus).toBe('DISABLED');
    expect(provider.estimate).not.toHaveBeenCalled();
    expect(result.jobs[0].suggestion?.source).toBe('HISTORY');
  });

  it('leaves the unnamed main service without a template out of the history (T-0054)', async () => {
    await service.estimate('tenant-1', { ...request, jobs: [request.jobs[0]] });

    const query = prismaMock.workOrderService.findMany.mock.calls[0][0];
    expect(query.where).toMatchObject({
      tenantId: 'tenant-1',
      // Solo se excluye la combinación nombre vacío + sin plantilla: uno con plantilla sí cuenta.
      NOT: { name: '', serviceTemplateId: null },
    });
  });
});
