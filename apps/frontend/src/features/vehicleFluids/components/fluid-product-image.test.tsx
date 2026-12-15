// @vitest-environment jsdom
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { StrictMode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FluidsResult } from '@/features/vehicleFluids/components/fluids-result'
import type { FluidComponent, FluidProduct, SavedFluidProfile } from '@/features/vehicleFluids/model/types'
import { component, profile } from '@/features/vehicleFluids/testing/fixtures'
import { ApiError } from '@/shared/api/http-client'
import { newTestClient } from '@/test/render-app'

const api = vi.hoisted(() => ({ getFluidProductImageRequest: vi.fn() }))
vi.mock('@/features/vehicleFluids/api/vehicle-fluids-api', () => api)

const PLATE = '1234BCD'
const FETCHED_AT = '2026-12-10T10:00:00.000Z'

const edge: FluidProduct = { name: 'Castrol EDGE 0W-30', productId: 'edge-0w30', role: 'RECOMMENDED', imageAvailable: true }
const magnatec: FluidProduct = { name: 'Castrol MAGNATEC 5W-30', productId: 'mag-5w30', role: 'ALTERNATIVE', imageAvailable: true }
const gtx: FluidProduct = { name: 'Castrol GTX 5W-30', productId: 'gtx-5w30', role: 'ALTERNATIVE', imageAvailable: true }

const oilWith = (products: FluidProduct[]): FluidComponent =>
  component({ kind: 'ENGINE_OIL', label: 'Aceite de motor', capacityText: '4,3 L', products })

const castrol = (components: FluidComponent[], fetchedAt = FETCHED_AT): SavedFluidProfile[] => [
  profile('CASTROL', components, { fetchedAt }),
]

let urlCount = 0
const createObjectURL = vi.fn(() => `blob:http://localhost/${++urlCount}`)
const revokeObjectURL = vi.fn()

function setup(profiles: SavedFluidProfile[], client: QueryClient = newTestClient()) {
  const user = userEvent.setup()
  const wrap = (items: SavedFluidProfile[]) => (
    <QueryClientProvider client={client}>
      <FluidsResult profiles={items} plate={PLATE} />
    </QueryClientProvider>
  )
  const view = render(wrap(profiles))
  return { ...view, user, client, rerenderWith: (items: SavedFluidProfile[]) => view.rerender(wrap(items)) }
}

const thumbnail = (name: string) => screen.findByRole('button', { name: `Ampliar imagen de ${name}` })

