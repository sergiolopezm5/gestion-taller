import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { getCustomersRequest } from "@/features/customers/api/customers-api";
import type { Customer } from "@/features/customers/model/types";
import { useAuth } from "@/features/auth/model/auth-store";
import { canWriteAdminFeatures } from "@/features/auth/lib/permissions";
import { queryKeys } from "@/shared/api/query-keys";
import {
  deleteVehicleRequest,
  getVehiclesRequest,
} from "@/features/vehicles/api/vehicles-api";
import { CreateVehicleForm } from "@/features/vehicles/components/create-vehicle-form";
import { VehicleList } from "@/features/vehicles/components/vehicle-list";
import type { Vehicle } from "@/features/vehicles/model/types";
import { FormModal } from "@/shared/ui/form-modal";
import { PageContainer } from "@/shared/ui/page-container";
import { ErrorState, LoadingState } from "@/shared/ui/states";

export function VehiclesPage() {
  const { user } = useAuth();
  const canWrite = canWriteAdminFeatures(user?.role);
  const queryClient = useQueryClient();

  const [filterCustomerId, setFilterCustomerId] = useState("");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");

  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isCreateSubmitting, setIsCreateSubmitting] = useState(false);
  const [createError, setCreateError] = useState<string>();

  const [editingVehicle, setEditingVehicle] = useState<Vehicle | null>(null);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [editIsSubmitting, setEditIsSubmitting] = useState(false);
  const [editError, setEditError] = useState<string>();

  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(timerRef.current);
  }, [search]);

  const customersQuery = useQuery({
    queryKey: queryKeys.customers(),
    queryFn: () => getCustomersRequest(),
  });

  const vehiclesQuery = useQuery({
    queryKey: queryKeys.vehicles({
      customerId: filterCustomerId || undefined,
      search: debouncedSearch || undefined,
    }),
    queryFn: () =>
      getVehiclesRequest({
        customerId: filterCustomerId || undefined,
        search: debouncedSearch || undefined,
      }),
  });

  const deleteMutation = useMutation({
    mutationFn: deleteVehicleRequest,
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: queryKeys.vehicles() }),
  });

  const customers: Customer[] = customersQuery.data ?? [];

  return (
    <PageContainer className="space-y-4">
      <header className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <h1 className="text-2xl font-semibold">Vehículos</h1>

        <div className="flex flex-col gap-2 md:flex-row md:items-center">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar matrícula, marca, bastidor..."
            className="rounded-md border bg-background px-3 py-2 text-sm md:w-64"
          />

          <select
            value={filterCustomerId}
            onChange={(e) => setFilterCustomerId(e.target.value)}
            className="rounded-md border bg-background px-3 py-2 text-sm md:w-56"
          >
            <option value="">Todos los clientes</option>
            {customers.map((customer) => (
              <option key={customer.id} value={customer.id}>
                {customer.name}
              </option>
            ))}
          </select>

          {canWrite ? (
            <Button
              onClick={() => setIsCreateOpen(true)}
              disabled={customers.length === 0}
            >
              Nuevo vehículo
            </Button>
          ) : null}
        </div>
      </header>

      {/* Create modal */}
      <FormModal
        open={isCreateOpen}
        onOpenChange={(open) => {
          setIsCreateOpen(open);
          if (!open) {
            setCreateError(undefined);
            setIsCreateSubmitting(false);
          }
        }}
        title="Nuevo vehículo"
        description="Asocia el vehículo a un cliente y completa sus datos."
        formId="create-vehicle-modal-form"
        submitLabel="Guardar vehículo"
        isSubmitting={isCreateSubmitting}
        submitDisabled={customers.length === 0}
        errorMessage={createError}
      >
        <CreateVehicleForm
          customers={customers}
          formId="create-vehicle-modal-form"
          hideSubmitButton
          onSuccess={() => {
            setIsCreateOpen(false);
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
            setEditingVehicle(null);
            setEditError(undefined);
            setEditIsSubmitting(false);
          }
        }}
        title="Editar vehículo"
        description="Actualiza los datos del vehículo."
        formId="page-edit-vehicle-form"
        submitLabel="Guardar cambios"
        isSubmitting={editIsSubmitting}
        errorMessage={editError}
        maxWidthClassName="sm:max-w-3xl"
      >
        {editingVehicle ? (
          <CreateVehicleForm
            customers={[]}
            formId="page-edit-vehicle-form"
            hideSubmitButton
            initialData={editingVehicle}
            onSuccess={() => {
              setIsEditOpen(false);
              setEditingVehicle(null);
              setEditError(undefined);
            }}
            onSubmittingChange={setEditIsSubmitting}
            onErrorMessageChange={setEditError}
          />
        ) : null}
      </FormModal>

      {customersQuery.isLoading || vehiclesQuery.isLoading ? (
        <LoadingState label="Cargando vehículos..." />
      ) : null}
      {customersQuery.error ? (
        <ErrorState message={customersQuery.error.message} />
      ) : null}
      {vehiclesQuery.error ? (
        <ErrorState message={vehiclesQuery.error.message} />
      ) : null}
      {vehiclesQuery.data ? (
        <VehicleList
          vehicles={vehiclesQuery.data}
          canWrite={canWrite}
          onEdit={(v) => {
            setEditingVehicle(v);
            setIsEditOpen(true);
          }}
          onDelete={(v) => {
            if (
              window.confirm(
                `¿Eliminar el vehículo ${v.plate}? Esta acción no se puede deshacer.`,
              )
            ) {
              deleteMutation.mutate(v.id);
            }
          }}
        />
      ) : null}
    </PageContainer>
  );
}
