import {
  fetchTextWithTimeout,
  OutboundBodyTooLargeError,
  OutboundHttpError,
} from '../../common/http/fetch-with-timeout';
import { FLUIDS_LIMITS, FluidsSourceError } from './fluid-profile.types';

/** Tope del cuerpo (en bytes) de una respuesta de un tercero. */
const MAX_BODY_BYTES = 2_000_000;

/** Quita las barras finales de una URL base de entorno; `undefined` si está vacía. */
export function readBaseUrl(value: string | undefined): string | undefined {
  const trimmed = value?.trim().replace(/\/+$/, '');
  return trimmed ? trimmed : undefined;
}

/** User-Agent genérico si `FLUIDS_USER_AGENT` está vacía. */
export function fluidsUserAgent(): string {
  return process.env.FLUIDS_USER_AGENT?.trim() || 'GestionTaller/1.0';
}

/**
 * GET/POST a un tercero: 8 s, sin redirecciones, y cualquier fallo (red, tiempo, estado no 2xx,
 * cuerpo ilegible o demasiado grande) como `FluidsSourceError` sin cuerpo ni datos del cliente.
 */
async function fetchBody(url: string, init: RequestInit): Promise<string> {
  let response;
  try {
    // El plazo de 8 s cubre la petición y la lectura del cuerpo, que se corta al pasar el tope.
    response = await fetchTextWithTimeout(
      url,
      init,
      FLUIDS_LIMITS.TIMEOUT_MS,
      MAX_BODY_BYTES,
    );
  } catch (error) {
    if (error instanceof OutboundBodyTooLargeError)
      throw new FluidsSourceError('BAD_RESPONSE');
    throw new FluidsSourceError(
      error instanceof OutboundHttpError && error.kind === 'TIMEOUT'
        ? 'TIMEOUT'
        : 'NETWORK',
    );
  }
  const status = response.status;
  if (status === 401 || status === 403)
    throw new FluidsSourceError('AUTH', status);
  if (status === 429) throw new FluidsSourceError('RATE_LIMIT', status);
  if (!response.ok) throw new FluidsSourceError('UNAVAILABLE', status);
  return response.body;
}

/** Como `fetchBody`, y el cuerpo tiene que ser JSON. */
export async function fetchJson(
  url: string,
  init: RequestInit,
): Promise<unknown> {
  const text = await fetchBody(url, init);
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new FluidsSourceError('BAD_RESPONSE');
  }
}

/** Como `fetchBody`, devuelve el cuerpo como texto (fragmentos HTML de IADA). */
export function fetchText(url: string, init: RequestInit): Promise<string> {
  return fetchBody(url, init);
}
