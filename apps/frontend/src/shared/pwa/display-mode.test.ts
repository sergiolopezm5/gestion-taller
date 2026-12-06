import { describe, expect, it } from 'vitest'
import { isAppModeFor, isAppOrFullscreenFor } from './display-mode'

const media = (matching: string[]) => (query: string) => ({ matches: matching.includes(query) })

describe('modo app', () => {
  it('standalone o navigator.standalone es la app instalada', () => {
    expect(isAppModeFor({ matchMedia: media(['(display-mode: standalone)']) })).toBe(true)
    expect(isAppModeFor({ standalone: true })).toBe(true)
  })

  it('pantalla completa (F11) no habilita ?k= ni la marca del login', () => {
    expect(isAppModeFor({ matchMedia: media(['(display-mode: fullscreen)']) })).toBe(false)
  })

  it('pantalla completa sí oculta «Instalar app»', () => {
    expect(isAppOrFullscreenFor({ matchMedia: media(['(display-mode: fullscreen)']) })).toBe(true)
    expect(isAppOrFullscreenFor({ matchMedia: media([]) })).toBe(false)
  })
})
