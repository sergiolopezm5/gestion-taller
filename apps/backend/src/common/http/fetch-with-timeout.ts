export type OutboundHttpErrorKind = 'TIMEOUT' | 'NETWORK';

/**
 * Fallo de red al llamar a un tercero. Sin texto de dominio ni de la URL: quien lo captura
 * lo traduce a su propio error (IA, fluidos…).
 */
export class OutboundHttpError extends Error {
  constructor(readonly kind: OutboundHttpErrorKind) {
    super(kind === 'TIMEOUT' ? 'Tiempo de espera agotado' : 'Fallo de red');
    this.name = 'OutboundHttpError';
  }
}

/**
 * `fetch` con timeout y sin seguir redirecciones: un proveedor (o una URL base propia) no puede
 * saltar a una IP interna tras pasar la comprobación de destino (SEC-09, SEC-34).
 * Lanza `OutboundHttpError` (TIMEOUT o NETWORK).
 */
export async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      redirect: 'error',
      signal: controller.signal,
    });
  } catch (error) {
    if ((error as Error)?.name === 'AbortError') {
      throw new OutboundHttpError('TIMEOUT');
    }
    throw new OutboundHttpError('NETWORK');
  } finally {
    clearTimeout(timer);
  }
}
