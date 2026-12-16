// @vitest-environment jsdom
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { VehicleFluidsCard } from '@/features/vehicleFluids/components/vehicle-fluids-card'
import type { FluidProviderStatus, SavedFluidProfile, VehicleFluidsList } from '@/features/vehicleFluids/model/types'
import { component, profile, variants } from '@/features/vehicleFluids/testing/fixtures'
import { newTestClient, renderApp } from '@/test/render-app'

/** T-0090: Eni como fuente a petición (botón con logo, consulta, producto con imagen y privacidad). */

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
  { source: 'MOTUL', configured: true },
  { source: 'ENI', configured: true },
  { source: 'IADA', configured: true },
]
const withProviders = (providers: FluidProviderStatus[], profiles: SavedFluidProfile[] = []): VehicleFluidsList => ({
  enabled: true,
  profiles,
  providers,
})

const eniProfile = profile(
  'ENI',
  [
    component({
      kind: 'ENGINE_OIL',
      label: 'Motor',
      capacityText: '4,5 L',
      products: [
        { name: 'Eni i-Sint 5W-30', productId: 'i-sint-5w30', role: 'RECOMMENDED', imageAvailable: true },
      ],
    }),
  ],
  { sourceVehicleId: 's1', vehicleLabel: 'Seat Ibiza 1.0 TSI' },
)

function setup(initial: VehicleFluidsList) {
  api.getVehicleFluidsRequest.mockResolvedValue(initial)
  const user = userEvent.setup()
  renderApp(<VehicleFluidsCard plate={PLATE} />, newTestClient())
  return { user }
}

beforeEach(() => {
  Object.values(api).forEach((fn) => fn.mockReset())
  api.getFluidProductImageRequest.mockResolvedValue(new Blob(['webp'], { type: 'image/webp' }))
  vi.stubGlobal(
    'URL',
    Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:eni'), revokeObjectURL: vi.fn() }),
  )
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('VehicleFluidsCard · Eni (T-0090)', () => {
  it('botón «Consultar en Eni» con su logo, tras Motul', async () => {
    setup(withProviders(ALL))
    const group = await screen.findByRole('group', { name: 'Proveedores de fluidos' })
    expect(within(group).getAllByRole('button').map((b) => b.getAttribute('data-testid'))).toEqual([
      'fluids-provider-CASTROL',
      'fluids-provider-MOTUL',
      'fluids-provider-ENI',
      'fluids-provider-IADA',
    ])
    expect(screen.getByRole('button', { name: 'Consultar en Eni' }).querySelector('img')).not.toBeNull()
  })

  it('«Consultar en Eni» consulta con source ENI y elige la variante', async () => {
    api.lookupFluidsRequest.mockResolvedValue({ status: 'OK', source: 'ENI', variants: [variants[0]] })
    api.selectFluidsRequest.mockResolvedValue({ status: 'OK', profile: eniProfile, iada: { status: 'SKIPPED' } })
    const { user } = setup(withProviders(ALL))
    await user.click(await screen.findByRole('button', { name: 'Consultar en Eni' }))
    await waitFor(() => expect(api.lookupFluidsRequest).toHaveBeenCalledWith({ plate: PLATE, source: 'ENI' }))
    await waitFor(() =>
      expect(api.selectFluidsRequest).toHaveBeenCalledWith({ plate: PLATE, source: 'ENI', sourceVehicleId: 'v1' }),
    )
  })

  it('perfil de Eni: sin enlace a ficha e imagen pedida con source ENI', async () => {
    setup(withProviders(ALL, [eniProfile]))
    const entry = await screen.findByTestId('fluid-provider-ENI')
    expect(entry).toHaveTextContent('Eni')
    expect(entry).toHaveTextContent('Eni i-Sint 5W-30')
    expect(within(entry).queryByRole('link', { name: /Eni i-Sint 5W-30/ })).toBeNull()
    await waitFor(() =>
      expect(api.getFluidProductImageRequest).toHaveBeenCalledWith({
        plate: PLATE,
        source: 'ENI',
        productId: 'i-sint-5w30',
      }),
    )
    expect((await within(entry).findByRole('button', { name: /Ampliar imagen/ })).querySelector('img')).not.toBeNull()
  })

  it('nota de privacidad: a Eni solo llega su identificador', async () => {
    setup(withProviders(ALL))
    expect(await screen.findByTestId('fluids-empty')).toHaveTextContent('Castrol y Motul reciben solo la matrícula.')
    expect(screen.getByTestId('fluids-empty')).toHaveTextContent('a Eni solo llega su identificador')
  })
})
