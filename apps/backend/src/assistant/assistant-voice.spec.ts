import { Logger } from '@nestjs/common';
import { Role } from '@prisma/client';
import { AiErrorKind, AiProviderError } from '../ai/ai.types';
import { AssistantApplierRegistry } from './assistant-applier.registry';
import { AssistantDraftsService } from './assistant-drafts.service';
import { AssistantInterpreterService } from './assistant-interpreter.service';
import { AssistantRateLimiterService } from './assistant-rate-limiter.service';
import { AssistantResolverService } from './assistant-resolver.service';
import { AssistantTranscriberService } from './assistant-transcriber.service';
import { STT_ERROR_MESSAGES } from './lib/stt-errors';
import { AssistantRateLimitException } from './lib/rate-limit.exception';
import { FakeAssistantPrisma } from './testing/fake-prisma';

/**
 * Audio, voz a texto, limitador y "Volver a hablar" con el servicio de borradores REAL, el
 * resolutor REAL y un Prisma en memoria. Solo el proveedor de STT y el LLM son simulados.
 */
const T = 'tenant-1';
const M = { userId: 'user-m', role: Role.MECHANIC };
const A = { userId: 'user-a', role: Role.ADMIN };
const CONFIG = { provider: 'OPENAI_COMPATIBLE', apiKey: 'k', model: 'm' };
const MARKER = 'MARCADOR-AUDIO-SECRETO';

const WEBM = Buffer.concat([
  Buffer.from([0x1a, 0x45, 0xdf, 0xa3]),
  Buffer.from(MARKER),
]);
const audio = (buffer = WEBM, mimetype = 'audio/webm;codecs=opus') => ({
  buffer,
  mimetype,
  size: buffer.length,
});

const labor = (jobHint: string, minutes: number | null = 90) => ({
  type: 'ADD_LABOR',
  jobHint,
  minutes,
  note: null,
});
const llm = (...actions: unknown[]) =>
  JSON.stringify({ plate: '[MATRICULA_1]', actions });

interface Opts {
  voiceAi?: boolean;
  stt?: Record<string, unknown>;
}

function build(opts: Opts = {}) {
  const db = new FakeAssistantPrisma();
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
  for (const [id, name] of [
    ['s-1', 'Embrague'],
    ['s-2', 'Kit de embrague trasero'],
  ])
    db.services.push({
      id,
      tenantId: T,
      workOrderId: 'wo-1',
      name,
      status: 'DRAFT',
      position: 0,
      createdAt: new Date(),
      labors: [],
    });
  db.vehicles.push({
    id: 'veh-1',
    tenantId: T,
    plate: '1234 BCD',
    brand: null,
    model: null,
    customerId: 'cust-1',
  });

  const registry = new AssistantApplierRegistry(
    db as any,
    { startOwn: jest.fn(), stopEntry: jest.fn() } as any,
    { createService: jest.fn(), createLabor: jest.fn() } as any,
    { create: jest.fn() } as any,
    { create: jest.fn() } as any,
  );
  const resolver = new AssistantResolverService(db as any);
  const settings = {
    isEnabled: jest.fn().mockResolvedValue(true),
    isVoiceAiAllowed: jest.fn().mockResolvedValue(opts.voiceAi ?? true),
    resolveStt: jest.fn().mockResolvedValue({
      voiceAiAllowed: true,
      configured: null,
      effective: 'GROQ_WHISPER',
      model: 'whisper-large-v3-turbo',
      apiKey: 'stt-key',
      aiConfigured: true,
      ...opts.stt,
    }),
  };
  const completeJson = jest.fn().mockResolvedValue(llm(labor('embrague')));
  const transcribe = jest
    .fn()
    .mockResolvedValue({ text: 'hora y media a la 1234 BCD por el embrague' });
  const aiSettings = {
    resolve: jest.fn().mockResolvedValue(CONFIG),
    llmFor: jest.fn().mockReturnValue({ name: 'fake', completeJson }),
    sttFor: jest.fn().mockReturnValue({ name: 'fake-stt', transcribe }),
  };
  const limiter = new AssistantRateLimiterService();
  const transcriber = new AssistantTranscriberService(
    settings as any,
    aiSettings as any,
    limiter,
  );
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
    limiter,
    transcriber,
  );
  return {
    db,
    service,
    settings,
    aiSettings,
    completeJson,
    transcribe,
    transcriber,
    limiter,
  };
}

