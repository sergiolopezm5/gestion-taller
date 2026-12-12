import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/features/auth/model/auth-store";
import { canWriteAdminFeatures } from "@/features/auth/lib/permissions";
import { getSuppliersRequest } from "@/features/suppliers/api/suppliers-api";
import { CreateSupplierForm } from "@/features/suppliers/components/create-supplier-form";
import { SuppliersList } from "@/features/suppliers/components/suppliers-list";
import { InventoryTabShell } from "@/features/inventory/components/inventory-tab-shell";
import { queryKeys } from "@/shared/api/query-keys";
import { useCreateIntent } from "@/shared/hooks/use-create-intent";
import { FormModal } from "@/shared/ui/form-modal";
import { ErrorState, LoadingState } from "@/shared/ui/states";
import { getErrorMessage } from "@/shared/api/http-client";

export function SuppliersListPage() {
  const { user } = useAuth();
  const canWrite = canWriteAdminFeatures(user?.role);
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string>();
  const [isDirty, setIsDirty] = useState(false);
  const { requested: createRequested, clear: clearCreateIntent } =
    useCreateIntent("supplier");

  const suppliersQuery = useQuery({
    queryKey: queryKeys.suppliers("all"),
    queryFn: () => getSuppliersRequest("all"),
  });

  if (suppliersQuery.isLoading) {
    return <LoadingState label="Cargando proveedores..." />;
  }

  if (suppliersQuery.error) {
    return <ErrorState message={getErrorMessage(suppliersQuery.error)} />;
  }

  return (
    <InventoryTabShell
      title="Listado de proveedores"
      description="Base de proveedores disponible para compras, albaranes y facturas."
      mobileCompact
    >
      <FormModal
        open={isCreateOpen || createRequested}
        onOpenChange={(open) => {
          setIsCreateOpen(open);
          if (!open) {
            clearCreateIntent();
            setErrorMessage(undefined);
            setIsSubmitting(false);
            setIsDirty(false);
          }
        }}
        title="Nuevo proveedor"
        description="Alta de proveedor con datos fiscales, contacto y observaciones."
        formId="create-supplier-modal-form"
        submitLabel="Crear proveedor"
        isSubmitting={isSubmitting}
        isDirty={isDirty}
        errorMessage={errorMessage}
        onCancel={() => {
          setErrorMessage(undefined);
          setIsSubmitting(false);
        }}
      >
        {canWrite ? (
          <CreateSupplierForm
            formId="create-supplier-modal-form"
            hideSubmitButton
            onSuccess={() => {
              setIsCreateOpen(false);
              clearCreateIntent();
              setErrorMessage(undefined);
              setIsSubmitting(false);
            }}
            onSubmittingChange={setIsSubmitting}
            onErrorMessageChange={setErrorMessage}
            onDirtyChange={setIsDirty}
          />
        ) : null}
      </FormModal>

      <SuppliersList
        items={suppliersQuery.data ?? []}
        canWrite={canWrite}
        onCreate={() => setIsCreateOpen(true)}
      />
    </InventoryTabShell>
  );
}
