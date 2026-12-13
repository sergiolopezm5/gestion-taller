// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { focusFirstError } from '@/shared/forms/focus-first-error'

afterEach(() => vi.restoreAllMocks())

describe('focusFirstError', () => {
  it('enfoca el primero en el orden del DOM, no en el del registro', async () => {
    render(
      <form>
        <input aria-label="primero" aria-invalid="true" />
        <input aria-label="segundo" aria-invalid="true" />
      </form>,
    )
    const target = await focusFirstError(document)
    expect(target).toBe(screen.getByLabelText('primero'))
    expect(document.activeElement).toBe(target)
  })

  it('enfoca un control no nativo con aria-invalid (botón de un picker) antes que un input posterior', async () => {
    render(
      <form>
        <input aria-label="ok" />
        <button type="button" aria-invalid="true">
          Seleccionar vehículo
        </button>
        <input aria-label="malo" aria-invalid="true" />
      </form>,
    )
    await focusFirstError(document)
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Seleccionar vehículo' }))
  })

  it('también reconoce data-invalid', async () => {
    render(
      <div>
        <div data-invalid="" tabIndex={0} data-testid="grupo" />
        <input aria-label="malo" aria-invalid="true" />
      </div>,
    )
    expect(await focusFirstError(document)).toBe(screen.getByTestId('grupo'))
  })

  it('centra el campo con scrollIntoView({ block: "center" }) y sin saltar al enfocar', async () => {
    render(<input aria-label="malo" aria-invalid="true" />)
    const input = screen.getByLabelText('malo')
    const scroll = vi.spyOn(input, 'scrollIntoView')
    const focus = vi.spyOn(input, 'focus')
    await focusFirstError(document)
    expect(scroll).toHaveBeenCalledWith({ block: 'center' })
    expect(focus).toHaveBeenCalledWith({ preventScroll: true })
  })

  it('se limita al contenedor dado', async () => {
    render(
      <>
        <input aria-label="fuera" aria-invalid="true" />
        <form data-testid="f">
          <input aria-label="dentro" aria-invalid="true" />
        </form>
      </>,
    )
    expect(await focusFirstError(screen.getByTestId('f'))).toBe(screen.getByLabelText('dentro'))
  })

  it('devuelve null y no toca el foco si no hay errores', async () => {
    render(<input aria-label="bien" aria-invalid="false" />)
    expect(await focusFirstError(document)).toBeNull()
    expect(document.activeElement).toBe(document.body)
  })
})
