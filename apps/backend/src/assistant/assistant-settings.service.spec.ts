import { ConfigService } from '@nestjs/config';
import { Role } from '@prisma/client';
import { CredentialCryptoService } from '../calendar-integrations/lib/credential-crypto.service';
import { AssistantApplierRegistry } from './assistant-applier.registry';
import { AssistantSettingsService } from './assistant-settings.service';
import { ASSISTANT_ACTION_TYPES } from './lib/assistant.types';

const TENANT = 'tenant-1';
const API_KEY = 'sk-super-secreta-1234567890abcd';

const AI_GROQ = {
  provider: 'OPENAI_COMPATIBLE',
  apiKey: 'groq-ai-key',
  model: 'm',
  baseUrl: 'https://api.groq.com/openai/v1',
};
const AI_OTHER = {
  provider: 'OPENAI_COMPATIBLE',
  apiKey: 'otra',
  model: 'm',
  baseUrl: 'https://llm.example.org/v1',
};

/** Ajustes con la feature y la clave propia cifrada, como las guarda `update`. */
function withKey(extra: Record<string, unknown> = {}) {
  const crypto = new CredentialCryptoService({
    get: () => 'a'.repeat(64),
    getOrThrow: () => 'a'.repeat(64),
  } as unknown as ConfigService);
  const enc = crypto.encrypt(API_KEY);
  return {
    voiceAiAllowed: true,
    voiceSttApiKeyEncrypted: enc.encryptedPassword,
    voiceSttApiKeyIv: enc.credentialIv,
    voiceSttApiKeyAuthTag: enc.credentialAuthTag,
    ...extra,
  };
}

function build(initial: Record<string, unknown> | null = null) {
  let row: Record<string, any> | null = initial ? { ...initial } : null;
  const prisma = {
    tenantSettings: {
      findFirst: jest.fn(async () => (row ? { ...row } : null)),
      upsert: jest.fn(async ({ where, update, create }: any) => {
        row = row ? { ...row, ...update } : { ...create };
        return { ...row, where };
      }),
    },
  };
  const crypto = new CredentialCryptoService({
    get: () => 'a'.repeat(64),
    getOrThrow: () => 'a'.repeat(64),
  } as unknown as ConfigService);
  const registry = new AssistantApplierRegistry(
    {} as any,
    { startOwn: jest.fn(), stopEntry: jest.fn() } as any,
    {} as any,
    {} as any,
    {} as any,
  );
  const aiSettings = { resolve: jest.fn().mockResolvedValue(null) };
  const service = new AssistantSettingsService(
    prisma as any,
    crypto,
    registry,
    aiSettings as any,
  );
  return { service, prisma, crypto, registry, aiSettings, stored: () => row };
}

