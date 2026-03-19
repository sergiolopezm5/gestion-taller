import type { ReactElement } from 'react'
import { Navigate, RouterProvider, createBrowserRouter } from 'react-router-dom'
import { PrivateLayout } from '@/app/layouts/private-layout'
import { PublicLayout } from '@/app/layouts/public-layout'
import { LoginPage } from '@/features/auth/pages/login-page'
import { DashboardPage } from '@/features/dashboard/pages/dashboard-page'
import { CustomersPage } from '@/features/customers/pages/customers-page'
import { CustomerDetailPage } from '@/features/customers/pages/customer-detail-page'
import { VehiclesPage } from '@/features/vehicles/pages/vehicles-page'
import { VehicleDetailPage } from '@/features/vehicles/pages/vehicle-detail-page'
import { SettingsEmpresaPage } from '@/features/settings/pages/settings-empresa-page'
import { WorkOrderDetailPage } from '@/features/workOrders/pages/work-order-detail-page'
import { WorkflowPage } from '@/features/workflow/pages/workflow-page'
import { SettingsPage } from '@/features/settings/pages/settings-page'
import { SettingsAgendaPage } from '@/features/settings/pages/settings-agenda-page'
import { SettingsInspectionTemplatesPage } from '@/features/settings/pages/settings-inspection-templates-page'
import { SettingsServiceTemplatesPage } from '@/features/settings/pages/settings-service-templates-page'
import { SettingsInventoryCategoriesPage } from '@/features/settings/pages/settings-inventory-categories-page'
import { SettingsInventoryConfigurationPage } from '@/features/settings/pages/settings-inventory-configuration-page'
import { InventoryPage } from '@/features/inventory/pages/inventory-page'
import { InventoryMaterialsPage } from '@/features/inventory/pages/inventory-materials-page'
import { InventoryTiresPage } from '@/features/inventory/pages/inventory-tires-page'
import { InventoryLowStockPage } from '@/features/inventory/pages/inventory-low-stock-page'
import { InventoryItemDetailPage } from '@/features/inventory/pages/inventory-item-detail-page'
import { SchedulePage } from '@/features/schedule/pages/schedule-page'
import { SuppliersPage } from '@/features/suppliers/pages/suppliers-page'
import { SuppliersListPage } from '@/features/suppliers/pages/suppliers-list-page'
import { SupplierPurchaseOrdersPage } from '@/features/suppliers/pages/supplier-purchase-orders-page'
import { SupplierGoodsReceiptsPage } from '@/features/suppliers/pages/supplier-goods-receipts-page'
import { SupplierInvoicesPage } from '@/features/suppliers/pages/supplier-invoices-page'
import { SupplierPurchaseRequestsPage } from '@/features/suppliers/pages/supplier-purchase-requests-page'
import { SupplierReturnsPage } from '@/features/suppliers/pages/supplier-returns-page'
import { SupplierRectificationInvoicesPage } from '@/features/suppliers/pages/supplier-rectification-invoices-page'
import { SupplierPurchaseRequestDetailPage } from '@/features/suppliers/pages/supplier-purchase-request-detail-page'
import { SupplierPurchaseOrderDetailPage } from '@/features/suppliers/pages/supplier-purchase-order-detail-page'
import { SupplierGoodsReceiptDetailPage } from '@/features/suppliers/pages/supplier-goods-receipt-detail-page'
import { SupplierInvoiceDetailPage } from '@/features/suppliers/pages/supplier-invoice-detail-page'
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
      { path: 'customers/:id', element: <CustomerDetailPage /> },
      { path: 'vehicles', element: <VehiclesPage /> },
      { path: 'vehicles/:id', element: <VehicleDetailPage /> },
      { path: 'work-orders', element: <Navigate to="/workflow" replace /> },
      { path: 'work-orders/:id', element: <WorkOrderDetailPage /> },
      { path: 'workflow', element: <WorkflowPage /> },
      {
        path: 'inventory',
        element: <InventoryPage />,
        children: [
          { index: true, element: <Navigate to="/inventory/materials" replace /> },
          { path: 'materials', element: <InventoryMaterialsPage /> },
          { path: 'materials/:materialId', element: <InventoryItemDetailPage /> },
          { path: 'tires', element: <InventoryTiresPage /> },
          { path: 'tires/:materialId', element: <InventoryItemDetailPage /> },
          { path: 'low-stock', element: <InventoryLowStockPage /> },
        ],
      },
      {
        path: 'suppliers',
        element: <SuppliersPage />,
        children: [
          { index: true, element: <Navigate to="/suppliers/list" replace /> },
          { path: 'list', element: <SuppliersListPage /> },
          {
            path: 'new',
            element: (
              <RequireAdmin>
                <Navigate to="/suppliers/list" replace />
              </RequireAdmin>
            ),
          },
          { path: 'purchase-requests', element: <SupplierPurchaseRequestsPage /> },
          { path: 'purchase-requests/:id', element: <SupplierPurchaseRequestDetailPage /> },
          { path: 'purchase-orders', element: <SupplierPurchaseOrdersPage /> },
          { path: 'purchase-orders/:id', element: <SupplierPurchaseOrderDetailPage /> },
          { path: 'goods-receipts', element: <SupplierGoodsReceiptsPage /> },
          { path: 'goods-receipts/:id', element: <SupplierGoodsReceiptDetailPage /> },
          { path: 'invoices', element: <SupplierInvoicesPage /> },
          { path: 'invoices/:id', element: <SupplierInvoiceDetailPage /> },
          { path: 'returns', element: <SupplierReturnsPage /> },
          { path: 'rectifications', element: <SupplierRectificationInvoicesPage /> },
        ],
      },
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
          { index: true, element: <Navigate to="/settings/empresa" replace /> },
          { path: 'empresa', element: <SettingsEmpresaPage /> },
          { path: 'agenda', element: <SettingsAgendaPage /> },
          { path: 'inspection-templates', element: <SettingsInspectionTemplatesPage /> },
          { path: 'service-templates', element: <SettingsServiceTemplatesPage /> },
          { path: 'inventory-categories', element: <SettingsInventoryCategoriesPage /> },
          { path: 'inventory-configuration', element: <SettingsInventoryConfigurationPage /> },
        ],
      },
    ],
  },
  { path: '*', element: <Navigate to="/dashboard" replace /> },
])

export function AppRouter() {
  return <RouterProvider router={router} />
}
