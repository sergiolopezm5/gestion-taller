// @vitest-environment jsdom
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { FluidsQuickButton, FluidsQuickDrawer } from '@/features/vehicleFluids/components/fluids-quick-access'
import { FluidsSection } from '@/features/vehicleFluids/components/fluids-section'
import { VehicleFluidsProvider } from '@/features/vehicleFluids/components/vehicle-fluids-provider'
import { castrolProfile, variants } from '@/features/vehicleFluids/testing/fixtures'
import { renderApp } from '@/test/render-app'

const api = vi.hoisted(() => ({
  getVehicleFluidsRequest: vi.fn(),
  lookupFluidsRequest: vi.fn(),
  selectFluidsRequest: vi.fn(),
  selectIadaTypeRequest: vi.fn(),
  getIadaMakesRequest: vi.fn(),
  getIadaModelsRequest: vi.fn(),
  getIadaTypesRequest: vi.fn(),
}))
vi.mock('@/features/vehicleFluids/api/vehicle-fluids-api', () => api)
vi.mock('@/features/auth/model/auth-store', () => ({ useAuth: () => ({ user: { role: 'MECHANIC' } }) }))

/** Como en la OT: un provider con el sidebar, el botón del panel principal y el drawer. */
function mountOt(plate: string | null = '1234BCD') {
  const user = userEvent.setup()
  const view = renderApp(
    <VehicleFluidsProvider plate={plate}>
      <aside aria-label="Sidebar">
        <FluidsSection />
      </aside>
      <FluidsQuickButton />
      <FluidsQuickDrawer />
    </VehicleFluidsProvider>,
  )
  return { ...view, user }
}

beforeEach(() => Object.values(api).forEach((fn) => fn.mockReset()))

describe('Acceso rápido a fluidos (D-448)', () => {
  it('botón con aria-label: abre el drawer con la tarjeta; Esc cierra y el foco vuelve al botón', async () => {
    api.getVehicleFluidsRequest.mockResolvedValue({ enabled: true, profiles: [castrolProfile] })
    const { user } = mountOt()
    const button = await screen.findByRole('button', { name: 'Fluidos y capacidades' })
    await user.click(button)
    const drawer = await screen.findByRole('dialog', { name: 'Fluidos y capacidades' })
    expect(within(drawer).getByText('1234BCD')).toBeInTheDocument()
    expect(await within(drawer).findByTestId('fluids-result')).toBeInTheDocument()
    expect(drawer.contains(document.activeElement)).toBe(true)

    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await waitFor(() => expect(button).toHaveFocus())
  })

  it('la X del drawer también cierra', async () => {
    api.getVehicleFluidsRequest.mockResolvedValue({ enabled: true, profiles: [] })
    const { user } = mountOt()
    await user.click(await screen.findByRole('button', { name: 'Fluidos y capacidades' }))
    const drawer = await screen.findByRole('dialog', { name: 'Fluidos y capacidades' })
    await user.click(within(drawer).getByRole('button', { name: 'Cerrar' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('sin la sección no hay botón: función apagada sin perfiles, matrícula no válida o sin provider', async () => {
    api.getVehicleFluidsRequest.mockResolvedValue({ enabled: false, profiles: [] })
    const { unmount } = mountOt()
    await waitFor(() => expect(api.getVehicleFluidsRequest).toHaveBeenCalled())
    await waitFor(() => expect(screen.queryByTestId('fluids-quick-button')).toBeNull())
    expect(screen.queryByRole('button', { name: /Fluidos y capacidades/ })).toBeNull()
    unmount()

    const second = mountOt('AB-123-CD')
    expect(screen.queryByTestId('fluids-quick-button')).toBeNull()
    second.unmount()

    renderApp(<FluidsQuickButton />)
    expect(screen.queryByTestId('fluids-quick-button')).toBeNull()
  })

  it('sidebar y drawer abiertos a la vez: una sola petición, una consulta y un solo diálogo', async () => {
    api.getVehicleFluidsRequest.mockResolvedValue({ enabled: true, profiles: [] })
    let resolveLookup: (value: unknown) => void = () => {}
    api.lookupFluidsRequest.mockReturnValue(new Promise((resolve) => (resolveLookup = resolve)))
    const { user } = mountOt()

    const sidebar = screen.getByRole('complementary', { name: 'Sidebar' })
    await user.click(await within(sidebar).findByRole('button', { name: /Fluidos y capacidades/ }))
    await within(sidebar).findByTestId('fluids-empty')
    await user.click(screen.getByTestId('fluids-quick-button'))
    const drawer = await screen.findByRole('dialog', { name: 'Fluidos y capacidades' })

    await user.click(await within(drawer).findByTestId('fluids-provider-CASTROL'))
    expect(api.lookupFluidsRequest).toHaveBeenCalledTimes(1)
    // El estado de la consulta se ve en los dos sitios.
    expect(await within(drawer).findByText('Consultando fluidos…')).toBeInTheDocument()
    expect(within(sidebar).getByText('Consultando fluidos…')).toBeInTheDocument()
    expect(within(sidebar).getByTestId('fluids-provider-CASTROL')).toBeDisabled()

    resolveLookup({ status: 'OK', source: 'CASTROL', variants })
    expect(await screen.findAllByRole('dialog', { name: 'Elige la variante del vehículo' })).toHaveLength(1)
    expect(api.getVehicleFluidsRequest).toHaveBeenCalledTimes(1)
  })
})

describe('«Abrir en su web» en la OT (T-0087)', () => {
  it('OT con matrícula temporal escrita a mano: enlaces con la matrícula normalizada en sección y drawer', async () => {
    api.getVehicleFluidsRequest.mockResolvedValue({ enabled: true, profiles: [] })
    const { user } = mountOt('55 02-ncv')
    await user.click(await screen.findByRole('button', { name: 'Fluidos y capacidades' }))
    const drawer = await screen.findByRole('dialog', { name: 'Fluidos y capacidades' })
    const elf = await within(drawer).findByRole('link', { name: 'Abrir Elf en su web' })
    expect(elf).toHaveAttribute('href', 'https://lubconsult.totalenergies.com/ELFSPAIN/plate/5502NCV?configuration=356')
    expect(api.lookupFluidsRequest).not.toHaveBeenCalled()
  })

  it('OT con matrícula temporal que no es española: ni sección ni enlaces', async () => {
    const { container } = mountOt('PRUEBA-1')
    expect(container.querySelector('[data-testid="fluids-web-TOTALENERGIES"]')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Fluidos y capacidades' })).toBeNull()
    expect(api.getVehicleFluidsRequest).not.toHaveBeenCalled()
  })
})
