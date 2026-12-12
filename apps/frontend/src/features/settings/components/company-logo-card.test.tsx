// @vitest-environment jsdom
import { act, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { CompanyLogoCard } from '@/features/settings/components/company-logo-card'
import { queryKeys } from '@/shared/api/query-keys'
import { badRequest, renderApp } from '@/test/render-app'

const getAppearanceSettingsRequest = vi.fn()
const updateBrandingRequest = vi.fn()
vi.mock('@/features/settings/api/settings-api', () => ({
  getAppearanceSettingsRequest: () => getAppearanceSettingsRequest(),
  updateBrandingRequest: (...args: unknown[]) => updateBrandingRequest(...args),
  uploadLogoRequest: vi.fn(),
  deleteLogoRequest: vi.fn(),
}))
vi.mock('@/features/auth/model/auth-store', () => ({ useAuth: () => ({ token: 'tk', user: { tenantId: 't1' } }) }))

const appearance = (appShortName: string | null) => ({
  brandColor: '#112233',
  ctaColor: '#445566',
  branding: { appName: 'Taller Lopez', appShortName, hasLogo: false },
})

async function setup(saved: string | null = 'Taller') {
  getAppearanceSettingsRequest.mockResolvedValue(appearance(saved))
  const user = userEvent.setup()
  const utils = renderApp(<CompanyLogoCard />)
  const input = await screen.findByLabelText('Nombre corto de la app')
  await waitFor(() => expect(input).toHaveValue(saved ?? ''))
  return { user, input, ...utils, save: screen.getByRole('button', { name: 'Guardar nombre' }) }
}

beforeEach(() => {
  getAppearanceSettingsRequest.mockReset()
  updateBrandingRequest.mockReset()
})

describe('CompanyLogoCard · nombre corto (T-0061)', () => {
  it('«Guardar nombre» solo se activa si cambia el nombre', async () => {
    const { user, input, save } = await setup()
    expect(save).toBeDisabled()
    await user.type(input, 'X')
    expect(save).toBeEnabled()
  })

  it('máximo 12 caracteres: no deja escribir de más y muestra el contador', async () => {
    const { user, input } = await setup('')
    expect(input).toHaveAttribute('maxLength', '12')
    await user.click(input)
    await user.paste('abcdefghijklmnopqrstuvwxyz')
    expect((input as HTMLInputElement).value).toHaveLength(12)
    expect(screen.getByText('12/12')).toBeInTheDocument()
  })

  it('vaciar el nombre guarda null (lo quita)', async () => {
    updateBrandingRequest.mockResolvedValue({})
    const { user, input, save } = await setup()
    await user.clear(input)
    await user.click(save)
    await waitFor(() => expect(updateBrandingRequest).toHaveBeenCalledWith({ appShortName: null }))
  })

  it('un 400 con errors[{field:"appShortName"}] acaba bajo el campo, sin banner y con foco', async () => {
    updateBrandingRequest.mockRejectedValue(badRequest([{ field: 'appShortName', message: 'Nombre no permitido' }]))
    const { user, input, save } = await setup()
    await user.type(input, 'Y')
    await user.click(save)
    expect(await screen.findByText('Nombre no permitido')).toBeInTheDocument()
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(screen.queryByRole('alert')).toBeNull()
    await waitFor(() => expect(input).toHaveFocus())
  })

  it('un campo desconocido del servidor va al banner', async () => {
    updateBrandingRequest.mockRejectedValue(badRequest([{ field: 'otro', message: 'Fallo raro' }]))
    const { user, input, save } = await setup()
    await user.type(input, 'Y')
    await user.click(save)
    expect(await screen.findByRole('alert')).toHaveTextContent('Fallo raro')
  })

  it('keepDirtyValues: si llegan ajustes nuevos mientras se escribe, se conserva lo escrito', async () => {
    const { user, input, client } = await setup()
    await user.type(input, '2')
    await act(async () => {
      client.setQueryData(queryKeys.settingsAppearance('t1'), appearance('Otro'))
    })
    await act(async () => {})
    expect(input).toHaveValue('Taller2')
  })
})
