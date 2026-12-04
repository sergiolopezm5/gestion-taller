export type AiProviderConfig = {
  apiKey: string;
  model: string;
  baseUrl?: string | null;
  timeoutMs?: number;
  /** Intentos máximos por petición (por defecto 4). «Probar» usa 1. */
  maxAttempts?: number;
  /** Presupuesto total de tiempo, esperas incluidas (por defecto 30 s). */
  budgetMs?: number;
};

export type AiErrorKind =
  | 'AUTH'
  | 'QUOTA'
  | 'TIMEOUT'
  | 'UNAVAILABLE'
  | 'BAD_RESPONSE'
  | 'NETWORK'
  | 'CONFIG'
  | 'UNSUPPORTED_AUDIO'
  | 'TOO_LARGE'
  | 'EMPTY';

export class AiProviderError extends Error {
  constructor(
    message: string,
    readonly kind: AiErrorKind,
    /** Estado HTTP, si el fallo vino de una respuesta. */
    readonly status?: number,
    /** Retry-After del proveedor, en ms. */
    readonly retryAfterMs?: number,
    /** Intentos realizados cuando se agotó el reintento. */
    public attempts?: number,
  ) {
    super(message);
  }
}

export type LlmRequest = {
  system: string;
  user: string;
  temperature?: number;
  maxOutputTokens?: number;
};

/** Modelo de lenguaje que devuelve texto JSON. */
export interface LlmProvider {
  readonly name: string;
  completeJson(request: LlmRequest, config: AiProviderConfig): Promise<string>;
}

export type SttAudio = { data: Buffer; mimeType: string };
export type SttOptions = { language: 'es'; vocabularyHint?: string };

/** Voz a texto. URL fija por proveedor: nunca se usa baseUrl. */
export interface SpeechToTextProvider {
  readonly name: string;
  transcribe(
    audio: SttAudio,
    options: SttOptions,
    config: AiProviderConfig,
  ): Promise<{ text: string }>;
}

/** Vocabulario fijo del taller para orientar la transcripción. Sin datos personales. */
export const STT_VOCABULARY_HINT =
  'Taller mecánico: matrícula, cambio de aceite, pastillas de freno, neumáticos, embrague, revisión, ITV, presupuesto, orden de trabajo, fichar entrada, fichar salida, cita.';

export const STT_DEFAULT_MODELS = {
  GROQ_WHISPER: 'whisper-large-v3-turbo',
  OPENAI: 'gpt-4o-mini-transcribe',
  GEMINI: 'gemini-flash-latest',
} as const;
