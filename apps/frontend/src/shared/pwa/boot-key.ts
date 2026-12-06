import {
  APP_NAME_MAX_LENGTH,
  SHORT_NAME_MAX_LENGTH,
  isValidAppKey,
  manifestHasLogo,
  truncateChars,
  type AppBranding,
} from '@/shared/lib/app-branding'

export type BootKeyDeps = {
  /** `location.search`, con `?`. */
  search: string
  pathname: string
  hash: string
  isAppMode: boolean
  /** Ya hay una marca válida guardada. */
  hasStoredBranding: boolean
  /** Pide el manifiesto público de la clave, SIN credenciales (`httpRequest(..., { auth: false })`). */
  fetchManifest: (appKey: string) => Promise<unknown>
  saveBranding: (branding: AppBranding) => void
  /** `history.replaceState`. */
  replaceUrl: (url: string) => void
}

/**
 * §4.2 del spec: la app instalada arranca en `/?source=pwa&k=<clave>`. La clave solo se acepta en modo
 * app y con el formato exacto; de la respuesta solo se guardan el nombre y el nombre corto (recortados),
 * y las URLs de la marca se montan luego con la clave, nunca desde `icons[].src`.
 * `k` se quita SIEMPRE de la URL, aunque no se use o falle la petición.
 */
export async function processBootKey(deps: BootKeyDeps): Promise<void> {
  const params = new URLSearchParams(deps.search)
  if (!params.has('k')) return
  const key = params.get('k')

  params.delete('k')
  const query = params.toString()
  try {
    deps.replaceUrl(`${deps.pathname}${query ? `?${query}` : ''}${deps.hash}`)
  } catch {
    // Si el navegador no deja reescribir la URL, se sigue igual.
  }

  if (!deps.isAppMode || deps.hasStoredBranding || !isValidAppKey(key)) return

  try {
    const manifest = await deps.fetchManifest(key)
    if (!manifest || typeof manifest !== 'object') return
    const record = manifest as { name?: unknown; short_name?: unknown; icons?: unknown }
    if (typeof record.name !== 'string') return
    const appName = truncateChars(record.name, APP_NAME_MAX_LENGTH)
    if (!appName) return
    const shortName =
      typeof record.short_name === 'string' ? truncateChars(record.short_name, SHORT_NAME_MAX_LENGTH) : ''
    deps.saveBranding({
      appKey: key,
      appName,
      appShortName: shortName || null,
      logoVersion: 0,
      hasLogo: manifestHasLogo(record),
    })
  } catch {
    // Clave desconocida o sin red: el login se queda genérico.
  }
}
