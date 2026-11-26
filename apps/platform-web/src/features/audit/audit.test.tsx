import { afterEach, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import { mockApi, renderApp } from '@/test/render-app'

afterEach(() => {
  vi.unstubAllGlobals()
})

it('pinta actor, entidad y user-agent como texto', async () => {
  mockApi({
    'GET /auth/me': () => ({ body: { id: 'u1', email: 'a@example.com', name: 'Ana', role: 'SUPPORT' } }),
    'GET /audit?page=1&pageSize=25': () => ({
      body: {
        page: 1,
        pageSize: 25,
        total: 1,
        items: [
          {
            id: 'e1',
            createdAt: '2026-11-26T10:00:00.000Z',
            actorId: 'u1',
            actor: { id: 'u1', email: 'ana@example.com', name: 'Ana' },
            action: 'team.create',
            entityType: 'TeamUser',
            entityId: 'u9',
            before: null,
            after: null,
            ip: '10.0.0.1',
            userAgent: '<img src=x onerror=alert(1)>',
          },
        ],
      },
    }),
  })
  renderApp('/auditoria')

  expect(await screen.findByText('ana@example.com')).toBeInTheDocument()
  expect(screen.getByText('TeamUser · u9')).toBeInTheDocument()
  expect(screen.getByText('<img src=x onerror=alert(1)>')).toBeInTheDocument()
})
