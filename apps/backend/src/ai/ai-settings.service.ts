import { BadRequestException, Injectable } from '@nestjs/common';
import { AiProvider } from '@prisma/client';
import { CredentialCryptoService } from '../calendar-integrations/lib/credential-crypto.service';
import { UpdateAiSettingsDto } from '../estimations/dto/estimations.dto';
import {
  AiEstimateInput,
  AiJobEstimate,
  AI_SYSTEM_PROMPT,
  buildUserPrompt,
  parseAiJobs,
} from '../estimations/lib/ai-estimation';
import { PrismaService } from '../prisma/prisma.service';
import { TenantPrisma } from '../prisma/tenant-prisma';
import {
  AiProviderConfig,
  AiProviderError,
  LlmProvider,
  SpeechToTextProvider,
} from './ai.types';
import { GeminiSttProvider } from './providers/gemini-stt.provider';
import { GeminiProvider } from './providers/gemini.provider';
import { OpenAiCompatibleProvider } from './providers/openai-compatible.provider';
import {
  GroqWhisperProvider,
  OpenAiTranscribeProvider,
} from './providers/openai-whisper.provider';

/** Valores sugeridos: los nombres de los modelos gratuitos cambian a menudo. */
export const AI_DEFAULTS = {
  GEMINI: { model: 'gemini-flash-latest', baseUrl: null },
  OPENAI_COMPATIBLE: {
    model: 'llama-3.3-70b-versatile',
    baseUrl: 'https://api.groq.com/openai/v1',
  },
} as const;

export type ResolvedAiConfig = AiProviderConfig & {
  provider: Exclude<AiProvider, 'NONE'>;
};

function isPrivateHost(hostname: string) {
  if (
    hostname === 'localhost' ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal')
  )
    return true;
  const match = hostname.match(/^(\d{1,3})\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/);
  if (!match) return hostname.startsWith('[');
  const [a, b] = [Number(match[1]), Number(match[2])];
  return (
    a === 10 ||
    a === 127 ||
    a === 0 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168)
  );
}

export type SttProviderName = 'GROQ_WHISPER' | 'OPENAI' | 'GEMINI';

/** Adaptador de estimación: construye el prompt, llama al LLM y valida el JSON. */
export type AiEstimator = {
  readonly name: string;
  estimate(
    input: AiEstimateInput,
    config: AiProviderConfig,
  ): Promise<AiJobEstimate[]>;
};

/** ¿La clave de IA resuelta sirve también para este proveedor de voz a texto? */
export function sameServiceKey(
  aiConfig: Pick<ResolvedAiConfig, 'provider' | 'baseUrl'> | null | undefined,
  sttProvider: string | null | undefined,
): boolean {
  if (!aiConfig || !sttProvider) return false;
  if (aiConfig.provider === 'GEMINI') return sttProvider === 'GEMINI';
  if (aiConfig.provider !== 'OPENAI_COMPATIBLE' || !aiConfig.baseUrl)
    return false;
  let host: string;
  try {
    host = new URL(aiConfig.baseUrl).hostname.toLowerCase();
  } catch {
    return false;
  }
  return (
    (host === 'api.groq.com' && sttProvider === 'GROQ_WHISPER') ||
    (host === 'api.openai.com' && sttProvider === 'OPENAI')
  );
}

