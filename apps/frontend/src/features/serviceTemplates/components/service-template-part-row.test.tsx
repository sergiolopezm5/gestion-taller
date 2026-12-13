// @vitest-environment jsdom
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ServiceTemplatePartRow } from '@/features/serviceTemplates/components/service-template-part-row'
import type { ServiceTemplatePart } from '@/features/serviceTemplates/model/types'
import { ApiError } from '@/shared/api/http-client'

const basePart = {
  id: 'p1',
  nameSnapshot: 'Filtro',
  referenceSnapshot: 'F-1',
  quantity: '2.000',
  unit: 'ud',
  unitPriceSnapshot: '45.00',
  discountAmount: null,
  isPlaceholder: false,
} as unknown as ServiceTemplatePart

function setup(onUpdate = vi.fn(async (_id: string, payload: Record<string, unknown>) => ({ ...basePart, ...payload }) as ServiceTemplatePart)) {
  const onError = vi.fn()
  const onDirtyChange = vi.fn()
  const user = userEvent.setup()
  render(
    <ServiceTemplatePartRow part={basePart} onUpdate={onUpdate} onDelete={vi.fn()} onError={onError} onDirtyChange={onDirtyChange} />,
  )
  return { user, onUpdate, onError, onDirtyChange, price: screen.getByLabelText('Precio'), quantity: screen.getByLabelText('Cantidad'), name: screen.getByLabelText('Nombre') }
}

describe('ServiceTemplatePartRow (D-383)', () => {
  it('precio «45» frente a «45.00» guardado: no es un cambio, sin petición', async () => {
    const { user, price, onUpdate } = setup()
    await user.clear(price)
    await user.type(price, '45')
    await user.tab()
    expect(onUpdate).not.toHaveBeenCalled()
  })

  it('un precio realmente distinto se guarda al salir, como texto decimal', async () => {
    const { user, price, onUpdate } = setup()
    await user.clear(price)
    await user.type(price, '50.5')
    expect(onUpdate).not.toHaveBeenCalled()
    await user.tab()
    await waitFor(() => expect(onUpdate).toHaveBeenCalledWith('p1', { unitPriceSnapshot: '50.5' }))
  })

  it('cantidad 0: error en su campo, sin petición', async () => {
    const { user, quantity, onUpdate } = setup()
    await user.clear(quantity)
    await user.type(quantity, '0')
    await user.tab()
    expect(await screen.findByText('Indica una cantidad mayor que 0')).toBeInTheDocument()
    expect(onUpdate).not.toHaveBeenCalled()
  })

  it('nombre vacío: error y sin petición; el nombre de 200+ no deja escribir', async () => {
    const { user, name, onUpdate } = setup()
    await user.clear(name)
    await user.tab()
    expect(await screen.findByText('Obligatorio')).toBeInTheDocument()
    expect(onUpdate).not.toHaveBeenCalled()
    expect(name).toHaveAttribute('maxlength', '200')
  })

  it('400 con errors[] sobre unitPriceSnapshot: el error aparece en el precio, no en el banner', async () => {
    const failing = vi.fn(async () => {
      throw new ApiError('Precio no válido', 400, { statusCode: 400, errors: [{ field: 'unitPriceSnapshot', message: 'Precio no válido' }] })
    })
    const { user, price, onError } = setup(failing as never)
    await user.clear(price)
    await user.type(price, '10')
    await user.tab()
    expect(await screen.findByText('Precio no válido')).toBeInTheDocument()
    expect(price).toHaveAttribute('aria-invalid', 'true')
    expect(onError).not.toHaveBeenCalled()
  })

  it('el precio sin guardar marca la fila como sucia (para «Descartar cambios»)', async () => {
    const { user, price, onDirtyChange } = setup()
    await user.clear(price)
    await user.type(price, '12')
    await waitFor(() => expect(onDirtyChange).toHaveBeenLastCalledWith('part:p1', true))
  })
})
