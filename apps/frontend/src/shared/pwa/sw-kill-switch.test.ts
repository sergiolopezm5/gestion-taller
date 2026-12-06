import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

// SEC-41 · T-0039: el interruptor de emergencia del SW (docs/deployment-vps.md §10.9) se ejecuta
// aquí en un entorno de service worker simulado. Con `clients.claim()` el SW de baja tomaba el
// control de la página que lo acababa de registrar (main.tsx registra /sw.js en cada carga) y la
// recargaba: bucle infinito mientras el bloque estuviera publicado.

const docPath = resolve(__dirname, '../../../../../docs/deployment-vps.md')

function killSwitchSource(): string {
  const doc = readFileSync(docPath, 'utf8')
  const match = /@sw_kill path \/sw\.js[\s\S]*?respond `([^`]+)` 200/.exec(doc)
  if (!match) throw new Error('No se encuentra el bloque @sw_kill en deployment-vps.md')
  return match[1]
}

interface FakeWindow {
  url: string
  controlled: boolean
  navigations: number
  navigate: (url: string) => Promise<void>
}

function makeWindow(controlled: boolean): FakeWindow {
  const w: FakeWindow = {
    url: 'https://taller.example/dashboard',
    controlled,
    navigations: 0,
    navigate: async () => {
      w.navigations += 1
    },
  }
  return w
}

async function runKillSwitch(windows: FakeWindow[]) {
  const listeners: Record<string, (e: unknown) => void> = {}
  let unregistered = false
  const deletedCaches: string[] = []
  const self = {
    addEventListener: (type: string, fn: (e: unknown) => void) => {
      listeners[type] = fn
    },
    skipWaiting: () => Promise.resolve(),
    registration: {
      unregister: async () => {
        unregistered = true
        return true
      },
    },
    clients: {
      // claim(): el SW pasa a controlar todas las ventanas del alcance.
      claim: async () => {
        for (const w of windows) w.controlled = true
      },
      // Sin includeUncontrolled, matchAll solo devuelve las ventanas que controla este SW.
      matchAll: async () => windows.filter((w) => w.controlled),
    },
  }
  const caches = {
    keys: async () => ['workbox-precache-v2-x', 'otra'],
    delete: async (k: string) => {
      deletedCaches.push(k)
      return true
    },
  }
  new Function('self', 'caches', killSwitchSource())(self, caches)

  listeners.install?.({ waitUntil: () => undefined })
  let pending: Promise<unknown> = Promise.resolve()
  listeners.activate({ waitUntil: (p: Promise<unknown>) => (pending = p) })
  await pending
  return { unregistered, deletedCaches }
}

describe('interruptor de emergencia del SW (deployment-vps.md §10.9)', () => {
  it('no lleva clients.claim()', () => {
    expect(killSwitchSource()).not.toContain('claim(')
  })

  it('primer arranque tras publicarlo: hereda las ventanas del SW defectuoso, se da de baja, borra cachés y las recarga', async () => {
    const page = makeWindow(true)
    const result = await runKillSwitch([page])
    expect(result.unregistered).toBe(true)
    expect(result.deletedCaches).toEqual(['workbox-precache-v2-x', 'otra'])
    expect(page.navigations).toBe(1)
  })

  it('tras la recarga, la página (sin SW) lo vuelve a registrar: se da de baja sin recargar (sin bucle)', async () => {
    const page = makeWindow(false)
    const result = await runKillSwitch([page])
    expect(result.unregistered).toBe(true)
    expect(page.navigations).toBe(0)
  })
})
