import type { ReactNode } from 'react'
import { QueryClientProvider } from '@tanstack/react-query'
import { ReactQueryDevtools } from '@tanstack/react-query-devtools'
import { queryClient } from '@/shared/api/query-client'
import { AuthProvider } from '@/features/auth/model/auth-store'
import { TenantAppearanceProvider } from '@/features/settings/components/tenant-appearance-provider'
import { AppAlertProvider } from '@/shared/ui/app-alert-provider'

export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={queryClient}>
      <AppAlertProvider>
        <AuthProvider>
          <TenantAppearanceProvider>{children}</TenantAppearanceProvider>
        </AuthProvider>
      </AppAlertProvider>
      <ReactQueryDevtools initialIsOpen={false} />
    </QueryClientProvider>
  )
}
