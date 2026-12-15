// @vitest-environment jsdom
import { useState } from 'react'
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { RouterProvider, createMemoryRouter } from 'react-router-dom'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { setMobileViewport } from '@/test/setup'
import { AppAlertProvider } from '@/shared/ui/app-alert-provider'
import { ResponsiveModal } from '@/shared/ui/responsive-modal'

const ALERT_TITLE = '¿Descartar cambios?'

function Page({ dirty }: { dirty: boolean }) {
  const [open, setOpen] = useState(true)
  return (
    <ResponsiveModal open={open} onOpenChange={setOpen} title="Nueva OT" description="Prueba" formId="f" isDirty={dirty} guardNavigation>
      <form id="f">
        <input aria-label="Título" />
      </form>
    </ResponsiveModal>
  )
}

function setup(dirty: boolean, initialEntries = ['/inicio', '/workflow']) {
  const router = createMemoryRouter(
    [
      { path: '/inicio', element: <div>Inicio</div> },
      { path: '/workflow', element: <Page dirty={dirty} /> },
      { path: '/login', element: <div>Login</div> },
      { path: '/otra', element: <div>Otra</div> },
    ],
    { initialEntries, initialIndex: initialEntries.length - 1 },
  )
  render(
    <AppAlertProvider>
      <RouterProvider router={router} />
    </AppAlertProvider>,
  )
  return { router, user: userEvent.setup() }
}

// El AbortSignal de jsdom no lo acepta el Request de Node que usa el data router: se le quita la señal.
const NativeRequest = globalThis.Request
beforeAll(() => {
  globalThis.Request = class extends NativeRequest {
    constructor(input: RequestInfo | URL, init?: RequestInit) {
      super(input, init ? { ...init, signal: undefined } : init)
    }
  } as typeof Request
})
afterAll(() => {
  globalThis.Request = NativeRequest
})

const go = (fn: () => unknown) => act(async () => void (await fn()))

afterEach(() => setMobileViewport(false))

describe.each([
  ['escritorio', false],
  ['móvil', true],
])('ModalNavigationGuard en %s (T-0079)', (_n, mobile) => {
  it('atrás con cambios pide confirmación; «Descartar» navega', async () => {
    setMobileViewport(mobile)
    const { router, user } = setup(true)
    await screen.findByRole('dialog', { name: 'Nueva OT' })
    await go(() => router.navigate(-1))
    expect(await screen.findByText(ALERT_TITLE)).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/workflow')
    await user.click(screen.getByRole('button', { name: 'Descartar' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/inicio'))
  })

  it('atrás con cambios; «Cancelar» se queda en la pantalla con el modal abierto', async () => {
    setMobileViewport(mobile)
    const { router, user } = setup(true)
    await screen.findByRole('dialog', { name: 'Nueva OT' })
    await go(() => router.navigate(-1))
    await screen.findByText(ALERT_TITLE)
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    await waitFor(() => expect(screen.queryByText(ALERT_TITLE)).not.toBeInTheDocument())
    expect(router.state.location.pathname).toBe('/workflow')
    expect(screen.getByRole('dialog', { name: 'Nueva OT' })).toBeInTheDocument()
  })

  it('cambiar de ruta con cambios también pregunta', async () => {
    setMobileViewport(mobile)
    const { router } = setup(true)
    await screen.findByRole('dialog', { name: 'Nueva OT' })
    await go(() => router.navigate('/otra'))
    expect(await screen.findByText(ALERT_TITLE)).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/workflow')
  })

  it('sin cambios no bloquea', async () => {
    setMobileViewport(mobile)
    const { router } = setup(false)
    await screen.findByRole('dialog', { name: 'Nueva OT' })
    await go(() => router.navigate(-1))
    await waitFor(() => expect(router.state.location.pathname).toBe('/inicio'))
    expect(screen.queryByText(ALERT_TITLE)).not.toBeInTheDocument()
  })

  it('ir a /login nunca bloquea (sesión caducada)', async () => {
    setMobileViewport(mobile)
    const { router } = setup(true)
    await screen.findByRole('dialog', { name: 'Nueva OT' })
    await go(() => router.navigate('/login'))
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'))
    expect(screen.queryByText(ALERT_TITLE)).not.toBeInTheDocument()
  })

  it('cambiar solo la búsqueda en la misma ruta no bloquea', async () => {
    setMobileViewport(mobile)
    const { router } = setup(true)
    await screen.findByRole('dialog', { name: 'Nueva OT' })
    await go(() => router.navigate('/workflow?view=board', { replace: true }))
    await waitFor(() => expect(router.state.location.search).toBe('?view=board'))
    expect(screen.queryByText(ALERT_TITLE)).not.toBeInTheDocument()
  })
})
