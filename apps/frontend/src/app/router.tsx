import { lazy, Suspense, useEffect, type ReactElement } from "react";
import {
  Navigate,
  RouterProvider,
  createBrowserRouter,
  useLocation,
} from "react-router-dom";
import { afterLoginTarget, rememberAfterLogin } from "@/features/auth/lib/after-login";
import { PrivateLayout } from "@/app/layouts/private-layout";
import { PublicLayout } from "@/app/layouts/public-layout";
import { RouteErrorPage } from "@/app/route-error-page";
import { LoginPage } from "@/features/auth/pages/login-page";
import { DashboardPage } from "@/features/dashboard/pages/dashboard-page";
import { CustomersPage } from "@/features/customers/pages/customers-page";
import { CustomerDetailPage } from "@/features/customers/pages/customer-detail-page";
import { VehiclesPage } from "@/features/vehicles/pages/vehicles-page";
import { VehicleDetailPage } from "@/features/vehicles/pages/vehicle-detail-page";
import { SettingsEmpresaPage } from "@/features/settings/pages/settings-empresa-page";
import { SettingsAparienciaPage } from "@/features/settings/pages/settings-apariencia-page";
import { WorkOrderDetailPage } from "@/features/workOrders/pages/work-order-detail-page";
import { WorkflowPage } from "@/features/workflow/pages/workflow-page";
import { SettingsShelvesPage } from "@/features/settings/pages/settings-shelves-page";
import { SettingsScreensPage } from "@/features/settings/pages/settings-screens-page";
import { SettingsAiPage } from "@/features/settings/pages/settings-ai-page";
import { AssistantInboxPage } from "@/features/assistant/pages/assistant-inbox-page";
import { SettingsAssistantPage } from "@/features/settings/pages/settings-assistant-page";
import { DocumentsPage } from "@/features/documents/pages/documents-page";
import { DocumentsQuotesPage } from "@/features/documents/pages/documents-quotes-page";
import { DocumentsRepairOrdersPage } from "@/features/documents/pages/documents-repair-orders-page";
import { DocumentsInvoicesPage } from "@/features/documents/pages/documents-invoices-page";
import { DocumentsRectificationsPage } from "@/features/documents/pages/documents-rectifications-page";
import { SettingsPage } from "@/features/settings/pages/settings-page";
import { SettingsAgendaPage } from "@/features/settings/pages/settings-agenda-page";
import { SettingsInspectionTemplatesPage } from "@/features/settings/pages/settings-inspection-templates-page";
import { SettingsServiceTemplatesPage } from "@/features/settings/pages/settings-service-templates-page";
import { SettingsInventoryCategoriesPage } from "@/features/settings/pages/settings-inventory-categories-page";
import { SettingsInventoryConfigurationPage } from "@/features/settings/pages/settings-inventory-configuration-page";
import { SettingsUsersPage } from "@/features/settings/pages/settings-users-page";
import { SettingsIntegracionesPage } from "@/features/settings/pages/settings-integraciones-page";
import { SettingsCleanupPage } from "@/features/settings/pages/settings-cleanup-page";
import { InventoryPage } from "@/features/inventory/pages/inventory-page";
import { InventoryMaterialsPage } from "@/features/inventory/pages/inventory-materials-page";
import { InventoryTiresPage } from "@/features/inventory/pages/inventory-tires-page";
import { InventoryLowStockPage } from "@/features/inventory/pages/inventory-low-stock-page";
import { InventoryItemDetailPage } from "@/features/inventory/pages/inventory-item-detail-page";
import { SchedulePage } from "@/features/schedule/pages/schedule-page";
import { SuppliersPage } from "@/features/suppliers/pages/suppliers-page";
import { SuppliersListPage } from "@/features/suppliers/pages/suppliers-list-page";
import { SupplierPurchaseOrdersPage } from "@/features/suppliers/pages/supplier-purchase-orders-page";
import { SupplierGoodsReceiptsPage } from "@/features/suppliers/pages/supplier-goods-receipts-page";
import { SupplierInvoicesPage } from "@/features/suppliers/pages/supplier-invoices-page";
import { SupplierPurchaseRequestsPage } from "@/features/suppliers/pages/supplier-purchase-requests-page";
import { SupplierReturnsPage } from "@/features/suppliers/pages/supplier-returns-page";
import { SupplierRectificationInvoicesPage } from "@/features/suppliers/pages/supplier-rectification-invoices-page";
import { SupplierPurchaseRequestDetailPage } from "@/features/suppliers/pages/supplier-purchase-request-detail-page";
import { SupplierPurchaseOrderDetailPage } from "@/features/suppliers/pages/supplier-purchase-order-detail-page";
import { SupplierGoodsReceiptDetailPage } from "@/features/suppliers/pages/supplier-goods-receipt-detail-page";
import { SupplierInvoiceDetailPage } from "@/features/suppliers/pages/supplier-invoice-detail-page";
import { AccountAppPage } from "@/features/account/pages/account-app-page";
import { TimeTrackingPage } from "@/features/timeEntries/pages/time-tracking-page";
import { useAuth } from "@/features/auth/model/auth-store";
import type { UserRole } from "@/features/auth/model/types";
import {
  canAccessSchedule,
  canAccessSettings,
  canAccessWorkflow,
  canAccessUsersSettings,
  isAdminLike,
  isOperativeRole,
  isSuperAdmin,
} from "@/features/auth/lib/permissions";
import { LoadingState } from "@/shared/ui/states";

