import { render } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { RouterProvider, createMemoryRouter } from 'react-router-dom'
import { vi } from 'vitest'
import { routes } from '@/app/routes'
import { AppAlertProvider } from '@/shared/ui/app-alert-provider'

type Handler = (request: { method: string; body: unknown; headers: Headers }) => {
  status?: number
  body?: unknown
}

/**
 * Sustituye fetch por una tabla `"MÉTODO /ruta" → respuesta`. Las rutas no
 * declaradas fallan el test con un 500 explícito. Devuelve el mock para
 * comprobar llamadas.
 */
export function mockApi(table: Record<string, Handler>) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input).replace(/^\/api/, '')
    const method = (init?.method ?? 'GET').toUpperCase()
    const handler = table[`${method} ${url}`]
    if (!handler) {
      return new Response(JSON.stringify({ message: `Sin mock para ${method} ${url}` }), { status: 500 })
    }
    const body = init?.body ? JSON.parse(String(init.body)) : undefined
    const result = handler({ method, body, headers: new Headers(init?.headers) })
    const status = result.status ?? 200
    return new Response(result.body === undefined ? '' : JSON.stringify(result.body), { status })
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

export function renderApp(initialPath: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const router = createMemoryRouter(routes, { initialEntries: [initialPath] })
  render(
    <QueryClientProvider client={queryClient}>
      <AppAlertProvider>
        <RouterProvider router={router} />
      </AppAlertProvider>
    </QueryClientProvider>,
  )
  return { router, queryClient }
}
