import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  confirmPurchaseOrderRequest,
  deletePurchaseOrderRequest,
  getPurchaseOrdersRequest,
} from "@/features/purchaseOrders/api/purchase-orders-api";
import { PurchaseOrderEditorDialog } from "@/features/purchaseOrders/components/purchase-order-editor-dialog";
import { PurchaseOrdersList } from "@/features/purchaseOrders/components/purchase-orders-list";
import type { PurchaseOrder } from "@/features/purchaseOrders/model/types";
import { useAuth } from "@/features/auth/model/auth-store";
import { canWriteAdminFeatures } from "@/features/auth/lib/permissions";
import { InventoryTabShell } from "@/features/inventory/components/inventory-tab-shell";
import { queryKeys } from "@/shared/api/query-keys";
import { useCreateIntent } from "@/shared/hooks/use-create-intent";
import { ErrorState, LoadingState } from "@/shared/ui/states";
import { useDocumentDeletion } from "@/features/maintenance/hooks/use-document-deletion";
import { getErrorMessage } from "@/shared/api/http-client";

export function SupplierPurchaseOrdersPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { user } = useAuth();
  const canWrite = canWriteAdminFeatures(user?.role);
  const [searchParams, setSearchParams] = useSearchParams();
  const initialMaterialId = searchParams.get("materialId");
  const [isDialogOpen, setIsDialogOpen] = useState(Boolean(initialMaterialId));
  const [editingOrder, setEditingOrder] = useState<PurchaseOrder | null>(null);
  const { requested: createRequested, clear: clearCreateIntent } =
    useCreateIntent("purchase-order");
  const purchaseOrdersQuery = useQuery({
    queryKey: queryKeys.purchaseOrders,
    queryFn: getPurchaseOrdersRequest,
  });
  const confirmMutation = useMutation({
    mutationFn: (item: PurchaseOrder) => confirmPurchaseOrderRequest(item.id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: queryKeys.purchaseOrders,
      });
    },
  });
  const deletion = useDocumentDeletion("purchase-orders", deletePurchaseOrderRequest);

  const closeDialog = (open: boolean) => {
    setIsDialogOpen(open);
    if (!open) {
      setEditingOrder(null);
      clearCreateIntent();
      if (searchParams.has("materialId")) {
        setSearchParams(
          (current) => {
            const next = new URLSearchParams(current);
            next.delete("materialId");
            next.delete("create");
            next.delete("date");
            next.delete("mode");
            return next;
          },
          { replace: true },
        );
      }
    }
  };

  if (purchaseOrdersQuery.isLoading) {
    return <LoadingState label="Cargando pedidos de compra..." />;
  }

  if (purchaseOrdersQuery.error) {
    return <ErrorState message={getErrorMessage(purchaseOrdersQuery.error)} />;
  }

  return (
    <>
      <PurchaseOrderEditorDialog
        open={isDialogOpen || createRequested || Boolean(initialMaterialId)}
        canWrite={canWrite}
        order={createRequested ? null : editingOrder}
        initialMaterialId={editingOrder && !createRequested ? null : initialMaterialId}
        onOpenChange={closeDialog}
      />

      <InventoryTabShell
        title="Pedidos de compra"
        description="Pedidos minimos para planificar abastecimiento."
        mobileCompact
      >
        <PurchaseOrdersList
          items={purchaseOrdersQuery.data ?? []}
          canWrite={canWrite}
          onCreate={() => {
            setEditingOrder(null);
            setIsDialogOpen(true);
          }}
          onEdit={(item) => {
            setEditingOrder(item);
            setIsDialogOpen(true);
          }}
          onViewDetail={(item) =>
            navigate(`/suppliers/purchase-orders/${item.id}`)
          }
          onConfirm={(item) => confirmMutation.mutate(item)}
          onDelete={(item) => void deletion.requestDelete(item)}
        />
        {confirmMutation.error ? (
          <p className="text-sm text-destructive">
            {getErrorMessage(confirmMutation.error)}
          </p>
        ) : null}
      </InventoryTabShell>
    </>
  );
}
