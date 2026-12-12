import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/features/auth/model/auth-store";
import { canWriteAdminFeatures } from "@/features/auth/lib/permissions";
import {
  deleteGoodsReceiptRequest,
  getGoodsReceiptsRequest,
} from "@/features/goodsReceipts/api/goods-receipts-api";
import { GoodsReceiptEditorDialog } from "@/features/goodsReceipts/components/goods-receipt-editor-dialog";
import { GoodsReceiptsList } from "@/features/goodsReceipts/components/goods-receipts-list";
import type { GoodsReceipt } from "@/features/goodsReceipts/model/types";
import { InventoryTabShell } from "@/features/inventory/components/inventory-tab-shell";
import { queryKeys } from "@/shared/api/query-keys";
import { useCreateIntent } from "@/shared/hooks/use-create-intent";
import { ErrorState, LoadingState } from "@/shared/ui/states";
import { useDocumentDeletion } from "@/features/maintenance/hooks/use-document-deletion";
import { getErrorMessage } from "@/shared/api/http-client";

export function SupplierGoodsReceiptsPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const canWrite = canWriteAdminFeatures(user?.role);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingReceipt, setEditingReceipt] = useState<GoodsReceipt | null>(
    null,
  );
  const { requested: createRequested, clear: clearCreateIntent } =
    useCreateIntent("goods-receipt");
  const goodsReceiptsQuery = useQuery({
    queryKey: queryKeys.goodsReceipts,
    queryFn: getGoodsReceiptsRequest,
  });
  const deletion = useDocumentDeletion("goods-receipts", deleteGoodsReceiptRequest);

  if (goodsReceiptsQuery.isLoading) {
    return <LoadingState label="Cargando albaranes..." />;
  }

  if (goodsReceiptsQuery.error) {
    return <ErrorState message={getErrorMessage(goodsReceiptsQuery.error)} />;
  }

  return (
    <>
      <GoodsReceiptEditorDialog
        open={isDialogOpen || createRequested}
        canWrite={canWrite}
        receipt={createRequested ? null : editingReceipt}
        initialPurchaseOrderId={null}
        onOpenChange={(open) => {
          setIsDialogOpen(open);
          if (!open) {
            setEditingReceipt(null);
            clearCreateIntent();
          }
        }}
      />

      <InventoryTabShell
        title="Albaranes"
        description="Entradas de material ligadas opcionalmente a pedidos."
        mobileCompact
      >
        <GoodsReceiptsList
          items={goodsReceiptsQuery.data ?? []}
          canWrite={canWrite}
          onCreate={() => {
            setEditingReceipt(null);
            setIsDialogOpen(true);
          }}
          onEdit={(item) => {
            setEditingReceipt(item);
            setIsDialogOpen(true);
          }}
          onViewDetail={(item) =>
            navigate(`/suppliers/goods-receipts/${item.id}`)
          }
          onDelete={(item) => void deletion.requestDelete(item)}
        />
      </InventoryTabShell>
    </>
  );
}
