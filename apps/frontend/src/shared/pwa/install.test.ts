import { describe, expect, it } from 'vitest'
import { detectIos, installMode, installUnavailableReason, supportsInstallPromptFor, type InstallEnv } from './install'

const base: InstallEnv = {
  isAppMode: false,
  appInstalled: false,
  isSecureContext: true,
  hasPrompt: false,
  isIos: false,
}

describe('installMode', () => {
  it('prompt: Chrome o Edge con beforeinstallprompt guardado', () => {
    expect(installMode({ ...base, hasPrompt: true })).toBe('prompt')
  })
  it('ios-steps: iPhone o iPad sin evento', () => {
    expect(installMode({ ...base, isIos: true })).toBe('ios-steps')
  })
  it('installed: ya estamos en la app (standalone, fullscreen o navigator.standalone)', () => {
    expect(installMode({ ...base, isAppMode: true, hasPrompt: true })).toBe('installed')
    expect(installMode({ ...base, isAppMode: true, isIos: true })).toBe('installed')
  })
  it('installed: tras appinstalled', () => {
    expect(installMode({ ...base, appInstalled: true })).toBe('installed')
  })
  it('unavailable: HTTP (contexto no seguro), aunque haya evento o sea iOS', () => {
    expect(installMode({ ...base, isSecureContext: false, hasPrompt: true })).toBe('unavailable')
    expect(installMode({ ...base, isSecureContext: false, isIos: true })).toBe('unavailable')
  })
  it('unavailable: Firefox o Safari de escritorio (sin evento y sin iOS)', () => {
    expect(installMode(base)).toBe('unavailable')
  })
  it('prompt tiene prioridad sobre ios-steps', () => {
    expect(installMode({ ...base, hasPrompt: true, isIos: true })).toBe('prompt')
  })
})

describe('installUnavailableReason', () => {
  it('distingue HTTP de navegador sin soporte', () => {
    expect(installUnavailableReason({ isSecureContext: false, supportsInstallPrompt: true })).toContain('https')
    expect(installUnavailableReason({ isSecureContext: true, supportsInstallPrompt: false })).toContain(
      'no permite instalar',
    )
  })

  it('en Chrome y Edge sin aviso no dice que el navegador no sabe instalar', () => {
    const reason = installUnavailableReason({ isSecureContext: true, supportsInstallPrompt: true })
    expect(reason).not.toContain('no permite instalar')
    expect(reason).toContain('ya la tienes instalada')
    expect(reason).toContain('Instalar página')
  })

  it('detecta beforeinstallprompt por la API', () => {
    expect(supportsInstallPromptFor({ onbeforeinstallprompt: null })).toBe(true)
    expect(supportsInstallPromptFor({})).toBe(false)
  })
})

describe('detectIos', () => {
  it('detecta iPhone, iPad y iPadOS que se presenta como Mac', () => {
    expect(detectIos({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)' })).toBe(true)
    expect(detectIos({ userAgent: 'Mozilla/5.0 (Macintosh)', platform: 'MacIntel', maxTouchPoints: 5 })).toBe(true)
  })
  it('no confunde un Mac ni Android', () => {
    expect(detectIos({ userAgent: 'Mozilla/5.0 (Macintosh)', platform: 'MacIntel', maxTouchPoints: 0 })).toBe(false)
    expect(detectIos({ userAgent: 'Mozilla/5.0 (Linux; Android 14)' })).toBe(false)
  })
})
