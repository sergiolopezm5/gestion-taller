import { useState, useSyncExternalStore } from 'react'
import { Wrench } from 'lucide-react'
import {
  buildLogoUrl,
  getStoredBrandingSnapshot,
  subscribeBranding,
} from '@/shared/lib/app-branding'
import { isAppMode } from '@/shared/pwa/display-mode'

/**
 * Cabecera del login. En la app instalada (modo app) y con la marca del taller guardada, muestra su logo y
 * su nombre; en una pestaña normal, el login sigue genérico (D-245, D-251).
 */
export function LoginBrand() {
  const branding = useSyncExternalStore(subscribeBranding, getStoredBrandingSnapshot, () => null)
  const [brokenUrl, setBrokenUrl] = useState<string | null>(null)
  const showBranding = branding !== null && isAppMode()
  const logoUrl = showBranding ? buildLogoUrl(branding) : null

  return (
    <div className="space-y-5">
      {logoUrl && brokenUrl !== logoUrl ? (
        <img
          src={logoUrl}
          alt=""
          className="h-14 max-w-[12rem] object-contain object-left"
          onError={() => setBrokenUrl(logoUrl)}
        />
      ) : (
        <div className="grid h-10 w-10 place-items-center rounded-control bg-brand text-brand-foreground shadow-control">
          <Wrench className="h-5 w-5" aria-hidden="true" />
        </div>
      )}
      <div className="space-y-1.5">
        <h1 className="text-2xl font-semibold tracking-tight">
          {showBranding ? branding.appName : 'Gestión Taller'}
        </h1>
        <p className="text-sm text-muted-foreground">Accede a tu taller</p>
      </div>
    </div>
  )
}
