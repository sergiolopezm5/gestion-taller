// @vitest-environment jsdom
import { useState } from 'react'
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { RouterProvider, createMemoryRouter } from 'react-router-dom'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { setMobileViewport } from '@/test/setup'
import { AppAlertProvider } from '@/shared/ui/app-alert-provider'
import { ResponsiveModal } from '@/shared/ui/responsive-modal'

const draft = { restoredAt: null, signatureDropped: false, flush: vi.fn(), clear: vi.fn(), onStartOver: vi.fn() }

function Page({ dirty }: { dirty: boolean }) {
  const [open, setOpen] = useState(true)
  return (
    <ResponsiveModal open={open} onOpenChange={setOpen} title="Nueva OT" description="Prueba" formId="f" isDirty={dirty} guardNavigation draft={draft}>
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


beforeEach(() => {
  draft.flush.mockClear()
  draft.clear.mockClear()
})
afterEach(() => setMobileViewport(false))

describe('formulario con borrador (T-0080, D-441)', () => {
  it('salir de la pantalla pregunta «¿Salir?», guarda el borrador y no lo borra', async () => {
    const { router, user } = setup(true)
    await screen.findByRole('dialog', { name: 'Nueva OT' })
    await go(() => router.navigate(-1))
    expect(await screen.findByText('¿Salir?')).toBeInTheDocument()
    expect(screen.getByText(/queda guardado como borrador durante 24 h/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Salir' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/inicio'))
    expect(draft.flush).toHaveBeenCalled()
    expect(draft.clear).not.toHaveBeenCalled()
  })

  it('«Seguir aquí» se queda con el modal abierto', async () => {
    const { router, user } = setup(true)
    await screen.findByRole('dialog', { name: 'Nueva OT' })
    await go(() => router.navigate(-1))
    await user.click(await screen.findByRole('button', { name: 'Seguir aquí' }))
    expect(router.state.location.pathname).toBe('/workflow')
    expect(screen.getByRole('dialog', { name: 'Nueva OT' })).toBeInTheDocument()
    expect(draft.flush).not.toHaveBeenCalled()
  })

  it('cerrar con «Cancelar» y «Descartar» borra el borrador', async () => {
    const { user } = setup(true)
    await screen.findByRole('dialog', { name: 'Nueva OT' })
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    await user.click(await screen.findByRole('button', { name: 'Descartar' }))
    expect(draft.clear).toHaveBeenCalledTimes(1)
  })
})
