/**
 * T-0020 · huecos de seguridad que no cubrían los specs anteriores del asistente.
 *  C: ids ajenos en confirm/approve (sin filtrar existencia) y visibilidad de borradores.
 *  E: el audio no se guarda y los errores/logs no llevan transcripción, claves ni tokens.
 */
import { HttpException, Logger } from '@nestjs/common';
import { Role } from '@prisma/client';
import * as fs from 'fs';
import { AiProviderError } from '../ai/ai.types';
import { AssistantApplierRegistry } from './assistant-applier.registry';
import { AssistantCleanupService } from './assistant-cleanup.service';
import { AssistantDraftsService } from './assistant-drafts.service';
import { AssistantInterpreterService } from './assistant-interpreter.service';
import { AssistantRateLimiterService } from './assistant-rate-limiter.service';
import { AssistantResolverService } from './assistant-resolver.service';
import { AssistantTranscriberService } from './assistant-transcriber.service';
import { ASSISTANT_LIMITS } from './lib/assistant-limits';
import { buildHarness, llmJson, T, T2 } from './testing/harness';
import { draftRow, FakeAssistantPrisma } from './testing/fake-prisma';

const M = { userId: 'u-m', role: Role.MECHANIC };
const R = { userId: 'u-r', role: Role.RECEPTIONIST };
const AD = { userId: 'u-ad', role: Role.ADMINISTRATION };
const A = { userId: 'u-a', role: Role.ADMIN };
const SA = { userId: 'u-sa', role: Role.SUPERADMIN };

