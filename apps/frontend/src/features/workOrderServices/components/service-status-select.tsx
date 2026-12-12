import { Check, ChevronDown, Clock3, Pencil, X, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  TONE_CLASSES,
  type StatusTone,
} from "@/features/workOrders/model/status";
import type { WorkOrderServiceStatus } from "@/features/workOrderServices/model/types";
import { cn } from "@/lib/utils";
import { useIsMobile } from "@/shared/hooks/use-is-mobile";

const SERVICE_STATUS_OPTIONS: Array<{
  value: WorkOrderServiceStatus;
  label: string;
  icon: LucideIcon;
  tone: StatusTone;
}> = [
  { value: "DRAFT", label: "Borrador", icon: Pencil, tone: "muted" },
  { value: "IN_PROGRESS", label: "En curso", icon: Clock3, tone: "info" },
  { value: "DONE", label: "Completado", icon: Check, tone: "success" },
  { value: "CANCELLED", label: "Cancelado", icon: X, tone: "danger" },
];

function getServiceStatusOption(status: WorkOrderServiceStatus) {
  return (
    SERVICE_STATUS_OPTIONS.find((option) => option.value === status) ??
    SERVICE_STATUS_OPTIONS[0]
  );
}

/**
 * Selector del estado de un servicio: menú con icono y texto en escritorio y solo el icono en móvil
 * (el texto queda en `aria-label`). Sin `<select>` nativo.
 */
export function ServiceStatusSelect({
  status,
  onChange,
  disabled,
}: {
  status: WorkOrderServiceStatus;
  onChange: (status: WorkOrderServiceStatus) => void;
  disabled?: boolean;
}) {
  const isMobile = useIsMobile();
  const current = getServiceStatusOption(status);
  const Icon = current.icon;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild disabled={disabled}>
        <Button
          type="button"
          variant="outline"
          size={isMobile ? "icon" : "sm"}
          className={cn(
            "shrink-0 gap-1.5 border-transparent shadow-none",
            TONE_CLASSES[current.tone].badge,
          )}
          title={`Estado: ${current.label}`}
          aria-label={`Estado: ${current.label}`}
        >
          <Icon className="h-4 w-4" aria-hidden="true" />
          {isMobile ? null : (
            <>
              <span>{current.label}</span>
              <ChevronDown className="h-3.5 w-3.5 opacity-60" aria-hidden="true" />
            </>
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {SERVICE_STATUS_OPTIONS.map((option) => {
          const OptionIcon = option.icon;
          return (
            <DropdownMenuItem
              key={option.value}
              className="gap-2"
              onSelect={() => onChange(option.value)}
            >
              <span
                className={cn(
                  "h-2 w-2 rounded-full",
                  TONE_CLASSES[option.tone].dot,
                )}
              />
              <OptionIcon className="h-4 w-4" aria-hidden="true" />
              {option.label}
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Estado como texto (OT facturada). */
export function ServiceStatusLabel({ status }: { status: WorkOrderServiceStatus }) {
  return (
    <span className="shrink-0 px-2 text-xs font-medium text-muted-foreground">
      {getServiceStatusOption(status).label}
    </span>
  );
}
