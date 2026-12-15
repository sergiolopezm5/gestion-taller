import type { ClientRequest, IncomingMessage } from 'node:http';
import { request as httpsRequest } from 'node:https';
import type { RequestOptions } from 'node:https';
import { isIP } from 'node:net';
import { publicOnlyLookup, PublicLookup } from './public-address';

export interface DownloadOptions {
  /** Nombres de host exactos, en minúsculas y sin comodines. */
  allowedHosts: readonly string[];
  maxBytes: number;
  timeoutMs: number;
  userAgent: string;
  accept: string;
}

export interface DownloadResult {
  status: number;
  /** Cabecera `Content-Type` tal cual, o cadena vacía. */
  contentType: string;
  body: Buffer;
}

/**
 * Fallo de una descarga. `definitive`: la fuente no tiene el recurso o no es válido (no merece
 * reintento inmediato). `transient`: red, tiempo, 429, 5xx o bloqueo (WAF). Nunca lleva la URL
 * ni el cuerpo.
 */
export class DownloadError extends Error {
  constructor(
    readonly kind: 'definitive' | 'transient',
    readonly reason: string,
    readonly status?: number,
  ) {
    super(`Descarga fallida: ${reason}`);
    this.name = 'DownloadError';
  }
}

/** Dependencias sustituibles en los tests (sin red). */
export interface DownloadDeps {
  request?: (
    options: RequestOptions,
    callback: (res: IncomingMessage) => void,
  ) => ClientRequest;
  lookup?: PublicLookup;
}

/** Saltos de redirección que se siguen como mucho; cada uno pasa las mismas comprobaciones. */
export const MAX_REDIRECTS = 3;
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

function statusError(status: number): DownloadError {
  if (status >= 300 && status < 400)
    return new DownloadError('definitive', 'redirect', status);
  if (status === 401 || status === 403 || status === 408 || status === 429)
    return new DownloadError('transient', 'blocked', status);
  if (status >= 500) return new DownloadError('transient', 'server', status);
  return new DownloadError('definitive', 'status', status);
}

function parseTarget(rawUrl: string, allowedHosts: readonly string[]): URL {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new DownloadError('definitive', 'url');
  }
  const host = url.hostname.toLowerCase();
  if (
    url.protocol !== 'https:' ||
    url.port !== '' ||
    url.username ||
    url.password ||
    isIP(host.replace(/^\[|\]$/g, '')) !== 0 ||
    !allowedHosts.includes(host)
  )
    throw new DownloadError('definitive', 'host');
  return url;
}

/**
 * Destino de una redirección (relativo a la URL actual) o el fallo. Un destino `https:` bien
 * formado cuyo único problema es que su host no está en la lista es transitorio (`redirect-host`,
 * sin caché negativa: corregir el entorno surte efecto al momento, D-464); sin `Location` o con
 * esquema, puerto, credenciales o IP literal no válidos, definitivo (`redirect`).
 */
function redirectTarget(
  current: URL,
  location: string | undefined,
  allowedHosts: readonly string[],
  status: number,
): URL | DownloadError {
  const invalid = new DownloadError('definitive', 'redirect', status);
  if (!location) return invalid;
  let next: URL;
  try {
    next = new URL(location, current);
  } catch {
    return invalid;
  }
  if (isValidTarget(next, allowedHosts)) return next;
  return isValidTarget(next, [next.hostname.toLowerCase()])
    ? new DownloadError('transient', 'redirect-host', status)
    : invalid;
}

function isValidTarget(url: URL, allowedHosts: readonly string[]): boolean {
  try {
    parseTarget(url.toString(), allowedHosts);
    return true;
  } catch {
    return false;
  }
}

