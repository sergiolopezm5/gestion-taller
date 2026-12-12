import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import {
  deleteCustomerRequest,
  getCustomersRequest,
  updateCustomerRequest,
} from "@/features/customers/api/customers-api";
import { CreateCustomerForm } from "@/features/customers/components/create-customer-form";
import { CustomerList } from "@/features/customers/components/customer-list";
import type { Customer } from "@/features/customers/model/types";
import { useAuth } from "@/features/auth/model/auth-store";
import { canWriteAdminFeatures } from "@/features/auth/lib/permissions";
import { queryKeys } from "@/shared/api/query-keys";
import { FormModal } from "@/shared/ui/form-modal";
import { PageContainer } from "@/shared/ui/page-container";
import { ListPageHeader } from "@/shared/ui/list-page-header";
import { ErrorState, LoadingState } from "@/shared/ui/states";
import { useCreateIntent } from "@/shared/hooks/use-create-intent";
import { getErrorMessage } from "@/shared/api/http-client";

export function CustomersPage() {
  const { user } = useAuth();
  const canWrite = canWriteAdminFeatures(user?.role);
  const queryClient = useQueryClient();
  const createIntent = useCreateIntent("customer");

  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isCreateSubmitting, setIsCreateSubmitting] = useState(false);
  const [createError, setCreateError] = useState<string>();

  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [editIsSubmitting, setEditIsSubmitting] = useState(false);
  const [editError, setEditError] = useState<string>();

  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [showInactive, setShowInactive] = useState(false);

  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(timerRef.current);
  }, [search]);

  const customersQuery = useQuery({
    queryKey: queryKeys.customers({
      search: debouncedSearch || undefined,
      active: showInactive ? "all" : "true",
    }),
    queryFn: () =>
      getCustomersRequest({
        search: debouncedSearch || undefined,
        active: showInactive ? "all" : "true",
      }),
  });

  const toggleActiveMutation = useMutation({
    mutationFn: async (customer: Customer) => {
      if (customer.isActive) {
        await deleteCustomerRequest(customer.id);
      } else {
        await updateCustomerRequest(customer.id, { isActive: true });
      }
    },
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: queryKeys.customers() }),
  });

  return (
    <PageContainer className="space-y-4">
      <ListPageHeader
        title="Clientes"
        controls={
          <>
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por nombre, NIF, teléfono..."
            className="h-11 min-w-0 flex-1 rounded-control border bg-background px-3 text-base shadow-control md:w-72 md:flex-none lg:h-[30px] lg:text-sm"
          />
          <label className="flex min-h-11 shrink-0 cursor-pointer items-center gap-1.5 text-sm text-muted-foreground lg:min-h-[30px]">
            <input
              type="checkbox"
              checked={showInactive}
              onChange={(e) => setShowInactive(e.target.checked)}
              className="rounded"
            />
            Ver inactivos
          </label>
          </>
        }
        desktopAction={
          canWrite ? (
            <Button onClick={() => createIntent.request()}>Nuevo cliente</Button>
          ) : null
        }
      />

      {/* Create modal */}
      <FormModal
        open={isCreateOpen || createIntent.requested}
        onOpenChange={(open) => {
          setIsCreateOpen(open);
          if (!open) {
            createIntent.clear();
            setCreateError(undefined);
            setIsCreateSubmitting(false);
          }
        }}
        title="Nuevo cliente"
        description="Completa los datos para registrar un cliente."
        formId="create-customer-modal-form"
        submitLabel="Guardar cliente"
        isSubmitting={isCreateSubmitting}
        errorMessage={createError}
      >
        <CreateCustomerForm
          formId="create-customer-modal-form"
          hideSubmitButton
          onSuccess={() => {
            setIsCreateOpen(false);
            createIntent.clear();
            setCreateError(undefined);
          }}
          onSubmittingChange={setIsCreateSubmitting}
          onErrorMessageChange={setCreateError}
        />
      </FormModal>

      {/* Edit modal */}
      <FormModal
        open={isEditOpen}
        onOpenChange={(open) => {
          setIsEditOpen(open);
          if (!open) {
            setEditingCustomer(null);
            setEditError(undefined);
            setEditIsSubmitting(false);
          }
        }}
        title="Editar cliente"
        description="Actualiza los datos del cliente."
        formId="page-edit-customer-form"
        submitLabel="Guardar cambios"
        isSubmitting={editIsSubmitting}
        errorMessage={editError}
        maxWidthClassName="sm:max-w-3xl"
      >
        {editingCustomer ? (
          <CreateCustomerForm
            formId="page-edit-customer-form"
            hideSubmitButton
            initialData={editingCustomer}
            onSuccess={() => {
              setIsEditOpen(false);
              setEditingCustomer(null);
              setEditError(undefined);
            }}
            onSubmittingChange={setEditIsSubmitting}
            onErrorMessageChange={setEditError}
          />
        ) : null}
      </FormModal>

      {customersQuery.isLoading ? (
        <LoadingState label="Cargando clientes..." />
      ) : null}
      {customersQuery.error ? (
        <ErrorState message={getErrorMessage(customersQuery.error)} />
      ) : null}
      {customersQuery.data ? (
        <CustomerList
          customers={customersQuery.data}
          canWrite={canWrite}
          onEdit={(c) => {
            setEditingCustomer(c);
            setIsEditOpen(true);
          }}
          onToggleActive={(c) => toggleActiveMutation.mutate(c)}
        />
      ) : null}
    </PageContainer>
  );
}
