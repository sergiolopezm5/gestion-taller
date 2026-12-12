// @vitest-environment jsdom
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { IcloudConnectForm } from '@/features/calendarIntegrations/components/icloud-connect-form'
import { badRequest, renderApp } from '@/test/render-app'

const connectIcloudRequest = vi.fn()
vi.mock('@/features/calendarIntegrations/api/calendar-integrations-api', () => ({
  connectIcloudRequest: (...args: unknown[]) => connectIcloudRequest(...args),
}))

function setup() {
  const user = userEvent.setup()
  renderApp(<IcloudConnectForm />)
  return {
    user,
    username: screen.getByLabelText('Apple ID') as HTMLInputElement,
    password: screen.getByLabelText('Contraseña de app') as HTMLInputElement,
    submit: () => user.click(screen.getByRole('button', { name: 'Conectar' })),
  }
}

beforeEach(() => {
  connectIcloudRequest.mockReset()
})

describe('IcloudConnectForm (T-0061)', () => {
  it('errores al salir: Apple ID vacío / sin formato y contraseña corta', async () => {
    const { user, username, password } = setup()
    await user.click(username)
    await user.tab()
    expect(await screen.findByText('Obligatorio')).toBeInTheDocument()
    await user.type(username, 'no-email')
    await user.tab()
    expect(await screen.findByText('Email no válido')).toBeInTheDocument()
    await user.type(password, 'abc')
    await user.tab()
    expect(await screen.findByText('Mínimo 8 caracteres')).toBeInTheDocument()
  })

  it('enviar vacío: foco en el Apple ID y no se envía', async () => {
    const { username, submit } = setup()
    await submit()
    await waitFor(() => expect(username).toHaveFocus())
    expect(connectIcloudRequest).not.toHaveBeenCalled()
  })

  it('límites: Apple ID 254 y contraseña de app 100', async () => {
    const { user, username, password } = setup()
    expect(username).toHaveAttribute('maxLength', '254')
    expect(password).toHaveAttribute('maxLength', '100')
    await user.click(password)
    await user.paste('p'.repeat(150))
    expect(password.value).toHaveLength(100)
    expect(screen.getByText('100/100')).toBeInTheDocument()
  })

  it('conectar bien: envía usuario recortado y contraseña tal cual, y la contraseña queda vacía', async () => {
    connectIcloudRequest.mockResolvedValue({})
    const { user, username, password, submit } = setup()
    await user.type(username, ' yo@icloud.com ')
    await user.type(password, 'abcd-efgh-ijkl-mnop')
    await submit()
    await waitFor(() => expect(connectIcloudRequest).toHaveBeenCalled())
    expect(connectIcloudRequest.mock.calls[0][0]).toEqual({ username: 'yo@icloud.com', appSpecificPassword: 'abcd-efgh-ijkl-mnop' })
    await waitFor(() => expect(password.value).toBe(''))
  })

  it('un 400 con appSpecificPassword acaba bajo la contraseña, que se vacía; sin banner', async () => {
    connectIcloudRequest.mockImplementation(async () => {
      throw badRequest([{ field: 'appSpecificPassword', message: 'Contraseña de app no válida' }])
    })
    const { user, username, password, submit } = setup()
    await user.type(username, 'yo@icloud.com')
    await user.type(password, 'abcd-efgh-ijkl-mnop')
    await submit()
    expect(await screen.findByText('Contraseña de app no válida')).toBeInTheDocument()
    expect(password.value).toBe('')
    expect(password).toHaveAttribute('aria-invalid', 'true')
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('un campo desconocido va al banner y la contraseña también se vacía', async () => {
    connectIcloudRequest.mockImplementation(async () => {
      throw badRequest([{ field: 'tenantId', message: 'No permitido' }])
    })
    const { user, username, password, submit } = setup()
    await user.type(username, 'yo@icloud.com')
    await user.type(password, 'abcd-efgh-ijkl-mnop')
    await submit()
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('No permitido')
    expect(alert.textContent).not.toContain('abcd-efgh')
    expect(password.value).toBe('')
  })
})