/**
 * GET a un tercero con todas las defensas de salida: `https:` y puerto por defecto, host exacto
 * de la lista, DNS que solo admite IP públicas (`lookup` del propio socket: la IP validada es la
 * de la conexión), solo `User-Agent` y `Accept`, sin compresión, tiempo total limitado y lectura
 * en streaming que aborta al pasar `maxBytes` (también si `Content-Length` ya lo supera). Sigue
 * hasta `MAX_REDIRECTS` redirecciones (p. ej. `castrol.com` → `www.castrol.com`), y cada destino
 * pasa las mismas comprobaciones que la URL inicial; si no, es fallo definitivo `redirect`. El
 * tiempo cuenta para la descarga entera. No interpreta el contenido.
 */
export async function downloadLimited(
  rawUrl: string,
  options: DownloadOptions,
  deps: DownloadDeps = {},
): Promise<DownloadResult> {
  const first = parseTarget(rawUrl, options.allowedHosts);
  const request = deps.request ?? httpsRequest;
  const lookup = deps.lookup ?? publicOnlyLookup;

  return new Promise<DownloadResult>((resolve, reject) => {
    let settled = false;
    let req: ClientRequest | undefined;
    const finish = (error: DownloadError | null, result?: DownloadResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (error) {
        req?.destroy();
        reject(error);
      } else resolve(result as DownloadResult);
    };
    const timer = setTimeout(
      () => finish(new DownloadError('transient', 'timeout')),
      options.timeoutMs,
    );

    const hop = (url: URL, redirectsLeft: number) => {
      try {
        req = request(
          {
            protocol: 'https:',
            hostname: url.hostname,
            path: `${url.pathname}${url.search}`,
            method: 'GET',
            agent: false,
            lookup: lookup as RequestOptions['lookup'],
            headers: {
              'User-Agent': options.userAgent,
              Accept: options.accept,
              'Accept-Encoding': 'identity',
            },
          },
          (res) => {
            if (settled) {
              res.destroy();
              return;
            }
            const status = res.statusCode ?? 0;
            if (REDIRECT_STATUSES.has(status)) {
              res.destroy();
              const next = redirectTarget(
                url,
                res.headers.location,
                options.allowedHosts,
                status,
              );
              if (next instanceof DownloadError) {
                finish(next);
                return;
              }
              if (redirectsLeft <= 0) {
                finish(new DownloadError('definitive', 'redirect', status));
                return;
              }
              hop(next, redirectsLeft - 1);
              return;
            }
            if (status < 200 || status >= 300) {
              res.destroy();
              finish(statusError(status));
              return;
            }
            const encoding = String(res.headers['content-encoding'] ?? '')
              .trim()
              .toLowerCase();
            if (encoding && encoding !== 'identity') {
              res.destroy();
              finish(new DownloadError('definitive', 'encoding', status));
              return;
            }
            const declared = Number(res.headers['content-length']);
            if (Number.isFinite(declared) && declared > options.maxBytes) {
              res.destroy();
              finish(new DownloadError('definitive', 'too-large', status));
              return;
            }
            const chunks: Buffer[] = [];
            let total = 0;
            res.on('data', (chunk: Buffer) => {
              if (settled) return;
              total += chunk.length;
              if (total > options.maxBytes) {
                res.destroy();
                finish(new DownloadError('definitive', 'too-large', status));
                return;
              }
              chunks.push(chunk);
            });
            res.on('end', () =>
              finish(null, {
                status,
                contentType: String(res.headers['content-type'] ?? ''),
                body: Buffer.concat(chunks),
              }),
            );
            const broken = () =>
              finish(new DownloadError('transient', 'network', status));
            res.on('error', broken);
            res.on('aborted', broken);
          },
        );
        req.on('error', (error: NodeJS.ErrnoException) =>
          finish(
            new DownloadError(
              'transient',
              error?.code === 'ENOTPUBLIC' ? 'not-public' : 'network',
            ),
          ),
        );
        req.end();
      } catch {
        finish(new DownloadError('transient', 'network'));
      }
    };
    hop(first, MAX_REDIRECTS);
  });
}
