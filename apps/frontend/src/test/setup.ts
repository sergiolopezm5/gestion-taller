import '@testing-library/jest-dom/vitest'
import { afterEach } from 'vitest'
import { cleanup } from '@testing-library/react'

const hasDom = typeof window !== 'undefined'

afterEach(() => {
  if (!hasDom) return
  cleanup()
  // Al desmontar, los formularios con borrador lo guardan (T-0080): no debe pasar al test siguiente.
  for (const key of Object.keys(localStorage)) {
    if (key.startsWith('gt-draft:')) localStorage.removeItem(key)
  }
})

/** Alterna móvil (<768px) / escritorio para `useIsMobile`. Solo existe con DOM. */
let mobile = false
const listeners = new Set<() => void>()

export function setMobileViewport(value: boolean) {
  mobile = value
  listeners.forEach((fn) => fn())
}

if (hasDom) {
  // jsdom no implementa matchMedia (lo usa useMediaQuery / useIsMobile).
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: (query: string) => {
      const isMobileQuery = /max-width:\s*767px/.test(query)
      const mql = {
        get matches() {
          return isMobileQuery ? mobile : false
        },
        media: query,
        onchange: null,
        addEventListener: (_: string, fn: () => void) => listeners.add(fn),
        removeEventListener: (_: string, fn: () => void) => listeners.delete(fn),
        addListener: (fn: () => void) => listeners.add(fn),
        removeListener: (fn: () => void) => listeners.delete(fn),
        dispatchEvent: () => false,
      }
      return mql
    },
  })

  // Radix y vaul usan APIs que jsdom no trae.
  class ResizeObserverStub {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  globalThis.ResizeObserver ??= ResizeObserverStub as unknown as typeof ResizeObserver

  if (!window.PointerEvent) {
    class PointerEventStub extends MouseEvent {
      pointerId: number
      pointerType: string
      constructor(type: string, init: PointerEventInit = {}) {
        super(type, init)
        this.pointerId = init.pointerId ?? 1
        this.pointerType = init.pointerType ?? 'mouse'
      }
    }
    window.PointerEvent = PointerEventStub as unknown as typeof PointerEvent
  }

  const proto = Element.prototype
  proto.setPointerCapture ??= () => {}
  proto.releasePointerCapture ??= () => {}
  proto.hasPointerCapture ??= () => false
  proto.scrollIntoView ??= () => {}

  // vaul lee la transformación del drawer con getComputedStyle().transform.
  const realGetComputedStyle = window.getComputedStyle.bind(window)
  window.getComputedStyle = ((el: Element, pseudo?: string | null) => {
    const style = realGetComputedStyle(el, pseudo)
    if (!style.transform) {
      return new Proxy(style, {
        get: (target, prop) => {
          if (prop === 'transform') return 'none'
          const value = Reflect.get(target, prop)
          return typeof value === 'function' ? value.bind(target) : value
        },
      })
    }
    return style
  }) as typeof window.getComputedStyle
}
