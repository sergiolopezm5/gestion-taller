// @vitest-environment jsdom
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SettingsIntegracionesPage } from '@/features/settings/pages/settings-integraciones-page'
import { queryClient } from '@/shared/api/query-client'
import { renderApp } from '@/test/render-app'

const api = vi.hoisted(() => ({ getSettingsRequest: vi.fn(), updateIntegrationSettingsRequest: vi.fn() }))
vi.mock('@/features/settings/api/settings-api', () => api)
vi.mock('@/features/calendarIntegrations/components/calendar-migration-panel', () => ({
  CalendarMigrationPanel: () => <div />,
}))

const settings = {
  plateLookupAllowed: true,
  plateLookupEnabled: false,
  fluidsLookupAllowed: true,
  fluidsLookupEnabled: false,
}
const TITLE = 'Consulta de fluidos por matrícula'
const row = () => screen.getByText(TITLE).closest('div.rounded-xl') as HTMLElement

beforeEach(() => {
  api.getSettingsRequest.mockReset()
  api.updateIntegrationSettingsRequest.mockReset()
  queryClient.clear()
})

describe('SettingsIntegracionesPage · fluidos (T-0073)', () => {
  it('no contratado: insignia y sin interruptor', async () => {
    api.getSettingsRequest.mockResolvedValue({ ...settings, fluidsLookupAllowed: false })
    renderApp(<SettingsIntegracionesPage />, queryClient)
    await screen.findByText(TITLE)
    expect(within(row()).getByText('No contratado')).toBeInTheDocument()
    expect(within(row()).queryByRole('switch')).toBeNull()
  })

  it('explica qué sale a cada proveedor y que los enlaces llevan la matrícula en la dirección (T-0087)', async () => {
    api.getSettingsRequest.mockResolvedValue(settings)
    renderApp(<SettingsIntegracionesPage />, queryClient)
    await screen.findByText(TITLE)
    expect(row()).toHaveTextContent('La matrícula solo se envía a Castrol, Motul y Shell (Motul reutiliza el vehículo ya consultado en Castrol; para Eni, la matrícula puede ir a Castrol, y a Eni solo llega el identificador del vehículo); a IADA solo la marca, el modelo y el motor elegidos')
    expect(row()).toHaveTextContent(
      'Al pulsar un botón con el icono de enlace externo (TotalEnergies, Elf, Gulf, Repsol o Petronas), se abre la web de esa marca con la matrícula en la dirección.',
    )
  })

  it('permitido: el interruptor envía PUT {fluidsLookupEnabled} sin tocar la otra integración', async () => {
    api.getSettingsRequest.mockResolvedValue(settings)
    api.updateIntegrationSettingsRequest.mockResolvedValue({ ...settings, fluidsLookupEnabled: true })
    const user = userEvent.setup()
    renderApp(<SettingsIntegracionesPage />, queryClient)
    await screen.findByText(TITLE)
    const toggle = within(row()).getByRole('switch', { name: TITLE })
    expect(toggle).toHaveAttribute('aria-checked', 'false')
    await user.click(toggle)
    await waitFor(() => expect(api.updateIntegrationSettingsRequest).toHaveBeenCalled())
    expect(api.updateIntegrationSettingsRequest.mock.calls[0][0]).toEqual({ fluidsLookupEnabled: true })
  })

  it('activado: «Activado» y apagarlo envía false; al guardar se invalidan los fluidos', async () => {
    const on = { ...settings, fluidsLookupEnabled: true }
    api.getSettingsRequest.mockResolvedValue(on)
    api.updateIntegrationSettingsRequest.mockResolvedValue({ ...on, fluidsLookupEnabled: false })
    const spy = vi.spyOn(queryClient, 'invalidateQueries')
    const user = userEvent.setup()
    renderApp(<SettingsIntegracionesPage />, queryClient)
    await screen.findByText(TITLE)
    expect(within(row()).getByText('Activado')).toBeInTheDocument()
    await user.click(within(row()).getByRole('switch', { name: TITLE }))
    await waitFor(() => expect(api.updateIntegrationSettingsRequest.mock.calls[0]?.[0]).toEqual({ fluidsLookupEnabled: false }))
    await waitFor(() => expect(spy).toHaveBeenCalledWith({ queryKey: ['vehicle-fluids'] }))
    spy.mockRestore()
  })
})
