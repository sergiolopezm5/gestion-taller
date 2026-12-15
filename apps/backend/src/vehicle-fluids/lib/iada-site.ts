import { isIP } from 'node:net';
import { readBaseUrl } from './fetch-json';

/**
 * Origen de `FLUIDS_IADA_SITE_URL` si es exactamente un origen `https:` con nombre de host (no IP),
 * sin ruta, query, puerto ni credenciales; si no, `null`.
 */
export function iadaSite(): { base: string; host: string } | null {
  const base = readBaseUrl(process.env.FLUIDS_IADA_SITE_URL);
  if (!base) return null;
  try {
    const url = new URL(base);
    if (
      url.protocol !== 'https:' ||
      base !== url.origin ||
      url.port !== '' ||
      isIP(url.hostname.replace(/^\[|\]$/g, ''))
    )
      return null;
    return { base, host: url.hostname.toLowerCase() };
  } catch {
    return null;
  }
}
