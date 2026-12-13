import { useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useAuth } from "@/features/auth/model/auth-store";
import { canWriteAdminFeatures } from "@/features/auth/lib/permissions";
import { getInventorySettingsRequest } from "@/features/inventory/api/inventory-api";
import { ApplyServiceTemplateDialog } from "@/features/serviceTemplates/components/apply-service-template-dialog";
import {
  createWorkOrderServiceRequest,
  deleteWorkOrderServiceRequest,
  getWorkOrderLaborsRequest,
  getWorkOrderServicesRequest,
  reorderWorkOrderServicesRequest,
  type MoveLinesTo,
} from "@/features/workOrderServices/api/work-order-services-api";
import { DeleteServiceDialog } from "@/features/workOrderServices/components/delete-service-dialog";
import { ReorderServicesDialog } from "@/features/workOrderServices/components/reorder-services-dialog";
import { GeneralSection } from "@/features/workOrderServices/components/general-section";
import { GENERAL_LABEL, getServiceDisplayName, type MoveTarget } from "@/features/workOrderServices/lib/service-labels";
import { ServiceCard } from "@/features/workOrderServices/components/service-card";
import { ServiceListToolbar } from "@/features/workOrderServices/components/service-list-toolbar";
import { invalidateWorkLines } from "@/features/workOrderServices/hooks/use-work-lines";
import type {
  WorkOrderService,
  WorkOrderServiceLabor,
} from "@/features/workOrderServices/model/types";
import { getWorkOrderPartsRequest } from "@/features/workOrderParts/api/work-order-parts-api";
import type { WorkOrderPart } from "@/features/workOrderParts/model/types";
import { WorkOrderTotalsBar } from "@/features/workOrders/components/work-order-pricing-summary";
import { useWorkOrderReadOnly } from "@/features/workOrders/model/work-order-read-only-context";
import { queryClient } from "@/shared/api/query-client";
import { queryKeys } from "@/shared/api/query-keys";
import { EmptyState, ErrorState, LoadingState } from "@/shared/ui/states";
import { getErrorMessage } from "@/shared/api/http-client";

type Props = {
  workOrderId: string;
  onOpenServicePanel: (service?: WorkOrderService | null) => void;
  /** `serviceId` `null` = General de la OT. */
  onOpenLaborPanel: (
    serviceId: string | null,
    labor?: WorkOrderServiceLabor | null,
  ) => void;
  onOpenPartPanel: (params: {
    part?: WorkOrderPart | null;
    serviceId?: string | null;
    laborId?: string | null;
  }) => void;
};

const byPosition = (a: WorkOrderService, b: WorkOrderService) =>
  (a.position ?? 0) - (b.position ?? 0) || a.createdAt.localeCompare(b.createdAt);

/**
 * Pestaña «Trabajo»: con un servicio, vista plana; con dos o más, tarjetas por servicio (el principal
 * primero) y «General de la OT». M.O. y material salen de las consultas por OT (una sola fuente).
 */
