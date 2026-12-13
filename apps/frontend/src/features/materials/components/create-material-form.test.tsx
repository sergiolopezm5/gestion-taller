// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { CreateMaterialForm } from '@/features/materials/components/create-material-form'
import { ApiError } from '@/shared/api/http-client'

const createMaterialRequest = vi.fn()
const adjustInventoryRequest = vi.fn()
vi.mock('@/features/materials/api/materials-api', () => ({
  createMaterialRequest: (...args: unknown[]) => createMaterialRequest(...args),
  previewMaterialSkuRequest: vi.fn(async () => ({ sku: 'MAT-GEN-0001' })),
}))
vi.mock('@/features/inventory/api/inventory-api', () => ({
  adjustInventoryRequest: (...args: unknown[]) => adjustInventoryRequest(...args),
  getInventoryCategoriesRequest: vi.fn(async () => [
    { id: 'c1', name: 'Filtros', position: 0 },
    { id: 'c2', name: 'Aceites', position: 1 },
  ]),
  getInventorySubcategoriesRequest: vi.fn(async () => [
    { id: 's1', categoryId: 'c1', name: 'Aire', position: 0 },
    { id: 's2', categoryId: 'c2', name: 'Motor', position: 0 },
  ]),
}))

function setup(mode: 'STANDARD' | 'TIRE' = 'STANDARD') {
  const onSuccess = vi.fn()
  const onErrorMessageChange = vi.fn()
  const user = userEvent.setup()
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <CreateMaterialForm mode={mode} onSuccess={onSuccess} onErrorMessageChange={onErrorMessageChange} />
    </QueryClientProvider>,
  )
  return {
    user,
    onSuccess,
    onErrorMessageChange,
    name: screen.getByLabelText(/^Nombre/),
    brand: screen.getByLabelText(/^Marca/),
    submit: () => user.click(screen.getByRole('button', { name: /Crear (material|neumático)/ })),
    fillRequired: async () => {
      await user.type(screen.getByLabelText(/^Nombre/), 'Filtro de aire')
      await user.type(screen.getByLabelText(/^Marca/), 'Bosch')
    },
  }
}

beforeEach(() => {
  createMaterialRequest.mockReset()
  adjustInventoryRequest.mockReset()
})

describe('CreateMaterialForm · validación', () => {
  it('nombre y marca obligatorios: error al salir del campo y foco en el primero al enviar', async () => {
    const { user, name, brand, submit } = setup()
    await user.click(brand)
    await user.tab()
    expect(await screen.findByText('Obligatorio')).toBeInTheDocument()
    await submit()
    await waitFor(() => expect(name).toHaveFocus())
    expect(createMaterialRequest).not.toHaveBeenCalled()
  })

  it('precio negativo se rechaza en su campo', async () => {
    const { user, fillRequired, submit } = setup()
    await fillRequired()
    const price = screen.getByLabelText(/Precio base venta/)
    await user.type(price, '-5')
    await submit()
    expect(await screen.findByText('Mínimo 0')).toBeInTheDocument()
    await waitFor(() => expect(price).toHaveFocus())
    expect(createMaterialRequest).not.toHaveBeenCalled()
  })

  it('porcentaje de IVA > 100: «Máximo 100»', async () => {
    const { user, fillRequired, submit } = setup()
    await fillRequired()
    await user.type(screen.getByLabelText(/IVA % propio/), '150')
    await submit()
    expect(await screen.findByText('Máximo 100')).toBeInTheDocument()
  })

  it('precio con decimales (12.5) se envía como texto decimal', async () => {
    createMaterialRequest.mockResolvedValue({ id: 'm1' })
    const { user, fillRequired, submit, onSuccess } = setup()
    await fillRequired()
    await user.type(screen.getByLabelText(/Precio base venta/), '12.5')
    await submit()
    await waitFor(() => expect(onSuccess).toHaveBeenCalled())
    expect(createMaterialRequest).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Filtro de aire', brand: 'Bosch', salePriceBase: '12.5', type: 'STANDARD' }),
    )
  })

  it('stock inicial negativo: error en el campo, sin petición', async () => {
    const { user, fillRequired, submit } = setup()
    await fillRequired()
    const stock = screen.getByLabelText(/Stock inicial/)
    await user.clear(stock)
    await user.type(stock, '-1')
    await submit()
    expect(await screen.findByText('Mínimo 0')).toBeInTheDocument()
    expect(createMaterialRequest).not.toHaveBeenCalled()
  })

  it('neumático: las medidas tienen que ser ≥ 1 y enteras', async () => {
    const { user, fillRequired, submit } = setup('TIRE')
    await fillRequired()
    await user.type(screen.getByLabelText(/Anchura/), '0')
    await user.type(screen.getByLabelText(/Perfil/), '55.5')
    await submit()
    expect(await screen.findByText('Mínimo 1')).toBeInTheDocument()
    expect(screen.getByText('Introduce un número entero')).toBeInTheDocument()
    expect(createMaterialRequest).not.toHaveBeenCalled()
  })

  it('contador y maxLength del nombre (200) y de la marca (60)', async () => {
    const { user, name, brand } = setup()
    expect(name).toHaveAttribute('maxlength', '200')
    expect(brand).toHaveAttribute('maxlength', '60')
    await user.click(brand)
    await user.paste('b'.repeat(80))
    expect((brand as HTMLInputElement).value).toHaveLength(60)
    expect(screen.getByText('60/60')).toBeInTheDocument()
  })
})

