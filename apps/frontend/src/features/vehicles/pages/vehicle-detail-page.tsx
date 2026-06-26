import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  deleteVehicleRequest,
  getVehicleRequest,
} from "@/features/vehicles/api/vehicles-api";
import { EditVehicleForm } from "@/features/vehicles/components/edit-vehicle-form";
import { getWorkOrdersRequestWithSearch } from "@/features/workOrders/api/work-orders-api";
import { useAuth } from "@/features/auth/model/auth-store";
import { canWriteAdminFeatures } from "@/features/auth/lib/permissions";
import { queryKeys } from "@/shared/api/query-keys";
import { FormModal } from "@/shared/ui/form-modal";
import { PageContainer } from "@/shared/ui/page-container";
import { ErrorState, LoadingState } from "@/shared/ui/states";
import { useMobileDetailTopbar } from "@/shared/ui/app-shell/mobile-detail-topbar";

const FUEL_LABELS: Record<string, string> = {
  GASOLINE: "Gasolina",
  DIESEL: "Diésel",
  ELECTRIC: "Eléctrico",
  HYBRID: "Híbrido",
  LPG: "GLP / Gas",
  OTHER: "Otro",
};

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

function ExpiryBadge({
  date,
  label,
}: {
  date: string | null | undefined;
  label: string;
}) {
  if (!date) return <InfoRow label={label} value="-" />;

  const expiry = new Date(date);
  const now = new Date();
  const diffDays = Math.ceil(
    (expiry.getTime() - now.getTime()) / (1000 * 60 * 60 * 24),
  );
  const formatted = expiry.toLocaleDateString("es-ES", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });

  let badge = null;
  if (diffDays < 0) {
    badge = (
      <span className="ml-2 inline-flex rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-700">
        Vencida
      </span>
    );
  } else if (diffDays <= 30) {
    badge = (
      <span className="ml-2 inline-flex rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-700">
        Vence en {diffDays}d
      </span>
    );
  }

  return (
    <InfoRow
      label={label}
      value={
        <span className="flex items-center">
          {formatted}
          {badge}
        </span>
      }
    />
  );
}

