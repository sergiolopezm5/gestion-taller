import { describe, expect, it, vi } from 'vitest'
import {
  attachScrollReset,
  computeRevealScrollTop,
  type ScrollResetWindow,
} from './use-lock-document-scroll'

type Listener = () => void

function makeTarget() {
  const listeners = new Map<string, Listener>()
  return {
    listeners,
    addEventListener: (type: string, l: Listener) => void listeners.set(type, l),
    removeEventListener: (type: string, l: Listener) => {
      if (listeners.get(type) === l) listeners.delete(type)
    },
  }
}

function setup({ withRaf = true, withViewport = true } = {}) {
  const win = makeTarget()
  const vv = makeTarget()
  const frames = new Map<number, () => void>()
  let nextId = 1
  const scrollTo = vi.fn()
  const cancelAnimationFrame = vi.fn((id: number) => void frames.delete(id))

  const fake: ScrollResetWindow = {
    scrollY: 0,
    scrollTo,
    addEventListener: win.addEventListener,
    removeEventListener: win.removeEventListener,
    visualViewport: withViewport ? vv : null,
    ...(withRaf
      ? {
          requestAnimationFrame: (cb: () => void) => {
            const id = nextId++
            frames.set(id, cb)
            return id
          },
          cancelAnimationFrame,
        }
      : {}),
  }
  const flush = () => {
    const pending = [...frames.values()]
    frames.clear()
    pending.forEach((cb) => cb())
  }
  return { fake, win, vv, frames, scrollTo, cancelAnimationFrame, flush }
}

describe('attachScrollReset', () => {
  it('focusout con scroll > 0 resetea tras el frame, no antes', () => {
    const t = setup()
    t.fake.scrollY = 120
    attachScrollReset(t.fake)
    t.win.listeners.get('focusout')!()
    expect(t.scrollTo).not.toHaveBeenCalled()
    t.flush()
    expect(t.scrollTo).toHaveBeenCalledTimes(1)
    expect(t.scrollTo).toHaveBeenCalledWith(0, 0)
  })

  it('focusout con scroll 0 no hace nada', () => {
    const t = setup()
    attachScrollReset(t.fake)
    t.win.listeners.get('focusout')!()
    t.flush()
    expect(t.scrollTo).not.toHaveBeenCalled()
  })

  it('dos focusout seguidos producen un solo reset y cancelan el anterior', () => {
    const t = setup()
    t.fake.scrollY = 50
    attachScrollReset(t.fake)
    t.win.listeners.get('focusout')!()
    t.win.listeners.get('focusout')!()
    expect(t.cancelAnimationFrame).toHaveBeenCalledTimes(1)
    t.flush()
    expect(t.scrollTo).toHaveBeenCalledTimes(1)
  })

  it('sin requestAnimationFrame el reset es inmediato', () => {
    const t = setup({ withRaf: false })
    t.fake.scrollY = 80
    attachScrollReset(t.fake)
    t.win.listeners.get('focusout')!()
    expect(t.scrollTo).toHaveBeenCalledWith(0, 0)
  })

  it('resize y scroll del visualViewport con scroll > 0 resetean al instante', () => {
    const t = setup()
    t.fake.scrollY = 30
    attachScrollReset(t.fake)
    t.vv.listeners.get('resize')!()
    t.vv.listeners.get('scroll')!()
    expect(t.scrollTo).toHaveBeenCalledTimes(2)
  })

  it('resize del visualViewport con scroll 0 no hace nada', () => {
    const t = setup()
    attachScrollReset(t.fake)
    t.vv.listeners.get('resize')!()
    expect(t.scrollTo).not.toHaveBeenCalled()
  })

  it('sin visualViewport no falla y focusout sigue funcionando', () => {
    const t = setup({ withViewport: false })
    t.fake.scrollY = 10
    expect(() => attachScrollReset(t.fake)).not.toThrow()
    t.win.listeners.get('focusout')!()
    t.flush()
    expect(t.scrollTo).toHaveBeenCalledTimes(1)
  })

  it('la limpieza quita los tres listeners y cancela el frame pendiente', () => {
    const t = setup()
    t.fake.scrollY = 10
    const detach = attachScrollReset(t.fake)
    expect(t.win.listeners.size).toBe(1)
    expect(t.vv.listeners.size).toBe(2)
    t.win.listeners.get('focusout')!()
    detach()
    expect(t.win.listeners.size).toBe(0)
    expect(t.vv.listeners.size).toBe(0)
    expect(t.cancelAnimationFrame).toHaveBeenCalledTimes(1)
    t.flush()
    expect(t.scrollTo).not.toHaveBeenCalled()
  })

  it('la limpieza sin frame pendiente no cancela nada', () => {
    const t = setup()
    const detach = attachScrollReset(t.fake)
    detach()
    expect(t.cancelAnimationFrame).not.toHaveBeenCalled()
  })
})

describe('computeRevealScrollTop (campo enfocado con el teclado abierto)', () => {
  const view = { viewTop: 56, viewBottom: 400, margin: 16 }

  it('campo ya visible: no mueve el scroll', () => {
    expect(computeRevealScrollTop({ ...view, elTop: 100, elBottom: 140, scrollTop: 50 })).toBe(50)
  })

  it('campo tapado por el teclado: sube lo justo para verlo con margen', () => {
    expect(computeRevealScrollTop({ ...view, elTop: 500, elBottom: 540, scrollTop: 200 })).toBe(356)
  })

  it('campo por encima de la vista (bajo el topbar): baja hasta verlo', () => {
    expect(computeRevealScrollTop({ ...view, elTop: 20, elBottom: 60, scrollTop: 300 })).toBe(248)
  })

  it('campo más alto que la vista: manda su parte de arriba', () => {
    expect(computeRevealScrollTop({ ...view, elTop: 300, elBottom: 900, scrollTop: 100 })).toBe(328)
  })

  it('nunca devuelve un scroll negativo', () => {
    expect(computeRevealScrollTop({ ...view, elTop: 20, elBottom: 60, scrollTop: 10 })).toBe(0)
  })
})
