import { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronRight, EllipsisVertical } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { PRIMARY_SERVICE_LABEL } from "@/features/workOrderServices/lib/service-labels";
import {
  ServiceStatusLabel,
  ServiceStatusSelect,
} from "@/features/workOrderServices/components/service-status-select";
import type {
  WorkOrderService,
  WorkOrderServiceStatus,
} from "@/features/workOrderServices/model/types";
import { useWorkOrderReadOnly } from "@/features/workOrders/model/work-order-read-only-context";
import { cn } from "@/lib/utils";

/**
 * Nombre de un servicio editable en línea (se guarda al salir o con Enter; Escape deshace). El
 * principal sin nombre muestra `placeholder` en gris como invitación a nombrarlo.
 */
export function ServiceTitleField({
  name,
  placeholder,
  required,
  autoFocus,
  className,
  onCommit,
}: {
  name: string;
  placeholder: string;
  /** Un servicio que no es el principal no puede quedarse sin nombre. */
  required: boolean;
  autoFocus?: boolean;
  className?: string;
  onCommit: (name: string) => void;
}) {
  const readOnly = useWorkOrderReadOnly();
  const [draft, setDraft] = useState(name);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const [syncedName, setSyncedName] = useState(name);
  if (name !== syncedName) {
    setSyncedName(name);
    setDraft(name);
  }

  useEffect(() => {
    if (!autoFocus) return;
    inputRef.current?.focus({ preventScroll: true });
    inputRef.current?.select();
  }, [autoFocus]);

  if (readOnly) {
    return name.trim() ? (
      <h3 className={cn("min-w-0 flex-1 break-words px-2 text-base font-semibold", className)}>
        {name}
      </h3>
    ) : null;
  }

  function commit() {
    const next = draft.trim();
    if (next === name.trim()) {
      setDraft(name);
      return;
    }
    if (!next && required) {
      setDraft(name);
      return;
    }
    onCommit(next);
  }

  return (
    <Input
      ref={inputRef}
      value={draft}
      placeholder={placeholder}
      aria-label="Nombre del servicio"
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          event.currentTarget.blur();
        }
        if (event.key === "Escape") {
          event.preventDefault();
          setDraft(name);
          event.currentTarget.blur();
        }
      }}
      className={cn(
        "min-w-0 flex-1 border-transparent bg-transparent font-semibold shadow-none hover:border-input focus-visible:bg-card",
        className,
      )}
    />
  );
}

/**
 * Cabecera de la tarjeta de un servicio. Con varios servicios: plegar, nombre, estado y ⋮. Con uno solo
 * (`single`): sin plegar ni estado, título con placeholder gris «Título del trabajo (opcional)» y ⋮.
 */
export function ServiceCardHeader({
  service,
  single,
  expanded,
  onToggle,
  autofocusTitle,
  canSaveTemplate,
  canReorder,
  onPatch,
  onEdit,
  onDelete,
  onReorder,
  onSaveTemplate,
}: {
  service: WorkOrderService;
  single: boolean;
  expanded: boolean;
  onToggle: () => void;
  autofocusTitle?: boolean;
  canSaveTemplate: boolean;
  /** «Reordenar servicios…»: solo con 3 o más servicios. */
  canReorder: boolean;
  onPatch: (payload: { name?: string; status?: WorkOrderServiceStatus }) => void;
  onEdit: () => void;
  onDelete: () => void;
  onReorder: () => void;
  onSaveTemplate: () => void;
}) {
  const readOnly = useWorkOrderReadOnly();

  return (
    <div className="flex items-center gap-1 border-b px-2 py-1.5 md:gap-2 md:px-3">
      {single ? null : (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={onToggle}
          aria-expanded={expanded}
          aria-label={expanded ? "Contraer servicio" : "Expandir servicio"}
        >
          {expanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
        </Button>
      )}

      <ServiceTitleField
        name={service.name}
        placeholder={
          single
            ? "Título del trabajo (opcional)"
            : service.isDefault
              ? PRIMARY_SERVICE_LABEL
              : "Nombre del servicio"
        }
        required={!service.isDefault}
        autoFocus={autofocusTitle}
        className="text-base"
        onCommit={(name) => onPatch({ name })}
      />

      {readOnly ? (
        single ? null : <ServiceStatusLabel status={service.status} />
      ) : (
        <>
          {single ? null : (
            <ServiceStatusSelect
              status={service.status}
              onChange={(status) => onPatch({ status })}
            />
          )}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                aria-label="Acciones del servicio"
              >
                <EllipsisVertical className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {canSaveTemplate ? (
                <DropdownMenuItem onSelect={onSaveTemplate}>Guardar plantilla</DropdownMenuItem>
              ) : null}
              <DropdownMenuItem onSelect={onEdit}>Mostrar en panel</DropdownMenuItem>
              {canReorder ? (
                <DropdownMenuItem onSelect={onReorder}>Reordenar servicios…</DropdownMenuItem>
              ) : null}
              {service.isDefault ? null : (
                <DropdownMenuItem
                  className="text-destructive focus:text-destructive"
                  onSelect={onDelete}
                >
                  Eliminar…
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </>
      )}
    </div>
  );
}
