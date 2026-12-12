import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ArrowUpRight } from "lucide-react";
import { Link } from "react-router-dom";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { WorkflowAlertsWidget } from "@/features/dashboard/components/workflow-alerts-widget";
import type { DashboardWidgetDefinition } from "@/features/dashboard/model/types";
import { formatDayOnly, isDayOnly } from "@/shared/lib/date-time";
import { formatCurrency } from "@/shared/lib/format";
import { getErrorMessage } from '@/shared/api/http-client'

type Props = {
  widget: DashboardWidgetDefinition;
  data: unknown;
  loading?: boolean;
  error?: Error | null;
};

type AnyRecord = {
  [key: string]: unknown;
  id?: string;
  type?: string;
  title?: string;
  name?: string;
  email?: string;
  displayName?: string | null;
  internalNumber?: string;
  status?: string;
  priority?: string;
  customerName?: string | null;
  vehicleLabel?: string | null;
  supplierName?: string | null;
  workOrderNumber?: string | null;
  sku?: string | null;
  brand?: string | null;
  startAt?: string | Date | null;
  scheduledDate?: string | null;
  timing?: string | null;
  open?: number;
  received?: number;
  inProgress?: number;
  waitingParts?: number;
  doneToday?: number;
  count?: number;
  utilizationPercent?: number;
  bookedMinutes?: number;
  freeMinutes?: number;
  durationSeconds?: number;
  totalSeconds?: number;
  openEstimated?: number;
  invoicedSnapshot?: number;
  progressPercent?: number;
  onHand?: number;
  minStock?: number;
  pending?: number;
  mismatch?: number;
  totalGross?: number;
  workOrderId?: string;
  materialId?: string;
  workOrder?: AnyRecord;
  workOrderService?: AnyRecord;
  user?: AnyRecord;
  statuses?: AnyRecord[];
  items?: AnyRecord[];
  entries?: AnyRecord[];
  parts?: AnyRecord[];
};

export function DashboardWidgetContent({ widget, data, loading, error }: Props) {
  if (loading) return <WidgetState label="Cargando..." />;
  if (error) return <WidgetState label={getErrorMessage(error)} tone="error" />;
  if (data === undefined) return <WidgetState label="Sin datos disponibles." />;

  switch (widget.id) {
    case "work-orders-summary":
      return <WorkOrdersSummary data={data as AnyRecord} widget={widget} />;
    case "workflow-status":
      return <WorkflowStatus data={data as AnyRecord} widget={widget} />;
    case "today-capacity":
      return <TodayCapacity data={data as AnyRecord} widget={widget} />;
    case "my-active-timer":
      return <MyActiveTimer data={data as AnyRecord | null} widget={widget} />;
    case "team-time-today":
      return <TeamTimeToday data={data as AnyRecord} widget={widget} />;
    case "estimated-work-order-value":
      return <EstimatedWorkOrderValue data={data as AnyRecord} widget={widget} />;
    case "priority-open-orders":
    case "stale-work-orders":
    case "missing-consent":
    case "done-not-invoiced":
      return <WorkOrderList data={data as AnyRecord} />;
    case "workflow-alerts":
      return <WorkflowAlertsWidget data={data as never} widget={widget} />;
    case "today-appointments":
    case "upcoming-appointments":
      return <AppointmentList data={data as AnyRecord} />;
    case "team-active-timers":
      return <TimerList data={data as AnyRecord} />;
    case "my-time-today":
      return <MyTimeToday data={data as AnyRecord} widget={widget} />;
    case "my-assigned-labors":
    case "labors-in-progress":
      return <LaborList data={data as AnyRecord} />;
    case "service-progress":
      return <ServiceProgress data={data as AnyRecord} />;
    case "low-stock":
      return <InventoryList data={data as AnyRecord} />;
    case "pending-normalization":
      return (
        <SimpleItemList
          data={data as AnyRecord}
          primaryKey="name"
          secondaryKey="sku"
          getTo={(item) => `/inventory/materials/${item.id}`}
        />
      );
    case "pending-purchase-requests":
    case "pending-purchase-orders":
      return <DocumentList data={data as AnyRecord} widgetId={widget.id} />;
    case "parts-pending-by-work-order":
      return <PartsPending data={data as AnyRecord} />;
    case "supplier-invoice-reconciliation":
      return <SupplierInvoiceReconciliation data={data as AnyRecord} />;
    case "recent-supplier-documents":
      return <RecentSupplierDocuments data={data as AnyRecord} />;
    default:
      return <WidgetState label="Widget pendiente de diseño." />;
  }
}

