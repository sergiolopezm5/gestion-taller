// @vitest-environment jsdom
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { EntityPicker } from './entity-picker'

const items = [
  { id: 'a', name: 'Ana' },
  { id: 'b', name: 'Beto' },
  { id: 'c', name: 'Carla' },
]

function renderPicker(extra: Record<string, unknown> = {}) {
  return render(
    <EntityPicker
      placeholder="Elige cliente"
      searchPlaceholder="Buscar cliente..."
      value={null}
      items={items}
      getItemId={(item) => item.id}
      getItemLabel={(item) => item.name}
      onSelect={() => {}}
      {...extra}
    />,
  )
}

describe('EntityPicker · foco y teclado', () => {
  it('al abrir, el foco está en el buscador sin pasar autoFocusSearch', async () => {
    renderPicker()
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: /Elige cliente/ }))
    const search = await screen.findByPlaceholderText('Buscar cliente...')
    await waitFor(() => expect(document.activeElement).toBe(search))
  })

  it('con autoFocusSearch={false} explícito el foco no se fuerza al buscador', async () => {
    renderPicker({ autoFocusSearch: false })
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: /Elige cliente/ }))
    const search = await screen.findByPlaceholderText('Buscar cliente...')
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(document.activeElement).not.toBe(search)
  })

  it('↓ desde el buscador va a la primera opción y las flechas se mueven por la lista', async () => {
    renderPicker()
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: /Elige cliente/ }))
    const search = await screen.findByPlaceholderText('Buscar cliente...')
    await waitFor(() => expect(document.activeElement).toBe(search))

    await user.keyboard('{ArrowDown}')
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Ana' }))
    await user.keyboard('{ArrowDown}')
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Beto' }))
    await user.keyboard('{ArrowUp}{ArrowUp}')
    expect(document.activeElement).toBe(search)
  })

  it('Escape cierra el selector desde el buscador', async () => {
    renderPicker()
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: /Elige cliente/ }))
    const search = await screen.findByPlaceholderText('Buscar cliente...')
    await waitFor(() => expect(document.activeElement).toBe(search))
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByPlaceholderText('Buscar cliente...')).toBeNull())
  })

  it('Enter sobre una opción la elige y cierra', async () => {
    const picked: Array<string | null> = []
    renderPicker({ onSelect: (id: string | null) => picked.push(id) })
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: /Elige cliente/ }))
    await screen.findByPlaceholderText('Buscar cliente...')
    await user.keyboard('{ArrowDown}{ArrowDown}{Enter}')
    expect(picked).toEqual(['b'])
    await waitFor(() => expect(screen.queryByPlaceholderText('Buscar cliente...')).toBeNull())
  })

  it('sin resultados ↓ no rompe y el foco sigue en el buscador', async () => {
    renderPicker()
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: /Elige cliente/ }))
    const search = await screen.findByPlaceholderText('Buscar cliente...')
    await user.type(search, 'zzz')
    await user.keyboard('{ArrowDown}')
    expect(document.activeElement).toBe(search)
  })
})
