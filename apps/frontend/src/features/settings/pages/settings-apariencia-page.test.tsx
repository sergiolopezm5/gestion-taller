// @vitest-environment jsdom
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SettingsAparienciaPage } from '@/features/settings/pages/settings-apariencia-page'
import { badRequest, renderApp } from '@/test/render-app'

const getAppearanceSettingsRequest = vi.fn()
const updateSettingsRequest = vi.fn()
vi.mock('@/features/settings/api/settings-api', () => ({
  getAppearanceSettingsRequest: () => getAppearanceSettingsRequest(),
  updateSettingsRequest: (...args: unknown[]) => updateSettingsRequest(...args),
}))
vi.mock('@/features/auth/model/auth-store', () => ({ useAuth: () => ({ user: { tenantId: 't1' } }) }))

async function setup() {
  getAppearanceSettingsRequest.mockResolvedValue({ brandColor: '#112233', ctaColor: '#445566' })
  const user = userEvent.setup()
  renderApp(<SettingsAparienciaPage />)
  await screen.findByLabelText('Seleccionar color de marca')
  const [brand, cta] = screen.getAllByRole('textbox')
  return {
    user,
    brand,
    cta,
    submit: () => user.click(screen.getByRole('button', { name: 'Guardar cambios' })),
  }
}

beforeEach(() => {
  getAppearanceSettingsRequest.mockReset()
  updateSettingsRequest.mockReset()
})

describe('SettingsAparienciaPage (T-0061)', () => {
  it('sin cambios, «Guardar» está desactivado; con un color válido se activa', async () => {
    const { user, brand } = await setup()
    const save = screen.getByRole('button', { name: 'Guardar cambios' })
    expect(save).toBeDisabled()
    await user.clear(brand)
    await user.type(brand, '#aabbcc')
    expect(save).toBeEnabled()
    expect(brand).toHaveValue('#AABBCC')
  })

  it('HEX no válido: error al salir del campo y límite de 7 caracteres', async () => {
    const { user, brand } = await setup()
    expect(brand).toHaveAttribute('maxLength', '7')
    await user.clear(brand)
    await user.paste('#12345678')
    expect((brand as HTMLInputElement).value).toHaveLength(7)
    await user.clear(brand)
    await user.type(brand, '#12345')
    await user.tab()
    expect(await screen.findByText('Introduce un color HEX válido, por ejemplo #2575FF.')).toBeInTheDocument()
    expect(brand).toHaveAttribute('aria-invalid', 'true')
  })

  it('enviar con color mal: foco en ese campo y no se envía', async () => {
    const { user, cta, submit } = await setup()
    await user.clear(cta)
    await user.type(cta, 'rojo')
    await submit()
    await waitFor(() => expect(cta).toHaveFocus())
    expect(updateSettingsRequest).not.toHaveBeenCalled()
  })

  it('un 400 con errors[{field:"brandColor"}] acaba bajo el color de marca, sin banner', async () => {
    updateSettingsRequest.mockRejectedValue(badRequest([{ field: 'brandColor', message: 'Color rechazado' }]))
    const { user, brand, submit } = await setup()
    await user.clear(brand)
    await user.type(brand, '#AABBCC')
    await submit()
    expect(await screen.findByText('Color rechazado')).toBeInTheDocument()
    expect(brand).toHaveAttribute('aria-invalid', 'true')
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('un campo desconocido va al banner', async () => {
    updateSettingsRequest.mockRejectedValue(badRequest([{ field: 'tenantId', message: 'No permitido' }]))
    const { user, brand, submit } = await setup()
    await user.clear(brand)
    await user.type(brand, '#AABBCC')
    await submit()
    expect(await screen.findByRole('alert')).toHaveTextContent('No permitido')
  })

  it('guardar envía los colores en mayúsculas y muestra la confirmación', async () => {
    updateSettingsRequest.mockResolvedValue({ brandColor: '#AABBCC', ctaColor: '#445566' })
    const { user, brand, submit } = await setup()
    await user.clear(brand)
    await user.type(brand, '#aabbcc')
    await submit()
    await waitFor(() => expect(updateSettingsRequest).toHaveBeenCalled())
    expect(updateSettingsRequest.mock.calls[0][0]).toEqual({ brandColor: '#AABBCC', ctaColor: '#445566' })
    expect(await screen.findByText('Apariencia actualizada para todo el taller.')).toBeInTheDocument()
  })
})
