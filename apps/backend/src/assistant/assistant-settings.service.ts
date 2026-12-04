import { Injectable } from '@nestjs/common';
import { Role, VoiceSttProvider } from '@prisma/client';
import { AiSettingsService, sameServiceKey } from '../ai/ai-settings.service';
import { STT_DEFAULT_MODELS } from '../ai/ai.types';
import { CredentialCryptoService } from '../calendar-integrations/lib/credential-crypto.service';
import { PrismaService } from '../prisma/prisma.service';
import { TenantPrisma } from '../prisma/tenant-prisma';
import { AssistantApplierRegistry } from './assistant-applier.registry';
import { UpdateAssistantSettingsDto } from './dto/assistant.dto';
import { policyFor } from './lib/action-policy';
import { ASSISTANT_ACTION_TYPES } from './lib/assistant.types';

/** Voz a texto que se usará de verdad (D-094) y con qué clave. Nunca sale de este servicio. */
export interface SttResolution {
  voiceAiAllowed: boolean;
  /** Lo guardado por el taller (null = sin elegir). */
  configured: VoiceSttProvider | null;
  effective: VoiceSttProvider;
  /** Modelo del proveedor de nube; null con `BROWSER`. */
  model: string | null;
  /** Clave propia o, si no hay, la de IA del mismo servicio. Null si falta o es el navegador. */
  apiKey: string | null;
  /** El taller tiene un LLM configurado (para `AI_CONFIG`). */
  aiConfigured: boolean;
}

/** Nombre de cada proveedor de voz a texto en los mensajes. */
export const STT_LABELS: Record<VoiceSttProvider, string> = {
  BROWSER: 'el navegador',
  GROQ_WHISPER: 'Groq',
  OPENAI: 'OpenAI',
  GEMINI: 'Gemini',
};

@Injectable()
export class AssistantSettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CredentialCryptoService,
    private readonly appliers: AssistantApplierRegistry,
    private readonly aiSettings: AiSettingsService,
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
        voiceSttApiKeyIv: true,
        voiceSttApiKeyAuthTag: true,
        voiceSttApiKeyPreview: true,
      },
    });
  }

  /** Sin fila de ajustes se aplican los valores por defecto (asistente activo, sin IA). */
  async isEnabled(tenantId: string): Promise<boolean> {
    const settings = await this.readSettings(tenantId);
    return settings?.voiceAssistantEnabled ?? true;
  }

  /** ¿El plan del taller incluye la feature `voiceAi`? Sin fila de ajustes, no. */
  async isVoiceAiAllowed(tenantId: string): Promise<boolean> {
    const settings = await this.readSettings(tenantId);
    return settings?.voiceAiAllowed ?? false;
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

  /**
   * STT efectivo (D-094): sin elegir → Groq con la feature y Navegador sin ella; un proveedor
   * de nube guardado sin la feature → Navegador (se conserva lo guardado). La falta de clave
   * no cambia el proveedor: solo deja `apiKey` a null.
   */
  async resolveStt(tenantId: string): Promise<SttResolution> {
    const settings = await this.readSettings(tenantId);
    const voiceAiAllowed = settings?.voiceAiAllowed ?? false;
    const configured = settings?.voiceSttProvider ?? null;
    const effective: VoiceSttProvider = !voiceAiAllowed
      ? VoiceSttProvider.BROWSER
      : (configured ?? VoiceSttProvider.GROQ_WHISPER);

    const aiConfig = voiceAiAllowed
      ? await this.aiSettings.resolve(tenantId)
      : null;
    if (effective === VoiceSttProvider.BROWSER)
      return {
        voiceAiAllowed,
        configured,
        effective,
        model: null,
        apiKey: null,
        aiConfigured: aiConfig !== null,
      };

    let apiKey: string | null = null;
    if (
      settings?.voiceSttApiKeyEncrypted &&
      settings.voiceSttApiKeyIv &&
      settings.voiceSttApiKeyAuthTag
    ) {
      try {
        apiKey = this.crypto.decrypt({
          encryptedPassword: settings.voiceSttApiKeyEncrypted,
          credentialIv: settings.voiceSttApiKeyIv,
          credentialAuthTag: settings.voiceSttApiKeyAuthTag,
        });
      } catch {
        // La clave de cifrado del servidor cambió: hay que volver a guardar la clave.
        apiKey = null;
      }
    }
    if (!apiKey && sameServiceKey(aiConfig, effective))
      apiKey = aiConfig?.apiKey ?? null;

    return {
      voiceAiAllowed,
      configured,
      effective,
      model: settings?.voiceSttModel || STT_DEFAULT_MODELS[effective],
      apiKey: apiKey || null,
      aiConfigured: aiConfig !== null,
    };
  }

  /** Qué puede hacer el rol en el asistente, qué STT se usa y qué falta. Sin secretos. */
  async getCapabilities(tenantId: string, role: Role) {
    const [settings, stt] = await Promise.all([
      this.get(tenantId),
      this.resolveStt(tenantId),
    ]);
    const implemented = this.appliers.implementedTypes();
    const actions = Object.fromEntries(
      ASSISTANT_ACTION_TYPES.map((type) => [
        type,
        policyFor(type, role, implemented),
      ]),
    );
    const missing: string[] = [];
    if (!stt.voiceAiAllowed) missing.push('PLAN');
    else if (!stt.aiConfigured) missing.push('AI_CONFIG');
    if (stt.effective !== VoiceSttProvider.BROWSER && !stt.apiKey)
      missing.push('STT_KEY');
    return {
      enabled: settings.enabled,
      voiceAiAllowed: settings.voiceAiAllowed,
      stt: { effective: stt.effective, configured: stt.configured },
      missing,
      actions,
    };
  }
}
