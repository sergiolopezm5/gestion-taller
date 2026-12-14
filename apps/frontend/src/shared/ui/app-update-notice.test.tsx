// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { registerOpenForm } from '@/shared/forms/open-forms'
import { AppAlertProvider } from '@/shared/ui/app-alert-provider'
import { AppUpdateNotice } from '@/shared/ui/app-update-notice'
import { ToastProvider } from '@/shared/ui/toast'

const applyUpdate = vi.fn()
vi.mock('@/shared/pwa/register-sw', () => ({
  applyUpdate: () => applyUpdate(),
  useServiceWorkerUpdate: () => true,
}))

afterEach(() => applyUpdate.mockClear())

function setup() {
  render(
    <ToastProvider>
      <AppAlertProvider>
        <AppUpdateNotice />
      </AppAlertProvider>
    </ToastProvider>,
  )
  return userEvent.setup()
}

describe('«Actualizar» con guardia (T-0080)', () => {
  it('sin formularios con cambios actualiza sin preguntar', async () => {
    const user = setup()
    await user.click(await screen.findByRole('button', { name: 'Actualizar' }))
    expect(applyUpdate).toHaveBeenCalledTimes(1)
  })

  it('con un formulario con cambios pregunta, guarda el borrador y después actualiza', async () => {
    const order: string[] = []
    applyUpdate.mockImplementation(() => order.push('update'))
    const off = registerOpenForm({ flush: () => order.push('flush') })
    const user = setup()
    await user.click(await screen.findByRole('button', { name: 'Actualizar' }))
    expect(await screen.findByText(/Se guardará como borrador y la app se recargará/)).toBeInTheDocument()
    expect(applyUpdate).not.toHaveBeenCalled()
    const buttons = screen.getAllByRole('button', { name: 'Actualizar' })
    await user.click(buttons[buttons.length - 1])
    expect(order).toEqual(['flush', 'update'])
    off()
  })

  it('si el usuario no acepta, no recarga', async () => {
    const off = registerOpenForm({ flush: vi.fn() })
    const user = setup()
    await user.click(await screen.findByRole('button', { name: 'Actualizar' }))
    await user.click(await screen.findByRole('button', { name: 'Ahora no' }))
    expect(applyUpdate).not.toHaveBeenCalled()
    // El toast se cierra al pulsar su botón: se vuelve a ofrecer la versión nueva.
    expect(await screen.findByText('Hay una versión nueva de la app')).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: 'Actualizar' })).toBeInTheDocument()
    off()
  })
})