describe('CreateMaterialForm · categoría y subcategoría', () => {
  it('la subcategoría se vacía al cambiar de categoría y solo ofrece las de su categoría', async () => {
    const { user } = setup()
    const category = screen.getByLabelText('Categoría')
    const subcategory = screen.getByLabelText('Subcategoría')
    expect(subcategory).toBeDisabled()
    await screen.findByRole('option', { name: 'Filtros' })
    await user.selectOptions(category, 'c1')
    await user.selectOptions(subcategory, 's1')
    expect(subcategory).toHaveValue('s1')
    await user.selectOptions(category, 'c2')
    expect(subcategory).toHaveValue('')
    expect(screen.queryByRole('option', { name: 'Aire' })).toBeNull()
    expect(screen.getByRole('option', { name: 'Motor' })).toBeInTheDocument()
  })
})

describe('CreateMaterialForm · servidor y stock inicial', () => {
  it('400 con errors[] sobre `name`: sale bajo el nombre, banner vacío', async () => {
    createMaterialRequest.mockRejectedValue(
      new ApiError('Ya existe', 400, { statusCode: 400, errors: [{ field: 'name', message: 'Ya existe un material con ese nombre' }] }),
    )
    const { fillRequired, submit, name, onErrorMessageChange } = setup()
    await fillRequired()
    await submit()
    expect(await screen.findByText('Ya existe un material con ese nombre')).toBeInTheDocument()
    expect(name).toHaveAttribute('aria-invalid', 'true')
    expect(onErrorMessageChange).toHaveBeenLastCalledWith(undefined)
  })

  it('con stock inicial: crea el material y ajusta el stock con delta = stock', async () => {
    createMaterialRequest.mockResolvedValue({ id: 'm9' })
    adjustInventoryRequest.mockResolvedValue({})
    const { user, fillRequired, submit, onSuccess } = setup()
    await fillRequired()
    const stock = screen.getByLabelText(/Stock inicial/)
    await user.clear(stock)
    await user.type(stock, '7.5')
    await submit()
    await waitFor(() => expect(onSuccess).toHaveBeenCalled())
    expect(adjustInventoryRequest).toHaveBeenCalledWith('m9', { delta: 7.5, note: 'Stock inicial en creación' })
  })

  it('material creado pero falla el stock inicial: aviso claro, formulario limpio (no duplica al reintentar) y sin onSuccess', async () => {
    createMaterialRequest.mockResolvedValue({ id: 'm9' })
    adjustInventoryRequest.mockRejectedValue(new ApiError('Sin permisos de inventario', 403))
    const { user, fillRequired, submit, onSuccess, onErrorMessageChange, name } = setup()
    await fillRequired()
    const stock = screen.getByLabelText(/Stock inicial/)
    await user.clear(stock)
    await user.type(stock, '4')
    await submit()
    await waitFor(() =>
      expect(onErrorMessageChange).toHaveBeenLastCalledWith(expect.stringContaining('Material creado, pero no se pudo aplicar el stock inicial')),
    )
    expect(onSuccess).not.toHaveBeenCalled()
    expect((name as HTMLInputElement).value).toBe('')
    expect(createMaterialRequest).toHaveBeenCalledTimes(1)
  })
})
