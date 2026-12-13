// @vitest-environment jsdom
import { act, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SettingsEmpresaPage } from '@/features/settings/pages/settings-empresa-page'
import type { TenantSettings } from '@/features/settings/model/types'
import { queryKeys } from '@/shared/api/query-keys'
import { badRequest, renderApp } from '@/test/render-app'

const getSettingsRequest = vi.fn()
const updateSettingsRequest = vi.fn()
vi.mock('@/features/settings/api/settings-api', () => ({
  getSettingsRequest: () => getSettingsRequest(),
  updateSettingsRequest: (...args: unknown[]) => updateSettingsRequest(...args),
}))
vi.mock('@/features/settings/components/company-logo-card', () => ({ CompanyLogoCard: () => null }))

const SETTINGS = {
  companyName: 'Taller Uno',
  companyCif: 'B111',
  companyAddress: 'Calle 1',
  companyCity: 'Madrid',
  companyPostalCode: '28001',
  companyProvince: 'Madrid',
  companyPhone: '910000000',
  companyEmail: 'a@b.es',
  defaultIvaPercent: '21.00',
  defaultLaborRate: '45.00',
  invoiceFooterText: 'Pie',
} as unknown as TenantSettings

async function setup(settings = SETTINGS) {
  getSettingsRequest.mockResolvedValue(settings)
  const user = userEvent.setup()
  const utils = renderApp(<SettingsEmpresaPage />)
  const name = await screen.findByLabelText('Razón social')
  return {
    user,
    ...utils,
    name,
    cif: screen.getByLabelText('CIF / NIF'),
    city: screen.getByLabelText('Ciudad'),
    email: screen.getByLabelText('Email'),
    iva: screen.getByLabelText(/IVA por defecto/),
    footer: screen.getByLabelText('Pie de factura'),
    submit: () => user.click(screen.getByRole('button', { name: 'Guardar cambios' })),
  }
}

beforeEach(() => {
  getSettingsRequest.mockReset()
  updateSettingsRequest.mockReset()
})

describe('SettingsEmpresaPage (T-0061)', () => {
  it('rellena el formulario con los ajustes (IVA «21.00» → «21»)', async () => {
    const { name, iva, cif } = await setup()
    expect(name).toHaveValue('Taller Uno')
    expect(cif).toHaveValue('B111')
    expect(iva).toHaveValue(21)
  })

  it('email mal escrito: error al salir del campo', async () => {
    const { user, email } = await setup()
    await user.clear(email)
    await user.type(email, 'no-es-email')
    await user.tab()
    expect(await screen.findByText('Email no válido')).toBeInTheDocument()
    expect(email).toHaveAttribute('aria-invalid', 'true')
  })

  it('enviar con IVA fuera de rango y email mal: foco en el primero del DOM (email) y no se envía', async () => {
    const { user, email, iva, submit } = await setup()
    await user.clear(email)
    await user.type(email, 'x')
    await user.clear(iva)
    await user.type(iva, '150')
    await submit()
    await waitFor(() => expect(email).toHaveFocus())
    expect(iva).toHaveAttribute('aria-invalid', 'true')
    expect(updateSettingsRequest).not.toHaveBeenCalled()
  })

  it('límites: razón social 200 y pie 2000 no dejan escribir de más y muestran el contador', async () => {
    const { user, name, footer } = await setup()
    expect(name).toHaveAttribute('maxLength', '200')
    await user.clear(name)
    await user.click(name)
    await user.paste('a'.repeat(250))
    expect((name as HTMLInputElement).value).toHaveLength(200)
    expect(screen.getByText('200/200')).toBeInTheDocument()
    await user.clear(footer)
    await user.click(footer)
    await user.paste('b'.repeat(2100))
    expect((footer as HTMLTextAreaElement).value).toHaveLength(2000)
    expect(screen.getByText('2000/2000')).toBeInTheDocument()
  })

  it('envía el cuerpo normalizado: vacío no se manda, la tarifa vacía va a null', async () => {
    updateSettingsRequest.mockResolvedValue(SETTINGS)
    const { user, city, submit } = await setup()
    await user.clear(city)
    await user.clear(screen.getByLabelText(/Tarifa de mano de obra/))
    await submit()
    await waitFor(() => expect(updateSettingsRequest).toHaveBeenCalledTimes(1))
    const body = updateSettingsRequest.mock.calls[0][0]
    expect(body).toMatchObject({ companyName: 'Taller Uno', defaultIvaPercent: 21, defaultLaborRate: null })
    expect(body.companyCity).toBeUndefined()
  })

  it('un 400 con errors[{field:"companyCif"}] acaba bajo el CIF, sin banner y con foco', async () => {
    updateSettingsRequest.mockRejectedValue(badRequest([{ field: 'companyCif', message: 'CIF no válido' }]))
    const { user, cif, submit } = await setup()
    await submit()
    expect(await screen.findByText('CIF no válido')).toBeInTheDocument()
    expect(cif).toHaveAttribute('aria-invalid', 'true')
    expect(screen.queryByRole('alert')).toBeNull()
    await waitFor(() => expect(cif).toHaveFocus())
    // al corregir el campo, el error del servidor desaparece
    await user.type(cif, '2')
    await waitFor(() => expect(screen.queryByText('CIF no válido')).toBeNull())
  })

  it('un campo desconocido del servidor va al banner (fieldMap indefinido → sin campo)', async () => {
    updateSettingsRequest.mockRejectedValue(badRequest([{ field: 'tenantId', message: 'No permitido' }]))
    const { submit } = await setup()
    await submit()
    expect(await screen.findByRole('alert')).toHaveTextContent('No permitido')
  })

  it('keepDirtyValues: al llegar ajustes nuevos se conserva el campo editado y se actualizan los no tocados', async () => {
    const { user, name, city, client } = await setup()
    await user.clear(name)
    await user.type(name, 'Mi edición')
    await act(async () => {
      client.setQueryData(queryKeys.settings, { ...SETTINGS, companyName: 'Desde servidor', companyCity: 'Sevilla' })
    })
    await waitFor(() => expect(city).toHaveValue('Sevilla'))
    expect(name).toHaveValue('Mi edición')
  })

  it('tras guardar bien, el formulario queda limpio (isDirty a false) con los valores enviados', async () => {
    updateSettingsRequest.mockResolvedValue(SETTINGS)
    const { user, name, submit } = await setup()
    await user.type(name, ' SL')
    await submit()
    expect(await screen.findByText('Cambios guardados')).toBeInTheDocument()
    expect(name).toHaveValue('Taller Uno SL')
  })
})
