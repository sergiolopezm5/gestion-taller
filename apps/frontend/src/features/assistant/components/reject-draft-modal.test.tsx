// @vitest-environment jsdom
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { AppAlertProvider } from '@/shared/ui/app-alert-provider'
import { RejectDraftModal } from './reject-draft-modal'

function setup() {
  const onSubmit = vi.fn()
  const user = userEvent.setup()
  render(
    <AppAlertProvider>
      <RejectDraftModal open submitting={false} onOpenChange={vi.fn()} onSubmit={onSubmit} />
    </AppAlertProvider>,
  )
  return { user, onSubmit, reason: () => screen.getByLabelText('Motivo (opcional)') }
}

describe('RejectDraftModal (T-0059)', () => {
  it('contador en el límite: 0/300, maxLength 300 y no deja escribir de más', async () => {
    const { user, reason } = setup()
    expect(reason()).toHaveAttribute('maxLength', '300')
    expect(screen.getByText('0/300')).toBeInTheDocument()
    await user.click(reason())
    await user.paste('m'.repeat(350))
    expect((reason() as HTMLTextAreaElement).value).toHaveLength(300)
    expect(screen.getByText('300/300')).toBeInTheDocument()
  })

  it('el motivo es opcional: vacío se envía como undefined', async () => {
    const { user, onSubmit } = setup()
    await user.click(screen.getByRole('button', { name: 'Rechazar' }))
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith(undefined))
  })

  it('con motivo se envía recortado', async () => {
    const { user, reason, onSubmit } = setup()
    await user.type(reason(), '  Cantidad incorrecta  ')
    await user.click(screen.getByRole('button', { name: 'Rechazar' }))
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith('Cantidad incorrecta'))
  })
})