const status = (e: unknown) => (e as { getStatus: () => number }).getStatus();
async function failure(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    return error as Error & { getStatus: () => number };
  }
  throw new Error('debía fallar');
}

describe('POST /assistant/drafts con audio', () => {
  it('transcribe con el STT efectivo, recorta a 2.000 caracteres y guarda el origen', async () => {
    const { service, transcribe, aiSettings, completeJson } = build();
    transcribe.mockResolvedValue({
      text: `  hora y media por el embrague ${'x'.repeat(3000)}  `,
    });
    const created = await service.create(T, M, {}, audio());

    expect(aiSettings.sttFor).toHaveBeenCalledWith('GROQ_WHISPER');
    const [sent, options, config] = transcribe.mock.calls[0];
    expect(sent.data).toBe(WEBM);
    expect(sent.mimeType).toBe('audio/webm');
    expect(options).toMatchObject({ language: 'es' });
    expect(config).toMatchObject({ apiKey: 'stt-key', timeoutMs: 20_000 });
    expect(created).toMatchObject({
      source: 'VOICE_CLOUD',
      sttProvider: 'GROQ_WHISPER',
      usedAi: true,
    });
    expect(created.transcript).toHaveLength(2000);
    expect(created.transcript.startsWith('hora y media')).toBe(true);
    expect(completeJson).toHaveBeenCalledTimes(1);
  });

  it('un texto escrito sigue siendo source TEXT y sin proveedor', async () => {
    const { service, transcribe } = build();
    const created = await service.create(T, M, { text: 'por el embrague' });
    expect(created).toMatchObject({ source: 'TEXT', sttProvider: null });
    expect(transcribe).not.toHaveBeenCalled();
  });

  it('audio y texto a la vez, o ninguno de los dos: 400', async () => {
    const { service } = build();
    expect(
      status(await failure(service.create(T, M, { text: 'hola' }, audio()))),
    ).toBe(400);
    expect(status(await failure(service.create(T, M, {})))).toBe(400);
    expect(status(await failure(service.create(T, M, { text: '   ' })))).toBe(
      400,
    );
  });

  it('el asistente desactivado da 403', async () => {
    const { service, settings } = build();
    settings.isEnabled.mockResolvedValue(false);
    expect(status(await failure(service.create(T, M, {}, audio())))).toBe(403);
  });

  describe('audio sin voz a texto de nube efectivo: 400 claro, sin llamar al proveedor ni gastar cupo', () => {
    it.each([
      [
        'sin la feature (efectivo navegador)',
        { voiceAiAllowed: false, effective: 'BROWSER', apiKey: null },
        /no está incluida en el plan/,
      ],
      [
        'navegador elegido',
        { effective: 'BROWSER', apiKey: null },
        /dictado del navegador/,
      ],
      [
        'sin clave (no cambia solo al navegador)',
        { apiKey: null },
        /Falta la clave de voz a texto de Groq/,
      ],
      [
        'sin clave de OpenAI',
        { effective: 'OPENAI', apiKey: null },
        /Falta la clave de voz a texto de OpenAI/,
      ],
    ])('%s', async (_name, stt, message) => {
      const { service, transcribe, limiter } = build({ stt });
      const acquire = jest.spyOn(limiter, 'acquire');
      const error = await failure(service.create(T, M, {}, audio()));
      expect(status(error)).toBe(400);
      expect(error.message).toMatch(message);
      expect(transcribe).not.toHaveBeenCalled();
      expect(acquire).not.toHaveBeenCalled();
    });

    it('los fichajes por texto siguen funcionando sin la feature', async () => {
      const { service } = build({
        voiceAi: false,
        stt: { voiceAiAllowed: false, effective: 'BROWSER', apiKey: null },
      });
      const created = await service.create(T, M, {
        text: 'empieza fichaje en la 1234 BCD',
      });
      expect(created.actions[0]).toMatchObject({ type: 'CLOCK_START' });
    });
  });

  describe('errores del STT: mensaje fijo en español, sin cuerpo del proveedor y sin borrador', () => {
    it.each<[AiErrorKind, number]>([
      ['AUTH', 502],
      ['QUOTA', 503],
      ['TIMEOUT', 504],
      ['NETWORK', 503],
      ['UNAVAILABLE', 503],
      ['UNSUPPORTED_AUDIO', 415],
      ['TOO_LARGE', 413],
      ['EMPTY', 422],
      ['CONFIG', 400],
      ['BAD_RESPONSE', 502],
    ])('%s -> %i', async (kind, code) => {
      const { service, transcribe, db } = build();
      transcribe.mockRejectedValue(
        new AiProviderError('{"error":"sk-secreto cuerpo crudo"}', kind),
      );
      const error = await failure(service.create(T, M, {}, audio()));
      expect(status(error)).toBe(code);
      expect(error.message).toBe(STT_ERROR_MESSAGES[kind]);
      expect(error.message).not.toMatch(/sk-secreto|cuerpo crudo/);
      expect(db.drafts).toHaveLength(0);
    });

    it('UNAVAILABLE dice que el fallo es de la voz a texto', () => {
      expect(STT_ERROR_MESSAGES.UNAVAILABLE).toMatch(
        /voz a texto no está disponible ahora mismo/,
      );
    });

    it('textos del spec', () => {
      expect(STT_ERROR_MESSAGES).toMatchObject({
        AUTH: 'La clave de voz a texto no es válida',
        UNSUPPORTED_AUDIO:
          'Este navegador graba en un formato que el proveedor no admite',
        TOO_LARGE: 'La grabación es demasiado larga (máx. 60 s)',
        EMPTY: 'No se ha entendido nada; repite o escribe',
      });
    });

    it('un fallo inesperado del proveedor es 502 sin su mensaje', async () => {
      const { service, transcribe } = build();
      transcribe.mockRejectedValue(new Error('boom con datos internos'));
      const error = await failure(service.create(T, M, {}, audio()));
      expect(status(error)).toBe(502);
      expect(error.message).not.toMatch(/boom/);
    });

    it('una transcripción en blanco es 422', async () => {
      const { service, transcribe } = build();
      transcribe.mockResolvedValue({ text: '   ' });
      expect(status(await failure(service.create(T, M, {}, audio())))).toBe(
        422,
      );
    });
  });

  describe('el audio nunca se guarda ni se registra', () => {
    const LEVELS = [
      'log',
      'warn',
      'error',
      'debug',
      'verbose',
      'fatal',
    ] as const;
    const spies: jest.SpyInstance[] = [];
    afterEach(() => {
      spies.splice(0).forEach((s) => s.mockRestore());
    });
    const spyLogs = () => {
      for (const level of LEVELS)
        spies.push(
          jest.spyOn(Logger.prototype, level).mockImplementation(() => {}),
        );
      for (const level of ['log', 'warn', 'error', 'info', 'debug'] as const)
        spies.push(jest.spyOn(console, level).mockImplementation(() => {}));
    };
    const logged = () => JSON.stringify(spies.map((s) => s.mock.calls));

    it('ni en prisma.assistantDraft.create ni en ninguna llamada a Logger o console, con éxito y con fallos', async () => {
      spyLogs();
      const { service, transcribe, db, completeJson } = build();
      transcribe.mockResolvedValueOnce({ text: 'TRANSCRIPCION-SECRETA' });
      await service.create(T, M, {}, audio());

      transcribe.mockRejectedValueOnce(
        new AiProviderError('cuerpo', 'TIMEOUT'),
      );
      await failure(service.create(T, M, {}, audio()));

      // El LLM falla con la transcripción en curso: tampoco debe salir a los logs.
      transcribe.mockResolvedValueOnce({ text: 'TRANSCRIPCION-SECRETA-2' });
      completeJson.mockRejectedValueOnce(new AiProviderError('x', 'QUOTA'));
      await service.create(T, M, {}, audio());

      const create = db.assistantDraft.create as jest.Mock;
      expect(create).toHaveBeenCalledTimes(2);
      const stored = JSON.stringify(create.mock.calls);
      expect(stored).not.toContain(MARKER);
      expect(stored).not.toContain('"Buffer"');
      for (const [arg] of create.mock.calls)
        for (const value of Object.values(arg.data))
          expect(Buffer.isBuffer(value)).toBe(false);

      const logs = logged();
      expect(logs).not.toContain(MARKER);
      expect(logs).not.toContain('TRANSCRIPCION-SECRETA');
      expect(logs).not.toContain('"Buffer"');
      // sí hay trazas, y solo con el taller y el tipo de error
      expect(logs).toMatch(/TIMEOUT/);
      expect(logs).toContain(T);
    });
  });
});

