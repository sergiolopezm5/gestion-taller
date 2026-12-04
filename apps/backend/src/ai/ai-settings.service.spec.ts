import { AiSettingsService, sameServiceKey } from './ai-settings.service';

describe('sameServiceKey', () => {
  it('relaciona la clave de IA con el STT del mismo servicio', () => {
    expect(
      sameServiceKey({ provider: 'GEMINI', baseUrl: null }, 'GEMINI'),
    ).toBe(true);
    expect(
      sameServiceKey({ provider: 'GEMINI', baseUrl: null }, 'OPENAI'),
    ).toBe(false);
    const groq = {
      provider: 'OPENAI_COMPATIBLE' as const,
      baseUrl: 'https://api.groq.com/openai/v1',
    };
    expect(sameServiceKey(groq, 'GROQ_WHISPER')).toBe(true);
    expect(sameServiceKey(groq, 'OPENAI')).toBe(false);
    expect(
      sameServiceKey(
        { provider: 'OPENAI_COMPATIBLE', baseUrl: 'https://api.openai.com/v1' },
        'OPENAI',
      ),
    ).toBe(true);
    expect(
      sameServiceKey(
        {
          provider: 'OPENAI_COMPATIBLE',
          baseUrl: 'https://api.groq.com.evil.test/v1',
        },
        'GROQ_WHISPER',
      ),
    ).toBe(false);
    expect(
      sameServiceKey(
        { provider: 'OPENAI_COMPATIBLE', baseUrl: 'no-url' },
        'GROQ_WHISPER',
      ),
    ).toBe(false);
    expect(sameServiceKey(null, 'GEMINI')).toBe(false);
    expect(sameServiceKey(groq, null)).toBe(false);
  });
});

describe('AiSettingsService.providerFor', () => {
  afterEach(() => jest.restoreAllMocks());
  it('estima con completeJson a 0.2 y parsea', async () => {
    const service = new AiSettingsService({} as never, {} as never);
    const spy = jest
      .spyOn(service.llmFor('GEMINI'), 'completeJson')
      .mockResolvedValue('{"jobs":[{"id":"a","minutes":30}]}');
    const out = await service
      .providerFor('GEMINI')
      .estimate(
        {
          vehicle: {
            brand: null,
            model: null,
            year: null,
            engine: null,
            fuel: null,
            km: null,
          },
          jobs: [{ id: 'a', name: 'Aceite', description: '' }],
          references: [],
        },
        { apiKey: 'K', model: 'm' },
      );
    expect(out[0]).toMatchObject({ id: 'a', minutes: 30 });
    expect(spy.mock.calls[0][0].temperature).toBe(0.2);
  });
});

describe('AiSettingsService.test («Probar»)', () => {
  afterEach(() => jest.restoreAllMocks());

  it('con un 503 hace un solo intento y devuelve el mensaje clasificado', async () => {
    const service = new AiSettingsService({} as never, {} as never);
    jest.spyOn(service, 'resolve').mockResolvedValue({
      provider: 'GEMINI',
      apiKey: 'K',
      model: 'm',
    });
    const fetchSpy = jest
      .spyOn(global, 'fetch')
      .mockImplementation(() =>
        Promise.resolve(new Response('SECRETO', { status: 503 })),
      );
    const out = await service.test('tenant-1');
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(out).toEqual({
      ok: false,
      message: 'La IA no está disponible ahora mismo (servicio saturado)',
    });
  });
});
