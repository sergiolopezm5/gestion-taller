// @vitest-environment jsdom
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ServiceNote } from './service-note'

function setup(note: string | null) {
  const onSave = vi.fn()
  const user = userEvent.setup()
  render(<ServiceNote note={note} onSave={onSave} />)
  return { user, onSave, field: () => screen.getByLabelText('Nota del servicio') }
}

describe('ServiceNote (T-0059)', () => {
  it('sin nota: «Añadir nota» abre el campo con maxLength 2000 y contador', async () => {
    const { user, field } = setup(null)
    await user.click(screen.getByRole('button', { name: /Añadir nota/ }))
    expect(field()).toHaveAttribute('maxLength', '2000')
    expect(screen.getByText('0/2000')).toBeInTheDocument()
    await user.click(field())
    await user.paste('n'.repeat(2100))
    expect((field() as HTMLTextAreaElement).value).toHaveLength(2000)
    expect(screen.getByText('2000/2000')).toBeInTheDocument()
  })

  it('al salir guarda el texto; vacío guarda null; sin cambios no guarda', async () => {
    const { user, onSave, field } = setup('Revisar')
    await user.click(field())
    await user.tab()
    expect(onSave).not.toHaveBeenCalled()
    await user.type(field(), ' pastillas')
    await user.tab()
    await waitFor(() => expect(onSave).toHaveBeenCalledWith('Revisar pastillas'))
    onSave.mockClear()
    await user.clear(field())
    await user.tab()
    await waitFor(() => expect(onSave).toHaveBeenCalledWith(null))
  })
})
