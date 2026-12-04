import '@testing-library/jest-dom/vitest'
import { afterEach, vi } from 'vitest'
import { cleanup } from '@testing-library/react'

const hasDom = typeof window !== 'undefined'

afterEach(() => {
  if (!hasDom) return
  cleanup()
  window.sessionStorage.clear()
})

// jsdom no implementa matchMedia (lo usa useIsMobile).
if (hasDom && !window.matchMedia) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }),
  })
}

// jsdom sustituye AbortController por el suyo y el Request nativo de Node
// (undici) rechaza ese signal; react-router lo pasa al navegar. Se ignora el
// signal solo en tests.
const NativeRequest = globalThis.Request
class TestRequest extends NativeRequest {
  constructor(input: RequestInfo | URL, init?: RequestInit) {
    if (init?.signal) {
      const { signal: _signal, ...rest } = init
      void _signal
      super(input, rest)
    } else {
      super(input, init)
    }
  }
}
if (hasDom) globalThis.Request = TestRequest
