import { Logger } from '@nestjs/common';
import { AiProviderError } from '../ai.types';

const logger = new Logger('AiHttp');

/** Esperas entre intentos (ms); con ±20 % de aleatoriedad. */
export const AI_RETRY_DELAYS_MS = [500, 1000, 2000];
export const AI_RETRY_MAX_ATTEMPTS = 4;
export const AI_RETRY_BUDGET_MS = 30_000;
/** Un TIMEOUT solo se reintenta si queda al menos este tiempo. */
export const MIN_ATTEMPT_MS = 3000;
/** Un 429 solo se reintenta (una vez) si Retry-After no pasa de esto. */
export const MAX_QUOTA_RETRY_AFTER_MS = 2000;
const DEFAULT_TIMEOUT_MS = 20_000;

export async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      // Sin seguir redirecciones: un proveedor (o una base URL propia) no puede saltar a una
      // IP interna tras pasar la comprobación de destino (SEC-09, SEC-34).
      redirect: 'error',
      signal: controller.signal,
    });
  } catch (error) {
    if ((error as Error)?.name === 'AbortError') {
      throw new AiProviderError(
        'La IA tardó demasiado en responder',
        'TIMEOUT',
      );
    }
    throw new AiProviderError('No se pudo contactar con la IA', 'NETWORK');
  } finally {
    clearTimeout(timer);
  }
}

function parseRetryAfter(header?: string | null): number | undefined {
  if (!header) return undefined;
  const seconds = Number(header);
  if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1000;
  const date = Date.parse(header);
  if (Number.isNaN(date)) return undefined;
  return Math.max(0, date - Date.now());
}

/**
 * Mensaje fijo por estado. El cuerpo, si se pasa, solo sirve para clasificar
 * (clave inválida en un 400): nunca se propaga ni se registra.
 */
export function errorForStatus(
  status: number,
  body = '',
  options: { badRequestIsAudio?: boolean } = {},
  retryAfterHeader?: string | null,
): AiProviderError {
  const badKey = /API_KEY_INVALID|API key not valid|invalid_api_key/i.test(
    body,
  );
  if (status === 401 || status === 403 || badKey)
    return new AiProviderError(
      'La clave de la IA no es válida',
      'AUTH',
      status,
    );
  if (status === 429)
    return new AiProviderError(
      'Se agotó la cuota gratuita de la IA',
      'QUOTA',
      status,
      parseRetryAfter(retryAfterHeader),
    );
  if (status === 404)
    return new AiProviderError(
      'El modelo configurado no existe',
      'CONFIG',
      status,
    );
  if (status === 400 && options.badRequestIsAudio) {
    return new AiProviderError(
      'Formato de audio no admitido',
      'UNSUPPORTED_AUDIO',
      status,
    );
  }
  if (status === 413)
    return new AiProviderError(
      'El audio es demasiado grande',
      'TOO_LARGE',
      status,
    );
  if (status === 415)
    return new AiProviderError(
      'Formato de audio no admitido',
      'UNSUPPORTED_AUDIO',
      status,
    );
  return new AiProviderError(
    'La IA no está disponible ahora mismo (servicio saturado)',
    'UNAVAILABLE',
    status,
  );
}

export type RequestAiOptions<T> = {
  url: string;
  /** Si es función, se invoca en cada intento (p. ej. para rehacer un FormData). */
  init: RequestInit | (() => RequestInit);
  timeoutMs?: number;
  maxAttempts?: number;
  budgetMs?: number;
  errorOptions?: { badRequestIsAudio?: boolean };
  /** Parseo propio del proveedor sobre el cuerpo de una respuesta 2xx. */
  read: (body: string) => T;
  /** Etiqueta para el log (nombre del proveedor). Nunca texto del usuario. */
  label: string;
};

function sleep(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

function shouldRetry(
  error: AiProviderError,
  remainingMs: number,
  quotaRetried: boolean,
): boolean {
  switch (error.kind) {
    case 'UNAVAILABLE':
    case 'NETWORK':
    case 'BAD_RESPONSE':
      return true;
    case 'TIMEOUT':
      return remainingMs >= MIN_ATTEMPT_MS;
    case 'QUOTA':
      return (
        !quotaRetried &&
        error.retryAfterMs !== undefined &&
        error.retryAfterMs <= MAX_QUOTA_RETRY_AFTER_MS
      );
    default:
      return false;
  }
}

/**
 * Punto único de llamada a un proveedor de IA: fetch con timeout, clasificación del
 * estado y reintento con espera creciente dentro de un presupuesto total.
 */
export async function requestAi<T>(options: RequestAiOptions<T>): Promise<T> {
  const maxAttempts = Math.max(1, options.maxAttempts ?? AI_RETRY_MAX_ATTEMPTS);
  const budgetMs = options.budgetMs ?? AI_RETRY_BUDGET_MS;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const startedAt = Date.now();
  const remaining = () => budgetMs - (Date.now() - startedAt);
  let quotaRetried = false;
  let attempt = 0;

  for (;;) {
    attempt += 1;
    try {
      const init =
        typeof options.init === 'function' ? options.init() : options.init;
      const response = await fetchWithTimeout(
        options.url,
        init,
        Math.max(1, Math.min(timeoutMs, remaining())),
      );
      const body = await response.text();
      if (!response.ok) {
        throw errorForStatus(
          response.status,
          body,
          options.errorOptions,
          response.headers?.get?.('retry-after'),
        );
      }
      return options.read(body);
    } catch (raw) {
      const error =
        raw instanceof AiProviderError
          ? raw
          : new AiProviderError('No se pudo contactar con la IA', 'NETWORK');
      const baseDelay =
        AI_RETRY_DELAYS_MS[
          Math.min(attempt - 1, AI_RETRY_DELAYS_MS.length - 1)
        ];
      const delay =
        error.kind === 'QUOTA' && error.retryAfterMs !== undefined
          ? error.retryAfterMs
          : Math.round(baseDelay * (0.8 + Math.random() * 0.4));
      // No se empieza un intento sin al menos MIN_ATTEMPT_MS de presupuesto por delante.
      const canRetry =
        attempt < maxAttempts &&
        remaining() - delay >= MIN_ATTEMPT_MS &&
        shouldRetry(error, remaining() - delay, quotaRetried);
      if (!canRetry) {
        error.attempts = attempt;
        // Solo metadatos (D-126): nunca el cuerpo, el texto ni la transcripción.
        logger.warn(
          `IA ${options.label} falló: ${error.kind}` +
            `${error.status ? ` (estado ${error.status})` : ''} tras ${attempt} intento(s)`,
        );
        throw error;
      }
      if (error.kind === 'QUOTA') quotaRetried = true;
      await sleep(delay);
    }
  }
}
