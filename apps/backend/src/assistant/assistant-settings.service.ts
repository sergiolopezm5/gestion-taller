import { Injectable } from '@nestjs/common';
import { Role, VoiceSttProvider } from '@prisma/client';
import { CredentialCryptoService } from '../calendar-integrations/lib/credential-crypto.service';
import { PrismaService } from '../prisma/prisma.service';
import { TenantPrisma } from '../prisma/tenant-prisma';
import { AssistantApplierRegistry } from './assistant-applier.registry';
import { UpdateAssistantSettingsDto } from './dto/assistant.dto';
import { policyFor } from './lib/action-policy';
import { ASSISTANT_ACTION_TYPES } from './lib/assistant.types';

@Injectable()
export class AssistantSettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CredentialCryptoService,
    private readonly appliers: AssistantApplierRegistry,
  ) {}

  private readSettings(tenantId: string) {
    return this.prisma.tenantSettings.findFirst({
      where: TenantPrisma.where(tenantId),
      select: {
        voiceAssistantEnabled: true,
        voiceAiAllowed: true,
        voiceSttProvider: true,
        voiceSttModel: true,
        voiceSttApiKeyEncrypted: true,
        voiceSttApiKeyPreview: true,
      },
    });
  }

  /** Sin fila de ajustes se aplican los valores por defecto (asistente activo, sin IA). */
  async isEnabled(tenantId: string): Promise<boolean> {
    const settings = await this.readSettings(tenantId);
    return settings?.voiceAssistantEnabled ?? true;
  }

  async get(tenantId: string) {
    const settings = await this.readSettings(tenantId);
    return {
      enabled: settings?.voiceAssistantEnabled ?? true,
      voiceAiAllowed: settings?.voiceAiAllowed ?? false,
      // null = sin elegir; el efectivo lo decide el plan (D-094).
      sttProvider: settings?.voiceSttProvider ?? null,
      sttModel: settings?.voiceSttModel ?? null,
      hasApiKey: Boolean(settings?.voiceSttApiKeyEncrypted),
      apiKeyPreview: settings?.voiceSttApiKeyPreview ?? null,
    };
  }

  async update(tenantId: string, dto: UpdateAssistantSettingsDto) {
    const data: Record<string, unknown> = {};
    if (dto.enabled !== undefined) data.voiceAssistantEnabled = dto.enabled;
    if (dto.sttProvider !== undefined) data.voiceSttProvider = dto.sttProvider;
    if (dto.sttModel !== undefined)
      data.voiceSttModel = dto.sttModel?.trim() || null;
    if (dto.apiKey !== undefined) {
      const key = dto.apiKey?.trim() ?? '';
      if (key) {
        const encrypted = this.crypto.encrypt(key);
        Object.assign(data, {
          voiceSttApiKeyEncrypted: encrypted.encryptedPassword,
          voiceSttApiKeyIv: encrypted.credentialIv,
          voiceSttApiKeyAuthTag: encrypted.credentialAuthTag,
          voiceSttApiKeyPreview: key.slice(-4),
        });
      } else {
        Object.assign(data, {
          voiceSttApiKeyEncrypted: null,
          voiceSttApiKeyIv: null,
          voiceSttApiKeyAuthTag: null,
          voiceSttApiKeyPreview: null,
        });
      }
    }
    // `tenantId` es único en TenantSettings: el upsert queda acotado al taller del JWT.
    await this.prisma.tenantSettings.upsert({
      where: { tenantId },
      update: data,
      create: { tenantId, ...data },
    });
    return this.get(tenantId);
  }

  /** Qué puede hacer el rol en el asistente, qué STT se usa y qué falta. */
  async getCapabilities(tenantId: string, role: Role) {
    const settings = await this.get(tenantId);
    const implemented = this.appliers.implementedTypes();
    const actions = Object.fromEntries(
      ASSISTANT_ACTION_TYPES.map((type) => [
        type,
        policyFor(type, role, implemented),
      ]),
    );
    const missing: string[] = [];
    if (!settings.voiceAiAllowed) missing.push('PLAN');
    if (
      settings.sttProvider &&
      settings.sttProvider !== VoiceSttProvider.BROWSER &&
      !settings.hasApiKey
    )
      missing.push('STT_KEY');
    return {
      enabled: settings.enabled,
      voiceAiAllowed: settings.voiceAiAllowed,
      // La voz a texto en la nube llega con T-0018b: hoy siempre se usa el del navegador.
      stt: {
        effective: VoiceSttProvider.BROWSER,
        configured: settings.sttProvider,
      },
      missing,
      actions,
    };
  }
}
