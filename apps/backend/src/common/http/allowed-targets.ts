import { Logger } from '@nestjs/common';

/**
 * Destinos de salida permitidos por entorno (p. ej. `FLUIDS_IMAGE_HOSTS`): cada entrada es un
 * `host` (cualquier ruta) o `host/ruta/` (solo URLs bajo ese prefijo). El prefijo existe para
 * hosts compartidos con terceros, como `s3.amazonaws.com`: permitir solo el host abriría cualquier
 * bucket (SEC-55).
 */

/** Entrada con prefijo de ruta, ya partida en segmentos y sin barras. */
export interface PathPrefixTarget {
  host: string;
  pathSegments: readonly string[];
}

/**
 * Hosts compartidos con terceros (buckets de otros): como entrada solo-host ensancharían la lista
 * a todos ellos, así que solo valen con prefijo de ruta.
 */
function isSharedHost(host: string): boolean {
  return (
    host === 's3.amazonaws.com' ||
    host.endsWith('.s3.amazonaws.com') ||
    host === 'storage.googleapis.com' ||
    host.endsWith('.blob.core.windows.net')
  );
}

const logger = new Logger('AllowedTargets');
const warnedShared = new Set<string>();

/** Una cadena es un host exacto, en minúsculas (cualquier ruta); si no, host con prefijo. */
export type AllowedTarget = string | PathPrefixTarget;

const HOST = /^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/;
/** Segmentos del prefijo: sin `.`/`..` ni nada que se codifique; S3 distingue mayúsculas. */
const PREFIX_SEGMENT = /^[A-Za-z0-9_~-][A-Za-z0-9._~-]*$/;
/** En la ruta cruda de una URL con prefijo: `..`, `%2e`, `%2f`, `%5c`, `\` y `//`. */
const UNSAFE_RAW_PATH = /\.\.|%2e|%2f|%5c|\\|\/\//i;

/**
 * Una entrada de entorno, o `undefined` si no es válida (se ignora: una entrada rara no debe
 * ensanchar la lista). El host va en minúsculas; la ruta, tal cual. Sin esquema, puerto,
 * credenciales, consulta ni codificaciones. `host/` equivale a `host`.
 */
export function parseAllowedTarget(entry: string): AllowedTarget | undefined {
  const trimmed = entry.trim();
  const slash = trimmed.indexOf('/');
  const host = (slash < 0 ? trimmed : trimmed.slice(0, slash)).toLowerCase();
  if (!HOST.test(host)) return undefined;
  if (slash < 0) return isSharedHost(host) ? undefined : host;
  const rest = trimmed.slice(slash + 1);
  if (rest === '') return isSharedHost(host) ? undefined : host;
  // Solo se admite una barra final; cualquier segmento vacío (`a//b`) invalida la entrada.
  const segments = (rest.endsWith('/') ? rest.slice(0, -1) : rest).split('/');
  if (segments.some((s) => !PREFIX_SEGMENT.test(s))) return undefined;
  return { host, pathSegments: segments };
}

/** Avisa una vez por host si una entrada solo-host se ignoró por ser un host compartido. */
function warnIfSharedHostOnly(entry: string): void {
  const host = entry.trim().split('/', 1)[0].toLowerCase();
  const rest = entry.trim().slice(host.length);
  if (!HOST.test(host) || !isSharedHost(host)) return;
  if (rest !== '' && rest !== '/') return;
  if (warnedShared.has(host) || warnedShared.size >= 100) return;
  warnedShared.add(host);
  logger.warn(
    `FLUIDS_IMAGE_HOSTS: «${host}» es un host compartido y se ignora sin ruta; usa ${host}/ruta/`,
  );
}

/** Lista separada por comas (el formato de `FLUIDS_IMAGE_HOSTS`); descarta lo inválido. */
export function parseAllowedTargets(list: string | undefined): AllowedTarget[] {
  return (list ?? '')
    .split(',')
    .map((entry) => {
      const target = parseAllowedTarget(entry);
      if (target === undefined) warnIfSharedHostOnly(entry);
      return target;
    })
    .filter((t): t is AllowedTarget => t !== undefined);
}

export function targetHost(target: AllowedTarget): string {
  return typeof target === 'string' ? target : target.host;
}

/** `true` si algún destino admite ese host (con cualquier ruta o con algún prefijo). */
export function hostAllowed(
  targets: readonly AllowedTarget[],
  host: string,
): boolean {
  return targets.some((t) => targetHost(t) === host);
}

/** Ruta del texto crudo de una URL (o de un `Location`): sin esquema, `//` inicial, consulta ni fragmento. */
function rawPathText(raw: string): string {
  const noQuery = raw.split(/[?#]/, 1)[0];
  return noQuery.replace(/^([a-z][a-z0-9+.-]*:)?\/\//i, '');
}

/** `true` si los segmentos de la URL empiezan por los del prefijo y hay algo más debajo. */
function underPrefix(url: URL, prefix: readonly string[]): boolean {
  const segments = url.pathname.split('/').slice(1);
  return (
    segments.length > prefix.length &&
    segments[prefix.length] !== '' &&
    prefix.every((segment, i) => segments[i] === segment)
  );
}

/**
 * ¿Admiten los destinos esta URL? `raw` es el texto original (de la URL o del `Location`): el
 * parser de URL ya resuelve `..`, `%2e%2e` y `\`, así que lo peligroso solo se ve en el texto. Un
 * destino solo-host admite cualquier ruta (comportamiento de siempre). Con prefijo, además del
 * host, la ruta cruda no puede llevar `..`, `%2e`, `%2f`, `%5c`, `\` ni `//`, y la ruta ya
 * normalizada debe quedar bajo el prefijo por segmentos (`/oats.packshots-otro/` no casa con
 * `/oats.packshots/`). No mira esquema, puerto ni credenciales: eso es de quien llama.
 */
export function targetsAllow(
  targets: readonly AllowedTarget[],
  raw: string,
  url: URL,
): boolean {
  const host = url.hostname.toLowerCase();
  let rawChecked: boolean | undefined;
  for (const target of targets) {
    if (typeof target === 'string') {
      if (target === host) return true;
      continue;
    }
    if (target.host !== host) continue;
    rawChecked ??= !UNSAFE_RAW_PATH.test(rawPathText(raw));
    if (rawChecked && underPrefix(url, target.pathSegments)) return true;
  }
  return false;
}
