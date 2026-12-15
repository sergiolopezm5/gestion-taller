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

/** El cuerpo de la respuesta de un tercero pasa del tope permitido. */
export class OutboundBodyTooLargeError extends Error {
  constructor() {
    super('Respuesta demasiado grande');
    this.name = 'OutboundBodyTooLargeError';
  }
}

export interface OutboundTextResponse {
  status: number;
  ok: boolean;
  /** Cuerpo en texto; vacío si la respuesta no es 2xx (no se lee). */
  body: string;
}

/**
 * Como `fetchWithTimeout`, pero el plazo cubre la petición **y** la lectura del cuerpo (un tercero
 * que lo manda a goteo no retiene el hueco), y el cuerpo se lee en streaming cortando al pasar
 * `maxBytes`. Solo se lee el cuerpo de respuestas 2xx. Lanza `OutboundHttpError` (TIMEOUT o
 * NETWORK) u `OutboundBodyTooLargeError`.
 */
export async function fetchTextWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  maxBytes: number,
): Promise<OutboundTextResponse> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new OutboundHttpError('TIMEOUT'));
    }, timeoutMs);
  });
  // Si gana la lectura, el rechazo del plazo no debe quedar sin capturar.
  deadline.catch(() => undefined);
  try {
    return await Promise.race([
      deadline,
      readText(url, init, controller.signal, maxBytes),
    ]);
  } catch (error) {
    if (
      error instanceof OutboundHttpError ||
      error instanceof OutboundBodyTooLargeError
    )
      throw error;
    controller.abort();
    if ((error as Error)?.name === 'AbortError')
      throw new OutboundHttpError('TIMEOUT');
    throw new OutboundHttpError('NETWORK');
  } finally {
    clearTimeout(timer);
  }
}

async function readText(
  url: string,
  init: RequestInit,
  signal: AbortSignal,
  maxBytes: number,
): Promise<OutboundTextResponse> {
  const response = await fetch(url, { ...init, redirect: 'error', signal });
  const { status, ok } = response;
  if (!ok) {
    await response.body?.cancel().catch(() => undefined);
    return { status, ok, body: '' };
  }
  const declared = Number(response.headers?.get('content-length'));
  if (Number.isFinite(declared) && declared > maxBytes) {
    await response.body?.cancel().catch(() => undefined);
    throw new OutboundBodyTooLargeError();
  }
  if (!response.body) {
    const text = await response.text();
    if (Buffer.byteLength(text) > maxBytes)
      throw new OutboundBodyTooLargeError();
    return { status, ok, body: text };
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let total = 0;
  let text = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) throw new OutboundBodyTooLargeError();
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
  } catch (error) {
    await reader.cancel().catch(() => undefined);
    throw error;
  }
  return { status, ok, body: text };
}
