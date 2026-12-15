// @vitest-environment jsdom
import { useState } from 'react'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { FluidsQuickButton, FluidsQuickDrawer } from '@/features/vehicleFluids/components/fluids-quick-access'
import { FluidsSection } from '@/features/vehicleFluids/components/fluids-section'
import { VehicleFluidsProvider } from '@/features/vehicleFluids/components/vehicle-fluids-provider'
import { ApiError } from '@/shared/api/http-client'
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
const auth = vi.hoisted(() => ({ role: 'MECHANIC' }))
vi.mock('@/features/auth/model/auth-store', () => ({ useAuth: () => ({ user: { role: auth.role } }) }))

function Harness({ initial }: { initial: string | null }) {
  const [plate, setPlate] = useState<string | null>(initial)
  return (
    <>
      <button type="button" onClick={() => setPlate('9999ZZZ')}>cambiar-matricula</button>
      <button type="button" onClick={() => setPlate(null)}>quitar-matricula</button>
      <button type="button" onClick={() => setPlate(initial)}>restaurar-matricula</button>
      <VehicleFluidsProvider plate={plate}>
        <FluidsSection />
        <FluidsQuickButton />
        <FluidsQuickDrawer />
      </VehicleFluidsProvider>
    </>
  )
}

beforeEach(() => {
  Object.values(api).forEach((fn) => fn.mockReset())
  auth.role = 'MECHANIC'
})

