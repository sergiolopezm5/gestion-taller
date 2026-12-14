// @vitest-environment jsdom
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { FluidsSection } from '@/features/vehicleFluids/components/fluids-section'
import { castrolProfile } from '@/features/vehicleFluids/testing/fixtures'
import { renderApp } from '@/test/render-app'

const api = vi.hoisted(() => ({ getVehicleFluidsRequest: vi.fn() }))
vi.mock('@/features/vehicleFluids/api/vehicle-fluids-api', () => api)
vi.mock('@/features/auth/model/auth-store', () => ({ useAuth: () => ({ user: { role: 'MECHANIC' } }) }))

beforeEach(() => api.getVehicleFluidsRequest.mockReset())

describe('FluidsSection (OT)', () => {
  it('plegada por defecto, con «Sin consultar» cuando no hay perfiles', async () => {
    api.getVehicleFluidsRequest.mockResolvedValue({ enabled: true, profiles: [] })
    renderApp(<FluidsSection plate="1234bcd" />)
    const header = await screen.findByRole('button', { name: /Fluidos y capacidades/ })
    expect(header).toHaveAttribute('aria-expanded', 'false')
    await waitFor(() => expect(header).toHaveTextContent('Sin consultar'))
    expect(api.getVehicleFluidsRequest).toHaveBeenCalledWith('1234BCD')
    expect(screen.queryByTestId('fluids-empty')).toBeNull()
  })

  it('resumen del perfil en la cabecera y el cuerpo solo al desplegar', async () => {
    api.getVehicleFluidsRequest.mockResolvedValue({ enabled: true, profiles: [castrolProfile] })
    const user = userEvent.setup()
    renderApp(<FluidsSection plate="1234BCD" />)
    const header = await screen.findByRole('button', { name: /Fluidos y capacidades/ })
    await waitFor(() => expect(header).toHaveTextContent('Aceite 5W-30 · 4,3 L'))
    expect(screen.queryByTestId('fluids-result')).toBeNull()
    await user.click(header)
    expect(await screen.findByTestId('fluids-result')).toBeInTheDocument()
  })

  it('sin matrícula válida (vacía, null, ajena): no sale ni pide nada', () => {
    for (const plate of [null, undefined, '', 'XYZ']) {
      const { container, unmount } = renderApp(<FluidsSection plate={plate} />)
      expect(container.querySelector('section')).toBeNull()
      unmount()
    }
    expect(api.getVehicleFluidsRequest).not.toHaveBeenCalled()
  })

  it('función apagada y sin perfiles: la sección desaparece', async () => {
    api.getVehicleFluidsRequest.mockResolvedValue({ enabled: false, profiles: [] })
    const { container } = renderApp(<FluidsSection plate="1234BCD" />)
    await waitFor(() => expect(container.querySelector('section')).toBeNull())
  })

  it('función apagada con perfil guardado: la sección sigue', async () => {
    api.getVehicleFluidsRequest.mockResolvedValue({ enabled: false, profiles: [castrolProfile] })
    renderApp(<FluidsSection plate="1234BCD" />)
    expect(await screen.findByRole('button', { name: /Fluidos y capacidades.*Aceite 5W-30/ })).toBeInTheDocument()
  })
})