describe('AssistantSettingsService', () => {
  it('sin fila de ajustes: activo, sin IA, sin proveedor elegido (null) y sin clave', async () => {
    const { service } = build();
    expect(await service.get(TENANT)).toEqual({
      enabled: true,
      voiceAiAllowed: false,
      sttProvider: null,
      sttModel: null,
      hasApiKey: false,
      apiKeyPreview: null,
    });
    expect(await service.isEnabled(TENANT)).toBe(true);
  });

  it('las lecturas filtran por el tenantId del argumento', async () => {
    const { service, prisma } = build();
    await service.get(TENANT);
    await service.isEnabled(TENANT);
    for (const [arg] of prisma.tenantSettings.findFirst.mock.calls as any[])
      expect(arg.where.tenantId).toBe(TENANT);
  });

  it('la clave se guarda cifrada, solo se devuelve apiKeyPreview y nunca la clave', async () => {
    const { service, stored, prisma, crypto } = build();
    const out = await service.update(TENANT, { apiKey: API_KEY });
    expect(JSON.stringify(out)).not.toContain(API_KEY);
    expect(out).toMatchObject({
      hasApiKey: true,
      apiKeyPreview: API_KEY.slice(-4),
    });
    expect(Object.keys(out)).not.toContain('apiKey');
    const row = stored()!;
    expect(row.voiceSttApiKeyEncrypted).toBeTruthy();
    expect(row.voiceSttApiKeyEncrypted).not.toContain(API_KEY);
    expect(JSON.stringify(row)).not.toContain(API_KEY);
    expect(
      crypto.decrypt({
        encryptedPassword: row.voiceSttApiKeyEncrypted,
        credentialIv: row.voiceSttApiKeyIv,
        credentialAuthTag: row.voiceSttApiKeyAuthTag,
      }),
    ).toBe(API_KEY);
    // El upsert queda acotado al taller del JWT.
    const [arg] = prisma.tenantSettings.upsert.mock.calls[0] as any[];
    expect(arg.where).toEqual({ tenantId: TENANT });
    expect(arg.create.tenantId).toBe(TENANT);
  });

  it('apiKey vacía o null borra la clave guardada', async () => {
    const { service, stored } = build();
    await service.update(TENANT, { apiKey: API_KEY });
    for (const empty of ['', '   ', null]) {
      await service.update(TENANT, { apiKey: API_KEY });
      const out = await service.update(TENANT, { apiKey: empty });
      expect(out).toMatchObject({ hasApiKey: false, apiKeyPreview: null });
      expect(stored()).toMatchObject({
        voiceSttApiKeyEncrypted: null,
        voiceSttApiKeyIv: null,
        voiceSttApiKeyAuthTag: null,
      });
    }
  });

  it('un PATCH sin apiKey no toca la clave existente', async () => {
    const { service } = build();
    await service.update(TENANT, { apiKey: API_KEY });
    const out = await service.update(TENANT, {
      enabled: false,
      sttModel: ' m ',
    });
    expect(out).toMatchObject({
      enabled: false,
      sttModel: 'm',
      hasApiKey: true,
    });
  });

  it('el servicio nunca escribe voiceAiAllowed aunque llegue en el dto', async () => {
    const { service, prisma } = build({ voiceAiAllowed: false });
    await service.update(TENANT, {
      enabled: true,
      voiceAiAllowed: true,
    } as any);
    const [arg] = prisma.tenantSettings.upsert.mock.calls[0] as any[];
    expect(JSON.stringify(arg)).not.toContain('voiceAiAllowed');
    expect((await service.get(TENANT)).voiceAiAllowed).toBe(false);
  });

  describe('getCapabilities', () => {
    it('sin voiceAiAllowed: missing incluye PLAN y el STT efectivo es BROWSER', async () => {
      const { service } = build({
        voiceAssistantEnabled: true,
        voiceAiAllowed: false,
      });
      const caps = await service.getCapabilities(TENANT, Role.MECHANIC);
      expect(caps.missing).toContain('PLAN');
      expect(caps.voiceAiAllowed).toBe(false);
      expect(caps.stt.effective).toBe('BROWSER');
      expect(caps.stt.configured).toBeNull();
    });

    it('con voiceAiAllowed y un proveedor con clave propia: efectivo = el elegido, sin STT_KEY', async () => {
      const { service, aiSettings } = build(
        withKey({ voiceSttProvider: 'OPENAI' }),
      );
      aiSettings.resolve.mockResolvedValue(AI_OTHER);
      const caps = await service.getCapabilities(TENANT, Role.ADMIN);
      expect(caps.missing).toEqual([]);
      expect(caps.stt).toEqual({ effective: 'OPENAI', configured: 'OPENAI' });
    });

    it('proveedor en la nube sin clave: missing incluye STT_KEY y no cambia solo al navegador', async () => {
      const { service, aiSettings } = build({
        voiceAiAllowed: true,
        voiceSttProvider: 'OPENAI',
      });
      aiSettings.resolve.mockResolvedValue(AI_OTHER);
      const caps = await service.getCapabilities(TENANT, Role.ADMIN);
      expect(caps.missing).toEqual(['STT_KEY']);
      expect(caps.stt.effective).toBe('OPENAI');
    });

    it('sin la feature solo falta PLAN, aunque haya un proveedor de nube guardado', async () => {
      const { service } = build({
        voiceAiAllowed: false,
        voiceSttProvider: 'GEMINI',
      });
      const caps = await service.getCapabilities(TENANT, Role.ADMIN);
      expect(caps.missing).toEqual(['PLAN']);
      expect(caps.stt).toEqual({ effective: 'BROWSER', configured: 'GEMINI' });
    });

    it('con la feature y sin LLM: AI_CONFIG; sin ajuste elegido y sin clave: también STT_KEY (Groq)', async () => {
      const { service } = build({ voiceAiAllowed: true });
      const caps = await service.getCapabilities(TENANT, Role.ADMIN);
      expect(caps.missing).toEqual(['AI_CONFIG', 'STT_KEY']);
      expect(caps.stt).toEqual({ effective: 'GROQ_WHISPER', configured: null });
    });

    it('la respuesta no lleva claves ni su IV', async () => {
      const { service } = build(withKey({ voiceSttProvider: 'OPENAI' }));
      const caps = await service.getCapabilities(TENANT, Role.ADMIN);
      expect(JSON.stringify(caps)).not.toContain(API_KEY);
      expect(JSON.stringify(caps)).not.toMatch(/Iv|AuthTag|Encrypted/);
    });

    it('asistente desactivado se refleja en enabled', async () => {
      const { service } = build({ voiceAssistantEnabled: false });
      expect((await service.getCapabilities(TENANT, Role.ADMIN)).enabled).toBe(
        false,
      );
    });

    it('MO, material y crear OT salen con la política de la matriz de roles (applier registrado)', async () => {
      const { service } = build();
      const expected: Record<string, Record<Role, string>> = {
        ADD_LABOR: {
          MECHANIC: 'APPROVAL',
          RECEPTIONIST: 'APPROVAL',
          ADMINISTRATION: 'APPROVAL',
          ADMIN: 'TAP',
          SUPERADMIN: 'TAP',
        },
        ADD_MATERIAL: {
          MECHANIC: 'APPROVAL',
          RECEPTIONIST: 'APPROVAL',
          ADMINISTRATION: 'APPROVAL',
          ADMIN: 'TAP',
          SUPERADMIN: 'TAP',
        },
        CREATE_WORK_ORDER: {
          MECHANIC: 'BLOCKED',
          RECEPTIONIST: 'TAP',
          ADMINISTRATION: 'BLOCKED',
          ADMIN: 'TAP',
          SUPERADMIN: 'TAP',
        },
      };
      for (const [type, byRole] of Object.entries(expected))
        for (const role of Object.values(Role)) {
          const caps = await service.getCapabilities(TENANT, role);
          expect(caps.actions[type].mode).toBe(byRole[role]);
        }
    });

    it('una acción sin applier registrado sale como "Disponible próximamente"', async () => {
      const { service, registry } = build();
      registry.unregister('ADD_LABOR');
      const caps = await service.getCapabilities(TENANT, Role.ADMIN);
      expect(caps.actions.ADD_LABOR).toEqual({
        mode: 'BLOCKED',
        reason: 'Disponible próximamente',
      });
    });

    it('fichajes por rol: R y AD bloqueados al iniciar, M/A/SA directo, todos pueden parar', async () => {
      const { service } = build();
      const expectStart: Record<Role, string> = {
        MECHANIC: 'TAP',
        ADMIN: 'TAP',
        SUPERADMIN: 'TAP',
        RECEPTIONIST: 'BLOCKED',
        ADMINISTRATION: 'BLOCKED',
      };
      for (const role of Object.values(Role)) {
        const caps = await service.getCapabilities(TENANT, role);
        expect(caps.actions.CLOCK_START.mode).toBe(expectStart[role]);
        expect(caps.actions.CLOCK_STOP.mode).toBe('TAP');
        expect(Object.keys(caps.actions).sort()).toEqual(
          [...ASSISTANT_ACTION_TYPES].sort(),
        );
      }
      const r = await service.getCapabilities(TENANT, Role.RECEPTIONIST);
      expect(r.actions.CLOCK_START.reason).toBe('Tu rol no ficha');
    });

    it('con un applier ficticio registrado, el estado por rol cambia (M/R/AD aprobación, A directo)', async () => {
      const { service, registry } = build();
      registry.register('ADD_LABOR', { apply: jest.fn() });
      for (const role of [
        Role.MECHANIC,
        Role.RECEPTIONIST,
        Role.ADMINISTRATION,
      ])
        expect(
          (await service.getCapabilities(TENANT, role)).actions.ADD_LABOR.mode,
        ).toBe('APPROVAL');
      for (const role of [Role.ADMIN, Role.SUPERADMIN])
        expect(
          (await service.getCapabilities(TENANT, role)).actions.ADD_LABOR.mode,
        ).toBe('TAP');
    });
  });
});

