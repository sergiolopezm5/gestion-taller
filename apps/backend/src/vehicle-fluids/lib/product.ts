/**
 * Identificador e imagen de un producto, tal como los da la fuente. Solo texto validado: aquí no
 * se descarga nada (las imágenes las pide el backend de T-0084 con su propia lista de dominios).
 */
import { iadaSite } from './iada-site';

const PRODUCT_ID = /^[A-Za-z0-9_-]{1,100}$/;
export const MAX_IMAGE_URL_LENGTH = 300;

/** Slug de una página de producto de IADA (minúsculas, dígitos y guiones). */
export const IADA_SLUG = /^[a-z0-9-]{1,100}$/;

/** El id si tiene la forma admitida (Castrol numérico, TotalEnergies hex, IADA slug). */
export function safeProductId(value: unknown): string | undefined {
  if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0)
    return String(value);
  if (typeof value !== 'string') return undefined;
  const id = value.trim();
  return PRODUCT_ID.test(id) ? id : undefined;
}

/**
 * URL de imagen si es `https:`, sin credenciales, sin espacios ni caracteres de control, con host
 * y de 300 caracteres como mucho. También se rechazan `(`, `)` y `;`, que podrían cerrar un
 * `url(...)` de CSS. Cualquier otra cosa se descarta. No limita el host: la URL no se descarga
 * ni se pinta tal cual (T-0084 la pide con su lista de dominios; SEC-55).
 */
export function safeImageUrl(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const raw = value.trim();
  if (!raw || raw.length > MAX_IMAGE_URL_LENGTH) return undefined;
  // eslint-disable-next-line no-control-regex
  if (/[\s\u0000-\u001f\u007f<>"'`\\();]/.test(raw)) return undefined;
  if (!raw.toLowerCase().startsWith('https://')) return undefined;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return undefined;
  }
  if (url.protocol !== 'https:' || !url.hostname) return undefined;
  if (url.username || url.password) return undefined;
  return url.href.length <= MAX_IMAGE_URL_LENGTH ? url.href : undefined;
}

/**
 * Slug de la página de producto de IADA, o `undefined` si el enlace no es exactamente
 * `<FLUIDS_IADA_SITE_URL>/product/<slug>/`.
 */
export function iadaProductSlug(href: unknown): string | undefined {
  if (typeof href !== 'string') return undefined;
  // Origen exacto de `FLUIDS_IADA_SITE_URL` + `/product/<slug>/`; sin variable, ninguno.
  const site = iadaSite();
  if (!site) return undefined;
  const prefix = `${site.base}/product/`;
  const value = href.trim();
  if (!value.startsWith(prefix) || !value.endsWith('/')) return undefined;
  const slug = value.slice(prefix.length, -1);
  return IADA_SLUG.test(slug) ? slug : undefined;
}
