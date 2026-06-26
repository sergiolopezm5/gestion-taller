import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  deleteCustomerRequest,
  getCustomerRequest,
} from "@/features/customers/api/customers-api";
import { EditCustomerForm } from "@/features/customers/components/edit-customer-form";
import { getCustomersRequest } from "@/features/customers/api/customers-api";
import { getVehiclesRequest } from "@/features/vehicles/api/vehicles-api";
import { CreateVehicleForm } from "@/features/vehicles/components/create-vehicle-form";
import { getWorkOrdersRequestWithSearch } from "@/features/workOrders/api/work-orders-api";
import { useAuth } from "@/features/auth/model/auth-store";
import { canWriteAdminFeatures } from "@/features/auth/lib/permissions";
import { queryKeys } from "@/shared/api/query-keys";
import { FormModal } from "@/shared/ui/form-modal";
import { PageContainer } from "@/shared/ui/page-container";
import { ErrorState, LoadingState } from "@/shared/ui/states";
import { useMobileDetailTopbar } from "@/shared/ui/app-shell/mobile-detail-topbar";

const WO_STATUS_LABELS: Record<string, string> = {
  RECEIVED: "Recibida",
  IN_PROGRESS: "En proceso",
  WAITING_PARTS: "Esp. piezas",
  PENDING_REPAIR: "Pend. reparación",
  DONE: "Completada",
  CANCELLED: "Cancelada",
};

const WO_STATUS_CLASSES: Record<string, string> = {
  RECEIVED: "bg-slate-100 text-slate-700",
  IN_PROGRESS: "bg-blue-100 text-blue-700",
  WAITING_PARTS: "bg-amber-100 text-amber-700",
  PENDING_REPAIR: "bg-orange-100 text-orange-700",
  DONE: "bg-emerald-100 text-emerald-700",
  CANCELLED: "bg-red-100 text-red-700",
};

function InfoRow({
  label,
  value,
}: {
  label: string;
  value?: string | null | React.ReactNode;
}) {
  return (
    <div className="flex gap-2 py-1.5 border-b last:border-0">
      <span className="w-36 shrink-0 text-sm text-muted-foreground">
        {label}
      </span>
      <span className="text-sm">{value || "-"}</span>
    </div>
  );
}

function Panel({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-xl border bg-card p-4 shadow-sm">
      <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
        {title}
      </h2>
      {children}
    </div>
  );
}

