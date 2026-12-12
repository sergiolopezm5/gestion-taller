import { useState } from "react";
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
import { GripVertical } from "lucide-react";
import { getServiceDisplayName } from "@/features/workOrderServices/lib/service-labels";
import type { WorkOrderService } from "@/features/workOrderServices/model/types";
import { cn } from "@/lib/utils";
import { FormModal } from "@/shared/ui/form-modal";

function ServiceRow({
  service,
  fixed,
}: {
  service: WorkOrderService;
  fixed?: boolean;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: service.id, disabled: fixed });
  return (
    <li
      ref={setNodeRef}
      style={{
        transform: transform
          ? `translate3d(${Math.round(transform.x)}px, ${Math.round(transform.y)}px, 0)`
          : undefined,
        transition,
      }}
      className={cn(
        "flex min-h-11 items-center gap-2 rounded-control border bg-card px-2",
        isDragging && "z-10 shadow-card",
        fixed && "bg-muted/40",
      )}
    >
      {fixed ? (
        <span className="grid h-11 w-11 place-items-center lg:h-[30px] lg:w-[30px]" />
      ) : (
        <button
          type="button"
          className="grid h-11 w-11 touch-none place-items-center text-muted-foreground lg:h-[30px] lg:w-[30px]"
          aria-label={`Reordenar ${getServiceDisplayName(service)}`}
          {...attributes}
          {...listeners}
        >
          <GripVertical className="h-4 w-4" />
        </button>
      )}
      <span className="min-w-0 flex-1 truncate text-sm font-medium">
        {getServiceDisplayName(service)}
      </span>
      {fixed ? (
        <span className="text-xs text-muted-foreground">Siempre primero</span>
      ) : null}
    </li>
  );
}

/** Reordenar los servicios de la OT: el principal va fijo arriba y el resto se arrastra. */
export function ReorderServicesDialog({
  open,
  services,
  isSubmitting,
  errorMessage,
  onClose,
  onSave,
}: {
  open: boolean;
  /** Servicios en su orden actual. */
  services: WorkOrderService[];
  isSubmitting: boolean;
  errorMessage?: string;
  onClose: () => void;
  /** Ids en el nuevo orden, con el principal primero. */
  onSave: (orderedIds: string[]) => void;
}) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
  );
  const principal = services.find((service) => service.isDefault);
  const others = services.filter((service) => !service.isDefault);
  const [order, setOrder] = useState<string[]>([]);
  const [wasOpen, setWasOpen] = useState(false);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setOrder(others.map((service) => service.id));
  }

  const byId = new Map(others.map((service) => [service.id, service]));
  const sorted = order
    .map((id) => byId.get(id))
    .filter((service): service is WorkOrderService => Boolean(service));

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const from = order.indexOf(String(active.id));
    const to = order.indexOf(String(over.id));
    if (from < 0 || to < 0) return;
    const next = [...order];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    setOrder(next);
  };

  return (
    <FormModal
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title="Reordenar servicios"
      description="Arrastra los servicios para cambiar su orden. El principal siempre va primero."
      formId="reorder-services-form"
      submitLabel="Guardar"
      isSubmitting={isSubmitting}
      errorMessage={errorMessage}
      isDirty={false}
    >
      <form
        id="reorder-services-form"
        onSubmit={(event) => {
          event.preventDefault();
          onSave([...(principal ? [principal.id] : []), ...order]);
        }}
      >
        <ul className="space-y-2">
          {principal ? <ServiceRow service={principal} fixed /> : null}
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={handleDragEnd}
          >
            <SortableContext items={order} strategy={verticalListSortingStrategy}>
              {sorted.map((service) => (
                <ServiceRow key={service.id} service={service} />
              ))}
            </SortableContext>
          </DndContext>
        </ul>
      </form>
    </FormModal>
  );
}