describe('AssistantSettingsService.resolveStt (D-094)', () => {
  it.each([
    // [voiceAiAllowed, guardado, efectivo]
    [true, null, 'GROQ_WHISPER'],
    [false, null, 'BROWSER'],
    [true, 'BROWSER', 'BROWSER'],
    [false, 'BROWSER', 'BROWSER'],
    [true, 'OPENAI', 'OPENAI'],
    [true, 'GEMINI', 'GEMINI'],
    [true, 'GROQ_WHISPER', 'GROQ_WHISPER'],
    [false, 'OPENAI', 'BROWSER'],
    [false, 'GROQ_WHISPER', 'BROWSER'],
  ])(
    'feature=%s guardado=%s -> efectivo %s',
    async (allowed, saved, effective) => {
      const { service } = build({
        voiceAiAllowed: allowed,
        voiceSttProvider: saved,
      });
      const stt = await service.resolveStt(TENANT);
      expect(stt.effective).toBe(effective);
      expect(stt.configured).toBe(saved);
    },
  );

  it('sin fila de ajustes: Navegador', async () => {
    const { service } = build();
    expect((await service.resolveStt(TENANT)).effective).toBe('BROWSER');
  });

  it('usa la clave propia descifrada y el modelo por defecto o el guardado', async () => {
    const { service } = build(withKey({ voiceSttProvider: 'OPENAI' }));
    expect(await service.resolveStt(TENANT)).toMatchObject({
      effective: 'OPENAI',
      apiKey: API_KEY,
      model: 'gpt-4o-mini-transcribe',
    });
    const other = build(
      withKey({ voiceSttProvider: 'OPENAI', voiceSttModel: 'whisper-1' }),
    );
    expect((await other.service.resolveStt(TENANT)).model).toBe('whisper-1');
  });

  it('la clave propia tiene prioridad sobre la de IA del mismo servicio', async () => {
    const { service, aiSettings } = build(withKey());
    aiSettings.resolve.mockResolvedValue(AI_GROQ);
    expect((await service.resolveStt(TENANT)).apiKey).toBe(API_KEY);
  });

  it('sin clave propia reutiliza la de IA si es del mismo servicio (Groq con Groq)', async () => {
    const { service, aiSettings } = build({ voiceAiAllowed: true });
    aiSettings.resolve.mockResolvedValue(AI_GROQ);
    expect(await service.resolveStt(TENANT)).toMatchObject({
      effective: 'GROQ_WHISPER',
      apiKey: 'groq-ai-key',
      aiConfigured: true,
    });
  });

  it('Gemini reutiliza la clave de Gemini, pero OpenAI no usa la de Groq', async () => {
    const gemini = build({ voiceAiAllowed: true, voiceSttProvider: 'GEMINI' });
    gemini.aiSettings.resolve.mockResolvedValue({
      provider: 'GEMINI',
      apiKey: 'g-key',
      model: 'm',
      baseUrl: null,
    });
    expect((await gemini.service.resolveStt(TENANT)).apiKey).toBe('g-key');

    const openai = build({ voiceAiAllowed: true, voiceSttProvider: 'OPENAI' });
    openai.aiSettings.resolve.mockResolvedValue(AI_GROQ);
    const stt = await openai.service.resolveStt(TENANT);
    expect(stt.effective).toBe('OPENAI');
    expect(stt.apiKey).toBeNull();
  });

  it('con un LLM de otro servicio no reutiliza su clave (y no cambia de proveedor)', async () => {
    const { service, aiSettings } = build({ voiceAiAllowed: true });
    aiSettings.resolve.mockResolvedValue(AI_OTHER);
    expect(await service.resolveStt(TENANT)).toMatchObject({
      effective: 'GROQ_WHISPER',
      apiKey: null,
    });
  });

  it('una clave propia que ya no se puede descifrar cuenta como ausente', async () => {
    const { service } = build(
      withKey({ voiceSttApiKeyAuthTag: 'AAAAAAAAAAAAAAAAAAAAAA==' }),
    );
    expect((await service.resolveStt(TENANT)).apiKey).toBeNull();
  });

  it('sin la feature no consulta la IA ni descifra nada', async () => {
    const { service, aiSettings } = build(withKey({ voiceAiAllowed: false }));
    const stt = await service.resolveStt(TENANT);
    expect(stt).toMatchObject({ effective: 'BROWSER', apiKey: null });
    expect(aiSettings.resolve).not.toHaveBeenCalled();
  });
});
