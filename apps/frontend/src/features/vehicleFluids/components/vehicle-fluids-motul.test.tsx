// @vitest-environment jsdom
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { VehicleFluidsCard } from '@/features/vehicleFluids/components/vehicle-fluids-card'
import type { FluidProviderStatus, SavedFluidProfile, VehicleFluidsList } from '@/features/vehicleFluids/model/types'
import { component, profile, variants } from '@/features/vehicleFluids/testing/fixtures'
import { newTestClient, renderApp } from '@/test/render-app'

/** T-0088: Motul como fuente (botón con logo, resultado, SKIPPED sin diálogo y privacidad). */

const api = vi.hoisted(() => ({
  getVehicleFluidsRequest: vi.fn(),
  lookupFluidsRequest: vi.fn(),
  selectFluidsRequest: vi.fn(),
  selectIadaTypeRequest: vi.fn(),
  getIadaMakesRequest: vi.fn(),
  getIadaModelsRequest: vi.fn(),
  getIadaTypesRequest: vi.fn(),
  getFluidProductImageRequest: vi.fn(),
}))
vi.mock('@/features/vehicleFluids/api/vehicle-fluids-api', () => api)
vi.mock('@/features/auth/model/auth-store', () => ({
  useAuth: () => ({ user: { id: 'u1', tenantId: 't1', role: 'MECHANIC' } }),
}))

const PLATE = '5502NCV'
const ALL: FluidProviderStatus[] = [
  { source: 'CASTROL', configured: true },
  { source: 'TOTALENERGIES', configured: false },
  { source: 'MOTUL', configured: true },
  { source: 'IADA', configured: true },
]
const withProviders = (providers: FluidProviderStatus[], profiles: SavedFluidProfile[] = []): VehicleFluidsList => ({
  enabled: true,
  profiles,
  providers,
})

const motulProfile = profile(
  'MOTUL',
  [
    component({
      kind: 'ENGINE_OIL',
      label: 'Motor',
      capacityText: '6,1 L',
      capacityL: 6.1,
      products: [
        { name: 'MOTUL 8100 X-CLEAN+ EFE 0W-30', productId: '17724', role: 'RECOMMENDED', imageAvailable: false },
        { name: 'MOTUL 8100 X-CLEAN 5W-40', productId: '17700', role: 'ALTERNATIVE', imageAvailable: false },
      ],
    }),
  ],
  { sourceVehicleId: '144886', vehicleLabel: 'Audi (EU) A5 50 TDI quattro (210 kW) (2020-2025)' },
)

function setup(initial: VehicleFluidsList) {
  api.getVehicleFluidsRequest.mockResolvedValue(initial)
  const user = userEvent.setup()
  renderApp(<VehicleFluidsCard plate={PLATE} />, newTestClient())
  return { user }
}

beforeEach(() => {
  Object.values(api).forEach((fn) => fn.mockReset())
})

