import { afterEach, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import { mockApi, renderApp } from '@/test/render-app'
import { savePendingLogin } from '@/features/auth/lib/pending-login'

afterEach(() => {
  vi.unstubAllGlobals()
})

it('el alta del 2FA llama una sola vez a POST /auth/2fa/setup y muestra el secreto', async () => {
  savePendingLogin({ next: 'setup', mustChangePassword: false })
  const fetchMock = mockApi({
    'POST /auth/2fa/setup': () => ({ body: { otpauthUri: 'otpauth://totp/x?secret=ABCD', secret: 'ABCDEFGH' } }),
  })
  renderApp('/cuenta/2fa')

  expect(await screen.findByText('ABCDEFGH')).toBeInTheDocument()
  const calls = fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/auth/2fa/setup'))
  expect(calls).toHaveLength(1)
  expect((calls[0][1] as RequestInit).method).toBe('POST')
})