describe('limitador: se adquiere tras validar y antes del STT/LLM', () => {
  it('peticiones inválidas (cuerpo vacío, audio no válido, asistente desactivado) no gastan cupo', async () => {
    const { service, settings } = build();
    for (let i = 0; i < 12; i++) {
      await failure(service.create(T, M, {}));
      await failure(
        service.create(T, M, {}, audio(Buffer.from('no soy audio'))),
      );
      await failure(service.create(T, M, {}, audio(WEBM, 'audio/ogg')));
      await failure(
        service.create(T, M, { contextWorkOrderId: 'otra-ot' }, audio()),
      );
    }
    settings.isEnabled.mockResolvedValueOnce(false);
    await failure(service.create(T, M, { text: 'hola' }));
    // 10 por minuto: tras tantos rechazos, 10 peticiones válidas siguen pasando.
    for (let i = 0; i < 10; i++)
      await service.create(T, M, { text: 'por el embrague' });
    const error = await failure(
      service.create(T, M, { text: 'por el embrague' }),
    );
    expect(error).toBeInstanceOf(AssistantRateLimitException);
    expect(status(error)).toBe(429);
    expect(
      (error as AssistantRateLimitException).retryAfterSeconds,
    ).toBeGreaterThan(0);
  });

  it('con el cupo agotado no se llama al STT ni al LLM', async () => {
    const { service, transcribe, completeJson, limiter } = build();
    jest.spyOn(limiter, 'tryAcquire').mockReturnValue({
      ok: false,
      reason: 'USER_MINUTE',
      retryAfterSeconds: 7,
    });
    const error = await failure(service.create(T, M, {}, audio()));
    expect(status(error)).toBe(429);
    expect((error as AssistantRateLimitException).retryAfterSeconds).toBe(7);
    expect(transcribe).not.toHaveBeenCalled();
    expect(completeJson).not.toHaveBeenCalled();
  });

  it('libera el hueco en curso al terminar, también si falla; una petición a la vez por usuario', async () => {
    const { service, transcribe, db } = build();
    let finish!: (v: { text: string }) => void;
    transcribe.mockImplementationOnce(
      () => new Promise((resolve) => (finish = resolve)),
    );
    const first = service.create(T, M, {}, audio());
    await new Promise((r) => setImmediate(r));
    const second = await failure(service.create(T, M, { text: 'otra' }));
    expect(status(second)).toBe(429);
    expect(second.message).toMatch(/en curso/);
    // otro usuario no se ve afectado
    await service.create(T, A, { text: 'por el embrague' });
    finish({ text: 'por el embrague' });
    await first;
    expect(db.drafts.length).toBe(2);

    transcribe.mockRejectedValueOnce(new AiProviderError('x', 'NETWORK'));
    await failure(service.create(T, M, {}, audio()));
    await expect(
      service.create(T, M, { text: 'por el embrague' }),
    ).resolves.toBeDefined();
  });
});

