import type { UserRole } from "@/features/auth/model/types";

export type DashboardWidgetSize = "S" | "M" | "L";
export type DashboardRange = "today" | "7d" | "30d";

export type DashboardWidgetCategory =
  | "work-orders"
  | "schedule"
  | "time"
  | "workshop"
  | "inventory"
  | "administration";

export type DashboardWidgetAction = {
  label: string;
  to: string;
  requiredRoles?: UserRole[];
};

export type DashboardWidgetDefinition = {
  id: string;
  title: string;
  description: string;
  category: DashboardWidgetCategory;
  allowedRoles: UserRole[];
  defaultSize: DashboardWidgetSize;
  supportedSizes: DashboardWidgetSize[];
  defaultVisibleByRole: Partial<Record<UserRole, boolean>>;
  dataKey: string;
  refreshIntervalMs?: number;
  actions: DashboardWidgetAction[];
  /** Si el widget no está en el diseño guardado, no se añade solo. */
  hideWhenMissingFromSavedLayout?: boolean;
};

export type DashboardLayoutItem = {
  widgetId: string;
  visible: boolean;
  order: number;
  size: DashboardWidgetSize;
};

export type DashboardLayout = {
  version: number;
  items: DashboardLayoutItem[];
};

export type DashboardConfigResponse = {
  catalog: DashboardWidgetDefinition[];
  layout: DashboardLayout;
  updatedAt: string | null;
  isDefault: boolean;
};

export type DashboardWidgetDataResult = {
  status: "ready";
  data: unknown;
};

export type DashboardDataResponse = {
  range: DashboardRange;
  generatedAt: string;
  widgets: Record<string, DashboardWidgetDataResult>;
};
