import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter'
import './index.css'
import { AppProviders } from '@/app/providers'
import { AppRouter } from '@/app/router'
import { httpRequest } from '@/shared/api/http-client'
import { readStoredBranding, writeStoredBranding } from '@/shared/lib/app-branding'
import { processBootKey } from '@/shared/pwa/boot-key'
import { isAppMode } from '@/shared/pwa/display-mode'
import { startInstallListeners } from '@/shared/pwa/install-store'
import { registerServiceWorker } from '@/shared/pwa/register-sw'

startInstallListeners()

// La app instalada llega con `?k=<clave del taller>`: se guarda la marca para el login y se limpia la URL.
void processBootKey({
  search: window.location.search,
  pathname: window.location.pathname,
  hash: window.location.hash,
  isAppMode: isAppMode(),
  hasStoredBranding: readStoredBranding() !== null,
  fetchManifest: (appKey) =>
    httpRequest<unknown>(`/public/pwa/${appKey}/manifest.webmanifest`, { auth: false }),
  saveBranding: writeStoredBranding,
  replaceUrl: (url) => window.history.replaceState(window.history.state, '', url),
})

registerServiceWorker()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppProviders>
      <AppRouter />
    </AppProviders>
  </StrictMode>,
)
