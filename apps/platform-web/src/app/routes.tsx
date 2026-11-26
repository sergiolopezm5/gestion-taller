import { Navigate, type RouteObject } from 'react-router-dom'
import { AuditPage } from '@/features/audit/pages/audit-page'
import { RequireRole, RequireSession } from '@/features/auth/components/route-guards'
import { AccountSetupPage } from '@/features/auth/pages/account-setup-page'
import { LoginPage } from '@/features/auth/pages/login-page'
import { TotpPage } from '@/features/auth/pages/totp-page'
import { HomePage } from '@/features/home/pages/home-page'
import { TeamPage } from '@/features/team/pages/team-page'
import { AppShell } from '@/shared/ui/app-shell'

export const routes: RouteObject[] = [
  { path: '/login', element: <LoginPage /> },
  { path: '/login/2fa', element: <TotpPage /> },
  { path: '/cuenta/2fa', element: <AccountSetupPage /> },
  {
    element: (
      <RequireSession>
        <AppShell />
      </RequireSession>
    ),
    children: [
      { path: '/', element: <HomePage /> },
      {
        path: '/equipo',
        element: (
          <RequireRole roles={['OWNER']}>
            <TeamPage />
          </RequireRole>
        ),
      },
      { path: '/auditoria', element: <AuditPage /> },
      { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
]