// ================================================================ C · ids ajenos al aplicar
describe('C · confirm/approve con ids manipulados en la BD: FAILED sin filtrar existencia', () => {
  const FOREIGN = 'foreign-id-777';
  const MISSING = 'missing-id-888';

  /** Borrador creado de verdad y luego manipulado en la BD, como haría quien tocase el JSON. */
  async function tampered(
    completion: unknown,
    text: string,
    author: { userId: string; role: Role },
    patch: Record<string, unknown>,
  ) {
    const h = buildHarness({ completion: llmJson(completion) });
    h.db.workOrders.push({
      id: FOREIGN,
      tenantId: T2,
      internalNumber: 'OT-9',
      title: null,
      status: 'IN_PROGRESS',
      createdAt: new Date(),
      vehiclePlateText: null,
      invoicedAt: null,
      vehicleId: 'veh-x',
      vehicle: { plate: '9999ZZZ' },
    });
    h.db.services.push({
      id: FOREIGN,
      tenantId: T2,
      workOrderId: FOREIGN,
      name: 'Ajeno',
      status: 'DRAFT',
      position: 0,
      createdAt: new Date(),
      labors: [],
    });
    h.db.vehicles.push({
      id: FOREIGN,
      tenantId: T2,
      plate: '9999 ZZZ',
      brand: null,
      model: null,
      customerId: 'c-x',
    });
    h.db.inventoryItems.push({
      id: FOREIGN,
      tenantId: T2,
      material: { id: 'm-x', unit: 'L' },
    });
    const created = await h.service.create(T, author, { text });
    Object.assign(h.db.drafts[0].actions[0].resolved, patch);
    return { h, created };
  }
  const CASES = [
    [
      'ADD_LABOR · workOrderId',
      {
        plate: '[MATRICULA_1]',
        actions: [{ type: 'ADD_LABOR', jobHint: 'embrague', minutes: 60 }],
      },
      'una hora de mano de obra a la 1234 BCD por el embrague',
      (id: string) => ({ workOrderId: id }),
    ],
    [
      'ADD_LABOR · serviceId',
      {
        plate: '[MATRICULA_1]',
        actions: [{ type: 'ADD_LABOR', jobHint: 'embrague', minutes: 60 }],
      },
      'una hora de mano de obra a la 1234 BCD por el embrague',
      (id: string) => ({ serviceId: id }),
    ],
    [
      'ADD_MATERIAL · inventoryItemId',
      {
        plate: '[MATRICULA_1]',
        actions: [
          {
            type: 'ADD_MATERIAL',
            query: 'aceite 5W30',
            quantity: 4,
            unit: 'L',
            jobHint: 'embrague',
          },
        ],
      },
      '4 litros de aceite 5W30 a la 1234 BCD en el embrague',
      (id: string) => ({ inventoryItemId: id }),
    ],
    [
      'ADD_MATERIAL · workOrderId',
      {
        plate: '[MATRICULA_1]',
        actions: [
          {
            type: 'ADD_MATERIAL',
            query: 'aceite 5W30',
            quantity: 4,
            unit: 'L',
            jobHint: 'embrague',
          },
        ],
      },
      '4 litros de aceite 5W30 a la 1234 BCD en el embrague',
      (id: string) => ({ workOrderId: id }),
    ],
    [
      'CREATE_WORK_ORDER · vehicleId',
      {
        plate: '[MATRICULA_1]',
        actions: [
          {
            type: 'CREATE_WORK_ORDER',
            jobs: [{ name: 'revisión', minutes: 30 }],
            note: null,
          },
        ],
      },
      'abre una OT a la 1234 BCD, revisión',
      (id: string) => ({ vehicleId: id }),
    ],
  ] as const;

  const writers = (h: ReturnType<typeof buildHarness>) => [
    h.workOrderServices.createLabor,
    h.workOrderServices.createService,
    h.workOrderParts.create,
    h.workOrders.create,
  ];

  it.each(CASES)(
    '%s: ADMIN confirma → FAILED, sin escribir y con el mismo motivo que un id inexistente',
    async (_n, completion, text, patch) => {
      const reasons: (string | null)[] = [];
      for (const id of [FOREIGN, MISSING]) {
        const { h, created } = await tampered(completion, text, A, patch(id));
        const out = await h.service.confirm(T, A, created.id);
        expect(out.actions[0].status).toBe('FAILED');
        reasons.push(out.actions[0].error);
        for (const w of writers(h)) expect(w).not.toHaveBeenCalled();
        expect(
          JSON.stringify([out.actions[0].error, out.actions[0].result]),
        ).not.toContain(id);
      }
      expect(reasons[0]).toEqual(expect.any(String));
      // no distingue «es de otro taller» de «no existe»
      expect(reasons[0]).toBe(reasons[1]);
    },
  );

  it.each(CASES.filter(([n]) => !n.startsWith('CREATE')))(
    '%s: autor sin permiso → approve del ADMIN del taller → FAILED sin escribir; el aprobador queda registrado',
    async (_n, completion, text, patch) => {
      const { h, created } = await tampered(
        completion,
        text,
        M,
        patch(FOREIGN),
      );
      const confirmed = await h.service.confirm(T, M, created.id);
      expect(confirmed.status).toBe('PENDING_APPROVAL');
      const out = await h.service.approve(T, A, created.id);
      expect(out.actions[0].status).toBe('FAILED');
      expect(
        JSON.stringify([out.actions[0].error, out.actions[0].result]),
      ).not.toContain(FOREIGN);
      for (const w of writers(h)) expect(w).not.toHaveBeenCalled();
      expect(h.db.drafts[0]).toMatchObject({
        authorUserId: M.userId,
        approvedByUserId: A.userId,
      });
    },
  );

  it('un ADMIN de otro taller no puede ni confirmar, ni aprobar, ni rechazar, ni descartar el borrador (404)', async () => {
    const h = buildHarness({
      completion: llmJson({
        plate: '[MATRICULA_1]',
        actions: [{ type: 'ADD_LABOR', jobHint: 'embrague', minutes: 60 }],
      }),
    });
    const created = await h.service.create(T, M, {
      text: 'una hora a la 1234 BCD',
    });
    await h.service.confirm(T, M, created.id);
    for (const call of [
      () => h.service.approve(T2, SA, created.id),
      () => h.service.reject(T2, A, created.id, 'no'),
      () => h.service.confirm(T2, A, created.id),
      () => h.service.discard(T2, A, created.id),
      () => h.service.get(T2, A, created.id),
    ])
      await expect(call()).rejects.toMatchObject({ status: 404 });
    expect(h.workOrderServices.createLabor).not.toHaveBeenCalled();
    expect(h.db.drafts[0].status).toBe('PENDING_APPROVAL');
    expect(h.db.drafts[0].approvedByUserId).toBeNull();
  });
});