// La TV va aparte (sus fuentes y estilos no entran en la app).
const TvPage = lazy(() => import("@/features/tv/pages/tv-page").then((module) => ({ default: module.TvPage })));

/** Manda al login guardando la ruta pedida para volver tras entrar (§7.4). */
function RedirectToLogin() {
  const location = useLocation();
  const requested = `${location.pathname}${location.search}`;
  useEffect(() => {
    rememberAfterLogin(requested);
  }, [requested]);
  return <Navigate to="/login" replace />;
}

function RequireAuth({ children }: { children: ReactElement }) {
  const { token, isAuthenticated, isChecking } = useAuth();

  if (!token) {
    return <RedirectToLogin />;
  }

  if (isChecking) {
    return <LoadingState label="Checking session..." />;
  }

  if (!isAuthenticated) {
    return <RedirectToLogin />;
  }

  return children;
}

function PublicOnly({ children }: { children: ReactElement }) {
  const { isAuthenticated } = useAuth();

  if (isAuthenticated) {
    return <Navigate to={afterLoginTarget()} replace />;
  }

  return children;
}

function RequireRole({
  children,
  allowed,
}: {
  children: ReactElement;
  allowed: (role: UserRole) => boolean;
}) {
  const { token, user, isChecking } = useAuth();

  if (!token) {
    return <Navigate to="/login" replace />;
  }

  if (isChecking) {
    return <LoadingState label="Checking permissions..." />;
  }

  if (!user || !allowed(user.role)) {
    return <Navigate to="/dashboard" replace />;
  }

  return children;
}