function WorkOrdersSummary({
  data,
  widget,
}: {
  data: AnyRecord;
  widget: DashboardWidgetDefinition;
}) {
  const stats: Array<[string, number | undefined]> = [
    ["Abiertas", data.open],
    ["Recibidas", data.received],
    ["En progreso", data.inProgress],
    ["Esperando piezas", data.waitingParts],
    ["Finalizadas hoy", data.doneToday],
  ];
  return (
    <ContentWithAction widget={widget}>
      <div className="grid grid-cols-2 gap-2">
        {stats.map(([label, value]) => (
          <div key={label} className="rounded-md border bg-muted/20 p-3">
            <p className="text-xs text-muted-foreground">{label}</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums">{value ?? 0}</p>
          </div>
        ))}
      </div>
    </ContentWithAction>
  );
}

function WorkflowStatus({
  data,
  widget,
}: {
  data: AnyRecord;
  widget: DashboardWidgetDefinition;
}) {
  const rows = Array.isArray(data.statuses) ? data.statuses : [];
  if (rows.length === 0) return <WidgetState label="Sin OTs abiertas." />;
  return (
    <ContentWithAction widget={widget}>
      <div className="h-52">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="status" tick={{ fontSize: 11 }} />
            <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
            <Tooltip />
            <Bar dataKey="count" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </ContentWithAction>
  );
}

function TodayCapacity({
  data,
  widget,
}: {
  data: AnyRecord;
  widget: DashboardWidgetDefinition;
}) {
  const percent = Number(data.utilizationPercent ?? 0);
  return (
    <ContentWithAction widget={widget}>
      <div>
        <p className="text-3xl font-semibold tabular-nums">{percent}%</p>
        <p className="text-xs text-muted-foreground">ocupación prevista</p>
      </div>
      <div className="h-2 rounded-full bg-muted">
        <div
          className="h-2 rounded-full bg-chart-1"
          style={{ width: `${Math.min(Math.max(percent, 0), 100)}%` }}
        />
      </div>
      <div className="grid grid-cols-2 gap-2 text-xs">
        <Metric label="Reservado" value={formatMinutes(data.bookedMinutes)} />
        <Metric label="Libre" value={formatMinutes(data.freeMinutes)} />
      </div>
    </ContentWithAction>
  );
}

function MyActiveTimer({
  data,
  widget,
}: {
  data: AnyRecord | null;
  widget: DashboardWidgetDefinition;
}) {
  if (!data) return <WidgetState label="No hay fichaje activo." />;
  return (
    <ContentWithAction widget={widget}>
      <div className="space-y-2">
        <Badge className="bg-green-600 hover:bg-green-600">Activo</Badge>
        <p className="text-3xl font-semibold tabular-nums">
          {formatDuration(data.durationSeconds)}
        </p>
        <ListRow
          title={`#${data.workOrder?.internalNumber} · ${data.workOrder?.vehicleLabel ?? "Sin vehículo"}`}
          meta={data.workOrderService?.name ?? "Sin servicio vinculado"}
          to={data.workOrder?.id ? `/work-orders/${data.workOrder.id}` : undefined}
        />
      </div>
    </ContentWithAction>
  );
}

