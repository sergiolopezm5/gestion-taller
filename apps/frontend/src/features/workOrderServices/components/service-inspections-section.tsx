import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, ClipboardCheck, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/features/auth/model/auth-store";
import { canWriteAdminFeatures } from "@/features/auth/lib/permissions";
import {
  applyInspectionTemplateToServiceRequest,
  unlinkServiceInspectionRequest,
} from "@/features/workOrderInspections/api/work-order-inspections-api";
import { ApplyInspectionTemplateDialog } from "@/features/workOrderInspections/components/apply-inspection-template-dialog";
import { useWorkOrderReadOnly } from "@/features/workOrders/model/work-order-read-only-context";
import { getErrorMessage } from "@/shared/api/http-client";
import { queryClient } from "@/shared/api/query-client";
import { queryKeys } from "@/shared/api/query-keys";
import { useServiceInspections } from "@/features/workOrderServices/hooks/use-service-inspections";
import { StatusBadge } from "@/shared/ui/status-badge";
import { useAppAlert } from "@/shared/ui/use-app-alert";

/** Inspecciones ligadas a un servicio. Plegada si no hay ninguna. */
export function ServiceInspectionsSection({
  workOrderId,
  serviceId,
}: {
  workOrderId: string;
  serviceId: string;
}) {
  const readOnly = useWorkOrderReadOnly();
  const { user } = useAuth();
  const { confirm } = useAppAlert();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [openState, setOpenState] = useState<boolean | null>(null);
  const canEdit = !readOnly && canWriteAdminFeatures(user?.role);

  const { query: inspectionsQuery, linked } = useServiceInspections(
    workOrderId,
    serviceId,
  );

  const applyMutation = useMutation({
    mutationFn: (templateId: string) =>
      applyInspectionTemplateToServiceRequest(workOrderId, serviceId, templateId),
    onSuccess: async () => {
      setPickerOpen(false);
      setOpenState(true);
      await queryClient.invalidateQueries({
        queryKey: queryKeys.workOrderInspections(workOrderId),
      });
    },
  });

  const unlinkMutation = useMutation({
    mutationFn: (inspectionId: string) =>
      unlinkServiceInspectionRequest(workOrderId, serviceId, inspectionId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: queryKeys.workOrderInspections(workOrderId),
      });
    },
  });

  const open = openState ?? linked.length > 0;
  const firstError = applyMutation.error ?? unlinkMutation.error ?? inspectionsQuery.error;
  const errorMessage = firstError ? getErrorMessage(firstError) : undefined;

  // Sin inspecciones y sin permiso para añadirlas no hay nada que mostrar.
  if (linked.length === 0 && !canEdit && !inspectionsQuery.isLoading) return null;

  return (
    <section className="rounded-xl border bg-card p-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <ClipboardCheck className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
          <p className="truncate text-sm font-semibold text-foreground">
            Inspecciones{linked.length > 0 ? ` (${linked.length})` : ""}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {canEdit ? (
            <Button
              type="button"
              size="icon"
              className="md:w-auto md:px-3 lg:w-auto lg:px-3"
              onClick={() => setPickerOpen(true)}
              aria-label="Añadir inspección"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span className="hidden md:inline">Añadir inspección</span>
            </Button>
          ) : null}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => setOpenState(!open)}
            aria-label={open ? "Contraer inspecciones" : "Expandir inspecciones"}
            aria-expanded={open}
          >
            {open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
          </Button>
        </div>
      </div>

      {open && inspectionsQuery.isLoading ? (
        <p className="mt-2 text-sm text-muted-foreground">Cargando inspecciones…</p>
      ) : null}

      {open && linked.length > 0 ? (
        <div className="mt-2 space-y-2">
          {linked.map((inspection) => {
            const completed = inspection.totalItems - inspection.missingCount;
            const percent =
              inspection.totalItems > 0
                ? Math.round((completed / inspection.totalItems) * 100)
                : 0;
            return (
              <div
                key={inspection.id}
                className="rounded-surface border bg-card p-3 transition hover:border-primary/30"
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium text-foreground">
                      {inspection.nameSnapshot}
                    </p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                      <StatusBadge tone={inspection.status === "COMPLETED" ? "success" : "warning"}>
                        {inspection.status === "COMPLETED" ? "Completada" : "En progreso"}
                      </StatusBadge>
                      <span>{percent}% completado</span>
                      <span>{inspection.totalItems} ítems</span>
                    </div>
                  </div>
                  {canEdit ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="shrink-0"
                      disabled={unlinkMutation.isPending}
                      onClick={async () => {
                        const approved = await confirm({
                          tone: "danger",
                          title: "Desvincular inspección",
                          description: `¿Desvincular "${inspection.nameSnapshot}" de este servicio?`,
                          confirmAction: { label: "Desvincular", variant: "destructive" },
                        });
                        if (approved) unlinkMutation.mutate(inspection.id);
                      }}
                    >
                      Quitar
                    </Button>
                  ) : null}
                </div>
                <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-primary transition-all"
                    style={{ width: `${percent}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      ) : null}

      {errorMessage ? <p className="mt-2 text-sm text-destructive">{errorMessage}</p> : null}

      <ApplyInspectionTemplateDialog
        open={pickerOpen}
        onOpenChange={setPickerOpen}
        workOrderId={workOrderId}
        serviceId={serviceId}
        onApply={(templateId) => applyMutation.mutate(templateId)}
        isSubmitting={applyMutation.isPending}
        errorMessage={applyMutation.error ? getErrorMessage(applyMutation.error) : undefined}
      />
    </section>
  );
}
