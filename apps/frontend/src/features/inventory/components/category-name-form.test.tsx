// @vitest-environment jsdom
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { CategoryNameForm } from '@/features/inventory/components/category-name-form'
import { ApiError } from '@/shared/api/http-client'

function setup(onCreate: (name: string) => Promise<unknown> = async () => ({})) {
  const create = vi.fn(onCreate)
  const user = userEvent.setup()
  render(<CategoryNameForm label="Nombre de la nueva categoría" placeholder="Nueva categoria" onCreate={create} />)
  return {
    user,
    create,
    input: screen.getByLabelText('Nombre de la nueva categoría'),
    submit: () => user.click(screen.getByRole('button', { name: 'Agregar' })),
  }
}

describe('CategoryNameForm', () => {
  it('vacío: «Obligatorio» al salir y al enviar, con foco y sin petición', async () => {
    const { user, input, submit, create } = setup()
    await user.click(input)
    await user.tab()
    expect(await screen.findByText('Obligatorio')).toBeInTheDocument()
    await submit()
    await waitFor(() => expect(input).toHaveFocus())
    expect(create).not.toHaveBeenCalled()
  })

  it('solo espacios cuenta como vacío', async () => {
    const { user, input, submit, create } = setup()
    await user.type(input, '   ')
    await submit()
    expect(await screen.findByText('Obligatorio')).toBeInTheDocument()
    expect(create).not.toHaveBeenCalled()
  })

  it('crea con el nombre recortado y limpia el campo', async () => {
    const { user, input, submit, create } = setup()
    await user.type(input, '  Filtros  ')
    await submit()
    await waitFor(() => expect(create).toHaveBeenCalledWith('Filtros'))
    await waitFor(() => expect(input).toHaveValue(''))
  })

  it('contador en el límite (60) y no deja escribir más', async () => {
    const { user, input } = setup()
    expect(input).toHaveAttribute('maxlength', '60')
    await user.click(input)
    await user.paste('a'.repeat(90))
    expect((input as HTMLInputElement).value).toHaveLength(60)
    expect(screen.getByText('60/60')).toBeInTheDocument()
  })

  it('400 con errors[] sobre name: bajo el campo y sin vaciarlo', async () => {
    const { user, input, submit } = setup(async () => {
      throw new ApiError('Duplicada', 400, { statusCode: 400, errors: [{ field: 'name', message: 'Ya existe esa categoría' }] })
    })
    await user.type(input, 'Filtros')
    await submit()
    expect(await screen.findByText('Ya existe esa categoría')).toBeInTheDocument()
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(input).toHaveValue('Filtros')
  })

  it('un 500 va al aviso (role=alert), no al campo', async () => {
    const { user, input, submit } = setup(async () => {
      throw new ApiError('Fallo del servidor', 500)
    })
    await user.type(input, 'Filtros')
    await submit()
    expect(await screen.findByRole('alert')).toHaveTextContent('Fallo del servidor')
    expect(input).not.toHaveAttribute('aria-invalid', 'true')
  })

  it('no hay doble envío mientras se guarda', async () => {
    let resolve!: (value: unknown) => void
    const { user, input, create } = setup(() => new Promise((r) => (resolve = r)))
    await user.type(input, 'Filtros')
    await user.click(screen.getByRole('button', { name: 'Agregar' }))
    const busy = await screen.findByRole('button', { name: 'Guardando...' })
    expect(busy).toBeDisabled()
    await user.type(input, '{Enter}')
    resolve({})
    await waitFor(() => expect(create).toHaveBeenCalledTimes(1))
  })
})