function TeamTimeToday({
  data,
  widget,
}: {
  data: AnyRecord;
  widget: DashboardWidgetDefinition;
}) {
  const rows = Array.isArray(data.items) ? data.items : [];
  if (rows.length === 0) return <WidgetState label="Sin tiempo registrado hoy." />;
  return (
    <ContentWithAction widget={widget}>
      <p className="text-sm text-muted-foreground">
        Total: <span className="font-medium text-foreground">{formatDuration(data.totalSeconds)}</span>
      </p>
      <div className="h-48">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows.slice(0, 8)} layout="vertical" margin={{ left: 0, right: 8 }}>
            <CartesianGrid strokeDasharray="3 3" horizontal={false} />
            <XAxis type="number" hide />
            <YAxis
              type="category"
              dataKey={(row) => row.displayName ?? row.email}
              tick={{ fontSize: 11 }}
              width={92}
            />
            <Tooltip formatter={(value) => formatDuration(Number(value))} />
            <Bar dataKey="totalSeconds" fill="hsl(var(--primary))" radius={[0, 4, 4, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </ContentWithAction>
  );
}

function EstimatedWorkOrderValue({
  data,
  widget,
}: {
  data: AnyRecord;
  widget: DashboardWidgetDefinition;
}) {
  return (
    <ContentWithAction widget={widget}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Metric label="Abierto estimado" value={formatCurrency(Number(data.openEstimated ?? 0))} />
        <Metric label="Facturado en rango" value={formatCurrency(Number(data.invoicedSnapshot ?? 0))} />
      </div>
    </ContentWithAction>
  );
}

function WorkOrderList({ data }: { data: AnyRecord }) {
  return (
    <ListShell count={data.count} empty="Sin OTs para mostrar.">
      {(data.items ?? []).map((item: AnyRecord) => (
        <ListRow
          key={item.id}
          title={`#${item.internalNumber} · ${item.vehicleLabel ?? "Sin vehículo"}`}
          meta={item.customerName ?? item.status}
          badge={item.priority}
          to={`/work-orders/${item.id}`}
        />
      ))}
    </ListShell>
  );
}

function AppointmentList({ data }: { data: AnyRecord }) {
  return (
    <ListShell count={data.count} empty="Sin citas para mostrar.">
      {(data.items ?? []).map((item: AnyRecord) => (
        <ListRow
          key={item.id}
          title={item.title}
          meta={`${appointmentWhen(item)} · ${item.vehicleLabel ?? "Sin vehículo"}`}
          badge={item.status}
          to={appointmentRoute(item)}
        />
      ))}
    </ListShell>
  );
}

function TimerList({ data }: { data: AnyRecord }) {
  return (
    <ListShell count={data.count} empty="Sin fichajes activos.">
      {(data.items ?? []).map((item: AnyRecord) => (
        <ListRow
          key={item.id}
          title={item.user?.displayName ?? item.user?.email}
          meta={`#${item.workOrder?.internalNumber} · ${formatDuration(item.durationSeconds)}`}
          badge={item.workOrderService?.name}
          to={item.workOrder?.id ? `/work-orders/${item.workOrder.id}` : undefined}
        />
      ))}
    </ListShell>
  );
}

function MyTimeToday({
  data,
  widget,
}: {
  data: AnyRecord;
  widget: DashboardWidgetDefinition;
}) {
  return (
    <ContentWithAction widget={widget}>
      <Metric label="Registrado hoy" value={formatDuration(data.totalSeconds)} />
      <p className="text-xs text-muted-foreground">
        {Array.isArray(data.entries) ? data.entries.length : 0} entradas
      </p>
    </ContentWithAction>
  );
}

function LaborList({ data }: { data: AnyRecord }) {
  return (
    <ListShell count={data.count} empty="Sin trabajos para mostrar.">
      {(data.items ?? []).map((item: AnyRecord) => (
        <ListRow
          key={item.id}
          title={item.name}
          meta={`#${item.internalNumber} · ${item.vehicleLabel ?? "Sin vehículo"}`}
          badge={item.status}
          to={item.workOrderId ? `/work-orders/${item.workOrderId}` : undefined}
        />
      ))}
    </ListShell>
  );
}

function ServiceProgress({ data }: { data: AnyRecord }) {
  const items = Array.isArray(data.items) ? data.items : [];
  if (items.length === 0) return <WidgetState label="Sin servicios abiertos." />;
  return (
    <div className="space-y-3">
      {items.map((item: AnyRecord) => (
        <Link
          key={item.id}
          to={`/work-orders/${item.workOrderId}`}
          className="block space-y-1 rounded-md p-1 outline-none transition-colors hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring"
        >
          <div className="flex items-center justify-between gap-2 text-sm">
            <span className="truncate font-medium">{item.name}</span>
            <span className="text-xs tabular-nums text-muted-foreground">
              {item.progressPercent ?? 0}%
            </span>
          </div>
          <div className="h-2 rounded-full bg-muted">
            <div
              className={cn("h-2 rounded-full", (item.progressPercent ?? 0) > 100 ? "bg-amber-500" : "bg-chart-1")}
              style={{ width: `${Math.min(Math.max(item.progressPercent ?? 0, 0), 140)}%` }}
            />
          </div>
          <p className="truncate text-xs text-muted-foreground">
            #{item.internalNumber} · {item.vehicleLabel ?? "Sin vehículo"}
          </p>
        </Link>
      ))}
    </div>
  );
}

function InventoryList({ data }: { data: AnyRecord }) {
  return (
    <ListShell count={data.count} empty="Sin materiales en stock bajo.">
      {(data.items ?? []).map((item: AnyRecord) => (
        <ListRow
          key={item.id}
          title={item.name}
          meta={`${item.sku ?? "Sin SKU"} · stock ${item.onHand ?? 0} / mín. ${item.minStock ?? 0}`}
          badge={item.brand}
          to={item.materialId ? `/inventory/materials/${item.materialId}` : undefined}
        />
      ))}
    </ListShell>
  );
}

function DocumentList({
  data,
  widgetId,
}: {
  data: AnyRecord;
  widgetId: string;
}) {
  const basePath =
    widgetId === "pending-purchase-requests"
      ? "/suppliers/purchase-requests"
      : "/suppliers/purchase-orders";
  return (
    <ListShell count={data.count} empty="Sin documentos pendientes.">
      {(data.items ?? []).map((item: AnyRecord) => (
        <ListRow
          key={item.id}
          title={`#${item.internalNumber}`}
          meta={item.supplierName ?? item.vehicleLabel ?? item.workOrderNumber ?? "Sin referencia"}
          badge={item.status}
          to={`${basePath}/${item.id}`}
        />
      ))}
    </ListShell>
  );
}

function PartsPending({ data }: { data: AnyRecord }) {
  return (
    <ListShell count={data.count} empty="Sin piezas pendientes.">
      {(data.items ?? []).map((item: AnyRecord) => (
        <ListRow
          key={item.workOrderId}
          title={`#${item.internalNumber} · ${item.vehicleLabel ?? "Sin vehículo"}`}
          meta={(item.parts ?? []).map((part: AnyRecord) => part.name).join(", ")}
          badge={`${item.count} piezas`}
          to={`/work-orders/${item.workOrderId}`}
        />
      ))}
    </ListShell>
  );
}

function SupplierInvoiceReconciliation({ data }: { data: AnyRecord }) {
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        <Metric label="Pendientes" value={data.pending ?? 0} />
        <Metric label="Diferencias" value={data.mismatch ?? 0} />
      </div>
      <SimpleItemList
        data={data}
        primaryKey="supplierName"
        secondaryKey="internalNumber"
        getTo={(item) => `/suppliers/invoices/${item.id}`}
      />
    </div>
  );
}

