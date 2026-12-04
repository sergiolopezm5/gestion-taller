import { AiProviderError } from '../ai/ai.types';
import { AssistantRateLimiterService } from './assistant-rate-limiter.service';
import { AssistantTranscriberService } from './assistant-transcriber.service';
import { detectAudioFormat } from './lib/audio';
import { AssistantRateLimitException } from './lib/rate-limit.exception';

const T = 'tenant-1';

function build(stt: Record<string, unknown> = {}) {
  const settings = {
    resolveStt: jest.fn().mockResolvedValue({
      voiceAiAllowed: true,
      configured: null,
      effective: 'GROQ_WHISPER',
      model: 'whisper-large-v3-turbo',
      apiKey: 'stt-key',
      aiConfigured: true,
      ...stt,
    }),
  };
  const transcribe = jest.fn().mockResolvedValue({ text: 'Gracias.' });
  const aiSettings = {
    sttFor: jest.fn().mockReturnValue({ name: 'fake', transcribe }),
  };
  const limiter = new AssistantRateLimiterService();
  const service = new AssistantTranscriberService(
    settings as any,
    aiSettings as any,
    limiter,
  );
  return { service, settings, aiSettings, transcribe, limiter };
}

describe('AssistantTranscriberService.testConnection (POST /assistant/settings/test)', () => {
  it('manda al STT efectivo un WAV de silencio de 1 s generado en memoria, con la clave resuelta', async () => {
    const { service, aiSettings, transcribe } = build({ effective: 'OPENAI' });
    const out = await service.testConnection(T, 'user-a');
    expect(out).toEqual({
      ok: true,
      provider: 'OPENAI',
      message: 'La clave de voz a texto de OpenAI funciona',
    });
    expect(aiSettings.sttFor).toHaveBeenCalledWith('OPENAI');
    const [audio, options, config] = transcribe.mock.calls[0];
    expect(audio.mimeType).toBe('audio/wav');
    expect(audio.data.length).toBe(32_044);
    expect(audio.data.toString('latin1', 0, 4)).toBe('RIFF');
    expect(audio.data.toString('latin1', 8, 12)).toBe('WAVE');
    expect(detectAudioFormat(audio.data)).toBe('wav');
    expect(options).toMatchObject({ language: 'es' });
    expect(config).toMatchObject({ apiKey: 'stt-key', timeoutMs: 20_000 });
  });

  it('EMPTY cuenta como éxito: la clave vale', async () => {
    const { service, transcribe } = build();
    transcribe.mockRejectedValue(new AiProviderError('vacío', 'EMPTY'));
    expect(await service.testConnection(T, 'u')).toMatchObject({
      ok: true,
      provider: 'GROQ_WHISPER',
    });
  });

  it.each([
    ['AUTH', 'La clave de voz a texto no es válida'],
    ['QUOTA', /cuota del proveedor/],
    ['TIMEOUT', 'El proveedor tardó demasiado'],
    ['NETWORK', 'No se pudo contactar con el proveedor'],
    ['UNAVAILABLE', /voz a texto no está disponible ahora mismo/],
    ['CONFIG', /configuración de voz a texto/],
  ] as const)(
    '%s -> ok:false con mensaje en español y sin cuerpo del proveedor',
    async (kind, message) => {
      const { service, transcribe } = build();
      transcribe.mockRejectedValue(
        new AiProviderError('sk-secreto crudo', kind),
      );
      const out = await service.testConnection(T, 'u');
      expect(out).toMatchObject({ ok: false, provider: 'GROQ_WHISPER' });
      expect(out.message).toMatch(message);
      expect(out.message).not.toMatch(/sk-secreto|crudo/);
    },
  );

  it('Probar hace un solo intento (maxAttempts: 1) y no reintenta un 503', async () => {
    const { service, transcribe } = build();
    transcribe.mockRejectedValue(new AiProviderError('503', 'UNAVAILABLE'));
    await service.testConnection(T, 'u');
    expect(transcribe).toHaveBeenCalledTimes(1);
    expect(transcribe.mock.calls[0][2]).toMatchObject({ maxAttempts: 1 });
  });

  it('un error inesperado también es ok:false sin su mensaje', async () => {
    const { service, transcribe } = build();
    transcribe.mockRejectedValue(new Error('boom interno'));
    const out = await service.testConnection(T, 'u');
    expect(out.ok).toBe(false);
    expect(out.message).not.toMatch(/boom/);
  });

  it.each([
    [
      'sin la feature',
      { voiceAiAllowed: false, effective: 'BROWSER', apiKey: null },
      /no está incluida en el plan/,
    ],
    [
      'con el navegador efectivo',
      { effective: 'BROWSER', apiKey: null },
      /dictado del navegador/,
    ],
    ['sin clave', { apiKey: null }, /Falta la clave de voz a texto de Groq/],
  ])(
    '%s: ok:false con el motivo y sin llamar a nadie',
    async (_n, stt, message) => {
      const { service, transcribe, limiter } = build(stt);
      const acquire = jest.spyOn(limiter, 'acquire');
      const out = await service.testConnection(T, 'u');
      expect(out.ok).toBe(false);
      expect(out.message).toMatch(message);
      expect(transcribe).not.toHaveBeenCalled();
      expect(acquire).not.toHaveBeenCalled();
    },
  );

  it('pasa por el limitador y libera el hueco aunque falle', async () => {
    const { service, transcribe, limiter } = build();
    transcribe.mockRejectedValueOnce(new AiProviderError('x', 'AUTH'));
    await service.testConnection(T, 'u');
    // si no se hubiera liberado, esta segunda petición daría 429 IN_FLIGHT
    await expect(service.testConnection(T, 'u')).resolves.toMatchObject({
      ok: true,
    });
    jest
      .spyOn(limiter, 'tryAcquire')
      .mockReturnValue({ ok: false, reason: 'USER_DAY', retryAfterSeconds: 9 });
    await expect(service.testConnection(T, 'u')).rejects.toBeInstanceOf(
      AssistantRateLimitException,
    );
  });
});
