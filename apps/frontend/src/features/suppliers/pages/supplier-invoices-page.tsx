import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/features/auth/model/auth-store";
import { canWriteAdminFeatures } from "@/features/auth/lib/permissions";
import { getGoodsReceiptsRequest } from "@/features/goodsReceipts/api/goods-receipts-api";
import { InventoryTabShell } from "@/features/inventory/components/inventory-tab-shell";
import {
  deleteSupplierInvoiceRequest,
  getSupplierInvoicesRequest,
  reconcileSupplierInvoiceRequest,
} from "@/features/supplierInvoices/api/supplier-invoices-api";
import { LinkReceiptsDialog } from "@/features/supplierInvoices/components/link-receipts-dialog";
import { SupplierInvoiceEditorDialog } from "@/features/supplierInvoices/components/supplier-invoice-editor-dialog";
import { SupplierInvoicesList } from "@/features/supplierInvoices/components/supplier-invoices-list";
import type { SupplierInvoice } from "@/features/supplierInvoices/model/types";
import { queryKeys } from "@/shared/api/query-keys";
import { useCreateIntent } from "@/shared/hooks/use-create-intent";
import { ErrorState, LoadingState } from "@/shared/ui/states";

export function SupplierInvoicesPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { user } = useAuth();
  const canWrite = canWriteAdminFeatures(user?.role);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingInvoice, setEditingInvoice] = useState<SupplierInvoice | null>(
    null,
  );
  const [invoiceToLink, setInvoiceToLink] = useState<SupplierInvoice | null>(
    null,
  );
  const { requested: createRequested, clear: clearCreateIntent } =
    useCreateIntent("supplier-invoice");

  const invoicesQuery = useQuery({
    queryKey: queryKeys.supplierInvoices,
    queryFn: getSupplierInvoicesRequest,
  });
  const goodsReceiptsQuery = useQuery({
    queryKey: queryKeys.goodsReceipts,
    queryFn: getGoodsReceiptsRequest,
    enabled: Boolean(invoiceToLink),
  });
  const reconcileMutation = useMutation({
    mutationFn: (item: SupplierInvoice) =>
      reconcileSupplierInvoiceRequest(item.id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: queryKeys.supplierInvoices,
      });
    },
  });
  const deleteMutation = useMutation({
    mutationFn: (item: SupplierInvoice) =>
      deleteSupplierInvoiceRequest(item.id),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.supplierInvoices }),
        queryClient.invalidateQueries({ queryKey: queryKeys.goodsReceipts }),
      ]);
    },
  });

  if (invoicesQuery.isLoading) {
    return <LoadingState label="Cargando facturas de proveedor..." />;
  }

  if (invoicesQuery.error) {
    return <ErrorState message={invoicesQuery.error.message} />;
  }

  return (
    <>
      <SupplierInvoiceEditorDialog
        open={isDialogOpen || createRequested}
        canWrite={canWrite}
        invoice={createRequested ? null : editingInvoice}
        onOpenChange={(open) => {
          setIsDialogOpen(open);
          if (!open) {
            setEditingInvoice(null);
            clearCreateIntent();
          }
        }}
      />
      <LinkReceiptsDialog
        open={Boolean(invoiceToLink)}
        canWrite={canWrite}
        invoice={invoiceToLink}
        receipts={goodsReceiptsQuery.data ?? []}
        onOpenChange={(open) => {
          if (!open) setInvoiceToLink(null);
        }}
      />

      <InventoryTabShell
        title="Facturas de proveedor"
        description="Alta de factura y enlace de albaranes compatibles."
        mobileCompact
      >
        <SupplierInvoicesList
          items={invoicesQuery.data ?? []}
          canWrite={canWrite}
          onCreate={() => {
            setEditingInvoice(null);
            setIsDialogOpen(true);
          }}
          onEdit={(item) => {
            setEditingInvoice(item);
            setIsDialogOpen(true);
          }}
          onViewDetail={(item) => navigate(`/suppliers/invoices/${item.id}`)}
          onDelete={(item) => deleteMutation.mutate(item)}
          onLinkReceipts={(item) => setInvoiceToLink(item)}
          onReconcile={(item) => reconcileMutation.mutate(item)}
        />
        {reconcileMutation.error ? (
          <p className="text-sm text-destructive">
            {reconcileMutation.error.message}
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
