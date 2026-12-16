// @vitest-environment jsdom
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { VehicleFluidsCard } from '@/features/vehicleFluids/components/vehicle-fluids-card'
import type { FluidProviderStatus, SavedFluidProfile, VehicleFluidsList } from '@/features/vehicleFluids/model/types'
import { component, profile, variants } from '@/features/vehicleFluids/testing/fixtures'
import { newTestClient, renderApp } from '@/test/render-app'

/** T-0089: Shell como fuente a petición (botón con logo, consulta, producto con imagen y privacidad). */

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
  { source: 'SHELL', configured: true },
  { source: 'IADA', configured: true },
]
const withProviders = (providers: FluidProviderStatus[], profiles: SavedFluidProfile[] = []): VehicleFluidsList => ({
  enabled: true,
  profiles,
  providers,
})

const shellProfile = profile(
  'SHELL',
  [
    component({
      kind: 'ENGINE_OIL',
      label: 'Motor',
      capacityText: '4,5 L',
      products: [
        { name: 'Shell Helix Ultra 5W-30', productId: 'helix-ultra', role: 'RECOMMENDED', imageAvailable: true },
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
    Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:shell'), revokeObjectURL: vi.fn() }),
  )
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('VehicleFluidsCard · Shell (T-0089)', () => {
  it('botón «Consultar en Shell» con su logo, tras Motul', async () => {
    setup(withProviders(ALL))
    const group = await screen.findByRole('group', { name: 'Proveedores de fluidos' })
    expect(within(group).getAllByRole('button').map((b) => b.getAttribute('data-testid'))).toEqual([
      'fluids-provider-CASTROL',
      'fluids-provider-MOTUL',
      'fluids-provider-SHELL',
      'fluids-provider-IADA',
    ])
    expect(screen.getByRole('button', { name: 'Consultar en Shell' }).querySelector('img')).not.toBeNull()
  })

  it('«Consultar en Shell» consulta con source SHELL y elige la variante', async () => {
    api.lookupFluidsRequest.mockResolvedValue({ status: 'OK', source: 'SHELL', variants: [variants[0]] })
    api.selectFluidsRequest.mockResolvedValue({ status: 'OK', profile: shellProfile, iada: { status: 'SKIPPED' } })
    const { user } = setup(withProviders(ALL))
    await user.click(await screen.findByRole('button', { name: 'Consultar en Shell' }))
    await waitFor(() => expect(api.lookupFluidsRequest).toHaveBeenCalledWith({ plate: PLATE, source: 'SHELL' }))
    await waitFor(() =>
      expect(api.selectFluidsRequest).toHaveBeenCalledWith({ plate: PLATE, source: 'SHELL', sourceVehicleId: 'v1' }),
    )
  })

  it('perfil de Shell: producto sin enlace de ficha e imagen pedida con source SHELL', async () => {
    setup(withProviders(ALL, [shellProfile]))
    const entry = await screen.findByTestId('fluid-provider-SHELL')
    expect(entry).toHaveTextContent('Shell')
    expect(entry).toHaveTextContent('Shell Helix Ultra 5W-30')
    expect(within(entry).queryByRole('link')).toBeNull()
    await waitFor(() =>
      expect(api.getFluidProductImageRequest).toHaveBeenCalledWith({
        plate: PLATE,
        source: 'SHELL',
        productId: 'helix-ultra',
      }),
    )
    expect((await within(entry).findByRole('button', { name: /Ampliar imagen/ })).querySelector('img')).not.toBeNull()
  })

  it('nota de privacidad: Shell recibe la matrícula', async () => {
    setup(withProviders(ALL))
    expect(await screen.findByTestId('fluids-empty')).toHaveTextContent('Castrol, Motul y Shell reciben solo la matrícula.')
  })
})