beforeEach(() => {
  api.getFluidProductImageRequest.mockReset()
  api.getFluidProductImageRequest.mockResolvedValue(new Blob(['webp'], { type: 'image/webp' }))
  urlCount = 0
  createObjectURL.mockClear()
  revokeObjectURL.mockClear()
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL, revokeObjectURL }))
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('FluidProductImage · cuándo se pide', () => {
  it('con imageAvailable: miniatura (blob:) y el nombre debajo', async () => {
    setup(castrol([oilWith([edge])]))
    const button = await thumbnail(edge.name)
    const img = button.querySelector('img')
    expect(img?.getAttribute('src')).toMatch(/^blob:/)
    expect(img?.getAttribute('alt')).toBe('')
    expect(api.getFluidProductImageRequest).toHaveBeenCalledWith({ plate: PLATE, source: 'CASTROL', productId: 'edge-0w30' })
    const name = screen.getByTestId('fluid-recommended')
    expect(name).toHaveTextContent(edge.name)
    // El nombre va después de la miniatura (debajo).
    expect(button.compareDocumentPosition(name) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('mientras carga: hueco del mismo tamaño', async () => {
    api.getFluidProductImageRequest.mockReturnValue(new Promise(() => {}))
    setup(castrol([oilWith([edge])]))
    expect(await screen.findByTestId('fluid-product-image-loading')).toHaveClass('size-24')
  })

  it('sin imageAvailable o sin productId: no hay petición ni miniatura', async () => {
    const { user } = setup(
      castrol([
        oilWith([
          { ...edge, imageAvailable: false },
          { ...magnatec, productId: undefined },
          { name: 'Castrol GTX', role: 'ALTERNATIVE' },
        ]),
      ]),
    )
    await user.click(screen.getByTestId('fluid-alternatives-toggle'))
    expect(screen.getByText('Castrol EDGE 0W-30')).toBeInTheDocument()
    expect(api.getFluidProductImageRequest).not.toHaveBeenCalled()
    expect(screen.queryByTestId('fluid-product-image')).toBeNull()
    expect(screen.queryByTestId('fluid-product-image-loading')).toBeNull()
  })

  it('caja, frenos y dirección no piden imagen aunque la tengan', async () => {
    const { user } = setup(
      castrol([
        component({ kind: 'MANUAL_GEARBOX', label: 'Caja', capacityText: '2 L', products: [edge] }),
        component({ kind: 'BRAKE', label: 'Frenos', capacityText: '1 L', products: [edge] }),
        component({ kind: 'POWER_STEERING', label: 'Dirección', capacityText: '1 L', products: [edge] }),
      ]),
    )
    for (const label of ['Caja manual', 'Líquido de frenos', 'Dirección']) {
      await user.click(screen.getByRole('button', { name: new RegExp(label) }))
    }
    expect(screen.getAllByText(edge.name)).toHaveLength(3)
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(api.getFluidProductImageRequest).not.toHaveBeenCalled()
    expect(screen.queryByTestId('fluid-product-image')).toBeNull()
  })

  it('refrigerante (T-0085): miniatura con el nombre debajo, pedida solo al desplegar su grupo', async () => {
    const coolantProduct: FluidProduct = {
      name: 'Castrol Radicool SF',
      productId: 'radicool-sf',
      role: 'RECOMMENDED',
      imageAvailable: true,
    }
    const coolant = component({ kind: 'COOLANT', label: 'Refrigerante', capacityText: '6 L', products: [coolantProduct] })
    const { user } = setup(castrol([coolant]))
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(api.getFluidProductImageRequest).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: /Refrigerante/ }))
    expect(await thumbnail(coolantProduct.name)).toBeInTheDocument()
    expect(api.getFluidProductImageRequest).toHaveBeenCalledWith({
      plate: PLATE,
      source: 'CASTROL',
      productId: 'radicool-sf',
    })
  })

  it('las alternativas no piden hasta desplegarlas', async () => {
    const { user } = setup(castrol([oilWith([edge, magnatec, gtx])]))
    await thumbnail(edge.name)
    expect(api.getFluidProductImageRequest).toHaveBeenCalledTimes(1)
    await user.click(screen.getByTestId('fluid-alternatives-toggle'))
    await thumbnail(magnatec.name)
    await thumbnail(gtx.name)
    expect(api.getFluidProductImageRequest).toHaveBeenCalledTimes(3)
    expect(api.getFluidProductImageRequest).toHaveBeenCalledWith({ plate: PLATE, source: 'CASTROL', productId: 'gtx-5w30' })
    expect(screen.getByTestId('fluid-alternatives')).toHaveClass('grid-cols-2')
  })

  it('cambiar fetchedAt («Actualizar») vuelve a pedir', async () => {
    const { rerenderWith } = setup(castrol([oilWith([edge])]))
    await thumbnail(edge.name)
    rerenderWith(castrol([oilWith([edge])], '2026-12-15T09:00:00.000Z'))
    await waitFor(() => expect(api.getFluidProductImageRequest).toHaveBeenCalledTimes(2))
  })
})

