import { httpRequest } from "@/shared/api/http-client";
import type {
  DashboardConfigResponse,
  DashboardDataResponse,
  DashboardLayout,
  DashboardRange,
} from "@/features/dashboard/model/types";

export function getDashboardConfigRequest() {
  return httpRequest<DashboardConfigResponse>("/dashboard/config");
}

export function updateDashboardConfigRequest(layout: DashboardLayout) {
  return httpRequest<DashboardConfigResponse>("/dashboard/config", {
    method: "PUT",
    body: { layout },
  });
}

export function resetDashboardConfigRequest() {
  return httpRequest<DashboardConfigResponse>("/dashboard/config/reset", {
    method: "POST",
  });
}

export function getDashboardDataRequest(params: {
  widgetIds: string[];
  range: DashboardRange;
}) {
  const query = new URLSearchParams({ range: params.range });
  if (params.widgetIds.length > 0) {
    query.set("widgetIds", params.widgetIds.join(","));
  }
  return httpRequest<DashboardDataResponse>(
    `/dashboard/data?${query.toString()}`,
  );
}
