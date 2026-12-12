import { LaborSection } from "@/features/workOrderServices/components/labor-section";
import { GENERAL_LABEL, type MoveTarget } from "@/features/workOrderServices/lib/service-labels";
import { MaterialSection } from "@/features/workOrderServices/components/material-section";
import type { WorkOrderServiceLabor } from "@/features/workOrderServices/model/types";
import type { WorkOrderPart } from "@/features/workOrderParts/model/types";

/**
 * «General de la OT»: M.O. y material que no son de ningún servicio (`serviceId = null`). Solo con 2 o
 * más servicios. Sin fichajes, estado, nota ni inspecciones.
 */
export function GeneralSection({
  workOrderId,
  labors,
  parts,
  taxPercent,
  moveTargets,
  onEditLabor,
  onEditPart,
}: {
  workOrderId: string;
  labors: WorkOrderServiceLabor[];
  parts: WorkOrderPart[];
  taxPercent: string | number | null;
  moveTargets: MoveTarget[];
  onEditLabor: (labor: WorkOrderServiceLabor | null) => void;
  onEditPart: (part: WorkOrderPart | null) => void;
}) {
  return (
    <section
      aria-label={GENERAL_LABEL}
      className="rounded-surface border bg-card shadow-card"
    >
      <div className="border-b px-3 py-2.5">
        <h3 className="text-base font-semibold text-foreground">{GENERAL_LABEL}</h3>
        <p className="text-xs text-muted-foreground">
          M.O. y material que no son de ningún servicio.
        </p>
      </div>
      <div className="space-y-3 p-2 md:p-3">
        <MaterialSection
          workOrderId={workOrderId}
          serviceId={null}
          parts={parts}
          taxPercent={taxPercent}
          moveTargets={moveTargets}
          onEditPart={onEditPart}
        />
        <LaborSection
          workOrderId={workOrderId}
          serviceId={null}
          labors={labors}
          taxPercent={taxPercent}
          moveTargets={moveTargets}
          onEditLabor={onEditLabor}
        />
      </div>
    </section>
  );
}