// ================================================================ C · visibilidad de borradores
describe('C · quién ve qué borradores', () => {
  function seeded() {
    const h = buildHarness();
    h.db.drafts.push(
      draftRow({ id: 'open-m', authorUserId: M.userId, status: 'OPEN' }),
      draftRow({
        id: 'pend-m',
        authorUserId: M.userId,
        status: 'PENDING_APPROVAL',
      }),
      draftRow({ id: 'open-r', authorUserId: R.userId, status: 'OPEN' }),
    );
    return h;
  }

  it('ni R, ni AD ni M leen, corrigen, confirman, descartan o vuelven a hablar sobre el borrador de otro (404)', async () => {
    const h = seeded();
    for (const actor of [R, AD]) {
      await expect(h.service.get(T, actor, 'open-m')).rejects.toMatchObject({
        status: 404,
      });
      await expect(
        h.service.update(T, actor, 'open-m', { revision: 0 } as any),
      ).rejects.toMatchObject({ status: 404 });
      await expect(h.service.confirm(T, actor, 'open-m')).rejects.toMatchObject(
        { status: 404 },
      );
      await expect(h.service.discard(T, actor, 'open-m')).rejects.toMatchObject(
        { status: 404 },
      );
      await expect(
        h.service.redictate(T, actor, 'open-m', {
          revision: 0,
          text: 'otra cosa',
        } as any),
      ).rejects.toMatchObject({ status: 404 });
    }
    await expect(h.service.get(T, M, 'open-r')).rejects.toMatchObject({
      status: 404,
    });
    expect(h.db.drafts.map((d) => d.revision)).toEqual([0, 0, 0]);
    expect(h.completeJson).not.toHaveBeenCalled();
  });

  it('el administrador no puede volver a hablar sobre el borrador de otro, tampoco en «Por aprobar»', async () => {
    const h = seeded();
    for (const admin of [A, SA])
      await expect(
        h.service.redictate(T, admin, 'pend-m', {
          revision: 0,
          text: 'cambia todo',
        } as any),
      ).rejects.toMatchObject({ status: 404 });
    expect(h.completeJson).not.toHaveBeenCalled();
  });

  it('la bandeja «por aprobar» solo se abre a ADMIN y SA, aunque se pida otro estado', async () => {
    const h = seeded();
    for (const actor of [M, R, AD])
      for (const status of [undefined, 'OPEN', 'APPLIED'] as const)
        await expect(
          h.service.list(T, actor, {
            scope: 'approval',
            ...(status ? { status } : {}),
          } as any),
        ).rejects.toMatchObject({ status: 403 });
    expect(h.db.assistantDraft.findMany).not.toHaveBeenCalled();
  });

  it('DOCUMENTA: ADMIN con scope=approval&status=OPEN lista los OPEN de otros usuarios de su taller (la bandeja usa PENDING_APPROVAL por defecto)', async () => {
    const h = seeded();
    h.db.drafts.push(
      draftRow({ id: 'foreign-open', tenantId: T2, status: 'OPEN' }),
    );
    const byDefault = await h.service.list(T, A, { scope: 'approval' } as any);
    expect(byDefault.items.map((i) => i.id)).toEqual(['pend-m']);
    const open = await h.service.list(T, A, {
      scope: 'approval',
      status: 'OPEN',
    } as any);
    expect(open.items.map((i) => i.id).sort()).toEqual(['open-m', 'open-r']);
  });
});