const router = createBrowserRouter([
  {
    path: "/login",
    element: (
      <PublicOnly>
        <PublicLayout />
      </PublicOnly>
    ),
    children: [{ index: true, element: <LoginPage /> }],
  },
  { path: "/workshop/today/tv", element: <Navigate to="/settings/pantallas" replace /> },
  // Pantalla TV del taller: pública, el token del enlace es la credencial.
  {
    path: "/tv/:token",
    element: (
      <Suspense fallback={null}>
        <TvPage />
      </Suspense>
    ),
    errorElement: <RouteErrorPage />,
  },
  {
    path: "/",
    element: (
      <RequireAuth>
        <PrivateLayout />
      </RequireAuth>
    ),
    errorElement: <RouteErrorPage />,
    children: [
      {
        // Un error en una página se muestra dentro del layout (con el menú).
        errorElement: <RouteErrorPage />,
        children: [
      { index: true, element: <Navigate to="/dashboard" replace /> },
      { path: "dashboard", element: <DashboardPage /> },
      {
        path: "customers",
        element: (
          <RequireRole allowed={isOperativeRole}>
            <CustomersPage />
          </RequireRole>
        ),
      },
      {
        path: "customers/:id",
        element: (
          <RequireRole allowed={isOperativeRole}>
            <CustomerDetailPage />
          </RequireRole>
        ),
      },
      {
        path: "vehicles",
        element: (
          <RequireRole allowed={isOperativeRole}>
            <VehiclesPage />
          </RequireRole>
        ),
      },
      {
        path: "vehicles/:id",
        element: (
          <RequireRole allowed={isOperativeRole}>
            <VehicleDetailPage />
          </RequireRole>
        ),
      },
      { path: "work-orders", element: <Navigate to="/workflow" replace /> },
      {
        path: "time-tracking",
        element: <TimeTrackingPage />,
      },
      {
        path: "work-orders/:id",
        element: (
          <RequireRole allowed={canAccessWorkflow}>
            <WorkOrderDetailPage />
          </RequireRole>
        ),
      },
      {
        path: "workflow",
        element: (
          <RequireRole allowed={canAccessWorkflow}>
            <WorkflowPage />
          </RequireRole>
        ),
      },
      { path: "workshop/today", element: <Navigate to="/workflow?view=today" replace /> },
      {
        path: "documents",
        element: (
          <RequireRole allowed={isOperativeRole}>
            <DocumentsPage />
          </RequireRole>
        ),
        children: [
          {
            index: true,
            element: <Navigate to="/documents/repair-orders" replace />,
          },
          { path: "quotes", element: <DocumentsQuotesPage /> },
          { path: "repair-orders", element: <DocumentsRepairOrdersPage /> },
          { path: "invoices", element: <DocumentsInvoicesPage /> },
          { path: "rectifications", element: <DocumentsRectificationsPage /> },
        ],
      },
      {
        path: "inventory",
        element: (
          <RequireRole allowed={isOperativeRole}>
            <InventoryPage />
          </RequireRole>
        ),
        children: [
          {
            index: true,
            element: <Navigate to="/inventory/materials" replace />,
          },
          { path: "materials", element: <InventoryMaterialsPage /> },
          {
            path: "materials/:materialId",
            element: <InventoryItemDetailPage />,
          },
          { path: "tires", element: <InventoryTiresPage /> },
          { path: "tires/:materialId", element: <InventoryItemDetailPage /> },
          { path: "low-stock", element: <InventoryLowStockPage /> },
        ],
      },
      {
        path: "suppliers",
        element: (
          <RequireRole allowed={isOperativeRole}>
            <SuppliersPage />
          </RequireRole>
        ),
        children: [
          { index: true, element: <Navigate to="/suppliers/list" replace /> },
          { path: "list", element: <SuppliersListPage /> },
          {
            path: "new",
            element: (
              <RequireRole allowed={canAccessSettings}>
                <Navigate to="/suppliers/list" replace />
              </RequireRole>
            ),
          },
          {
            path: "purchase-requests",
            element: <SupplierPurchaseRequestsPage />,
          },
          {
            path: "purchase-requests/:id",
            element: <SupplierPurchaseRequestDetailPage />,
          },
          { path: "purchase-orders", element: <SupplierPurchaseOrdersPage /> },
          {
            path: "purchase-orders/:id",
            element: <SupplierPurchaseOrderDetailPage />,
          },
          { path: "goods-receipts", element: <SupplierGoodsReceiptsPage /> },
          {
            path: "goods-receipts/:id",
            element: <SupplierGoodsReceiptDetailPage />,
          },
          { path: "invoices", element: <SupplierInvoicesPage /> },
          { path: "invoices/:id", element: <SupplierInvoiceDetailPage /> },
          { path: "returns", element: <SupplierReturnsPage /> },
          {
            path: "rectifications",
            element: <SupplierRectificationInvoicesPage />,
          },
        ],
      },
      { path: "cuenta/app", element: <AccountAppPage /> },
      { path: "asistente", element: <AssistantInboxPage scope="mine" /> },
      {
        // Solo ADMIN y SUPERADMIN; el resto vuelve al dashboard (y el backend responde 403).
        path: "asistente/por-aprobar",
        element: (
          <RequireRole allowed={isAdminLike}>
            <AssistantInboxPage scope="approval" />
          </RequireRole>
        ),
      },
      {
        path: "schedule",
        element: (
          <RequireRole allowed={canAccessSchedule}>
            <SchedulePage />
          </RequireRole>
        ),
      },
      {
        path: "settings",
        element: (
          <RequireRole allowed={canAccessSettings}>
            <SettingsPage />
          </RequireRole>
        ),
        children: [
          { index: true, element: <Navigate to="/settings/empresa" replace /> },
          { path: "empresa", element: <SettingsEmpresaPage /> },
          { path: "apariencia", element: <SettingsAparienciaPage /> },
          { path: "agenda", element: <SettingsAgendaPage /> },
          { path: "estanterias", element: <SettingsShelvesPage /> },
          { path: "pantallas", element: <SettingsScreensPage /> },
          { path: "ia", element: <SettingsAiPage /> },
          { path: "asistente", element: <SettingsAssistantPage /> },
          {
            path: "inspection-templates",
            element: <SettingsInspectionTemplatesPage />,
          },
          {
            path: "service-templates",
            element: <SettingsServiceTemplatesPage />,
          },
          {
            path: "inventory-categories",
            element: <SettingsInventoryCategoriesPage />,
          },
          {
            path: "inventory-configuration",
            element: <SettingsInventoryConfigurationPage />,
          },
          {
            path: "integraciones",
            element: <SettingsIntegracionesPage />,
          },
          {
            path: "users",
            element: (
              <RequireRole allowed={canAccessUsersSettings}>
                <SettingsUsersPage />
              </RequireRole>
            ),
          },
          {
            path: "limpieza",
            element: (
              <RequireRole allowed={isSuperAdmin}>
                <SettingsCleanupPage />
              </RequireRole>
            ),
          },
        ],
      },
        ],
      },
    ],
  },
  { path: "*", element: <Navigate to="/dashboard" replace /> },
]);

export function AppRouter() {
  return <RouterProvider router={router} />;
}
