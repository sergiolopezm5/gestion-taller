// @vitest-environment jsdom
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useEffect, useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { InspectionTemplateRowForm } from '@/features/inspectionTemplates/components/inspection-template-row-form'
import { inspectionItemSchema } from '@/features/inspectionTemplates/model/inspection-template-form-schema'
import { ApiError } from '@/shared/api/http-client'

type Row = { title: string; description: string | null }
type Update = (payload: { title?: string; description?: string | null }) => Promise<Row>

let setRowFromOutside: (row: Row) => void = () => undefined

function Harness({ initial, onUpdate, onError, onDirtyChange }: {
  initial: Row
  onUpdate: Update
  onError: (message: string) => void
  onDirtyChange: (id: string, dirty: boolean) => void
}) {
  const [row, setRow] = useState(initial)
  useEffect(() => {
    setRowFromOutside = setRow
  }, [])
  return (
    <InspectionTemplateRowForm
      rowId="item:1"
      row={row}
      schema={inspectionItemSchema}
      limits={{ title: 200, description: 2000 }}
      noun="punto"
      onUpdate={async (payload) => {
        const next = await onUpdate(payload)
        setRow(next)
        return next
      }}
      onError={onError}
      onDirtyChange={onDirtyChange}
      actions={<button type="button">Borrar</button>}
    />
  )
}

function setup(update: Update = async (payload) => ({ title: 'Frenos', description: null, ...payload }) as Row) {
  const onUpdate = vi.fn(update)
  const onError = vi.fn()
  const onDirtyChange = vi.fn()
  const user = userEvent.setup()
  render(<Harness initial={{ title: 'Frenos', description: null }} onUpdate={onUpdate} onError={onError} onDirtyChange={onDirtyChange} />)
  return {
    user,
    onUpdate,
    onError,
    onDirtyChange,
    title: screen.getByLabelText('Título de la punto'),
    description: screen.getByLabelText('Descripción de la punto'),
  }
}

describe('InspectionTemplateRowForm · guardar al salir (D-383)', () => {
  it('escribir NO hace petición por tecla; solo al salir del campo', async () => {
    const { user, title, onUpdate } = setup()
    await user.type(title, ' delanteros')
    expect(onUpdate).not.toHaveBeenCalled()
    await user.tab()
    await waitFor(() => expect(onUpdate).toHaveBeenCalledTimes(1))
    expect(onUpdate).toHaveBeenCalledWith({ title: 'Frenos delanteros' })
  })

  it('salir sin haber cambiado nada: sin petición', async () => {
    const { user, title, onUpdate } = setup()
    await user.click(title)
    await user.tab()
    await user.tab()
    expect(onUpdate).not.toHaveBeenCalled()
  })

  it('vaciar el título: error «Obligatorio» en su campo y sin petición', async () => {
    const { user, title, onUpdate } = setup()
    await user.clear(title)
    await user.tab()
    expect(await screen.findByText('Obligatorio')).toBeInTheDocument()
    expect(title).toHaveAttribute('aria-invalid', 'true')
    expect(onUpdate).not.toHaveBeenCalled()
  })

  it('solo se manda el campo que cambió (descripción vacía → null)', async () => {
    const { user, description, onUpdate } = setup()
    await user.type(description, 'Revisar pastillas')
    await user.tab()
    await waitFor(() => expect(onUpdate).toHaveBeenCalledWith({ description: 'Revisar pastillas' }))
    await user.clear(description)
    await user.tab()
    await waitFor(() => expect(onUpdate).toHaveBeenLastCalledWith({ description: null }))
  })

  it('un 400 con errors[] va al campo y el banner (onError) no se toca', async () => {
    const { user, title, onError } = setup(async () => {
      throw new ApiError('Título duplicado', 400, { statusCode: 400, errors: [{ field: 'title', message: 'Título duplicado' }] })
    })
    await user.type(title, 'x')
    await user.tab()
    expect(await screen.findByText('Título duplicado')).toBeInTheDocument()
    expect(title).toHaveAttribute('aria-invalid', 'true')
    expect(onError).not.toHaveBeenCalled()
  })

  it('un 500 va a onError (aviso del diálogo), no al campo', async () => {
    const { user, title, onError } = setup(async () => {
      throw new ApiError('Fallo del servidor', 500)
    })
    await user.type(title, 'x')
    await user.tab()
    await waitFor(() => expect(onError).toHaveBeenCalledWith('Fallo del servidor'))
    expect(title).not.toHaveAttribute('aria-invalid', 'true')
  })

  it('contador y maxLength en el límite del DTO (200)', async () => {
    const { user, title } = setup()
    expect(title).toHaveAttribute('maxlength', '200')
    await user.clear(title)
    await user.click(title)
    await user.paste('y'.repeat(250))
    expect((title as HTMLInputElement).value).toHaveLength(200)
    expect(screen.getByText('200/200')).toBeInTheDocument()
  })
})

describe('InspectionTemplateRowForm · «sucio» y datos del servidor', () => {
  it('avisa de fila sucia mientras hay texto sin guardar y limpia al guardar', async () => {
    const { user, title, onDirtyChange } = setup()
    await user.type(title, 'z')
    await waitFor(() => expect(onDirtyChange).toHaveBeenLastCalledWith('item:1', true))
    await user.tab()
    await waitFor(() => expect(onDirtyChange).toHaveBeenLastCalledWith('item:1', false))
  })

  it('un título inválido (vacío) deja la fila sucia: se perdería al descartar', async () => {
    const { user, title, onDirtyChange } = setup()
    await user.clear(title)
    await user.tab()
    await screen.findByText('Obligatorio')
    expect(onDirtyChange).toHaveBeenLastCalledWith('item:1', true)
  })

  it('datos nuevos del servidor no pisan lo que se está escribiendo, pero sí lo no tocado', async () => {
    const { user, title, description } = setup()
    await user.type(title, ' nuevo')
    act(() => setRowFromOutside({ title: 'Frenos', description: 'Desde otro usuario' }))
    expect((title as HTMLInputElement).value).toBe('Frenos nuevo')
    await waitFor(() => expect((description as HTMLInputElement).value).toBe('Desde otro usuario'))
  })

  it('Enter sale del campo y guarda', async () => {
    const { user, title, onUpdate } = setup()
    await user.type(title, 'X{Enter}')
    await waitFor(() => expect(onUpdate).toHaveBeenCalledWith({ title: 'FrenosX' }))
  })
})