describe('VehicleFluidsProvider: cambios en la OT con el drawer o el flujo abiertos', () => {
  it('si la matrícula desaparece con el drawer abierto, se cierra y no reaparece al volver la matrícula', async () => {
    api.getVehicleFluidsRequest.mockResolvedValue({ enabled: true, profiles: [castrolProfile] })
    const user = userEvent.setup()
    renderApp(<Harness initial="1234BCD" />)
    await user.click(await screen.findByTestId('fluids-quick-button'))
    await screen.findByRole('dialog', { name: 'Fluidos y capacidades' })

    fireEvent.click(screen.getByText('quitar-matricula'))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

    await user.click(screen.getByText('restaurar-matricula'))
    await screen.findByTestId('fluids-quick-button')
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('con otra matrícula pide los fluidos de la nueva y el drawer sigue usando una sola consulta', async () => {
    api.getVehicleFluidsRequest.mockResolvedValue({ enabled: true, profiles: [castrolProfile] })
    const user = userEvent.setup()
    renderApp(<Harness initial="1234BCD" />)
    await user.click(await screen.findByTestId('fluids-quick-button'))
    await screen.findByRole('dialog', { name: 'Fluidos y capacidades' })
    fireEvent.click(screen.getByText('cambiar-matricula'))
    await waitFor(() => expect(api.getVehicleFluidsRequest).toHaveBeenCalledTimes(2))
    expect(api.getVehicleFluidsRequest.mock.calls[1][0]).toBe('9999ZZZ')
  })

  it('cambio de matrícula con el diálogo de variantes abierto: el diálogo de la matrícula anterior se descarta', async () => {
    api.getVehicleFluidsRequest.mockResolvedValue({ enabled: true, profiles: [] })
    api.lookupFluidsRequest.mockResolvedValue({ status: 'OK', source: 'CASTROL', variants })
    const user = userEvent.setup()
    renderApp(<Harness initial="1234BCD" />)
    await user.click(await screen.findByTestId('fluids-quick-button'))
    await user.click(await screen.findByTestId('fluids-provider-CASTROL'))
    await screen.findByRole('dialog', { name: 'Elige la variante del vehículo' })
    fireEvent.click(screen.getByText('cambiar-matricula'))
    expect(screen.queryByRole('dialog', { name: 'Elige la variante del vehículo' })).toBeNull()
  })

  it('una consulta en vuelo de la matrícula anterior no escribe en el estado de la nueva', async () => {
    api.getVehicleFluidsRequest.mockResolvedValue({ enabled: true, profiles: [] })
    let resolveLookup: (value: unknown) => void = () => {}
    api.lookupFluidsRequest.mockReturnValue(new Promise((resolve) => (resolveLookup = resolve)))
    const user = userEvent.setup()
    renderApp(<Harness initial="1234BCD" />)
    await user.click(await screen.findByTestId('fluids-quick-button'))
    await user.click(await screen.findByTestId('fluids-provider-CASTROL'))
    expect(await screen.findAllByText('Consultando fluidos…')).not.toHaveLength(0)

    fireEvent.click(screen.getByText('cambiar-matricula'))
    await waitFor(() => expect(screen.queryByText('Consultando fluidos…')).toBeNull())
    resolveLookup({ status: 'OK', source: 'CASTROL', variants })
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(screen.queryByRole('dialog', { name: 'Elige la variante del vehículo' })).toBeNull()
    expect(api.selectFluidsRequest).not.toHaveBeenCalled()
  })

  it('una selección en vuelo de la matrícula anterior no cambia el origen de IADA de la nueva (no consulta Castrol a ciegas)', async () => {
    api.getVehicleFluidsRequest.mockResolvedValue({ enabled: true, profiles: [] })
    api.lookupFluidsRequest.mockResolvedValue({ status: 'OK', source: 'CASTROL', variants: [variants[0]] })
    let resolveSelect: (value: unknown) => void = () => {}
    api.selectFluidsRequest.mockReturnValue(new Promise((resolve) => (resolveSelect = resolve)))
    api.getIadaMakesRequest.mockResolvedValue({ status: 'OK', items: [{ id: 'm1', label: 'SEAT', name: 'SEAT' }] })
    api.getIadaModelsRequest.mockResolvedValue({ status: 'OK', items: [{ id: 'mo1', label: 'León', name: 'León' }] })
    api.getIadaTypesRequest.mockResolvedValue({ status: 'OK', items: [{ id: 'ty1', label: '1.6 TDI', name: '1.6' }] })
    api.selectIadaTypeRequest.mockRejectedValue(new ApiError('No verificado', 400, { code: 'FLUIDS_IADA_NOT_VERIFIED' }))
    const user = userEvent.setup()
    renderApp(<Harness initial="1234BCD" />)
    await user.click(await screen.findByTestId('fluids-quick-button'))
    await user.click(await screen.findByTestId('fluids-provider-CASTROL'))
    await waitFor(() => expect(api.selectFluidsRequest).toHaveBeenCalledTimes(1))

    // La OT cambia de vehículo y el usuario abre IADA a mano en la nueva matrícula.
    fireEvent.click(screen.getByText('cambiar-matricula'))
    await user.click(await screen.findByTestId('fluids-provider-IADA'))
    const dialog = await screen.findByRole('dialog', { name: /IADA/ })
    // Llega la respuesta de la matrícula anterior (OK con IADA sin cruce).
    resolveSelect({ status: 'OK', profile: castrolProfile, iada: { status: 'NONE' } })
    await new Promise((resolve) => setTimeout(resolve, 0))

    await waitFor(() => expect(within(dialog).getByRole('button', { name: /Elige la marca/ })).toBeEnabled())
    await user.click(within(dialog).getByRole('button', { name: /Elige la marca/ }))
    await user.click(await screen.findByRole('button', { name: 'SEAT' }))
    await waitFor(() => expect(within(dialog).getByRole('button', { name: /Elige el modelo/ })).toBeEnabled())
    await user.click(within(dialog).getByRole('button', { name: /Elige el modelo/ }))
    await user.click(await screen.findByRole('button', { name: 'León' }))
    await waitFor(() => expect(within(dialog).getByRole('button', { name: /Elige el tipo/ })).toBeEnabled())
    await user.click(within(dialog).getByRole('button', { name: /Elige el tipo/ }))
    await user.click(await screen.findByRole('button', { name: '1.6 TDI' }))
    await user.click(within(dialog).getByRole('button', { name: 'Ver capacidades' }))

    await waitFor(() => expect(api.selectIadaTypeRequest).toHaveBeenCalled())
    await new Promise((resolve) => setTimeout(resolve, 50))
    // Solo la consulta original de la matrícula anterior; la nueva no debe lanzar otra.
    expect(api.lookupFluidsRequest).toHaveBeenCalledTimes(1)
  })
})

describe('Roles', () => {
  it('ADMINISTRATION con perfiles guardados ve la sección y el botón, pero no puede consultar ni refrescar', async () => {
    auth.role = 'ADMINISTRATION'
    api.getVehicleFluidsRequest.mockResolvedValue({ enabled: true, profiles: [castrolProfile] })
    const user = userEvent.setup()
    renderApp(<Harness initial="1234BCD" />)
    await user.click(await screen.findByTestId('fluids-quick-button'))
    await screen.findByTestId('fluids-result')
    expect(screen.queryByTestId('fluids-provider-CASTROL')).toBeNull()
    expect(screen.queryByRole('button', { name: /Actualizar|Volver a consultar|Consultar/i })).toBeNull()
  })

  it('ADMINISTRATION sin perfiles y con la función activa: ni sección ni botón (no habría nada que ver)', async () => {
    auth.role = 'ADMINISTRATION'
    api.getVehicleFluidsRequest.mockResolvedValue({ enabled: true, profiles: [] })
    renderApp(<Harness initial="1234BCD" />)
    await waitFor(() => expect(api.getVehicleFluidsRequest).toHaveBeenCalled())
    await waitFor(() => expect(screen.queryByTestId('fluids-quick-button')).toBeNull())
  })
})
