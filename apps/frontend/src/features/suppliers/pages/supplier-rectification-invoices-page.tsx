import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/features/auth/model/auth-store";
import { canWriteAdminFeatures } from "@/features/auth/lib/permissions";
import {
  deleteSupplierRectificationInvoiceRequest,
  getSupplierRectificationInvoicesRequest,
} from "@/features/supplierRectificationInvoices/api/supplier-rectification-invoices-api";
import { SupplierRectificationInvoiceEditorDialog } from "@/features/supplierRectificationInvoices/components/supplier-rectification-invoice-editor-dialog";
import { SupplierRectificationInvoicesList } from "@/features/supplierRectificationInvoices/components/supplier-rectification-invoices-list";
import type { SupplierRectificationInvoice } from "@/features/supplierRectificationInvoices/model/types";
import { InventoryTabShell } from "@/features/inventory/components/inventory-tab-shell";
import { queryKeys } from "@/shared/api/query-keys";
import { ErrorState, LoadingState } from "@/shared/ui/states";

export function SupplierRectificationInvoicesPage() {
  const { user } = useAuth();
  const canWrite = canWriteAdminFeatures(user?.role);
  const queryClient = useQueryClient();
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingRectification, setEditingRectification] =
    useState<SupplierRectificationInvoice | null>(null);

  const rectificationsQuery = useQuery({
    queryKey: queryKeys.supplierRectificationInvoices,
    queryFn: getSupplierRectificationInvoicesRequest,
  });
  const deleteMutation = useMutation({
    mutationFn: (item: SupplierRectificationInvoice) =>
      deleteSupplierRectificationInvoiceRequest(item.id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: queryKeys.supplierRectificationInvoices,
      });
    },
  });

  if (rectificationsQuery.isLoading) {
    return <LoadingState label="Cargando rectificativas..." />;
  }

  if (rectificationsQuery.error) {
    return <ErrorState message={rectificationsQuery.error.message} />;
  }

  return (
    <>
      <SupplierRectificationInvoiceEditorDialog
        open={isDialogOpen}
        canWrite={canWrite}
        item={editingRectification}
        onOpenChange={(open) => {
          setIsDialogOpen(open);
          if (!open) setEditingRectification(null);
        }}
      />

      <InventoryTabShell
        title="Facturas rectificativas"
        description="Rectificaciones parciales o totales vinculadas a facturas y devoluciones."
      >
        <SupplierRectificationInvoicesList
          items={rectificationsQuery.data ?? []}
          canWrite={canWrite}
          onCreate={() => {
            setEditingRectification(null);
            setIsDialogOpen(true);
          }}
          onEdit={(item) => {
            setEditingRectification(item);
            setIsDialogOpen(true);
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