describe('VehicleFluidsCard · Motul (T-0088)', () => {
  it('botón «Consultar en Motul» con su logo si está configurado, entre Castrol e IADA', async () => {
    setup(withProviders(ALL))
    const group = await screen.findByRole('group', { name: 'Consultar en' })
    expect(within(group).getAllByRole('button').map((b) => b.getAttribute('data-testid'))).toEqual([
      'fluids-provider-CASTROL',
      'fluids-provider-MOTUL',
      'fluids-provider-IADA',
    ])
    const button = screen.getByRole('button', { name: 'Consultar en Motul' })
    expect(button.querySelector('img')).not.toBeNull()
    expect(button.querySelector('img')?.getAttribute('src')).toBeTruthy()
  })

  it('Motul sin configurar: no hay botón ni se nombra en el texto de privacidad', async () => {
    setup(withProviders([{ source: 'CASTROL', configured: true }, { source: 'MOTUL', configured: false }]))
    await screen.findByTestId('fluids-empty')
    expect(screen.queryByTestId('fluids-provider-MOTUL')).toBeNull()
    expect(screen.queryByRole('button', { name: /Motul/ })).toBeNull()
    expect(screen.getByTestId('fluids-empty')).not.toHaveTextContent('Motul')
  })

  it('el backend no informa de proveedores: se ofrece Motul igual (comportamiento por defecto)', async () => {
    setup({ enabled: true, profiles: [] })
    expect(await screen.findByRole('button', { name: 'Consultar en Motul' })).toBeInTheDocument()
  })

  it('nota de privacidad: Motul recibe la matrícula y reutiliza el vehículo de Castrol', async () => {
    setup(withProviders(ALL))
    expect(await screen.findByTestId('fluids-empty')).toHaveTextContent(
      'Castrol y Motul reciben solo la matrícula. Motul reutiliza el vehículo ya consultado en Castrol sin volver a enviar la matrícula. En IADA eliges tú el vehículo; no recibe la matrícula.',
    )
  })

  it('TotalEnergies no configurado ni consultable: sigue sin botón', async () => {
    setup(withProviders(ALL))
    await screen.findByRole('group', { name: 'Consultar en' })
    expect(screen.queryByTestId('fluids-provider-TOTALENERGIES')).toBeNull()
  })

  it('«Consultar en Motul» consulta con source MOTUL y, con 1 variante, elige sin diálogo', async () => {
    api.lookupFluidsRequest.mockResolvedValue({ status: 'OK', source: 'MOTUL', variants: [variants[0]] })
    api.selectFluidsRequest.mockResolvedValue({ status: 'OK', profile: motulProfile, iada: { status: 'SKIPPED' } })
    const { user } = setup(withProviders(ALL))
    await user.click(await screen.findByRole('button', { name: 'Consultar en Motul' }))
    await waitFor(() => expect(api.lookupFluidsRequest).toHaveBeenCalledWith({ plate: PLATE, source: 'MOTUL' }))
    await waitFor(() =>
      expect(api.selectFluidsRequest).toHaveBeenCalledWith({ plate: PLATE, source: 'MOTUL', sourceVehicleId: 'v1' }),
    )
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('iada SKIPPED tras select: ni diálogo ni aviso de IADA, ni consultas a IADA; la lista se refresca', async () => {
    api.lookupFluidsRequest.mockResolvedValue({ status: 'OK', source: 'MOTUL', variants: [variants[0]] })
    api.selectFluidsRequest.mockResolvedValue({ status: 'OK', profile: motulProfile, iada: { status: 'SKIPPED' } })
    const { user } = setup(withProviders(ALL))
    await user.click(await screen.findByRole('button', { name: 'Consultar en Motul' }))
    await waitFor(() => expect(api.getVehicleFluidsRequest).toHaveBeenCalledTimes(2))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.queryByTestId('fluids-iada-unavailable')).toBeNull()
    expect(screen.queryByTestId('fluids-unavailable')).toBeNull()
    expect(screen.queryByTestId('fluids-stale')).toBeNull()
    expect(api.selectIadaTypeRequest).not.toHaveBeenCalled()
    expect(api.getIadaMakesRequest).not.toHaveBeenCalled()
  })

  it('con varias variantes Motul pregunta cuál y luego hace select con source MOTUL', async () => {
    api.lookupFluidsRequest.mockResolvedValue({ status: 'OK', source: 'MOTUL', variants })
    api.selectFluidsRequest.mockResolvedValue({ status: 'OK', profile: motulProfile, iada: { status: 'SKIPPED' } })
    const { user } = setup(withProviders(ALL))
    await user.click(await screen.findByRole('button', { name: 'Consultar en Motul' }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('radio', { name: variants[1].label }))
    await user.click(within(dialog).getByRole('button', { name: 'Ver fluidos' }))
    await waitFor(() =>
      expect(api.selectFluidsRequest).toHaveBeenCalledWith({ plate: PLATE, source: 'MOTUL', sourceVehicleId: 'v2' }),
    )
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(api.selectIadaTypeRequest).not.toHaveBeenCalled()
  })

  it('Motul no disponible (403/enfriamiento): aviso con enlace al buscador de Motul', async () => {
    api.lookupFluidsRequest.mockResolvedValue({ status: 'UNAVAILABLE', tried: ['MOTUL'] })
    const { user } = setup(withProviders(ALL))
    await user.click(await screen.findByRole('button', { name: 'Consultar en Motul' }))
    const notice = await screen.findByTestId('fluids-unavailable')
    const link = within(notice).getByRole('link', { name: /Motul/ })
    expect(link).toHaveAttribute('href', 'https://www.motul.com/es-ES/lubricants')
    expect(link).toHaveAttribute('rel', expect.stringContaining('noopener'))
    expect(link).toHaveAttribute('target', '_blank')
  })
})

describe('FluidsResult · perfil de Motul (T-0088)', () => {
  it('muestra «Motul» y el enlace a la ficha de cada producto con su productId', async () => {
    setup(withProviders(ALL, [motulProfile]))
    const entry = await screen.findByTestId('fluid-provider-MOTUL')
    expect(entry).toHaveTextContent('Motul')
    const recommended = within(entry).getByTestId('fluid-recommended')
    const link = within(recommended).getByRole('link', { name: /MOTUL 8100 X-CLEAN\+ EFE 0W-30/ })
    expect(link).toHaveAttribute('href', 'https://www.motul.com/es-ES/products/17724')
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', 'noopener noreferrer')
    expect(screen.getByTestId('fluids-consulted')).toHaveTextContent('Motul')
  })

  it('un producto sin id no lleva enlace', async () => {
    const noId = profile('MOTUL', [
      component({
        kind: 'ENGINE_OIL',
        label: 'Motor',
        capacityText: '6,1 L',
        products: [{ name: 'SIN ID', role: 'RECOMMENDED', imageAvailable: false }],
      }),
    ])
    setup(withProviders(ALL, [noId]))
    const entry = await screen.findByTestId('fluid-provider-MOTUL')
    expect(within(entry).queryByRole('link')).toBeNull()
    expect(entry).toHaveTextContent('SIN ID')
  })

  it('el id del producto se codifica en la URL de la ficha', async () => {
    const odd = profile('MOTUL', [
      component({
        kind: 'ENGINE_OIL',
        label: 'Motor',
        capacityText: '1 L',
        products: [{ name: 'RARO', productId: 'a/b?c', role: 'RECOMMENDED', imageAvailable: false }],
      }),
    ])
    setup(withProviders(ALL, [odd]))
    const link = await screen.findByRole('link', { name: /RARO/ })
    expect(link).toHaveAttribute('href', 'https://www.motul.com/es-ES/products/a%2Fb%3Fc')
  })
})
