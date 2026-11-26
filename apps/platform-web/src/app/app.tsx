import { useState } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { RouterProvider, createBrowserRouter } from 'react-router-dom'
import { routes } from '@/app/routes'
import { AppAlertProvider } from '@/shared/ui/app-alert-provider'

export function App() {
  const [queryClient] = useState(
    () => new QueryClient({ defaultOptions: { queries: { staleTime: 15_000, retry: false } } }),
  )
  const [router] = useState(() => createBrowserRouter(routes))

  return (
    <QueryClientProvider client={queryClient}>
      <AppAlertProvider>
        <RouterProvider router={router} />
      </AppAlertProvider>
    </QueryClientProvider>
  )
}
