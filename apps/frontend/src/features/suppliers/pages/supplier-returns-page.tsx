import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/features/auth/model/auth-store";
import { canWriteAdminFeatures } from "@/features/auth/lib/permissions";
import {
  confirmSupplierReturnRequest,
  deleteSupplierReturnRequest,
  getSupplierReturnsRequest,
} from "@/features/supplierReturns/api/supplier-returns-api";
import { SupplierReturnEditorDialog } from "@/features/supplierReturns/components/supplier-return-editor-dialog";
import { SupplierReturnsList } from "@/features/supplierReturns/components/supplier-returns-list";
import type { SupplierReturn } from "@/features/supplierReturns/model/types";
import { InventoryTabShell } from "@/features/inventory/components/inventory-tab-shell";
import { queryKeys } from "@/shared/api/query-keys";
import { useCreateIntent } from "@/shared/hooks/use-create-intent";
import { ErrorState, LoadingState } from "@/shared/ui/states";

export function SupplierReturnsPage() {
  const { user } = useAuth();
  const canWrite = canWriteAdminFeatures(user?.role);
  const queryClient = useQueryClient();
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingReturn, setEditingReturn] = useState<SupplierReturn | null>(
    null,
  );
  const { requested: createRequested, clear: clearCreateIntent } =
    useCreateIntent("supplier-return");

  const returnsQuery = useQuery({
    queryKey: queryKeys.supplierReturns,
    queryFn: getSupplierReturnsRequest,
  });

  const confirmMutation = useMutation({
    mutationFn: (item: SupplierReturn) => confirmSupplierReturnRequest(item.id),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.supplierReturns }),
        queryClient.invalidateQueries({ queryKey: queryKeys.inventory }),
        queryClient.invalidateQueries({
          queryKey: queryKeys.inventoryLowStock,
        }),
      ]);
    },
  });
  const deleteMutation = useMutation({
    mutationFn: (item: SupplierReturn) => deleteSupplierReturnRequest(item.id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: queryKeys.supplierReturns,
      });
    },
  });

  if (returnsQuery.isLoading) {
    return <LoadingState label="Cargando devoluciones..." />;
  }

  if (returnsQuery.error) {
    return <ErrorState message={returnsQuery.error.message} />;
  }

  return (
    <>
      <SupplierReturnEditorDialog
        open={isDialogOpen || createRequested}
        canWrite={canWrite}
        item={createRequested ? null : editingReturn}
        onOpenChange={(open) => {
          setIsDialogOpen(open);
          if (!open) {
            setEditingReturn(null);
            clearCreateIntent();
          }
        }}
      />

      <InventoryTabShell
        title="Devoluciones a proveedor"
        description="Documento físico de salida que ajusta stock al confirmarse."
        mobileCompact
      >
        <SupplierReturnsList
          items={returnsQuery.data ?? []}
          canWrite={canWrite}
          onCreate={() => {
            setEditingReturn(null);
            setIsDialogOpen(true);
          }}
          onEdit={(item) => {
            setEditingReturn(item);
            setIsDialogOpen(true);
          }}
          onDelete={(item) => deleteMutation.mutate(item)}
          onConfirm={(item) => confirmMutation.mutate(item)}
        />
        {confirmMutation.error ? (
          <p className="text-sm text-destructive">
            {confirmMutation.error.message}
          </p>
        ) : null}
        {deleteMutation.error ? (
          <p className="text-sm text-destructive">
            {deleteMutation.error.message}
          </p>
        ) : null}
      </InventoryTabShell>
    </>
  );
}