export function VehicleDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const canWrite = canWriteAdminFeatures(user?.role);

  const [isEditOpen, setIsEditOpen] = useState(false);
  const [editIsSubmitting, setEditIsSubmitting] = useState(false);
  const [editError, setEditError] = useState<string>();
  const [deleteError, setDeleteError] = useState<string>();

  const vehicleQuery = useQuery({
    queryKey: queryKeys.vehicleDetail(id!),
    queryFn: () => getVehicleRequest(id!),
    enabled: !!id,
  });
  useMobileDetailTopbar(vehicleQuery.data?.plate);

  const workOrdersQuery = useQuery({
    queryKey: queryKeys.workOrders(),
    queryFn: () => getWorkOrdersRequestWithSearch(),
  });

  const deleteMutation = useMutation({
    mutationFn: () => deleteVehicleRequest(id!),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["vehicles"] });
      navigate("/vehicles");
    },
    onError: (err: Error) => {
      setDeleteError(err.message);
    },
  });

  if (!id) return null;

  if (vehicleQuery.isLoading) {
    return (
      <PageContainer>
        <LoadingState label="Cargando vehículo..." />
      </PageContainer>
    );
  }

  if (vehicleQuery.error) {
    return (
      <PageContainer>
        <ErrorState message={vehicleQuery.error.message} />
      </PageContainer>
    );
  }

  const vehicle = vehicleQuery.data;
  if (!vehicle) return null;

  const vehicleWorkOrders = (workOrdersQuery.data ?? [])
    .filter((wo) => wo.vehicleId === id)
    .slice(0, 10);

  const titleParts = [
    vehicle.brand,
    vehicle.model,
    vehicle.year ? `(${vehicle.year})` : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <PageContainer>
      <div className="space-y-5">
        {/* Header */}
        <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
          <div className="flex items-start gap-3">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => navigate("/vehicles")}
              className="mt-0.5 hidden shrink-0 md:inline-flex"
            >
              <ArrowLeft className="mr-1 h-4 w-4" />
              Vehículos
            </Button>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="hidden text-xl font-semibold font-mono md:block">
                  {vehicle.plate}
                </h1>
              </div>
              {titleParts ? (
                <p className="mt-0.5 text-sm text-muted-foreground">
                  {titleParts}
                </p>
              ) : null}
            </div>
          </div>

          {canWrite ? (
            <div className="flex shrink-0 flex-col items-end gap-1">
              <div className="flex flex-wrap gap-2">
                <Button size="sm" onClick={() => setIsEditOpen(true)}>
                  Editar
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setDeleteError(undefined);
                    deleteMutation.mutate();
                  }}
                  disabled={deleteMutation.isPending}
                  className="text-destructive hover:text-destructive"
                >
                  Eliminar
                </Button>
              </div>
              {deleteError ? (
                <p className="text-xs text-destructive">{deleteError}</p>
              ) : null}
            </div>
          ) : null}
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          {/* Propietario */}
          <Panel title="Propietario">
            {vehicle.customer ? (
              <>
                <InfoRow
                  label="Nombre"
                  value={
                    <Link
                      to={`/customers/${vehicle.customer.id}`}
                      className="hover:text-primary hover:underline"
                    >
                      {vehicle.customer.name}
                    </Link>
                  }
                />
                <InfoRow label="Teléfono" value={vehicle.customer.phone} />
                <InfoRow label="NIF / CIF" value={vehicle.customer.nif} />
              </>
            ) : (
              <p className="text-sm text-muted-foreground">
                Sin propietario asignado.
              </p>
            )}
          </Panel>

          {/* Datos del vehículo */}
          <Panel title="Datos del vehículo">
            <InfoRow label="Matrícula" value={vehicle.plate} />
            <InfoRow label="Marca" value={vehicle.brand} />
            <InfoRow label="Modelo" value={vehicle.model} />
            <InfoRow
              label="Año"
              value={vehicle.year ? String(vehicle.year) : null}
            />
            <InfoRow label="Color" value={vehicle.color} />
            <InfoRow label="Bastidor (VIN)" value={vehicle.vin} />
            <InfoRow
              label="Combustible"
              value={vehicle.fuelType ? FUEL_LABELS[vehicle.fuelType] : null}
            />
            <InfoRow
              label="Cilindrada"
              value={vehicle.engineCc ? `${vehicle.engineCc} cc` : null}
            />
            <InfoRow label="Tipo/Clave motor" value={vehicle.engineType} />
            <InfoRow
              label="Km actuales"
              value={
                vehicle.currentKm != null
                  ? vehicle.currentKm.toLocaleString("es-ES") + " km"
                  : null
              }
            />
          </Panel>

          {/* Documentación */}
          <Panel title="Documentación">
            <ExpiryBadge date={vehicle.itvExpiryDate} label="ITV" />
            <ExpiryBadge date={vehicle.insuranceExpiryDate} label="Seguro" />
          </Panel>

          {vehicle.notes ? (
            <Panel title="Notas internas">
              <p className="text-sm whitespace-pre-wrap">{vehicle.notes}</p>
            </Panel>
          ) : null}
        </div>

        {/* Historial OTs */}
        <Panel title="Historial de órdenes de trabajo">
          {workOrdersQuery.isLoading ? (
            <LoadingState label="Cargando OTs..." />
          ) : vehicleWorkOrders.length === 0 ? (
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
                    <th className="pb-2 pr-4">Cliente</th>
                    <th className="pb-2">Fecha</th>
                  </tr>
                </thead>
                <tbody>
                  {vehicleWorkOrders.map((wo) => (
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
                        {wo.customer?.name ?? "-"}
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
        title="Editar vehículo"
        formId="edit-vehicle-modal-form"
        submitLabel="Guardar cambios"
        isSubmitting={editIsSubmitting}
        errorMessage={editError}
      >
        <EditVehicleForm
          vehicle={vehicle}
          formId="edit-vehicle-modal-form"
          hideSubmitButton
          onSuccess={() => {
            setIsEditOpen(false);
            setEditError(undefined);
          }}
          onSubmittingChange={setEditIsSubmitting}
          onErrorMessageChange={setEditError}
        />
      </FormModal>
    </PageContainer>
  );
}