describe('POST /assistant/drafts/:id/redictate', () => {
  async function draftWithChoice() {
    const ctx = build();
    const created = await ctx.service.create(T, M, {
      text: 'hora y media a la 1234 BCD por el embrague',
    });
    // el usuario elige otro trabajo de la OT y corrige los minutos
    const updated = await ctx.service.update(T, M, created.id, {
      revision: created.revision,
      actions: [{ key: 'a1', resolved: { serviceId: 's-2', minutes: 45 } }],
    } as any);
    expect(updated.actions[0].resolved).toMatchObject({
      serviceId: 's-2',
      minutes: 45,
    });
    return { ...ctx, draft: updated };
  }

  it('con IA: reinterpreta con el borrador como pistas y conserva lo que eligió el usuario', async () => {
    const { service, completeJson, draft } = await draftWithChoice();
    completeJson.mockResolvedValueOnce(
      llm(labor('embrague'), {
        type: 'ADD_MATERIAL',
        query: 'aceite 5W30',
        quantity: 4,
        unit: 'L',
        jobHint: null,
      }),
    );
    const out = await service.redictate(T, M, draft.id, {
      revision: draft.revision,
      text: 'y además 4 litros de aceite 5W30 a la 1234 BCD',
    });

    // pistas al LLM: tipos y lo dictado; nada de ids ni matrículas
    const sent = (completeJson.mock.calls.at(-1)![0] as { user: string }).user;
    expect(sent).toContain('Borrador actual');
    expect(sent).toContain('ADD_LABOR | trabajo: embrague | minutos: 90');
    expect(sent).not.toMatch(/s-1|s-2|wo-1|veh-1|1234|BCD/);
    expect(sent).toContain('[MATRICULA_1]');

    expect(out.revision).toBe(draft.revision + 1);
    expect(out.status).toBe('OPEN');
    expect(out.actions.map((a) => a.type)).toEqual([
      'ADD_LABOR',
      'ADD_MATERIAL',
    ]);
    // misma acción (mismo tipo y pista): se conserva el trabajo elegido y los minutos corregidos
    expect(out.actions[0].resolved).toMatchObject({
      serviceId: 's-2',
      minutes: 45,
    });
    expect(out).toMatchObject({
      usedAi: true,
      transcript: 'y además 4 litros de aceite 5W30 a la 1234 BCD',
      source: 'TEXT',
    });
  });

  it('si lo dictado cambia (otros minutos) manda lo nuevo; si cambia la pista, no se conserva nada', async () => {
    const { service, completeJson, draft } = await draftWithChoice();
    completeJson.mockResolvedValueOnce(llm(labor('embrague', 120)));
    const same = await service.redictate(T, M, draft.id, {
      revision: draft.revision,
      text: 'mejor dos horas por el embrague',
    });
    expect(same.actions[0].resolved).toMatchObject({
      serviceId: 's-2',
      minutes: 120,
    });

    completeJson.mockResolvedValueOnce(llm(labor('frenos')));
    const other = await service.redictate(T, M, same.id, {
      revision: same.revision,
      text: 'no, a la 1234 BCD de los frenos',
    });
    expect(other.actions[0].resolved.serviceId).not.toBe('s-2');
    expect(other.actions[0].resolved.minutes).toBe(90);
  });

  it('lo elegido que ya no vale se descarta y queda la resolución nueva', async () => {
    const { service, completeJson, draft, db } = await draftWithChoice();
    // el trabajo elegido desaparece de la OT
    db.services = db.services.filter((s) => s.id !== 's-2');
    completeJson.mockResolvedValueOnce(llm(labor('embrague')));
    const out = await service.redictate(T, M, draft.id, {
      revision: draft.revision,
      text: 'a la 1234 BCD por el embrague',
    });
    expect(out.actions[0].resolved.serviceId).toBe('s-1');
  });

  it('sin IA: vuelve a analizar el texto y sustituye las acciones', async () => {
    const { service, settings, draft, completeJson } = await draftWithChoice();
    settings.isVoiceAiAllowed.mockResolvedValue(false);
    const calls = completeJson.mock.calls.length;
    const out = await service.redictate(T, M, draft.id, {
      revision: draft.revision,
      text: 'empieza fichaje en la 1234 BCD',
    });
    expect(out.actions.map((a) => a.type)).toEqual(['CLOCK_START']);
    expect(out.usedAi).toBe(false);
    expect(out.revision).toBe(draft.revision + 1);
    expect(completeJson.mock.calls.length).toBe(calls);
  });

  it('sin IA y un texto que no entiende: el borrador se queda sin acciones y con el aviso', async () => {
    const { service, settings, draft } = await draftWithChoice();
    settings.isVoiceAiAllowed.mockResolvedValue(false);
    const out = await service.redictate(T, M, draft.id, {
      revision: draft.revision,
      text: 'hora y media de mano de obra',
    });
    expect(out.actions).toEqual([]);
    expect(out.notice).toMatch(/no está incluido en el plan/);
    expect(out.notUnderstood).toEqual(['hora y media de mano de obra']);
  });

  it('con la feature y sin LLM configurado el aviso es "Falta configurar la IA del taller."', async () => {
    const { service, aiSettings, draft } = await draftWithChoice();
    aiSettings.resolve.mockResolvedValue(null);
    const out = await service.redictate(T, M, draft.id, {
      revision: draft.revision,
      text: 'dos horas por el embrague',
    });
    expect(out.notice).toBe('Falta configurar la IA del taller.');
  });

  it('con audio: transcribe, marca VOICE_CLOUD y el proveedor', async () => {
    const { service, transcribe, draft } = await draftWithChoice();
    transcribe.mockResolvedValueOnce({ text: 'dos horas por el embrague' });
    const out = await service.redictate(
      T,
      M,
      draft.id,
      { revision: draft.revision },
      audio(),
    );
    expect(out).toMatchObject({
      source: 'VOICE_CLOUD',
      sttProvider: 'GROQ_WHISPER',
      transcript: 'dos horas por el embrague',
    });
  });

  it('un fallo de la IA no borra el borrador: 502 con el motivo y nada cambia', async () => {
    const { service, completeJson, draft, db } = await draftWithChoice();
    completeJson.mockRejectedValueOnce(new AiProviderError('x', 'TIMEOUT'));
    const error = await failure(
      service.redictate(T, M, draft.id, {
        revision: draft.revision,
        text: 'dos horas por el embrague',
      }),
    );
    expect(status(error)).toBe(502);
    expect(error.message).toMatch(
      /La IA que interpreta la frase tardó demasiado/,
    );
    const row = db.drafts.find((d) => d.id === draft.id)!;
    expect(row.revision).toBe(draft.revision);
    expect(row.actions[0].resolved.serviceId).toBe('s-2');
    expect(row.transcript).toBe(draft.transcript);
  });

  it('solo el autor (404 para otros, incluso un administrador), solo OPEN (409) y revisión al día (409)', async () => {
    const { service, draft, db } = await draftWithChoice();
    const body = { revision: draft.revision, text: 'por el embrague' };
    expect(status(await failure(service.redictate(T, A, draft.id, body)))).toBe(
      404,
    );
    expect(
      status(await failure(service.redictate('tenant-2', M, draft.id, body))),
    ).toBe(404);
    expect(
      status(
        await failure(
          service.redictate(T, M, draft.id, { ...body, revision: 99 }),
        ),
      ),
    ).toBe(409);
    db.drafts.find((d) => d.id === draft.id)!.status = 'PENDING_APPROVAL';
    expect(status(await failure(service.redictate(T, M, draft.id, body)))).toBe(
      409,
    );
  });

  it('con acciones ya aplicadas no se puede volver a hablar (se repetirían al confirmar)', async () => {
    const { service, draft, db } = await draftWithChoice();
    db.drafts.find((d) => d.id === draft.id)!.actions[0].status = 'APPLIED';
    const error = await failure(
      service.redictate(T, M, draft.id, {
        revision: draft.revision,
        text: 'por el embrague',
      }),
    );
    expect(status(error)).toBe(409);
  });

  it('aplica limitador y las mismas reglas de audio y texto (inválidos no gastan cupo)', async () => {
    const { service, draft, limiter } = await draftWithChoice();
    const acquire = jest.spyOn(limiter, 'acquire');
    const base = { revision: draft.revision };
    expect(status(await failure(service.redictate(T, M, draft.id, base)))).toBe(
      400,
    );
    expect(
      status(
        await failure(
          service.redictate(T, M, draft.id, base, audio(Buffer.from('txt'))),
        ),
      ),
    ).toBe(415);
    expect(acquire).not.toHaveBeenCalled();
    await service.redictate(T, M, draft.id, {
      ...base,
      text: 'por el embrague',
    });
    expect(acquire).toHaveBeenCalledTimes(1);
  });

  it('todo va acotado al taller del JWT', async () => {
    const { service, draft, db } = await draftWithChoice();
    await service.redictate(T, M, draft.id, {
      revision: draft.revision,
      text: 'por el embrague',
    });
    db.expectAllScopedTo(T);
  });
});