function RecentSupplierDocuments({ data }: { data: AnyRecord }) {
  return (
    <ListShell empty="Sin documentos recientes.">
      {(data.items ?? []).map((item: AnyRecord) => (
        <ListRow
          key={`${item.type}-${item.id}`}
          title={`#${item.internalNumber}`}
          meta={`${documentTypeLabel(item.type)} · ${item.supplierName ?? "Sin proveedor"}`}
          badge={item.totalGross ? formatCurrency(Number(item.totalGross)) : item.status}
          to={supplierDocumentRoute(item)}
        />
      ))}
    </ListShell>
  );
}

function SimpleItemList({
  data,
  primaryKey,
  secondaryKey,
  getTo,
}: {
  data: AnyRecord;
  primaryKey: string;
  secondaryKey: string;
  getTo?: (item: AnyRecord) => string | undefined;
}) {
  return (
    <ListShell count={data.count} empty="Sin elementos para mostrar.">
      {(data.items ?? []).map((item: AnyRecord) => (
        <ListRow
          key={item.id}
          title={displayValue(item[primaryKey], item.name, item.internalNumber)}
          meta={displayValue(item[secondaryKey], item.brand, item.status)}
          to={getTo?.(item)}
        />
      ))}
    </ListShell>
  );
}

function ListShell({
  children,
  count,
  empty,
}: {
  children: React.ReactNode;
  count?: number;
  empty: string;
}) {
  const hasChildren = Array.isArray(children) ? children.length > 0 : Boolean(children);
  if (!hasChildren) return <WidgetState label={empty} />;
  return (
    <div className="space-y-2">
      {typeof count === "number" ? (
        <p className="text-xs text-muted-foreground">{count} en total</p>
      ) : null}
      <div className="space-y-2">{children}</div>
    </div>
  );
}

