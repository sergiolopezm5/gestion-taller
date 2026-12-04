import { Logger } from '@nestjs/common';
import { AiProviderError } from '../ai.types';

const logger = new Logger('AiHttp');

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

/**
 * Mensaje fijo por estado. El cuerpo, si se pasa, solo sirve para clasificar
 * (clave inválida en un 400): nunca se propaga ni se registra.
 */
export function errorForStatus(
  status: number,
  body = '',
  options: { badRequestIsAudio?: boolean } = {},
): AiProviderError {
  const badKey = /API_KEY_INVALID|API key not valid|invalid_api_key/i.test(
    body,
  );
  if (status === 401 || status === 403 || badKey)
    return new AiProviderError('Clave de API no válida', 'AUTH');
  if (status === 429)
    return new AiProviderError('Cuota de la IA agotada por ahora', 'QUOTA');
  if (status === 404)
    return new AiProviderError('El modelo configurado no existe', 'CONFIG');
  if (status === 400 && options.badRequestIsAudio) {
    return new AiProviderError(
      'Formato de audio no admitido',
      'UNSUPPORTED_AUDIO',
    );
  }
  if (status === 413)
    return new AiProviderError('El audio es demasiado grande', 'TOO_LARGE');
  if (status === 415)
    return new AiProviderError(
      'Formato de audio no admitido',
      'UNSUPPORTED_AUDIO',
    );
  logger.warn(`Respuesta inesperada de la IA: estado ${status}`);
  return new AiProviderError(
    `La IA respondió con un error (${status})`,
    'BAD_RESPONSE',
  );
}