export function WorkTab({
  workOrderId,
  onOpenServicePanel,
  onOpenLaborPanel,
  onOpenPartPanel,
}: Props) {
  const { user } = useAuth();
  const readOnly = useWorkOrderReadOnly();
  const [search, setSearch] = useState("");
  const [newlyCreatedServiceId, setNewlyCreatedServiceId] = useState<string | null>(null);
  const [isTemplatePickerOpen, setIsTemplatePickerOpen] = useState(false);
  const [isReorderOpen, setIsReorderOpen] = useState(false);
  const [serviceToDelete, setServiceToDelete] = useState<WorkOrderService | null>(null);
  const enabled = Boolean(workOrderId);

  const servicesQuery = useQuery({
    queryKey: queryKeys.workOrderServices(workOrderId),
    queryFn: () => getWorkOrderServicesRequest(workOrderId),
    enabled,
  });
  const laborsQuery = useQuery({
    queryKey: queryKeys.workOrderLabors(workOrderId),
    queryFn: () => getWorkOrderLaborsRequest(workOrderId),
    enabled,
  });
  const partsQuery = useQuery({
    queryKey: queryKeys.workOrderParts(workOrderId),
    queryFn: () => getWorkOrderPartsRequest(workOrderId),
    enabled,
  });
  const inventorySettingsQuery = useQuery({
    queryKey: queryKeys.inventorySettings,
    queryFn: getInventorySettingsRequest,
  });

  // Nulo = el taller no ha configurado el impuesto por defecto («Falta impuesto»). Mientras carga, 0.
  const taxPercent = inventorySettingsQuery.isSuccess
    ? (inventorySettingsQuery.data?.defaultTaxPercent ?? null)
    : 0;

  const createServiceMutation = useMutation({
    mutationFn: () => createWorkOrderServiceRequest(workOrderId, { name: "Nuevo servicio" }),
    onSuccess: async (service) => {
      setNewlyCreatedServiceId(service.id);
      await queryClient.invalidateQueries({
        queryKey: queryKeys.workOrderServices(workOrderId),
      });
    },
  });

  const deleteServiceMutation = useMutation({
    mutationFn: ({ serviceId, moveLinesTo }: { serviceId: string; moveLinesTo: MoveLinesTo }) =>
      deleteWorkOrderServiceRequest(workOrderId, serviceId, moveLinesTo),
    onSuccess: async () => {
      setServiceToDelete(null);
      await Promise.all([
        invalidateWorkLines(workOrderId),
        queryClient.invalidateQueries({ queryKey: queryKeys.timeEntriesAll }),
        queryClient.invalidateQueries({ queryKey: queryKeys.workOrderTimeEntries(workOrderId) }),
      ]);
    },
  });

  const reorderServicesMutation = useMutation({
    mutationFn: (orderedIds: string[]) =>
      reorderWorkOrderServicesRequest(workOrderId, { orderedIds }),
    onMutate: async (orderedIds) => {
      const key = queryKeys.workOrderServices(workOrderId);
      const previous = queryClient.getQueryData<WorkOrderService[]>(key);
      queryClient.setQueryData<WorkOrderService[]>(key, (current = []) => {
        const byId = new Map(current.map((item) => [item.id, item]));
        return orderedIds
          .map((id, index) => {
            const value = byId.get(id);
            return value ? { ...value, position: index } : null;
          })
          .filter((value): value is WorkOrderService => Boolean(value));
      });
      return { key, previous };
    },
    onError: (_error, _vars, context) => {
      if (context?.previous) queryClient.setQueryData(context.key, context.previous);
    },
    onSettled: async () => {
      await queryClient.invalidateQueries({
        queryKey: queryKeys.workOrderServices(workOrderId),
      });
    },
  });

  const services = useMemo(
    () => (servicesQuery.data ?? []).slice().sort(byPosition),
    [servicesQuery.data],
  );
  const labors = useMemo(() => laborsQuery.data ?? [], [laborsQuery.data]);
  const parts = useMemo(() => partsQuery.data ?? [], [partsQuery.data]);

  // El principal siempre va primero; el servicio recién creado, justo detrás.
  const orderedServices = useMemo(() => {
    const principal = services.filter((service) => service.isDefault);
    const others = services.filter((service) => !service.isDefault);
    const created = others.filter((service) => service.id === newlyCreatedServiceId);
    const rest = others.filter((service) => service.id !== newlyCreatedServiceId);
    return [...principal, ...created, ...rest];
  }, [services, newlyCreatedServiceId]);

  const visibleServices = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return orderedServices;
    return orderedServices.filter((service) =>
      [getServiceDisplayName(service), service.description ?? "", service.tags.join(" ")]
        .join(" ")
        .toLowerCase()
        .includes(q),
    );
  }, [orderedServices, search]);

  const moveTargets = useMemo<MoveTarget[]>(
    () => [
      ...orderedServices.map((service) => ({
        id: service.id,
        label: getServiceDisplayName(service),
      })),
      { id: null, label: GENERAL_LABEL },
    ],
    [orderedServices],
  );

  const isLoading = servicesQuery.isLoading || laborsQuery.isLoading || partsQuery.isLoading;
  const combinedError =
    servicesQuery.error ??
    laborsQuery.error ??
    partsQuery.error ??
    createServiceMutation.error ??
    reorderServicesMutation.error;
  const canUseTemplates = canWriteAdminFeatures(user?.role);
  const isGrouped = services.length >= 2;

  const linesOf = (serviceId: string | null) => ({
    labors: labors.filter((labor) => (labor.serviceId ?? null) === serviceId),
    parts: parts.filter((part) => (part.serviceId ?? null) === serviceId),
  });

  const principal = visibleServices.find((service) => service.isDefault);
  const others = visibleServices.filter((service) => !service.isDefault);
  const general = linesOf(null);

  const renderServiceCard = (service: WorkOrderService) => {
    const lines = linesOf(service.id);
    return (
      <ServiceCard
        key={service.id}
        workOrderId={workOrderId}
        service={service}
        labors={lines.labors}
        parts={lines.parts}
        taxPercent={taxPercent}
        moveTargets={moveTargets}
        single={!isGrouped}
        canReorder={services.length >= 3}
        onReorderServices={() => setIsReorderOpen(true)}
        autofocusTitle={service.id === newlyCreatedServiceId}
        onEditService={(next) => onOpenServicePanel(next)}
        onDeleteService={setServiceToDelete}
        onEditLabor={(next, labor) => onOpenLaborPanel(next.id, labor)}
        onEditPart={(next, part) => onOpenPartPanel({ part, serviceId: next.id })}
      />
    );
  };

  return (
    <section className="space-y-3">
      <ServiceListToolbar
        search={search}
        onSearchChange={setSearch}
        onCreateEmpty={() => createServiceMutation.mutate()}
        onOpenTemplatePicker={() => setIsTemplatePickerOpen(true)}
        canUseTemplates={canUseTemplates}
        showSearch={isGrouped}
        footer={
          servicesQuery.data && services.length > 0 ? (
            <WorkOrderTotalsBar labors={labors} parts={parts} taxPercent={taxPercent} />
          ) : null
        }
      />

      {combinedError ? <ErrorState message={getErrorMessage(combinedError)} /> : null}
      {isLoading ? <LoadingState label="Cargando trabajo..." /> : null}

      {servicesQuery.data && services.length === 0 ? (
        <EmptyState
          title="Sin servicios todavía"
          subtitle={
            readOnly
              ? "Esta orden de trabajo está facturada y no admite cambios."
              : "Crea el primer servicio de esta orden de trabajo."
          }
        />
      ) : null}

      {servicesQuery.data && services.length === 1 ? renderServiceCard(services[0]) : null}

      {isGrouped ? (
        <div className="space-y-3">
          {visibleServices.length === 0 ? (
            <EmptyState title="Sin resultados" subtitle="Prueba con otro texto." />
          ) : null}
          {principal ? renderServiceCard(principal) : null}
          {others.map((service) => renderServiceCard(service))}
          <GeneralSection
            workOrderId={workOrderId}
            labors={general.labors}
            parts={general.parts}
            taxPercent={taxPercent}
            moveTargets={moveTargets}
            onEditLabor={(labor) => onOpenLaborPanel(null, labor)}
            onEditPart={(part) => onOpenPartPanel({ part, serviceId: null })}
          />
        </div>
      ) : null}

      <ApplyServiceTemplateDialog
        open={isTemplatePickerOpen}
        onOpenChange={setIsTemplatePickerOpen}
        workOrderId={workOrderId}
      />
      <ReorderServicesDialog
        open={isReorderOpen}
        services={orderedServices}
        isSubmitting={reorderServicesMutation.isPending}
        errorMessage={reorderServicesMutation.error ? getErrorMessage(reorderServicesMutation.error) : undefined}
        onClose={() => setIsReorderOpen(false)}
        onSave={(orderedIds) =>
          reorderServicesMutation.mutate(orderedIds, {
            onSuccess: () => setIsReorderOpen(false),
          })
        }
      />
      <DeleteServiceDialog
        service={serviceToDelete}
        serviceCount={services.length}
        isSubmitting={deleteServiceMutation.isPending}
        errorMessage={deleteServiceMutation.error ? getErrorMessage(deleteServiceMutation.error) : undefined}
        onClose={() => setServiceToDelete(null)}
        onConfirm={(service, moveLinesTo) =>
          deleteServiceMutation.mutate({ serviceId: service.id, moveLinesTo })
        }
      />
    </section>
  );
}