function ListRow({
  title,
  meta,
  badge,
  to,
}: {
  title?: string | null;
  meta?: string | null;
  badge?: string | number | null;
  to?: string;
}) {
  const content = (
    <>
      <div className="min-w-0">
        <p className="truncate text-sm font-medium">{title || "Sin título"}</p>
        {meta ? <p className="truncate text-xs text-muted-foreground">{meta}</p> : null}
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {badge ? (
          <Badge variant="secondary" className="max-w-[120px] truncate text-[10px]">
            {badge}
          </Badge>
        ) : null}
        {to ? <ArrowUpRight className="h-4 w-4 text-muted-foreground" /> : null}
      </div>
    </>
  );

  if (to) {
    return (
      <Link
        to={to}
        className="flex min-w-0 items-start justify-between gap-3 rounded-md border bg-background px-3 py-2 outline-none transition-colors hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring"
      >
        {content}
      </Link>
    );
  }

  return (
    <div className="flex min-w-0 items-start justify-between gap-3 rounded-md border bg-background px-3 py-2">
      {content}
    </div>
  );
}

function ContentWithAction({
  widget,
  children,
}: {
  widget: DashboardWidgetDefinition;
  children: React.ReactNode;
}) {
  const action = widget.actions[0];

  return (
    <div className="flex min-h-full flex-col gap-3">
      {children}
      {action ? (
        <div className="mt-auto pt-1">
          <Button asChild size="sm" variant="outline" className="gap-1.5">
            <Link to={action.to}>
              {action.label}
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </Button>
        </div>
      ) : null}
    </div>
  );
}

function Metric({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="rounded-md border bg-muted/20 p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-lg font-semibold tabular-nums">{value}</p>
    </div>
  );
}

function WidgetState({ label, tone }: { label: string; tone?: "error" }) {
  return (
    <div
      className={cn(
        "grid min-h-[120px] place-items-center rounded-md border border-dashed px-4 text-center text-sm text-muted-foreground",
        tone === "error" && "border-destructive/40 text-destructive",
      )}
    >
      {label}
    </div>
  );
}

function formatDuration(seconds?: number | null) {
  const safeSeconds = Math.max(0, Number(seconds ?? 0));
  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  return `${hours}h ${minutes.toString().padStart(2, "0")}m`;
}

function formatMinutes(minutes?: number | null) {
  return formatDuration(Number(minutes ?? 0) * 60);
}

function formatDateTime(value?: string | Date | null) {
  if (!value) return "Sin fecha";
  return new Date(value).toLocaleString("es-ES", {
    dateStyle: "short",
    timeStyle: "short",
  });
}

/** Cuándo es la cita: fecha y hora, o "Hoy · sin hora" si solo tiene día. */
function appointmentWhen(item: AnyRecord) {
  if (isDayOnly(item) && item.scheduledDate) return formatDayOnly(item.scheduledDate);
  return formatDateTime(item.startAt);
}

function appointmentRoute(item: AnyRecord) {
  const date = item.startAt ? new Date(item.startAt) : null;
  const day =
    isDayOnly(item) && item.scheduledDate
      ? item.scheduledDate.slice(0, 10)
      : date && !Number.isNaN(date.getTime())
        ? toDateOnly(date)
        : "";
  const dateParam = day ? `&date=${day}` : "";
  return `/schedule?appointmentId=${encodeURIComponent(item.id ?? "")}${dateParam}`;
}

function supplierDocumentRoute(item: AnyRecord) {
  if (item.type === "PURCHASE_ORDER") return `/suppliers/purchase-orders/${item.id}`;
  if (item.type === "GOODS_RECEIPT") return `/suppliers/goods-receipts/${item.id}`;
  if (item.type === "SUPPLIER_INVOICE") return `/suppliers/invoices/${item.id}`;
  return undefined;
}

function toDateOnly(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function displayValue(...values: unknown[]) {
  const value = values.find((candidate) => typeof candidate === "string" || typeof candidate === "number");
  return value === undefined ? undefined : String(value);
}

function documentTypeLabel(value?: string) {
  if (value === "PURCHASE_ORDER") return "Pedido";
  if (value === "GOODS_RECEIPT") return "Albarán";
  if (value === "SUPPLIER_INVOICE") return "Factura";
  return "Documento";
}
