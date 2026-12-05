import { ArrowUpRight, Clock } from "lucide-react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import type { DashboardWidgetDefinition } from "@/features/dashboard/model/types";
import { formatStatusAlert } from "@/shared/lib/status-alert";
import { StatusBadge } from "@/shared/ui/status-badge";

type AlertItem = {
  id: string;
  internalNumber: string;
  plate: string | null;
  title: string | null;
  status: string;
  columnName: string | null;
  minutesInStatus: number;
  limitMinutes: number | null;
  overdueMinutes: number;
};

type AlertsData = { total?: number; items?: AlertItem[] };

/** Widget «Alertas por tiempo en estado»: OTs que llevan más del límite en su estado. */
export function WorkflowAlertsWidget({
  data,
  widget,
}: {
  data: AlertsData;
  widget: DashboardWidgetDefinition;
}) {
  const items = data.items ?? [];
  const total = data.total ?? items.length;
  if (items.length === 0) {
    return (
      <div className="grid min-h-[120px] place-items-center rounded-md border border-dashed px-4 text-center text-sm text-muted-foreground">
        Sin alertas
      </div>
    );
  }
  const action = widget.actions[0];
  return (
    <div className="flex min-h-full flex-col gap-3">
      <p className="text-xs text-muted-foreground">
        {total} {total === 1 ? "orden con alerta" : "órdenes con alerta"}
      </p>
      <div className="space-y-2">
        {items.map((item) => (
          <Link
            key={item.id}
            to={`/work-orders/${item.id}`}
            className="flex min-w-0 flex-col gap-1.5 rounded-md border bg-background px-3 py-2 outline-none transition-colors hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring sm:flex-row sm:items-center sm:justify-between sm:gap-3"
          >
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">
                {item.plate || item.title || `OT ${item.internalNumber}`}
              </p>
              <p className="truncate text-xs text-muted-foreground">
                {item.columnName ?? "Sin estado"} · #{item.internalNumber}
              </p>
            </div>
            <StatusBadge tone="warning" icon={<Clock aria-hidden="true" />} className="shrink-0">
              {formatStatusAlert(item)}
            </StatusBadge>
          </Link>
        ))}
      </div>
      {action ? (
        <div className="mt-auto pt-1">
          <Button asChild size="sm" variant="outline" className="gap-1.5">
            <Link to={action.to}>
              {total > items.length ? `Ver todas (${total})` : action.label}
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </Button>
        </div>
      ) : null}
    </div>
  );
}
