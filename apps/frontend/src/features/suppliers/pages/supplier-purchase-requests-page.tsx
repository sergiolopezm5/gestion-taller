import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "@/features/auth/model/auth-store";
import {
  canCreatePurchaseRequest,
  canWriteAdminFeatures,
} from "@/features/auth/lib/permissions";
import {
  convertPurchaseRequestRequest,
  deletePurchaseRequestRequest,
  getPurchaseRequestsRequest,
} from "@/features/purchaseRequests/api/purchase-requests-api";
import { PurchaseRequestEditorDialog } from "@/features/purchaseRequests/components/purchase-request-editor-dialog";
import { PurchaseRequestsList } from "@/features/purchaseRequests/components/purchase-requests-list";
import type { PurchaseRequest } from "@/features/purchaseRequests/model/types";
import { getSuppliersRequest } from "@/features/suppliers/api/suppliers-api";
import { InventoryTabShell } from "@/features/inventory/components/inventory-tab-shell";
import { queryKeys } from "@/shared/api/query-keys";
import { useCreateIntent } from "@/shared/hooks/use-create-intent";
import { Select } from "@/components/ui/select";
import { FormModal } from "@/shared/ui/form-modal";
import { ErrorState, LoadingState } from "@/shared/ui/states";

export function SupplierPurchaseRequestsPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const canManage = canCreatePurchaseRequest(user?.role);
  const canConvert = canWriteAdminFeatures(user?.role);
  const canDelete = canWriteAdminFeatures(user?.role);
  const initialWorkOrderId = searchParams.get("workOrderId");
  const initialVehicleId = searchParams.get("vehicleId");
  const queryClient = useQueryClient();
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingRequest, setEditingRequest] = useState<PurchaseRequest | null>(
    null,
  );
  const [requestToConvert, setRequestToConvert] =
    useState<PurchaseRequest | null>(null);
  const [supplierByLine, setSupplierByLine] = useState<Record<string, string>>(
    {},
  );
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
  const suppliersQuery = useQuery({
    queryKey: queryKeys.suppliers("true"),
    queryFn: () => getSuppliersRequest("true"),
  });

  const convertMutation = useMutation({
    mutationFn: (request: PurchaseRequest) => {
      const payloadLines = request.lines
        .map((line) => {
          const total = Number(line.quantity);
          const ordered = Number(line.orderedQuantity);
          const remaining = Math.max(total - ordered, 0);
          const supplierId = supplierByLine[line.id]?.trim();
          return {
            purchaseRequestLineId: line.id,
            quantity: String(remaining),
            materialId: line.materialId ?? undefined,
            nameSnapshot: line.description,
            supplierId: supplierId ? supplierId : undefined,
          };
        })
        .filter((line) => Number(line.quantity) > 0);

      return convertPurchaseRequestRequest(request.id, {
        lines: payloadLines,
      });
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.purchaseRequests }),
        queryClient.invalidateQueries({ queryKey: queryKeys.purchaseOrders }),
      ]);
      setRequestToConvert(null);
      setSupplierByLine({});
    },
  });
  const deleteMutation = useMutation({
    mutationFn: (request: PurchaseRequest) =>
      deletePurchaseRequestRequest(request.id),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.purchaseRequests }),
        queryClient.invalidateQueries({ queryKey: queryKeys.purchaseOrders }),
      ]);
    },
  });

  const remainingLines = useMemo(() => {
    if (!requestToConvert) return [];
    return requestToConvert.lines
      .map((line) => {
        const remaining = Math.max(
          Number(line.quantity) - Number(line.orderedQuantity),
          0,
        );
        return { line, remaining };
      })
      .filter((item) => item.remaining > 0);
  }, [requestToConvert]);

  if (requestsQuery.isLoading) {
    return <LoadingState label="Cargando solicitudes de compra..." />;
  }

  if (requestsQuery.error) {
    return <ErrorState message={requestsQuery.error.message} />;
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
      <FormModal
        open={Boolean(requestToConvert)}
        onOpenChange={(open) => {
          if (!open) {
            setRequestToConvert(null);
            setSupplierByLine({});
          }
        }}
        title="Convertir solicitud a pedido(s)"
        description="Asigna proveedor por línea. Se creará un pedido distinto por cada proveedor."
        formId="convert-request-form"
        submitLabel="Crear pedido(s)"
        isSubmitting={convertMutation.isPending}
        submitDisabled={!requestToConvert || remainingLines.length === 0}
        errorMessage={convertMutation.error?.message}
        maxWidthClassName="sm:max-w-5xl"
      >
        <form
          id="convert-request-form"
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (!requestToConvert) return;
            convertMutation.mutate(requestToConvert);
          }}
        >
          <div className="overflow-x-auto rounded-xl border">
            <table className="w-full min-w-[860px] text-sm">
              <thead className="bg-muted/40 text-left">
                <tr>
                  <th className="px-3 py-2">Referencia</th>
                  <th className="px-3 py-2">Material</th>
                  <th className="px-3 py-2">Cantidad pendiente</th>
                  <th className="px-3 py-2">Proveedor</th>
                </tr>
              </thead>
              <tbody>
                {remainingLines.map(({ line, remaining }) => (
                  <tr key={line.id} className="border-t">
                    <td className="px-3 py-2">
                      {line.estimatedReference ?? "-"}
                    </td>
                    <td className="px-3 py-2 font-medium">
                      {line.description}
                    </td>
                    <td className="px-3 py-2">{remaining}</td>
                    <td className="px-3 py-2">
                      <Select
                        value={supplierByLine[line.id] ?? ""}
                        onChange={(event) =>
                          setSupplierByLine((prev) => ({
                            ...prev,
                            [line.id]: event.target.value,
                          }))
                        }
                      >
                        <option value="">Sin proveedor</option>
                        {(suppliersQuery.data ?? []).map((supplier) => (
                          <option key={supplier.id} value={supplier.id}>
                            {supplier.name}
                          </option>
                        ))}
                      </Select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </form>
      </FormModal>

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
            setSupplierByLine({});
          }}
          onDelete={(item) => deleteMutation.mutate(item)}
        />
        {deleteMutation.error ? (
          <p className="text-sm text-destructive">
            {deleteMutation.error.message}
          </p>
        ) : null}
      </InventoryTabShell>
    </>
  );
}
