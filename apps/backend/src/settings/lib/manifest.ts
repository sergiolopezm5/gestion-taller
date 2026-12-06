import { createHash } from 'crypto';

export const APP_NAME_MAX = 45;
export const APP_SHORT_NAME_MAX = 12;
const DEFAULT_THEME_COLOR = '#2575FF';
const HEX_COLOR = /^#[0-9A-Fa-f]{6}$/;

/** Nombre de la app: `companyName` (sin espacios sobrantes) o el del taller, ≤ 45 caracteres. */
export function deriveAppName(
  companyName: string | null | undefined,
  tenantName: string,
): string {
  return (companyName?.trim() || tenantName.trim()).slice(0, APP_NAME_MAX);
}

/** Nombre corto (D-250): el configurado, o `appName` si cabe en 12, o su primera palabra recortada. */
export function deriveShortName(
  appName: string,
  appShortName: string | null | undefined,
): string {
  const configured = appShortName?.trim();
  if (configured) return configured.slice(0, APP_SHORT_NAME_MAX);
  if (appName.length <= APP_SHORT_NAME_MAX) return appName;
  return appName.split(/\s+/)[0].slice(0, APP_SHORT_NAME_MAX);
}

export function themeColor(brandColor: string | null | undefined): string {
  return brandColor && HEX_COLOR.test(brandColor)
    ? brandColor
    : DEFAULT_THEME_COLOR;
}

export interface ManifestInput {
  /** `TenantBranding.id`, no el `tenantId`. */
  brandingId: string;
  appKey: string;
  appName: string;
  appShortName: string | null;
  logoVersion: number;
  hasLogo: boolean;
  brandColor: string | null;
}

/** Manifiesto de §5.3: solo estas claves; nunca el `tenantId` ni datos de contacto. */
export function buildManifest(input: ManifestInput) {
  const icon = (file: string, fallback: string) =>
    input.hasLogo
      ? `/api/public/pwa/${input.appKey}/icons/${file}.png?v=${input.logoVersion}`
      : `/icons/${fallback}.png`;
  return {
    id: `/app/${input.brandingId}`,
    name: input.appName,
    short_name: deriveShortName(input.appName, input.appShortName),
    start_url: `/?source=pwa&k=${input.appKey}`,
    scope: '/',
    display: 'standalone',
    lang: 'es',
    dir: 'ltr',
    theme_color: themeColor(input.brandColor),
    background_color: '#FFFFFF',
    icons: [
      {
        src: icon('icon-192', 'default-192'),
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: icon('icon-512', 'default-512'),
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: icon('maskable-512', 'default-maskable-512'),
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
}

/** ETag del manifiesto: versión del logo y huella del JSON (cambia con el nombre o el color). */
export function manifestEtag(logoVersion: number, json: string): string {
  const hash = createHash('sha256').update(json).digest('hex').slice(0, 16);
  return `"${logoVersion}-${hash}"`;
}
