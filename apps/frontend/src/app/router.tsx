import type { ReactElement } from 'react'
import { Navigate, RouterProvider, createBrowserRouter } from 'react-router-dom'
import { PrivateLayout } from '@/app/layouts/private-layout'
import { PublicLayout } from '@/app/layouts/public-layout'
import { LoginPage } from '@/features/auth/pages/login-page'
import { DashboardPage } from '@/features/dashboard/pages/dashboard-page'
import { CustomersPage } from '@/features/customers/pages/customers-page'
import { VehiclesPage } from '@/features/vehicles/pages/vehicles-page'
import { WorkOrderDetailPage } from '@/features/workOrders/pages/work-order-detail-page'
import { WorkflowPage } from '@/features/workflow/pages/workflow-page'
import { SettingsPage } from '@/features/settings/pages/settings-page'
import { SettingsAgendaPage } from '@/features/settings/pages/settings-agenda-page'
import { SettingsInspectionTemplatesPage } from '@/features/settings/pages/settings-inspection-templates-page'
import { SettingsServiceTemplatesPage } from '@/features/settings/pages/settings-service-templates-page'
import { InventoryPage } from '@/features/inventory/pages/inventory-page'
import { SchedulePage } from '@/features/schedule/pages/schedule-page'
import { useAuth } from '@/features/auth/model/auth-store'
import { LoadingState } from '@/shared/ui/states'

function RequireAuth({ children }: { children: ReactElement }) {
  const { token, isAuthenticated, isChecking } = useAuth()

  if (!token) {
    return <Navigate to="/login" replace />
  }

  if (isChecking) {
    return <LoadingState label="Checking session..." />
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />
  }

  return children
}

function PublicOnly({ children }: { children: ReactElement }) {
  const { isAuthenticated } = useAuth()

  if (isAuthenticated) {
    return <Navigate to="/dashboard" replace />
  }

  return children
}

function RequireAdmin({ children }: { children: ReactElement }) {
  const { token, user, isChecking } = useAuth()

  if (!token) {
    return <Navigate to="/login" replace />
  }

  if (isChecking) {
    return <LoadingState label="Checking permissions..." />
  }

  if (!user || user.role !== 'ADMIN') {
    return <Navigate to="/dashboard" replace />
  }

  return children
}

const router = createBrowserRouter([
  {
    path: '/login',
    element: (
      <PublicOnly>
        <PublicLayout />
      </PublicOnly>
    ),
    children: [{ index: true, element: <LoginPage /> }],
  },
  {
    path: '/',
    element: (
      <RequireAuth>
        <PrivateLayout />
      </RequireAuth>
    ),
    children: [
      { index: true, element: <Navigate to="/dashboard" replace /> },
      { path: 'dashboard', element: <DashboardPage /> },
      { path: 'customers', element: <CustomersPage /> },
      { path: 'vehicles', element: <VehiclesPage /> },
      { path: 'work-orders', element: <Navigate to="/workflow" replace /> },
      { path: 'work-orders/:id', element: <WorkOrderDetailPage /> },
      { path: 'workflow', element: <WorkflowPage /> },
      { path: 'inventory', element: <InventoryPage /> },
      {
        path: 'schedule',
        element: (
          <RequireAdmin>
            <SchedulePage />
          </RequireAdmin>
        ),
      },
      {
        path: 'settings',
        element: (
          <RequireAdmin>
            <SettingsPage />
          </RequireAdmin>
        ),
        children: [
          { index: true, element: <Navigate to="/settings/agenda" replace /> },
          { path: 'agenda', element: <SettingsAgendaPage /> },
          { path: 'inspection-templates', element: <SettingsInspectionTemplatesPage /> },
          { path: 'service-templates', element: <SettingsServiceTemplatesPage /> },
        ],
      },
    ],
  },
  { path: '*', element: <Navigate to="/dashboard" replace /> },
])

export function AppRouter() {
  return <RouterProvider router={router} />
}
