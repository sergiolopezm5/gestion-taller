import { useMemo, useState, type HTMLAttributes, type ReactNode } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  DndContext,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { Button } from "@/components/ui/button";
import {
  createWorkOrderServiceRequest,
  deleteWorkOrderServiceRequest,
  getWorkOrderServicesRequest,
  reorderWorkOrderServicesRequest,
} from "@/features/workOrderServices/api/work-order-services-api";
import { useAuth } from "@/features/auth/model/auth-store";
import { canWriteAdminFeatures } from "@/features/auth/lib/permissions";
import { ApplyServiceTemplateDialog } from "@/features/serviceTemplates/components/apply-service-template-dialog";
import { ServiceCard } from "@/features/workOrderServices/components/service-card";
import { ServiceListToolbar } from "@/features/workOrderServices/components/service-list-toolbar";
import type {
  WorkOrderService,
  WorkOrderServiceLabor,
} from "@/features/workOrderServices/model/types";
import { getWorkOrderPartsRequest } from "@/features/workOrderParts/api/work-order-parts-api";
import type { WorkOrderPart } from "@/features/workOrderParts/model/types";
import { queryClient } from "@/shared/api/query-client";
import { queryKeys } from "@/shared/api/query-keys";
import { EmptyState, ErrorState, LoadingState } from "@/shared/ui/states";
import { useAppAlert } from "@/shared/ui/use-app-alert";
import { cn } from "@/lib/utils";
import { getInventorySettingsRequest } from "@/features/inventory/api/inventory-api";
import { useWorkOrderReadOnly } from "@/features/workOrders/model/work-order-read-only-context";

function SortableServiceCard({
  service,
  children,
}: {
  service: WorkOrderService;
  children: (args: {
    dragHandleProps: HTMLAttributes<HTMLButtonElement>;
    isDragging: boolean;
  }) => ReactNode;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: service.id,
  });

  return (
    <div
      ref={setNodeRef}
      style={{
        transform: transform
          ? `translate3d(${Math.round(transform.x)}px, ${Math.round(transform.y)}px, 0)`
          : undefined,
        transition,
      }}
      className={cn(isDragging && "z-10")}
    >
      {children({
        dragHandleProps: { ...attributes, ...listeners },
        isDragging,
      })}
    </div>
  );
}

type Props = {
  workOrderId: string;
  onOpenServicePanel: (service?: WorkOrderService | null) => void;
  onOpenLaborPanel: (
    serviceId: string,
    labor?: WorkOrderServiceLabor | null,
  ) => void;
  onOpenPartPanel: (params: {
    part?: WorkOrderPart | null;
    serviceId?: string | null;
    laborId?: string | null;
  }) => void;
};

