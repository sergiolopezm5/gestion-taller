import { Navigate, type RouteObject } from 'react-router-dom'
import { AuditPage } from '@/features/audit/pages/audit-page'
import { RequireRole, RequireSession } from '@/features/auth/components/route-guards'
import { AccountSetupPage } from '@/features/auth/pages/account-setup-page'
import { LoginPage } from '@/features/auth/pages/login-page'
import { TotpPage } from '@/features/auth/pages/totp-page'
import { ClientDetailPage } from '@/features/clients/pages/client-detail-page'
import { ClientsPage } from '@/features/clients/pages/clients-page'
import { HomePage } from '@/features/home/pages/home-page'
import { InstanceDetailPage } from '@/features/instances/pages/instance-detail-page'
import { InstancesPage } from '@/features/instances/pages/instances-page'
import { PlansPage } from '@/features/plans/pages/plans-page'
import { TenantDetailPage } from '@/features/tenants/pages/tenant-detail-page'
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
      { path: '/clientes', element: <ClientsPage /> },
      { path: '/clientes/:id', element: <ClientDetailPage /> },
      { path: '/instancias', element: <InstancesPage /> },
      { path: '/instancias/:id', element: <InstanceDetailPage /> },
      { path: '/instancias/:id/talleres/:tid', element: <TenantDetailPage /> },
      { path: '/planes', element: <PlansPage /> },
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