// ================================================================ E · audio y logs
describe('E · el audio no se guarda y los errores no filtran transcripción, claves ni tokens', () => {
  const MARKER = 'AUDIO-BYTES-SECRETOS';
  const WEBM = Buffer.concat([
    Buffer.from([0x1a, 0x45, 0xdf, 0xa3]),
    Buffer.from(MARKER),
  ]);
  const audio = {
    buffer: WEBM,
    mimetype: 'audio/webm;codecs=opus',
    size: WEBM.length,
  };
  const STT_KEY = 'gsk_CLAVE-STT-SECRETA-123';
  const LLM_KEY = 'sk-CLAVE-LLM-SECRETA-456';
  const SAID = 'FRASE-DICTADA-SECRETA';

  const LEVELS = ['log', 'warn', 'error', 'debug', 'verbose', 'fatal'] as const;
  let spies: jest.SpyInstance[] = [];
  afterEach(() => {
    spies.forEach((s) => s.mockRestore());
    spies = [];
  });
  const spyLogs = () => {
    for (const l of LEVELS)
      spies.push(jest.spyOn(Logger.prototype, l).mockImplementation());
    for (const l of ['log', 'warn', 'error', 'info', 'debug'] as const)
      spies.push(jest.spyOn(console, l).mockImplementation());
  };
  const logged = () =>
    JSON.stringify(spies.map((s) => s.mock.calls.map((c) => c.map(String))));

  function build() {
    const db = new FakeAssistantPrisma();
    const registry = new AssistantApplierRegistry(
      db as any,
      { startOwn: jest.fn(), stopEntry: jest.fn() } as any,
      { createService: jest.fn(), createLabor: jest.fn() } as any,
      { create: jest.fn() } as any,
      { create: jest.fn() } as any,
    );
    const settings = {
      isEnabled: jest.fn().mockResolvedValue(true),
      isVoiceAiAllowed: jest.fn().mockResolvedValue(true),
      resolveStt: jest.fn().mockResolvedValue({
        voiceAiAllowed: true,
        configured: null,
        effective: 'GROQ_WHISPER',
        model: 'whisper-large-v3-turbo',
        apiKey: STT_KEY,
        aiConfigured: true,
      }),
    };
    const completeJson = jest.fn().mockResolvedValue('{"actions":[]}');
    const transcribe = jest.fn().mockResolvedValue({ text: SAID });
    const aiSettings = {
      resolve: jest.fn().mockResolvedValue({
        provider: 'OPENAI_COMPATIBLE',
        apiKey: LLM_KEY,
        model: 'm',
      }),
      llmFor: jest.fn().mockReturnValue({ name: 'fake', completeJson }),
      sttFor: jest.fn().mockReturnValue({ name: 'fake-stt', transcribe }),
    };
    const limiter = new AssistantRateLimiterService();
    const transcriber = new AssistantTranscriberService(
      settings as any,
      aiSettings as any,
      limiter,
    );
    const service = new AssistantDraftsService(
      db as any,
      new AssistantResolverService(db as any),
      settings as any,
      registry,
      new AssistantInterpreterService(settings as any, aiSettings as any),
      limiter,
      transcriber,
    );
    return { db, service, transcriber, completeJson, transcribe };
  }

  const failure = async (p: Promise<unknown>) => {
    try {
      await p;
    } catch (e) {
      return e as HttpException;
    }
    throw new Error('debía fallar');
  };

  it('sin escritura a disco: ni fs síncrono, ni asíncrono, ni promesas, ni streams, al crear y al volver a hablar con audio', async () => {
    const names = [
      'writeFile',
      'writeFileSync',
      'appendFile',
      'appendFileSync',
      'createWriteStream',
      'open',
      'openSync',
      'mkdtemp',
      'mkdtempSync',
      'copyFile',
      'copyFileSync',
      'rename',
      'renameSync',
    ] as const;
    const fsSpies = names.map((n) =>
      jest.spyOn(fs as any, n).mockImplementation(() => {
        throw new Error(`fs.${n} llamado`);
      }),
    );
    const promiseSpies = (
      [
        'writeFile',
        'appendFile',
        'open',
        'mkdtemp',
        'copyFile',
        'rename',
      ] as const
    ).map((n) =>
      jest.spyOn(fs.promises as any, n).mockImplementation(async () => {
        throw new Error(`fs.promises.${n} llamado`);
      }),
    );
    try {
      const { service, db, transcribe } = build();
      const created = await service.create(T, M, {}, audio);
      await service.redictate(
        T,
        M,
        created.id,
        { revision: created.revision },
        audio,
      );
      // con fallo del STT también
      transcribe.mockRejectedValueOnce(new AiProviderError('x', 'TIMEOUT'));
      await failure(service.create(T, M, {}, audio));
      expect(transcribe).toHaveBeenCalledTimes(3);
      for (const s of [...fsSpies, ...promiseSpies])
        expect(s).not.toHaveBeenCalled();

      // ni en BD: ni los bytes (crudos, base64, hex) ni nada que no sea una columna conocida
      const stored = JSON.stringify([
        db.drafts,
        (db.assistantDraft.create as jest.Mock).mock.calls,
        (db.assistantDraft.updateMany as jest.Mock).mock.calls,
      ]);
      for (const needle of [
        MARKER,
        WEBM.toString('base64'),
        WEBM.toString('hex'),
      ])
        expect(stored).not.toContain(needle);
      for (const row of db.drafts)
        for (const value of Object.values(row))
          expect(Buffer.isBuffer(value)).toBe(false);
    } finally {
      [...fsSpies, ...promiseSpies].forEach((s) => s.mockRestore());
    }
  });

  it('un fallo del STT con la clave y la frase dentro del error original: ni logs ni respuesta los llevan', async () => {
    spyLogs();
    const { service, transcribe } = build();
    transcribe.mockRejectedValue(
      new Error(`401 Bearer ${STT_KEY} audio de ${SAID} ${MARKER}`),
    );
    const error = await failure(service.create(T, M, {}, audio));
    const shown = JSON.stringify(error.getResponse()) + error.message;
    const all = shown + logged();
    for (const secret of [STT_KEY, LLM_KEY, SAID, MARKER, 'Bearer'])
      expect(all).not.toContain(secret);
    expect(logged()).toMatch(/BAD_RESPONSE/);
  });

  it('un fallo del LLM con clave y texto en el error: el borrador sale con aviso genérico y los logs solo llevan el tipo', async () => {
    spyLogs();
    const { service, completeJson } = build();
    completeJson.mockRejectedValue(
      new Error(`fallo con ${LLM_KEY} y el texto ${SAID}`),
    );
    const out = await service.create(T, M, { text: `mano de obra ${SAID}` });
    expect(out.actions).toEqual([]);
    const shown = JSON.stringify({ notice: out.notice, actions: out.actions });
    for (const secret of [LLM_KEY, STT_KEY])
      expect(shown + logged()).not.toContain(secret);
    // el texto del usuario no se registra, aunque el error original lo trajera
    expect(logged()).not.toContain(SAID);
    expect(logged()).toMatch(/error/);
  });

  it('la prueba de clave STT con error: ni claves ni tokens en el resultado ni en los logs', async () => {
    spyLogs();
    const { transcriber, transcribe } = build();
    transcribe.mockRejectedValue(
      new Error(`403 ${STT_KEY} Bearer abc.def.ghi`),
    );
    const out = await transcriber.testConnection(T, 'u-a');
    expect(out.ok).toBe(false);
    const all = JSON.stringify(out) + logged();
    for (const secret of [STT_KEY, 'Bearer', 'abc.def.ghi'])
      expect(all).not.toContain(secret);
  });

  it('ni la clave del LLM ni la del STT viajan en el prompt al LLM', async () => {
    const { service, completeJson } = build();
    await service.create(T, M, {
      text: 'una hora de mano de obra por el embrague',
    });
    const [prompt, config] = completeJson.mock.calls[0];
    expect(JSON.stringify(prompt)).not.toMatch(
      new RegExp(`${LLM_KEY}|${STT_KEY}`),
    );
    expect(config.apiKey).toBe(LLM_KEY); // solo va en la configuración de la llamada
  });

  it('el borrador con su transcripción se borra por el cron al pasar los 30 días (de punta a punta)', async () => {
    const { service, db } = build();
    const created = await service.create(T, M, {
      text: `mano de obra ${SAID}`,
    });
    expect(db.drafts[0].transcript).toContain(SAID);
    const ttl = db.drafts[0].expiresAt.getTime() - Date.now();
    expect(Math.round(ttl / 86_400_000)).toBe(ASSISTANT_LIMITS.DRAFT_TTL_DAYS);
    const cleanup = new AssistantCleanupService(db as any);
    expect(
      await cleanup.deleteExpired(new Date(Date.now() + 29 * 86_400_000)),
    ).toBe(0);
    expect(
      await cleanup.deleteExpired(new Date(Date.now() + 31 * 86_400_000)),
    ).toBe(1);
    expect(db.drafts).toEqual([]);
    expect(created.id).toBeDefined();
  });
});
