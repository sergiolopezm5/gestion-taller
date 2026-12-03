import { Logger } from '@nestjs/common';

const logger = new Logger('Cors');

/** Normaliza y valida la lista CORS_ALLOWED_ORIGINS (separada por comas). */
export function parseAllowedOrigins(raw?: string): string[] {
  const result = new Set<string>();
  for (const entry of (raw ?? '').split(',')) {
    const value = entry.trim();
    if (!value) continue;
    try {
      const url = new URL(value);
      if (!['http:', 'https:'].includes(url.protocol))
        throw new Error('protocolo no soportado');
      result.add(url.origin);
    } catch {
      logger.warn(`Origen CORS inválido descartado: "${value}"`);
    }
  }
  return [...result];
}

/** localhost, 127.0.0.1, [::1] y rangos privados IPv4 (10/8, 172.16/12, 192.168/16). */
export function isPrivateNetworkOrigin(origin: string): boolean {
  let url: URL;
  try {
    url = new URL(origin);
  } catch {
    return false;
  }
  if (!['http:', 'https:'].includes(url.protocol)) return false;
  const host = url.hostname;
  if (host === 'localhost' || host === '127.0.0.1' || host === '[::1]')
    return true;

  const match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!match) return false;
  const o = match.slice(1).map(Number);
  if (o.some((n) => n > 255)) return false;
  return (
    o[0] === 10 ||
    (o[0] === 172 && o[1] >= 16 && o[1] <= 31) ||
    (o[0] === 192 && o[1] === 168)
  );
}

/** Interpreta true/false/1/0; vacío → valor por defecto; otro valor lanza error. */
export function parseBooleanFlag(
  value: string | undefined,
  defaultValue: boolean,
): boolean {
  const v = value?.trim().toLowerCase();
  if (!v) return defaultValue;
  if (v === 'true' || v === '1') return true;
  if (v === 'false' || v === '0') return false;
  throw new Error(
    `Valor booleano no válido: "${value}" (usa true, false, 1 o 0)`,
  );
}

export interface CorsPolicy {
  isAllowed(origin?: string): boolean;
}

export function createCorsPolicy(options: {
  allowedOrigins: string[];
  allowPrivateNetworks: boolean;
}): CorsPolicy {
  const allowed = new Set(options.allowedOrigins);
  return {
    isAllowed(origin) {
      if (origin === undefined || origin === '') return true;
      if (origin === 'null') return false;
      if (allowed.has(origin)) return true;
      return options.allowPrivateNetworks && isPrivateNetworkOrigin(origin);
    },
  };
}