@Injectable()
export class AiSettingsService {
  private readonly llms: Record<Exclude<AiProvider, 'NONE'>, LlmProvider> = {
    GEMINI: new GeminiProvider(),
    OPENAI_COMPATIBLE: new OpenAiCompatibleProvider(),
  };
  private readonly stts: Record<SttProviderName, SpeechToTextProvider> = {
    GROQ_WHISPER: new GroqWhisperProvider(),
    OPENAI: new OpenAiTranscribeProvider(),
    GEMINI: new GeminiSttProvider(),
  };

  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CredentialCryptoService,
  ) {}

  llmFor(provider: Exclude<AiProvider, 'NONE'>): LlmProvider {
    return this.llms[provider];
  }

  sttFor(provider: SttProviderName): SpeechToTextProvider {
    return this.stts[provider];
  }

  /** Estimación de tiempos sobre el LLM del proveedor (F-EST). */
  providerFor(provider: Exclude<AiProvider, 'NONE'>): AiEstimator {
    const llm = this.llmFor(provider);
    return {
      name: llm.name,
      estimate: async (input, config) => {
        const text = await llm.completeJson(
          {
            system: AI_SYSTEM_PROMPT,
            user: buildUserPrompt(input),
            temperature: 0.2,
          },
          config,
        );
        return parseAiJobs(
          text,
          input.jobs.map((job) => job.id),
        );
      },
    };
  }

  async get(tenantId: string) {
    const settings = await this.prisma.tenantSettings.findFirst({
      where: TenantPrisma.where(tenantId),
      select: {
        aiProvider: true,
        aiModel: true,
        aiBaseUrl: true,
        aiApiKeyEncrypted: true,
        aiApiKeyPreview: true,
      },
    });
    return {
      provider: settings?.aiProvider ?? AiProvider.NONE,
      model: settings?.aiModel ?? null,
      baseUrl: settings?.aiBaseUrl ?? null,
      hasApiKey: Boolean(settings?.aiApiKeyEncrypted),
      apiKeyPreview: settings?.aiApiKeyPreview ?? null,
      defaults: AI_DEFAULTS,
    };
  }

  async update(tenantId: string, dto: UpdateAiSettingsDto) {
    const existing = await this.prisma.tenantSettings.findFirst({
      where: TenantPrisma.where(tenantId),
      select: { id: true },
    });
    if (!existing) throw new BadRequestException('El taller no tiene ajustes');

    let baseUrl: string | null = dto.baseUrl?.trim() || null;
    if (dto.provider === AiProvider.OPENAI_COMPATIBLE) {
      baseUrl = baseUrl ?? AI_DEFAULTS.OPENAI_COMPATIBLE.baseUrl;
      let url: URL;
      try {
        url = new URL(baseUrl);
      } catch {
        throw new BadRequestException('La URL del proveedor no es válida');
      }
      if (url.protocol !== 'https:' || isPrivateHost(url.hostname)) {
        throw new BadRequestException(
          'La URL del proveedor debe ser pública y usar https',
        );
      }
    } else {
      baseUrl = null;
    }

    const data: Record<string, unknown> = {
      aiProvider: dto.provider,
      aiModel: dto.model?.trim() || null,
      aiBaseUrl: baseUrl,
    };
    if (dto.apiKey !== undefined) {
      const key = dto.apiKey?.trim() ?? '';
      if (key) {
        const encrypted = this.crypto.encrypt(key);
        Object.assign(data, {
          aiApiKeyEncrypted: encrypted.encryptedPassword,
          aiApiKeyIv: encrypted.credentialIv,
          aiApiKeyAuthTag: encrypted.credentialAuthTag,
          aiApiKeyPreview: key.slice(-4),
        });
      } else {
        Object.assign(data, {
          aiApiKeyEncrypted: null,
          aiApiKeyIv: null,
          aiApiKeyAuthTag: null,
          aiApiKeyPreview: null,
        });
      }
    }
    await this.prisma.tenantSettings.update({
      where: { id: existing.id },
      data,
    });
    return this.get(tenantId);
  }

  /** Configuración lista para llamar a la IA, o null si no hay IA configurada. */
  async resolve(tenantId: string): Promise<ResolvedAiConfig | null> {
    const settings = await this.prisma.tenantSettings.findFirst({
      where: TenantPrisma.where(tenantId),
      select: {
        aiProvider: true,
        aiModel: true,
        aiBaseUrl: true,
        aiApiKeyEncrypted: true,
        aiApiKeyIv: true,
        aiApiKeyAuthTag: true,
      },
    });
    if (!settings || settings.aiProvider === AiProvider.NONE) return null;
    if (
      !settings.aiApiKeyEncrypted ||
      !settings.aiApiKeyIv ||
      !settings.aiApiKeyAuthTag
    )
      return null;
    let apiKey: string;
    try {
      apiKey = this.crypto.decrypt({
        encryptedPassword: settings.aiApiKeyEncrypted,
        credentialIv: settings.aiApiKeyIv,
        credentialAuthTag: settings.aiApiKeyAuthTag,
      });
    } catch {
      // La clave de cifrado del servidor cambió: hay que volver a guardar la clave.
      return null;
    }
    const provider = settings.aiProvider;
    return {
      provider,
      apiKey,
      model: settings.aiModel || AI_DEFAULTS[provider].model,
      baseUrl:
        provider === AiProvider.OPENAI_COMPATIBLE
          ? settings.aiBaseUrl || AI_DEFAULTS.OPENAI_COMPATIBLE.baseUrl
          : null,
    };
  }

  /** Prueba la conexión con un trabajo de ejemplo. */
  async test(tenantId: string) {
    const config = await this.resolve(tenantId);
    if (!config)
      return {
        ok: false,
        message: 'Elige un proveedor y guarda una clave de API.',
      };
    const started = Date.now();
    try {
      const result = await this.providerFor(config.provider).estimate(
        {
          vehicle: {
            brand: 'Seat',
            model: 'León',
            year: 2018,
            engine: '1.6 TDI',
            fuel: 'DIESEL',
            km: null,
          },
          jobs: [
            {
              id: 'test',
              name: 'Cambio de pastillas de freno delanteras',
              description: '',
            },
          ],
          references: [],
        },
        // «Probar» hace un solo intento: el resultado debe reflejar el estado real.
        { ...config, maxAttempts: 1 },
      );
      if (!result.length)
        return {
          ok: false,
          message: 'La IA respondió, pero sin una estimación válida.',
        };
      return {
        ok: true,
        message: `Conexión correcta (${Math.round((Date.now() - started) / 100) / 10} s). Ejemplo: pastillas delanteras de un León ≈ ${result[0].minutes} min.`,
      };
    } catch (error) {
      return {
        ok: false,
        message:
          error instanceof AiProviderError
            ? error.message
            : 'Error desconocido al contactar con la IA',
      };
    }
  }
}
