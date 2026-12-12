import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "@/features/auth/model/auth-store";
import {
  canCreatePurchaseRequest,
  canWriteAdminFeatures,
} from "@/features/auth/lib/permissions";
import {
  deletePurchaseRequestRequest,
  getPurchaseRequestsRequest,
} from "@/features/purchaseRequests/api/purchase-requests-api";
import { ConvertPurchaseRequestDialog } from "@/features/purchaseRequests/components/convert-purchase-request-dialog";
import { PurchaseRequestEditorDialog } from "@/features/purchaseRequests/components/purchase-request-editor-dialog";
import { PurchaseRequestsList } from "@/features/purchaseRequests/components/purchase-requests-list";
import type { PurchaseRequest } from "@/features/purchaseRequests/model/types";
import { InventoryTabShell } from "@/features/inventory/components/inventory-tab-shell";
import { queryKeys } from "@/shared/api/query-keys";
import { useCreateIntent } from "@/shared/hooks/use-create-intent";
import { ErrorState, LoadingState } from "@/shared/ui/states";
import { useDocumentDeletion } from "@/features/maintenance/hooks/use-document-deletion";
import { getErrorMessage } from "@/shared/api/http-client";

export function SupplierPurchaseRequestsPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const canManage = canCreatePurchaseRequest(user?.role);
  const canConvert = canWriteAdminFeatures(user?.role);
  const canDelete = canWriteAdminFeatures(user?.role);
  const initialWorkOrderId = searchParams.get("workOrderId");
  const initialVehicleId = searchParams.get("vehicleId");
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingRequest, setEditingRequest] = useState<PurchaseRequest | null>(
    null,
  );
  const [requestToConvert, setRequestToConvert] =
    useState<PurchaseRequest | null>(null);
  const prefillKey =
    initialWorkOrderId && `${initialWorkOrderId}:${initialVehicleId ?? ""}`;
  const [dismissedPrefillKey, setDismissedPrefillKey] = useState<string | null>(
    null,
  );
  const { requested: createRequested, clear: clearCreateIntent } =
    useCreateIntent("purchase-request");
  const prefillRequested =
    Boolean(initialWorkOrderId) && dismissedPrefillKey !== prefillKey;

  const requestsQuery = useQuery({
    queryKey: queryKeys.purchaseRequests,
    queryFn: getPurchaseRequestsRequest,
  });

  const deletion = useDocumentDeletion("purchase-requests", deletePurchaseRequestRequest);

  if (requestsQuery.isLoading) {
    return <LoadingState label="Cargando solicitudes de compra..." />;
  }

  if (requestsQuery.error) {
    return <ErrorState message={getErrorMessage(requestsQuery.error)} />;
  }

  return (
    <>
      <PurchaseRequestEditorDialog
        open={isDialogOpen || createRequested || prefillRequested}
        canWrite={canManage}
        request={createRequested ? null : editingRequest}
        initialWorkOrderId={editingRequest && !createRequested ? null : initialWorkOrderId}
        initialVehicleId={editingRequest && !createRequested ? null : initialVehicleId}
        onOpenChange={(open) => {
          setIsDialogOpen(open);
          if (!open) {
            setEditingRequest(null);
            if (prefillKey) setDismissedPrefillKey(prefillKey);
            clearCreateIntent();
          }
        }}
      />
      <ConvertPurchaseRequestDialog
        request={requestToConvert}
        onClose={() => setRequestToConvert(null)}
      />

      <InventoryTabShell
        title="Solicitudes de compra"
        description="Necesidades de material desde OT con conversión parcial a pedido."
        mobileCompact
      >
        <PurchaseRequestsList
          items={requestsQuery.data ?? []}
          canManage={canManage}
          canConvert={canConvert}
          canDelete={canDelete}
          onCreate={() => {
            setEditingRequest(null);
            setIsDialogOpen(true);
          }}
          onEdit={(item) => {
            setEditingRequest(item);
            setIsDialogOpen(true);
          }}
          onViewDetail={(item) =>
            navigate(`/suppliers/purchase-requests/${item.id}`)
          }
          onConvert={(item) => {
            setRequestToConvert(item);
          }}
          onDelete={(item) => void deletion.requestDelete(item)}
        />
      </InventoryTabShell>
    </>
  );
}
