import { Link } from "react-router-dom";
import { useIsMobile } from "@/shared/hooks/use-is-mobile";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/features/auth/model/auth-store";
import { canWriteAdminFeatures } from "@/features/auth/lib/permissions";
import { getCustomersRequest } from "@/features/customers/api/customers-api";
import { getVehiclesRequest } from "@/features/vehicles/api/vehicles-api";
import { getWorkOrdersRequest } from "@/features/workOrders/api/work-orders-api";
import { getInventoryPendingNormalizationRequest } from "@/features/inventory/api/inventory-api";
import { KpiCard } from "@/features/dashboard/components/kpi-card";
import type { WorkOrderListItem } from "@/features/workOrders/model/types";
import { queryKeys } from "@/shared/api/query-keys";
import { PageContainer } from "@/shared/ui/page-container";
import { ErrorState, LoadingState } from "@/shared/ui/states";

export function DashboardPage() {
  const isMobile = useIsMobile();
  const { user } = useAuth();
  const isAdmin = canWriteAdminFeatures(user?.role);
  const customersQuery = useQuery({
    queryKey: queryKeys.customers(),
    queryFn: () => getCustomersRequest(),
  });

  const vehiclesQuery = useQuery({
    queryKey: queryKeys.vehicles(),
    queryFn: () => getVehiclesRequest(),
  });

  const workOrdersQuery = useQuery({
    queryKey: queryKeys.workOrders(),
    queryFn: () => getWorkOrdersRequest(),
  });
  const pendingNormalizationQuery = useQuery({
    queryKey: queryKeys.inventoryPendingNormalization,
    queryFn: getInventoryPendingNormalizationRequest,
    enabled: isAdmin,
  });

  const workOrders: WorkOrderListItem[] = workOrdersQuery.data ?? [];
  const openOrders = workOrders.filter(
    (order) => order.status !== "DONE" && order.status !== "CANCELLED",
  ).length;

  const hasError =
    customersQuery.error || vehiclesQuery.error || workOrdersQuery.error;

  return (
    <PageContainer className="space-y-4">
      <header>
        <h1 className="hidden text-2xl font-semibold md:block">Dashboard</h1>
        <p className="text-sm text-muted-foreground">
          Quick workshop overview.
        </p>
      </header>

      {customersQuery.isLoading ||
      vehiclesQuery.isLoading ||
      workOrdersQuery.isLoading ? (
        <LoadingState label="Loading dashboard..." />
      ) : null}

      {hasError ? <ErrorState message={hasError.message} /> : null}

      {customersQuery.data && vehiclesQuery.data && workOrdersQuery.data ? (
        <div className="grid gap-3 md:grid-cols-3">
          <KpiCard label="Customers" value={customersQuery.data.length} />
          <KpiCard label="Vehicles" value={vehiclesQuery.data.length} />
          <KpiCard label="Open work orders" value={openOrders} />
        </div>
      ) : null}

      <div className="rounded-lg border bg-card p-4">
        <p className="text-sm font-medium">Quick actions</p>
        <div className="mt-2 flex flex-wrap gap-2 text-sm">
          <Link
            className="rounded-md border px-3 py-1 hover:bg-muted"
            to="/customers"
          >
            Manage customers
          </Link>
          <Link
            className="rounded-md border px-3 py-1 hover:bg-muted"
            to="/vehicles"
          >
            Manage vehicles
          </Link>
          <Link
            className="rounded-md border px-3 py-1 hover:bg-muted"
            to="/workflow"
          >
            Manage workflow
          </Link>
          <Link
            className="rounded-md border px-3 py-1 hover:bg-muted"
            to="/suppliers/purchase-requests"
          >
            Purchase requests
          </Link>
        </div>
      </div>

      {isAdmin ? (
        <div className="rounded-lg border bg-card p-4">
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm font-medium">
              Materiales pendientes de normalización
            </p>
            <Link
              className="text-xs text-primary underline-offset-2 hover:underline"
              to="/inventory/materials"
            >
              Ver materiales
            </Link>
          </div>
          {pendingNormalizationQuery.isLoading ? (
            <p className="mt-3 text-sm text-muted-foreground">
              Cargando pendientes...
            </p>
          ) : null}
          {pendingNormalizationQuery.error ? (
            <p className="mt-3 text-sm text-destructive">
              {pendingNormalizationQuery.error.message}
            </p>
          ) : null}
          {pendingNormalizationQuery.data ? (
            pendingNormalizationQuery.data.length > 0 ? (
              isMobile ? (
                <div className="mt-3 space-y-2">
                  {pendingNormalizationQuery.data.slice(0, 10).map((item) => (
                    <div
                      key={item.id}
                      className="rounded-lg border p-2.5 text-sm"
                    >
                      <p className="truncate font-medium">{item.name}</p>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                        {item.sku ? (
                          <span className="font-mono">{item.sku}</span>
                        ) : null}
                        {item.brand ? <span>{item.brand}</span> : null}
                        <span>{item.unit}</span>
                        <span>Stock: {item.inventoryItem?.onHand ?? 0}</span>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full min-w-[760px] text-sm">
                    <thead className="bg-muted/40 text-left">
                      <tr>
                        <th className="px-3 py-2">SKU</th>
                        <th className="px-3 py-2">Nombre</th>
                        <th className="px-3 py-2">Marca</th>
                        <th className="px-3 py-2">Unidad</th>
                        <th className="px-3 py-2">Stock</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pendingNormalizationQuery.data
                        .slice(0, 10)
                        .map((item) => (
                          <tr key={item.id} className="border-t">
                            <td className="px-3 py-2">{item.sku}</td>
                            <td className="px-3 py-2 font-medium">
                              {item.name}
                            </td>
                            <td className="px-3 py-2">{item.brand}</td>
                            <td className="px-3 py-2">{item.unit}</td>
                            <td className="px-3 py-2">
                              {item.inventoryItem?.onHand ?? 0}
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              )
            ) : (
              <p className="mt-3 text-sm text-muted-foreground">
                Sin materiales pendientes.
              </p>
            )
          ) : null}
        </div>
      ) : null}
    </PageContainer>
  );
}
