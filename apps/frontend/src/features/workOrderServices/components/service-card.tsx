import { useEffect, useState } from "react";
import { useAuth } from "@/features/auth/model/auth-store";
import { canWriteAdminFeatures } from "@/features/auth/lib/permissions";
import { SaveServiceAsTemplateDialog } from "@/features/serviceTemplates/components/save-service-as-template-dialog";
import { LaborSection } from "@/features/workOrderServices/components/labor-section";
import type { MoveTarget } from "@/features/workOrderServices/lib/service-labels";
import { MaterialSection } from "@/features/workOrderServices/components/material-section";
import { ServiceCardHeader } from "@/features/workOrderServices/components/service-card-header";
import { ServiceInspectionsSection } from "@/features/workOrderServices/components/service-inspections-section";
import { ServiceNote } from "@/features/workOrderServices/components/service-note";
import { ServiceTimeBlock } from "@/features/workOrderServices/components/service-time-block";
import { useServiceInspections } from "@/features/workOrderServices/hooks/use-service-inspections";
import { useServicePatch } from "@/features/workOrderServices/hooks/use-service-patch";
import type {
  WorkOrderService,
  WorkOrderServiceLabor,
} from "@/features/workOrderServices/model/types";
import type { WorkOrderPart } from "@/features/workOrderParts/model/types";

type Props = {
  workOrderId: string;
  service: WorkOrderService;
  /** M.O. y material de este servicio (ya filtrados). */
  labors: WorkOrderServiceLabor[];
  parts: WorkOrderPart[];
  taxPercent: string | number | null;
  /** Destinos de «Mover a…» de sus líneas (los demás servicios y General). */
  moveTargets: MoveTarget[];
  /** Único servicio de la OT: tarjeta no plegable, sin estado y con el título opcional. */
  single?: boolean;
  /** «Reordenar servicios…» en el ⋮ (3 o más servicios). */
  canReorder?: boolean;
  defaultExpanded?: boolean;
  autofocusTitle?: boolean;
  onReorderServices?: () => void;
  onEditService: (service: WorkOrderService) => void;
  onDeleteService: (service: WorkOrderService) => void;
  onEditLabor: (
    service: WorkOrderService,
    labor: WorkOrderServiceLabor | null,
  ) => void;
  onEditPart: (service: WorkOrderService, part: WorkOrderPart | null) => void;
};

/**
 * Tarjeta de un servicio. Orden: fichajes, inspecciones (si tiene alguna), material, M.O.,
 * inspecciones (si no tiene) y nota.
 */
export function ServiceCard({
  workOrderId,
  service,
  labors,
  parts,
  taxPercent,
  moveTargets,
  single = false,
  canReorder = false,
  defaultExpanded = true,
  autofocusTitle,
  onReorderServices,
  onEditService,
  onDeleteService,
  onEditLabor,
  onEditPart,
}: Props) {
  const { user } = useAuth();
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [saveTemplateOpen, setSaveTemplateOpen] = useState(false);
  const patchService = useServicePatch(workOrderId, service.id);
  const { linked } = useServiceInspections(workOrderId, service.id);
  const hasInspections = linked.length > 0;
  const inspections = (
    <ServiceInspectionsSection workOrderId={workOrderId} serviceId={service.id} />
  );

  useEffect(() => {
    setExpanded(defaultExpanded);
  }, [defaultExpanded]);

  return (
    <article
      className="rounded-surface border bg-card shadow-card"
    >
      <ServiceCardHeader
        service={service}
        single={single}
        expanded={single || expanded}
        onToggle={() => setExpanded((value) => !value)}
        autofocusTitle={autofocusTitle}
        canSaveTemplate={canWriteAdminFeatures(user?.role)}
        canReorder={canReorder}
        onReorder={() => onReorderServices?.()}
        onPatch={(payload) => patchService.mutate(payload)}
        onEdit={() => onEditService(service)}
        onDelete={() => onDeleteService(service)}
        onSaveTemplate={() => setSaveTemplateOpen(true)}
      />

      <SaveServiceAsTemplateDialog
        open={saveTemplateOpen}
        onOpenChange={setSaveTemplateOpen}
        workOrderId={workOrderId}
        service={service}
      />

      {single || expanded ? (
        <div className="space-y-3 p-2 md:p-3">
          <ServiceTimeBlock workOrderId={workOrderId} service={service} />
          {hasInspections ? inspections : null}
          <MaterialSection
            workOrderId={workOrderId}
            serviceId={service.id}
            parts={parts}
            taxPercent={taxPercent}
            moveTargets={single ? undefined : moveTargets}
            onEditPart={(part) => onEditPart(service, part)}
          />
          <LaborSection
            workOrderId={workOrderId}
            serviceId={service.id}
            labors={labors}
            taxPercent={taxPercent}
            moveTargets={single ? undefined : moveTargets}
            onEditLabor={(labor) => onEditLabor(service, labor)}
          />
          {hasInspections ? null : inspections}
          <ServiceNote
            note={service.note}
            onSave={(note) => patchService.mutate({ note })}
          />
        </div>
      ) : null}
    </article>
  );
}
