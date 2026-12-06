import { isIP } from 'net';
import { parse as legacyParse } from 'url';

/**
 * Servicios push de los navegadores (D-259, SEC-38). Viven en el código y no en el entorno:
 * no son dominios de la instalación. Si aparece otro navegador, se añade aquí con un test.
 */
export const PUSH_ALLOWED_HOSTS = [
  'fcm.googleapis.com', // Chrome, Edge Android, Samsung Internet, Opera
  'push.services.mozilla.com', // Firefox (updates.push.services.mozilla.com)
  'push.apple.com', // Safari e iOS (web.push.apple.com)
  'notify.windows.com', // Edge en Windows (*.notify.windows.com)
] as const;

export const PUSH_ENDPOINT_MAX = 1024;

function parse(url: unknown): URL | null {
  if (typeof url !== 'string' || url.length === 0) return null;
  if (url.length > PUSH_ENDPOINT_MAX) return null;
  try {
    return new URL(url);
  } catch {
    return null;
  }
}

/**
 * Forma canónica de un `endpoint` push admitido, o `null` si no se admite (D-259, SEC-38).
 *
 * `web-push` conecta con `url.parse()` (el parser antiguo) sobre la cadena que le damos, y la
 * lista blanca se comprueba con WHATWG `URL`. Si los dos parsers leyeran hosts distintos, se
 * podría validar un host y conectar a otro (`https:fcm.googleapis.com/x` → localhost;
 * `%2E` en el host → host arbitrario). Por eso:
 * - la entrada tiene que empezar por `https://` y su autoridad solo admite `[A-Za-z0-9.-]` y,
 *   como mucho, `:443` (sin `%`, `@`, `\`, corchetes ni caracteres fuera de ASCII imprimible);
 * - se guarda y se envía **solo la forma canónica** (`URL#href`), y en ella los dos parsers
 *   tienen que dar la misma `hostname`.
 * Las variantes de escritura (mayúsculas, `:443`) colapsan en la misma fila del `unique`.
 *
 * Reglas del host: solo `https`, puerto vacío tras normalizar (443 explícito también), sin
 * credenciales, sin IP literal, sin punycode ni punto final, e igual a uno de la lista o
 * subdominio suyo.
 */
export function normalizePushEndpoint(url: unknown): string | null {
  if (typeof url !== 'string' || url.length === 0) return null;
  if (url.length > PUSH_ENDPOINT_MAX) return null;
  if (!/^[\x21-\x7e]+$/.test(url) || url.includes('\\')) return null;
  const prefix = /^https:\/\/([^/?#]*)/.exec(url);
  if (!prefix || !/^[A-Za-z0-9.-]+(:443)?$/.test(prefix[1])) return null;

  const parsed = parse(url);
  if (!parsed) return null;
  if (parsed.protocol !== 'https:') return null;
  if (parsed.port !== '') return null;
  if (parsed.username !== '' || parsed.password !== '') return null;

  const host = parsed.hostname;
  if (host.length === 0 || host !== host.toLowerCase()) return null;
  if (!/^[a-z0-9.-]+$/.test(host)) return null;
  if (host.endsWith('.') || host.startsWith('.') || host.includes('..'))
    return null;
  if (host.split('.').some((label) => label.startsWith('xn--'))) return null;
  // `new URL` deja las IPv6 entre corchetes (no pasan el patrón) y normaliza las IPv4.
  if (isIP(host) !== 0) return null;
  if (
    !PUSH_ALLOWED_HOSTS.some(
      (allowed) => host === allowed || host.endsWith(`.${allowed}`),
    )
  )
    return null;

  const canonical = parsed.href;
  if (canonical.length > PUSH_ENDPOINT_MAX) return null;
  if (!canonical.startsWith(`https://${host}/`)) return null;
  // El host al que conectará `web-push` (url.parse) es el mismo que se ha validado.
  if (legacyParse(canonical).hostname !== host) return null;
  return canonical;
}

/**
 * ¿Es un `endpoint` push admitido **tal cual**, ya en forma canónica? Lo usa el envío: una
 * fila guardada que no esté en forma canónica no sale (se borra).
 */
export function isAllowedPushEndpoint(url: unknown): boolean {
  return typeof url === 'string' && normalizePushEndpoint(url) === url;
}

/** Host para logs y métricas. Nunca la URL entera. `''` si no se puede leer. */
export function endpointHost(url: string): string {
  const parsed = parse(url);
  return parsed ? parsed.hostname.slice(0, 253) : '';
}
