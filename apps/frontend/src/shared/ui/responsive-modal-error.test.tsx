// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { setMobileViewport } from '@/test/setup'
import { AppAlertProvider } from '@/shared/ui/app-alert-provider'
import { ResponsiveModal } from '@/shared/ui/responsive-modal'

function Modal({ errorMessage }: { errorMessage?: string }) {
  return (
    <AppAlertProvider>
      <ResponsiveModal open onOpenChange={() => {}} title="Nuevo cliente" formId="f" errorMessage={errorMessage}>
        <form id="f">
          <input aria-label="Nombre" />
        </form>
      </ResponsiveModal>
    </AppAlertProvider>
  )
}

afterEach(() => {
  setMobileViewport(false)
  vi.restoreAllMocks()
})

describe.each([
  ['escritorio (Dialog)', false],
  ['móvil (Drawer)', true],
])('ResponsiveModal: errorMessage en %s', (_name, mobile) => {
  it('pinta el aviso antes de los children, con role="alert"', () => {
    setMobileViewport(mobile)
    render(<Modal errorMessage="No se pudo guardar" />)
    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent('No se pudo guardar')
    const input = screen.getByLabelText('Nombre')
    expect(alert.compareDocumentPosition(input) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    // Va dentro del cuerpo con scroll, junto al formulario.
    expect(alert.parentElement).toBe(input.closest('form')?.parentElement)
  })

  it('sin mensaje no pinta nada', () => {
    setMobileViewport(mobile)
    render(<Modal />)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('al aparecer (y al cambiar) hace scrollIntoView sobre el aviso', () => {
    setMobileViewport(mobile)
    const scroll = vi.spyOn(Element.prototype, 'scrollIntoView')
    const { rerender } = render(<Modal />)
    expect(scroll).not.toHaveBeenCalled()

    rerender(<Modal errorMessage="Primero" />)
    expect(scroll).toHaveBeenCalledTimes(1)
    expect(scroll.mock.contexts[0]).toBe(screen.getByRole('alert'))
    expect(scroll).toHaveBeenCalledWith({ block: 'nearest' })

    rerender(<Modal errorMessage="Segundo" />)
    expect(scroll).toHaveBeenCalledTimes(2)
  })

  it('si el aviso desaparece, el role="alert" se va', () => {
    setMobileViewport(mobile)
    const { rerender } = render(<Modal errorMessage="Fallo" />)
    rerender(<Modal />)
    expect(screen.queryByRole('alert')).toBeNull()
  })
})
