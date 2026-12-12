// @vitest-environment jsdom
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { AppAlertProvider } from '@/shared/ui/app-alert-provider'
import { ReserveTimeDialog } from './reserve-time-dialog'

function setup(knownMinutes = 0) {
  const onConfirm = vi.fn()
  const onCancel = vi.fn()
  const user = userEvent.setup()
  render(
    <AppAlertProvider>
      <ReserveTimeDialog request={{ context: 'lun 16 · 10:00', missing: ['Frenos'], knownMinutes }} onConfirm={onConfirm} onCancel={onCancel} />
    </AppAlertProvider>,
  )
  return {
    user,
    onConfirm,
    onCancel,
    other: () => user.click(screen.getByRole('radio', { name: 'Otro' })),
    hours: () => screen.getByLabelText('Horas'),
    mins: () => screen.getByLabelText('Minutos'),
    submit: () => user.click(screen.getByRole('button', { name: /^Reservar/ })),
  }
}

describe('ReserveTimeDialog (T-0059)', () => {
  it('con un tiempo rápido (por defecto 1 h) reserva sin pasar por campos', async () => {
    const { submit, onConfirm } = setup(30)
    await submit()
    await waitFor(() => expect(onConfirm).toHaveBeenCalledWith(90))
  })

  it('«Otro» con 0 h 0 min: «Reserva al menos 5 minutos» en los minutos y no confirma', async () => {
    const { user, other, hours, mins, submit, onConfirm } = setup()
    await other()
    await user.clear(hours())
    await user.type(hours(), '0')
    await user.clear(mins())
    await user.type(mins(), '0')
    await submit()
    expect(await screen.findByText('Reserva al menos 5 minutos')).toBeInTheDocument()
    expect(mins()).toHaveAttribute('aria-invalid', 'true')
    await waitFor(() => expect(mins()).toHaveFocus())
    expect(onConfirm).not.toHaveBeenCalled()
  })

  it('límite inferior: 5 minutos vale; 4 no', async () => {
    const { user, other, hours, mins, submit, onConfirm } = setup()
    await other()
    await user.clear(hours())
    await user.type(hours(), '0')
    await user.clear(mins())
    await user.type(mins(), '4')
    await submit()
    expect(await screen.findByText('Reserva al menos 5 minutos')).toBeInTheDocument()
    await user.clear(mins())
    await user.type(mins(), '5')
    await submit()
    await waitFor(() => expect(onConfirm).toHaveBeenCalledWith(5))
  })

  it('límite superior: 24 h vale (1440); 24 h 1 min no; 25 h: «Máximo 24»', async () => {
    const { user, other, hours, mins, submit, onConfirm } = setup()
    await other()
    await user.clear(hours())
    await user.type(hours(), '24')
    await user.clear(mins())
    await user.type(mins(), '1')
    await submit()
    expect(await screen.findByText('Reserva como máximo 24 horas')).toBeInTheDocument()
    expect(hours()).toHaveAttribute('aria-invalid', 'true')
    expect(onConfirm).not.toHaveBeenCalled()
    await user.clear(hours())
    await user.type(hours(), '25')
    await user.tab()
    expect(await screen.findByText('Máximo 24')).toBeInTheDocument()
    await user.clear(hours())
    await user.type(hours(), '24')
    await user.clear(mins())
    await user.type(mins(), '0')
    await submit()
    await waitFor(() => expect(onConfirm).toHaveBeenCalledWith(1440))
  })

  it('minutos fuera de 0-59 o decimales: error al salir del campo', async () => {
    const { user, other, mins } = setup()
    await other()
    await user.clear(mins())
    await user.type(mins(), '1.5')
    await user.tab()
    expect(await screen.findByText('Introduce un número entero')).toBeInTheDocument()
  })

  it('«Descartar cambios»: tras tocar el tiempo, cancelar pregunta; sin tocar, cancela directo', async () => {
    const { user, other, onCancel } = setup()
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    await waitFor(() => expect(onCancel).toHaveBeenCalled())
    onCancel.mockClear()
    await other()
    await user.type(screen.getByLabelText('Minutos'), '5')
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(await screen.findByText('¿Descartar cambios?')).toBeInTheDocument()
    expect(onCancel).not.toHaveBeenCalled()
  })
})