export function CustomerDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const canWrite = canWriteAdminFeatures(user?.role);

  const [isEditOpen, setIsEditOpen] = useState(false);
  const [editIsSubmitting, setEditIsSubmitting] = useState(false);
  const [editError, setEditError] = useState<string>();
  const [isAddVehicleOpen, setIsAddVehicleOpen] = useState(false);
  const [addVehicleSubmitting, setAddVehicleSubmitting] = useState(false);
  const [addVehicleError, setAddVehicleError] = useState<string>();

  const customerQuery = useQuery({
    queryKey: queryKeys.customerDetail(id!),
    queryFn: () => getCustomerRequest(id!),
    enabled: !!id,
  });
  useMobileDetailTopbar(customerQuery.data?.name);

  const vehiclesQuery = useQuery({
    queryKey: queryKeys.vehicles({ customerId: id }),
    queryFn: () => getVehiclesRequest({ customerId: id }),
    enabled: !!id,
  });

  const workOrdersQuery = useQuery({
    queryKey: queryKeys.workOrders(),
    queryFn: () => getWorkOrdersRequestWithSearch(),
  });

  // For the add vehicle form we need a minimal customers list
  const customersQuery = useQuery({
    queryKey: queryKeys.customers(),
    queryFn: () => getCustomersRequest(),
  });

  const toggleActiveMutation = useMutation({
    mutationFn: () => deleteCustomerRequest(id!),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: queryKeys.customerDetail(id!),
      });
      await queryClient.invalidateQueries({ queryKey: ["customers"] });
    },
  });

  if (!id) return null;

  if (customerQuery.isLoading) {
    return (
      <PageContainer>
        <LoadingState label="Cargando cliente..." />
      </PageContainer>
    );
  }

  if (customerQuery.error) {
    return (
      <PageContainer>
        <ErrorState message={customerQuery.error.message} />
      </PageContainer>
    );
  }

  const customer = customerQuery.data;
  if (!customer) return null;

  const customerWorkOrders = (workOrdersQuery.data ?? [])
    .filter((wo) => wo.customerId === id)
    .slice(0, 10);

  return (
    <PageContainer>
      <div className="space-y-5">
        {/* Header */}
        <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
          <div className="flex items-start gap-3">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => navigate("/customers")}
              className="mt-0.5 hidden shrink-0 md:inline-flex"
            >
              <ArrowLeft className="mr-1 h-4 w-4" />
              Clientes
            </Button>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="hidden text-xl font-semibold md:block">
                  {customer.name}
                </h1>
                <span className="inline-flex rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                  {customer.customerType === "COMPANY"
                    ? "Empresa"
                    : "Particular"}
                </span>
                <span
                  className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${
                    customer.isActive
                      ? "bg-emerald-100 text-emerald-700"
                      : "bg-slate-200 text-slate-600"
                  }`}
                >
                  {customer.isActive ? "Activo" : "Inactivo"}
                </span>
              </div>
              {customer.companyName ? (
                <p className="mt-0.5 text-sm text-muted-foreground">
                  {customer.companyName}
                </p>
              ) : null}
            </div>
          </div>

          {canWrite ? (
            <div className="flex shrink-0 flex-wrap gap-2">
              <Button size="sm" onClick={() => setIsEditOpen(true)}>
                Editar
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => toggleActiveMutation.mutate()}
                disabled={toggleActiveMutation.isPending}
                className={
                  customer.isActive
                    ? "text-destructive hover:text-destructive"
                    : ""
                }
              >
                {customer.isActive ? "Desactivar" : "Activar"}
              </Button>
            </div>
          ) : null}
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          {/* Identificación */}
          <Panel title="Identificación">
            <InfoRow label="NIF / CIF / NIE" value={customer.nif} />
            <InfoRow
              label="Tipo"
              value={
                customer.customerType === "COMPANY" ? "Empresa" : "Particular"
              }
            />
            {customer.companyName ? (
              <InfoRow label="Contacto" value={customer.companyName} />
            ) : null}
            <InfoRow
              label="Alta"
              value={new Date(customer.createdAt).toLocaleDateString("es-ES")}
            />
          </Panel>

          {/* Contacto */}
          <Panel title="Contacto">
            <InfoRow label="Teléfono" value={customer.phone} />
            <InfoRow label="Teléfono 2" value={customer.phone2} />
            <InfoRow label="Email" value={customer.email} />
          </Panel>

          {/* Dirección */}
          <Panel title="Dirección">
            <InfoRow label="Calle" value={customer.address} />
            <InfoRow label="Ciudad" value={customer.city} />
            <InfoRow label="Provincia" value={customer.province} />
            <InfoRow label="C.P." value={customer.postalCode} />
            <InfoRow label="País" value={customer.country} />
          </Panel>

          {customer.notes ? (
            <Panel title="Notas internas">
              <p className="text-sm whitespace-pre-wrap">{customer.notes}</p>
            </Panel>
          ) : null}
        </div>

        {/* Vehículos */}
        <Panel title="Vehículos">
          {vehiclesQuery.isLoading ? (
            <LoadingState label="Cargando vehículos..." />
          ) : vehiclesQuery.data?.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Sin vehículos registrados.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-muted-foreground">
                  <tr>
                    <th className="pb-2 pr-4">Matrícula</th>
                    <th className="pb-2 pr-4">Marca / Modelo</th>
                    <th className="pb-2 pr-4">Año</th>
                    <th className="pb-2">ITV</th>
                  </tr>
                </thead>
                <tbody>
                  {vehiclesQuery.data?.map((vehicle) => (
                    <tr key={vehicle.id} className="border-t">
                      <td className="py-1.5 pr-4 font-medium">
                        <Link
                          to={`/vehicles/${vehicle.id}`}
                          className="hover:text-primary hover:underline"
                        >
                          {vehicle.plate}
                        </Link>
                      </td>
                      <td className="py-1.5 pr-4">
                        {[vehicle.brand, vehicle.model]
                          .filter(Boolean)
                          .join(" ") || "-"}
                      </td>
                      <td className="py-1.5 pr-4 text-muted-foreground">
                        {vehicle.year ?? "-"}
                      </td>
                      <td className="py-1.5 text-muted-foreground">
                        {vehicle.itvExpiryDate
                          ? new Date(vehicle.itvExpiryDate).toLocaleDateString(
                              "es-ES",
                            )
                          : "-"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {canWrite ? (
            <div className="mt-3">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setIsAddVehicleOpen(true)}
              >
                + Añadir vehículo
              </Button>
            </div>
          ) : null}
        </Panel>

        {/* Historial OTs */}
        <Panel title="Historial de órdenes de trabajo">
          {workOrdersQuery.isLoading ? (
            <LoadingState label="Cargando OTs..." />
          ) : customerWorkOrders.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Sin órdenes de trabajo.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-muted-foreground">
                  <tr>
                    <th className="pb-2 pr-4">Nº OT</th>
                    <th className="pb-2 pr-4">Estado</th>
                    <th className="pb-2 pr-4">Vehículo</th>
                    <th className="pb-2">Fecha</th>
                  </tr>
                </thead>
                <tbody>
                  {customerWorkOrders.map((wo) => (
                    <tr key={wo.id} className="border-t">
                      <td className="py-1.5 pr-4 font-medium">
                        <Link
                          to={`/work-orders/${wo.id}`}
                          className="hover:text-primary hover:underline"
                        >
                          {wo.internalNumber}
                        </Link>
                      </td>
                      <td className="py-1.5 pr-4">
                        <span
                          className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${WO_STATUS_CLASSES[wo.status] ?? ""}`}
                        >
                          {WO_STATUS_LABELS[wo.status] ?? wo.status}
                        </span>
                      </td>
                      <td className="py-1.5 pr-4 text-muted-foreground">
                        {wo.vehicle?.plate ?? "-"}
                      </td>
                      <td className="py-1.5 text-muted-foreground">
                        {new Date(wo.createdAt).toLocaleDateString("es-ES")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      </div>

      {/* Modal editar */}
      <FormModal
        open={isEditOpen}
        onOpenChange={(open) => {
          setIsEditOpen(open);
          if (!open) setEditError(undefined);
        }}
        title="Editar cliente"
        formId="edit-customer-modal-form"
        submitLabel="Guardar cambios"
        isSubmitting={editIsSubmitting}
        errorMessage={editError}
      >
        <EditCustomerForm
          customer={customer}
          formId="edit-customer-modal-form"
          hideSubmitButton
          onSuccess={() => {
            setIsEditOpen(false);
            setEditError(undefined);
          }}
          onSubmittingChange={setEditIsSubmitting}
          onErrorMessageChange={setEditError}
        />
      </FormModal>

      {/* Modal añadir vehículo */}
      <FormModal
        open={isAddVehicleOpen}
        onOpenChange={(open) => {
          setIsAddVehicleOpen(open);
          if (!open) setAddVehicleError(undefined);
        }}
        title="Añadir vehículo"
        formId="add-vehicle-customer-form"
        submitLabel="Guardar vehículo"
        isSubmitting={addVehicleSubmitting}
        errorMessage={addVehicleError}
      >
        <CreateVehicleForm
          customers={customersQuery.data ?? []}
          formId="add-vehicle-customer-form"
          hideSubmitButton
          initialCustomerId={id}
          lockCustomer
          onSuccess={() => {
            setIsAddVehicleOpen(false);
            setAddVehicleError(undefined);
            queryClient.invalidateQueries({
              queryKey: queryKeys.vehicles({ customerId: id }),
            });
          }}
          onSubmittingChange={setAddVehicleSubmitting}
          onErrorMessageChange={setAddVehicleError}
        />
      </FormModal>
    </PageContainer>
  );
}
