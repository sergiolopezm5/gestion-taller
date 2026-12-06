import { useSyncExternalStore } from 'react'
import { isAppOrFullscreen } from '@/shared/pwa/display-mode'
import { detectIos, installMode, supportsInstallPromptFor, type InstallMode } from '@/shared/pwa/install'

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

type Snapshot = { hasPrompt: boolean; appInstalled: boolean }

let deferredPrompt: BeforeInstallPromptEvent | null = null
let snapshot: Snapshot = { hasPrompt: false, appInstalled: false }
const listeners = new Set<() => void>()
let started = false

function update(next: Partial<Snapshot>) {
  snapshot = { ...snapshot, ...next }
  listeners.forEach((listener) => listener())
}

/** Escucha `beforeinstallprompt` y `appinstalled`. Se llama una vez desde `main.tsx`, antes del primer render. */
export function startInstallListeners() {
  if (started || typeof window === 'undefined') return
  started = true
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    deferredPrompt = event as BeforeInstallPromptEvent
    update({ hasPrompt: true })
  })
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null
    update({ hasPrompt: false, appInstalled: true })
  })
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function getSnapshot() {
  return snapshot
}

export function useInstallMode(): { mode: InstallMode; isSecureContext: boolean; supportsInstallPrompt: boolean } {
  const { hasPrompt, appInstalled } = useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
  const isSecureContext = typeof window !== 'undefined' && window.isSecureContext
  const mode = installMode({
    isAppMode: isAppOrFullscreen(),
    appInstalled,
    isSecureContext,
    hasPrompt,
    isIos: typeof navigator !== 'undefined' && detectIos(navigator),
  })
  const supportsInstallPrompt = typeof window !== 'undefined' && supportsInstallPromptFor(window)
  return { mode, isSecureContext, supportsInstallPrompt }
}

/** Lanza el aviso nativo de instalación (Chrome y Edge). Solo con un gesto del usuario. */
export async function promptInstall(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
  const event = deferredPrompt
  if (!event) return 'unavailable'
  deferredPrompt = null
  update({ hasPrompt: false })
  await event.prompt()
  const choice = await event.userChoice
  return choice.outcome
}