describe('FluidProductImage · sin imagen', () => {
  it.each([
    ['404', new ApiError('No encontrada', 404, { code: 'FLUIDS_IMAGE_NOT_FOUND' })],
    ['429', new ApiError('Demasiadas', 429, { code: 'FLUIDS_RATE_LIMITED', retryAfterSeconds: 120 })],
    ['500', new ApiError('Fallo', 500)],
  ])('%s: solo el nombre, sin error ni hueco', async (_label, error) => {
    api.getFluidProductImageRequest.mockRejectedValue(error)
    setup(castrol([oilWith([edge])]))
    await waitFor(() => expect(api.getFluidProductImageRequest).toHaveBeenCalled())
    await waitFor(() => expect(screen.queryByTestId('fluid-product-image-loading')).toBeNull())
    expect(screen.queryByTestId('fluid-product-image')).toBeNull()
    expect(screen.getByTestId('fluid-recommended')).toHaveTextContent(edge.name)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('429: no se vuelve a pedir antes de retryAfterSeconds', async () => {
    api.getFluidProductImageRequest.mockRejectedValue(
      new ApiError('Demasiadas', 429, { code: 'FLUIDS_RATE_LIMITED', retryAfterSeconds: 120 }),
    )
    const client = newTestClient()
    client.setDefaultOptions({ queries: { retry: false } })
    const first = setup(castrol([oilWith([edge])]), client)
    await waitFor(() => expect(api.getFluidProductImageRequest).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(screen.queryByTestId('fluid-product-image-loading')).toBeNull())
    first.unmount()
    setup(castrol([oilWith([edge])]), client)
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(api.getFluidProductImageRequest).toHaveBeenCalledTimes(1)
  })

  it('una imagen que no se puede pintar desaparece y queda el nombre', async () => {
    setup(castrol([oilWith([edge])]))
    const img = (await thumbnail(edge.name)).querySelector('img') as HTMLImageElement
    img.dispatchEvent(new Event('error'))
    await waitFor(() => expect(screen.queryByTestId('fluid-product-image')).toBeNull())
    expect(screen.getByTestId('fluid-recommended')).toHaveTextContent(edge.name)
  })
})

describe('FluidProductImage · ampliar y liberar', () => {
  it('pulsar abre el diálogo con la imagen y el nombre; Esc cierra y devuelve el foco', async () => {
    const { user } = setup(castrol([oilWith([edge])]))
    const button = await thumbnail(edge.name)
    await user.click(button)
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByTestId('fluid-product-image-large').getAttribute('src')).toMatch(/^blob:/)
    expect(within(dialog).getByRole('heading', { name: edge.name })).toBeInTheDocument()
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(button).toHaveFocus()
  })

  it('el botón «Cerrar» cierra el diálogo', async () => {
    const { user } = setup(castrol([oilWith([edge])]))
    await user.click(await thumbnail(edge.name))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Cerrar' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('libera la URL de objeto al desmontar', async () => {
    const { unmount } = setup(castrol([oilWith([edge])]))
    const src = (await thumbnail(edge.name)).querySelector('img')?.getAttribute('src')
    unmount()
    expect(revokeObjectURL).toHaveBeenCalledWith(src)
  })

  it('ninguna src apunta a http(s)://', async () => {
    const { user, container } = setup(castrol([oilWith([edge, magnatec])]))
    await thumbnail(edge.name)
    await user.click(screen.getByTestId('fluid-alternatives-toggle'))
    await thumbnail(magnatec.name)
    await user.click(await thumbnail(edge.name))
    await screen.findByRole('dialog')
    const sources = [...document.querySelectorAll('img')].map((img) => img.getAttribute('src') ?? '')
    expect(sources.length).toBeGreaterThan(0)
    sources.forEach((src) => expect(src).not.toMatch(/^https?:/))
    expect(container.innerHTML).not.toMatch(/url\(\s*['"]?https?:/)
  })

  it('en StrictMode la URL mostrada no está liberada', async () => {
    const client = newTestClient()
    render(
      <StrictMode>
        <QueryClientProvider client={client}>
          <FluidsResult profiles={castrol([oilWith([edge])])} plate={PLATE} />
        </QueryClientProvider>
      </StrictMode>,
    )
    const src = (await thumbnail(edge.name)).querySelector('img')?.getAttribute('src')
    expect(src).toBeTruthy()
    expect(revokeObjectURL).not.toHaveBeenCalledWith(src)
  })

  it('al cambiar el blob libera la URL anterior y muestra la nueva', async () => {
    api.getFluidProductImageRequest
      .mockResolvedValueOnce(new Blob(['uno'], { type: 'image/webp' }))
      .mockResolvedValueOnce(new Blob(['dos'], { type: 'image/webp' }))
    const { rerenderWith } = setup(castrol([oilWith([edge])]))
    const first = (await thumbnail(edge.name)).querySelector('img')?.getAttribute('src')
    rerenderWith(castrol([oilWith([edge])], '2026-12-15T09:00:00.000Z'))
    await waitFor(() => expect(revokeObjectURL).toHaveBeenCalledWith(first))
    await waitFor(async () => {
      const next = (await thumbnail(edge.name)).querySelector('img')?.getAttribute('src')
      expect(next).toMatch(/^blob:/)
      expect(next).not.toBe(first)
    })
  })
})

describe('FluidProductImage · 429 pasado el tiempo', () => {
  it('vuelve a pedir cuando ya pasó retryAfterSeconds', async () => {
    api.getFluidProductImageRequest.mockRejectedValueOnce(
      new ApiError('Demasiadas', 429, { code: 'FLUIDS_RATE_LIMITED', retryAfterSeconds: 120 }),
    )
    const client = newTestClient()
    const first = setup(castrol([oilWith([edge])]), client)
    await waitFor(() => expect(api.getFluidProductImageRequest).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(screen.queryByTestId('fluid-product-image-loading')).toBeNull())
    first.unmount()
    const now = Date.now()
    const spy = vi.spyOn(Date, 'now').mockReturnValue(now + 121_000)
    setup(castrol([oilWith([edge])]), client)
    await thumbnail(edge.name)
    expect(api.getFluidProductImageRequest).toHaveBeenCalledTimes(2)
    spy.mockRestore()
  })
})
