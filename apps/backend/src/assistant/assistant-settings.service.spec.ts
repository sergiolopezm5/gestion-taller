import { ConfigService } from '@nestjs/config';
import { Role } from '@prisma/client';
import { CredentialCryptoService } from '../calendar-integrations/lib/credential-crypto.service';
import { AssistantApplierRegistry } from './assistant-applier.registry';
import { AssistantSettingsService } from './assistant-settings.service';
import { ASSISTANT_ACTION_TYPES } from './lib/assistant.types';

const TENANT = 'tenant-1';
const API_KEY = 'sk-super-secreta-1234567890abcd';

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
  );
  const service = new AssistantSettingsService(prisma as any, crypto, registry);
  return { service, prisma, crypto, registry, stored: () => row };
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

    it('con voiceAiAllowed ya no falta PLAN, y el STT sigue siendo BROWSER aunque haya otro configurado', async () => {
      const { service } = build({
        voiceAiAllowed: true,
        voiceSttProvider: 'OPENAI',
        voiceSttApiKeyEncrypted: 'x',
      });
      const caps = await service.getCapabilities(TENANT, Role.ADMIN);
      expect(caps.missing).not.toContain('PLAN');
      expect(caps.missing).not.toContain('STT_KEY');
      expect(caps.stt).toEqual({ effective: 'BROWSER', configured: 'OPENAI' });
    });

    it('proveedor en la nube sin clave: missing incluye STT_KEY', async () => {
      const { service } = build({
        voiceAiAllowed: true,
        voiceSttProvider: 'OPENAI',
      });
      expect(
        (await service.getCapabilities(TENANT, Role.ADMIN)).missing,
      ).toEqual(['STT_KEY']);
    });

    it('asistente desactivado se refleja en enabled', async () => {
      const { service } = build({ voiceAssistantEnabled: false });
      expect((await service.getCapabilities(TENANT, Role.ADMIN)).enabled).toBe(
        false,
      );
    });

    it.each(['ADD_LABOR', 'ADD_MATERIAL', 'CREATE_WORK_ORDER'] as const)(
      '%s sale como "Disponible próximamente" para todos los roles',
      async (type) => {
        const { service } = build();
        for (const role of Object.values(Role)) {
          const caps = await service.getCapabilities(TENANT, role);
          expect(caps.actions[type]).toEqual({
            mode: 'BLOCKED',
            reason: 'Disponible próximamente',
          });
        }
      },
    );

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
