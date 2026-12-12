import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render } from '@testing-library/react'
import type { ReactElement } from 'react'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { ApiError } from '@/shared/api/http-client'
import { AppAlertProvider } from '@/shared/ui/app-alert-provider'
import { ToastProvider } from '@/shared/ui/toast'

export function newTestClient() {
  return new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity }, mutations: { retry: false } } })
}

/** Pinta una página con router de datos (para `useBlocker`), consulta, alertas y avisos. */
export function renderApp(ui: ReactElement, client: QueryClient = newTestClient()) {
  const router = createMemoryRouter([{ path: '/', element: ui }], { initialEntries: ['/'] })
  const result = render(
    <QueryClientProvider client={client}>
      <AppAlertProvider>
        <ToastProvider>
          <RouterProvider router={router} />
        </ToastProvider>
      </AppAlertProvider>
    </QueryClientProvider>,
  )
  return { ...result, client, router }
}

/** Error 400 del backend con `errors[]` por campo. */
export function badRequest(errors: Array<{ field: string; message: string }>) {
  return new ApiError(errors[0].message, 400, { statusCode: 400, errors })
}