export function ServicesTab({
  workOrderId,
  onOpenServicePanel,
  onOpenLaborPanel,
  onOpenPartPanel,
}: Props) {
  const { user } = useAuth();
  const readOnly = useWorkOrderReadOnly();
  const { confirm } = useAppAlert();
  const [search, setSearch] = useState("");
  const [newlyCreatedServiceId, setNewlyCreatedServiceId] = useState<
    string | null
  >(null);
  const [isTemplatePickerOpen, setIsTemplatePickerOpen] = useState(false);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
  );

  const servicesQuery = useQuery({
    queryKey: queryKeys.workOrderServices(workOrderId),
    queryFn: () => getWorkOrderServicesRequest(workOrderId),
    enabled: Boolean(workOrderId),
  });
  const partsQuery = useQuery({
    queryKey: queryKeys.workOrderParts(workOrderId),
    queryFn: () => getWorkOrderPartsRequest(workOrderId),
    enabled: Boolean(workOrderId),
  });
  const inventorySettingsQuery = useQuery({
    queryKey: queryKeys.inventorySettings,
    queryFn: getInventorySettingsRequest,
  });

  const createDefaultServiceMutation = useMutation({
    mutationFn: () =>
      createWorkOrderServiceRequest(workOrderId, {
        name: "Nuevo servicio",
      }),
    onSuccess: async (service) => {
      setNewlyCreatedServiceId(service.id);
      await queryClient.invalidateQueries({
        queryKey: queryKeys.workOrderServices(workOrderId),
      });
      onOpenServicePanel(service);
    },
  });

  const deleteServiceMutation = useMutation({
    mutationFn: (serviceId: string) =>
      deleteWorkOrderServiceRequest(workOrderId, serviceId),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: queryKeys.workOrderServices(workOrderId),
        }),
        queryClient.invalidateQueries({
          queryKey: queryKeys.workOrderParts(workOrderId),
        }),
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
            if (!value) return null;
            return { ...value, position: index };
          })
          .filter((value): value is WorkOrderService => Boolean(value));
      });
      return { key, previous };
    },
    onError: (_error, _vars, context) => {
      if (context?.previous)
        queryClient.setQueryData(context.key, context.previous);
    },
    onSettled: async () => {
      await queryClient.invalidateQueries({
        queryKey: queryKeys.workOrderServices(workOrderId),
      });
    },
  });

  const filteredServices = useMemo(() => {
    const list = servicesQuery.data ?? [];
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter((service) => {
      const text = [
        service.name,
        service.description ?? "",
        service.tags.join(" "),
      ]
        .join(" ")
        .toLowerCase();
      return text.includes(q);
    });
  }, [servicesQuery.data, search]);

  const sortedServices = useMemo(
    () =>
      filteredServices
        .slice()
        .sort(
          (a, b) =>
            (a.position ?? 0) - (b.position ?? 0) ||
            a.createdAt.localeCompare(b.createdAt),
        ),
    [filteredServices],
  );

  const orderedServices = useMemo(() => {
    if (!newlyCreatedServiceId) return sortedServices;
    const highlighted = sortedServices.find(
      (service) => service.id === newlyCreatedServiceId,
    );
    if (!highlighted) return sortedServices;
    return [
      highlighted,
      ...sortedServices.filter(
        (service) => service.id !== newlyCreatedServiceId,
      ),
    ];
  }, [newlyCreatedServiceId, sortedServices]);

  const parts = partsQuery.data ?? [];
  const combinedError =
    servicesQuery.error ??
    partsQuery.error ??
    createDefaultServiceMutation.error ??
    deleteServiceMutation.error ??
    reorderServicesMutation.error;

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    const serviceIds = orderedServices.map((service) => service.id);
    const from = serviceIds.findIndex((id) => id === active.id);
    const to = serviceIds.findIndex((id) => id === over.id);
    if (from < 0 || to < 0) return;

    const next = [...serviceIds];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    setNewlyCreatedServiceId(null);
    reorderServicesMutation.mutate(next);
  };

  const canReorderServices = !readOnly && search.trim().length === 0;

  const renderServiceCard = (
    service: WorkOrderService,
    idx: number,
    options?: {
      dragHandleProps?: HTMLAttributes<HTMLButtonElement>;
      isDragging?: boolean;
    },
  ) => (
    <ServiceCard
      workOrderId={workOrderId}
      service={service}
      parts={parts}
      defaultExpanded={service.id === newlyCreatedServiceId || idx === 0}
      autofocusTitle={service.id === newlyCreatedServiceId}
      dragHandleProps={options?.dragHandleProps}
      isDragging={options?.isDragging}
      onEditService={(next) => onOpenServicePanel(next)}
      onDeleteService={async (next) => {
        const shouldDelete = await confirm({
          tone: "danger",
          title: "Eliminar servicio",
          description: `¿Eliminar servicio "${next.name}"?`,
          confirmAction: { label: "Eliminar", variant: "destructive" },
        });
        if (!shouldDelete) return;
        deleteServiceMutation.mutate(next.id);
      }}
      onEditLabor={(nextService, labor) =>
        onOpenLaborPanel(nextService.id, labor)
      }
      onEditPart={(part) => onOpenPartPanel({ part })}
      onCreatePart={(serviceId) => onOpenPartPanel({ serviceId })}
      taxPercent={inventorySettingsQuery.data?.defaultTaxPercent ?? 0}
    />
  );

  return (
    <section className="space-y-4">
      <ServiceListToolbar
        search={search}
        onSearchChange={setSearch}
        onCreateEmpty={() => createDefaultServiceMutation.mutate()}
        onOpenTemplatePicker={() => setIsTemplatePickerOpen(true)}
        canUseTemplates={canWriteAdminFeatures(user?.role)}
      />

      {combinedError ? <ErrorState message={combinedError.message} /> : null}
      {servicesQuery.isLoading || partsQuery.isLoading ? (
        <LoadingState label="Cargando servicios..." />
      ) : null}

      {servicesQuery.data && filteredServices.length === 0 ? (
        <EmptyState
          title={search ? "Sin resultados" : "Sin servicios todavía"}
          subtitle={
            search
              ? "Prueba con otro texto."
              : readOnly
                ? "Esta orden de trabajo está facturada y no admite cambios."
                : "Crea el primer servicio de esta orden de trabajo."
          }
        />
      ) : null}

      {canReorderServices ? (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragEnd={handleDragEnd}
        >
          <SortableContext
            items={orderedServices.map((service) => service.id)}
            strategy={verticalListSortingStrategy}
          >
            <div className="space-y-4">
              {orderedServices.map((service, idx) => (
                <SortableServiceCard key={service.id} service={service}>
                  {({ dragHandleProps, isDragging }) =>
                    renderServiceCard(service, idx, {
                      dragHandleProps,
                      isDragging,
                    })
                  }
                </SortableServiceCard>
              ))}
            </div>
          </SortableContext>
        </DndContext>
      ) : (
        <div className="space-y-4">
          {orderedServices.map((service, idx) => (
            <div key={service.id}>{renderServiceCard(service, idx)}</div>
          ))}
        </div>
      )}

      {createDefaultServiceMutation.isPending ? (
        <div className="flex justify-end">
          <Button disabled variant="outline">
            Creando servicio...
          </Button>
        </div>
      ) : null}

      <ApplyServiceTemplateDialog
        open={isTemplatePickerOpen}
        onOpenChange={setIsTemplatePickerOpen}
        workOrderId={workOrderId}
      />
    </section>
  );
}
